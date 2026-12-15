import { addDoc, collection, doc, getDoc, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import { mediaDevices, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from "react-native-webrtc";
import { callAudio } from "./audio";
import { tuneAudioSenders, tuneOpus } from "./callTuning";
import { auth, db, SITE_URL } from "./firebase";

const FALLBACK_ICE = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
const ENDED = new Set(["declined", "ended", "missed", "cancelled"]);
// Mobile data often drops for a few seconds; WebRTC recovers by itself if given time.
const DISCONNECT_GRACE_MS = 20000;
const ICE_CACHE_MS = 5 * 60 * 1000;
let iceCache = null;

class CallUnavailableError extends Error {
  constructor(status) {
    super(status === "cancelled" || status === "missed" ? "The caller hung up." : "This call has already ended.");
    this.status = status;
  }
}

async function fetchIceServers() {
  if (!SITE_URL) return FALLBACK_ICE;
  try {
    const token = await auth.currentUser.getIdToken();
    const response = await fetch(`${SITE_URL}/api/live-ice`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) return FALLBACK_ICE;
    const { iceServers } = await response.json();
    return iceServers?.length ? iceServers : FALLBACK_ICE;
  } catch {
    return FALLBACK_ICE;
  }
}

// Fetched while the phone rings, so answering does not wait on another network round trip.
export function prefetchIceServers() {
  if (!iceCache || Date.now() - iceCache.at > ICE_CACHE_MS) iceCache = { at: Date.now(), servers: fetchIceServers() };
  return iceCache.servers;
}

// Marks a ringing call declined; the visitor's browser shows that straight away.
export async function declineCall(callId) {
  const callRef = doc(db, "calls", callId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(callRef);
    if (snap.data()?.status !== "ringing") return;
    tx.update(callRef, { status: "declined", endedBy: "owner", endedAt: serverTimestamp() });
  });
}

// Answers a visitor's WebRTC offer. onStatus receives: connecting | active | ended | failed
export async function answerCall(callId, { onStatus }) {
  const callRef = doc(db, "calls", callId);
  const first = (await getDoc(callRef)).data();
  if (!first || first.status !== "ringing") throw new CallUnavailableError(first?.status);

  const [stream, iceServers] = await Promise.all([
    // Android WebRTC already runs echo cancellation, noise suppression and gain control
    // by default (plus the phone's hardware echo canceller), so plain audio is enough.
    mediaDevices.getUserMedia({ audio: true, video: false }),
    prefetchIceServers(),
  ]);
  const pc = new RTCPeerConnection({ iceServers });
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));

  const ownerCandidates = collection(callRef, "ownerCandidates");
  pc.addEventListener("icecandidate", ({ candidate }) => {
    if (!candidate) return;
    addDoc(ownerCandidates, { candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex }).catch(() => {});
  });

  const unsubscribers = [];
  let finished = false;
  let disconnectTimer;

  const cleanup = () => {
    clearTimeout(disconnectTimer);
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    stream.getTracks().forEach((track) => track.stop());
    pc.close();
    callAudio.stop();
  };

  const finish = async (status, notifyVisitor) => {
    if (finished) return;
    finished = true;
    cleanup();
    onStatus(status);
    if (notifyVisitor) {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(callRef);
        if (!ENDED.has(snap.data()?.status)) tx.update(callRef, { status: "ended", endedBy: "owner", endedAt: serverTimestamp() });
      }).catch(() => {});
    }
  };

  try {
    await pc.setRemoteDescription(new RTCSessionDescription(first.offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    // The visitor may have hung up while the microphone was starting; only answer a call still ringing.
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(callRef);
      const status = snap.data()?.status;
      if (status !== "ringing") throw new CallUnavailableError(status);
      tx.update(callRef, { answer: { type: answer.type, sdp: tuneOpus(answer.sdp) }, status: "active", answeredAt: serverTimestamp() });
    });
  } catch (error) {
    finished = true;
    cleanup();
    throw error;
  }

  callAudio.start();
  tuneAudioSenders(pc);
  onStatus("connecting");

  unsubscribers.push(onSnapshot(collection(callRef, "visitorCandidates"), (snap) => {
    snap.docChanges().forEach((change) => {
      if (change.type !== "added") return;
      const { candidate, sdpMid, sdpMLineIndex } = change.doc.data();
      pc.addIceCandidate(new RTCIceCandidate({ candidate, sdpMid, sdpMLineIndex })).catch(() => {});
    });
  }));

  unsubscribers.push(onSnapshot(callRef, (snap) => {
    const data = snap.data();
    if (data && ENDED.has(data.status) && data.endedBy !== "owner") finish("ended", false);
  }));

  pc.addEventListener("connectionstatechange", () => {
    if (pc.connectionState === "connected") {
      clearTimeout(disconnectTimer);
      onStatus("active");
    } else if (pc.connectionState === "failed") {
      finish("failed", true);
    } else if (pc.connectionState === "disconnected") {
      clearTimeout(disconnectTimer);
      disconnectTimer = setTimeout(() => { if (pc.connectionState !== "connected") finish("failed", true); }, DISCONNECT_GRACE_MS);
    }
  });

  return {
    hangUp: () => finish("ended", true),
    setMuted: (muted) => stream.getAudioTracks().forEach((track) => { track.enabled = !muted; }),
    setSpeaker: (on) => callAudio.setSpeaker(on),
  };
}

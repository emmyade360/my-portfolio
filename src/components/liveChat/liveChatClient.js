import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getFirestore,
  increment,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { tuneAudioSenders, tuneOpus, VOICE_CONSTRAINTS } from "./callTuning";
import { firebaseConfig, RING_TIMEOUT_MS } from "./liveChatConfig";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const FALLBACK_ICE = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
// Mobile data often drops for a few seconds; WebRTC recovers by itself if given time.
const DISCONNECT_GRACE_MS = 20000;

// Visitors are anonymous Firebase users; the uid persists in IndexedDB, so a
// returning visitor sees the same conversation.
export async function getVisitor() {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  const { user } = await signInAnonymously(auth);
  return user;
}

export function currentVisitor() {
  return auth.currentUser;
}

export function watchConversation(uid, onChange) {
  return onSnapshot(doc(db, "conversations", uid), (snap) => onChange(snap.exists() ? snap.data() : null), () => onChange(null));
}

export function watchMessages(uid, onChange) {
  const messages = query(collection(db, "conversations", uid, "messages"), orderBy("createdAt"), limitToLast(200));
  return onSnapshot(messages, (snap) => {
    onChange(snap.docs.map((item) => {
      const data = item.data({ serverTimestamps: "estimate" });
      return { id: item.id, text: data.text, sender: data.sender, createdAt: data.createdAt?.toDate?.() || new Date() };
    }));
  });
}

export function watchOwnerPresence(onChange) {
  return onSnapshot(doc(db, "presence", "owner"), (snap) => {
    const data = snap.data();
    const lastSeen = data?.lastSeen?.toMillis?.() || 0;
    onChange(Boolean(data?.online) && Date.now() - lastSeen < 3 * 60 * 1000);
  }, () => onChange(false));
}

async function authorizedFetch(path, init = {}) {
  const user = await getVisitor();
  const token = await user.getIdToken();
  return fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
}

// Best effort: the message is already saved, the push is a courtesy on top.
export function notifyOwner(kind, callId) {
  authorizedFetch("/api/live-notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, callId }),
  }).catch(() => {});
}

// Creates the conversation on first contact, otherwise updates it, in one batch with the message.
export async function sendVisitorMessage({ text, name, email, conversationExists }) {
  const user = await getVisitor();
  const conversationRef = doc(db, "conversations", user.uid);
  const batch = writeBatch(db);

  if (!conversationExists) {
    batch.set(conversationRef, {
      visitorUid: user.uid,
      visitorName: name,
      visitorEmail: email,
      pageUrl: window.location.href.slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastMessage: text,
      lastSender: "visitor",
      ownerUnread: 1,
    });
  } else {
    batch.update(conversationRef, {
      visitorName: name,
      visitorEmail: email,
      updatedAt: serverTimestamp(),
      lastMessage: text,
      lastSender: "visitor",
      ownerUnread: increment(1),
    });
  }

  batch.set(doc(collection(conversationRef, "messages")), { text, sender: "visitor", createdAt: serverTimestamp() });
  await batch.commit();
  notifyOwner("message");
}

// A call needs a conversation so the owner knows who is calling.
export async function ensureConversation({ name, email }) {
  const user = await getVisitor();
  await setDoc(doc(db, "conversations", user.uid), {
    visitorUid: user.uid,
    visitorName: name,
    visitorEmail: email,
    pageUrl: window.location.href.slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastMessage: "",
    lastSender: "",
    ownerUnread: 0,
  });
}

async function getIceServers() {
  try {
    const response = await authorizedFetch("/api/live-ice");
    if (!response.ok) return FALLBACK_ICE;
    const { iceServers } = await response.json();
    return iceServers?.length ? iceServers : FALLBACK_ICE;
  } catch {
    return FALLBACK_ICE;
  }
}

// Places a WebRTC voice call to the owner. Firestore carries the offer, the answer and
// the ICE candidates; audio flows peer to peer (or through TURN when it has to).
// onStatus receives: ringing | active | declined | missed | ended | cancelled | failed
export async function startVisitorCall({ name, onStatus, onRemoteStream }) {
  const user = await getVisitor();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: VOICE_CONSTRAINTS, video: false });

  const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));
  pc.ontrack = (event) => onRemoteStream(event.streams[0]);

  const callRef = doc(collection(db, "calls"));
  const visitorCandidates = collection(callRef, "visitorCandidates");
  let callCreated = false;
  const queuedCandidates = [];
  pc.onicecandidate = ({ candidate }) => {
    if (!candidate) return;
    if (callCreated) addDoc(visitorCandidates, candidate.toJSON()).catch(() => {});
    else queuedCandidates.push(candidate.toJSON());
  };

  let status = "ringing";
  let answerApplied = false;
  const pendingOwnerCandidates = [];
  let finished = false;
  const unsubscribers = [];
  let ringTimer;
  let disconnectTimer;

  const cleanup = () => {
    if (finished) return;
    finished = true;
    clearTimeout(ringTimer);
    clearTimeout(disconnectTimer);
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    stream.getTracks().forEach((track) => track.stop());
    pc.close();
  };

  const finish = async (nextStatus) => {
    if (finished) return;
    const wasStatus = status;
    status = nextStatus;
    onStatus(nextStatus);
    cleanup();
    if (wasStatus === "ringing" || wasStatus === "active") {
      await updateDoc(callRef, { status: nextStatus === "failed" ? "ended" : nextStatus, endedBy: "visitor", endedAt: serverTimestamp() }).catch(() => {});
    }
    // Stops the owner's phone ringing if it is not running the app right now.
    if (wasStatus === "ringing") notifyOwner("call-ended", callRef.id);
  };

  try {
    const offer = await pc.createOffer({ offerToReceiveAudio: true });
    await pc.setLocalDescription(offer);
    await setDoc(callRef, {
      visitorUid: user.uid,
      visitorName: name,
      status: "ringing",
      offer: { type: offer.type, sdp: tuneOpus(offer.sdp) },
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    cleanup();
    throw error;
  }

  callCreated = true;
  queuedCandidates.forEach((candidate) => addDoc(visitorCandidates, candidate).catch(() => {}));
  onStatus("ringing");
  notifyOwner("call", callRef.id);

  ringTimer = setTimeout(() => { if (status === "ringing") finish("missed"); }, RING_TIMEOUT_MS);

  unsubscribers.push(onSnapshot(callRef, async (snap) => {
    const data = snap.data();
    if (!data || finished) return;
    if (data.answer && !answerApplied) {
      answerApplied = true;
      try {
        await pc.setRemoteDescription(data.answer);
        tuneAudioSenders(pc);
        pendingOwnerCandidates.splice(0).forEach((candidate) => pc.addIceCandidate(candidate).catch(() => {}));
      } catch {
        finish("failed");
        return;
      }
    }
    if (data.status === "active" && status === "ringing") {
      status = "active";
      clearTimeout(ringTimer);
      onStatus("active");
    } else if (["declined", "ended", "missed", "cancelled"].includes(data.status) && data.endedBy !== "visitor") {
      status = data.status;
      onStatus(data.status);
      cleanup();
    }
  }));

  unsubscribers.push(onSnapshot(collection(callRef, "ownerCandidates"), (snap) => {
    snap.docChanges().forEach((change) => {
      if (change.type !== "added") return;
      // Candidates can arrive before the answer; the browser rejects them until it is applied.
      if (pc.remoteDescription) pc.addIceCandidate(change.doc.data()).catch(() => {});
      else pendingOwnerCandidates.push(change.doc.data());
    });
  }));

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") finish("failed");
    if (pc.connectionState === "disconnected") {
      clearTimeout(disconnectTimer);
      disconnectTimer = setTimeout(() => { if (pc.connectionState !== "connected") finish("failed"); }, DISCONNECT_GRACE_MS);
    }
    if (pc.connectionState === "connected") clearTimeout(disconnectTimer);
  };

  return {
    hangUp: () => finish(status === "ringing" ? "cancelled" : "ended"),
    setMuted: (muted) => stream.getAudioTracks().forEach((track) => { track.enabled = !muted; }),
  };
}

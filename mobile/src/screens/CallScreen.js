import { doc, onSnapshot } from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { callAudio } from "../audio";
import { answerCall, declineCall } from "../call";
import { db } from "../firebase";
import { dismissNotificationsWhere, requestMicrophonePermission } from "../notifications";
import { formatDuration } from "../theme";
import { Button, Screen } from "../ui";

const ENDED_COPY = {
  declined: "You declined the call.",
  missed: "Missed call. They hung up before you answered.",
  cancelled: "They hung up before you answered.",
  ended: "Call ended.",
  failed: "The connection dropped.",
};

// phase: ringing | connecting | active | ended (with reason)
export default function CallScreen({ theme, callId, onClose, onOpenConversation }) {
  const [call, setCall] = useState(null);
  const [phase, setPhase] = useState("ringing");
  const [reason, setReason] = useState("");
  const [answeredAt, setAnsweredAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [busy, setBusy] = useState(false);
  const control = useRef(null);
  const answering = useRef(false);

  useEffect(() => onSnapshot(doc(db, "calls", callId), (snap) => {
    const data = snap.data();
    setCall(data || null);
    // The caller gave up, or another device took it, before this one answered.
    if (data && data.status !== "ringing" && !answering.current) {
      setPhase((current) => (current === "ringing" ? "ended" : current));
      setReason((current) => current || (data.status === "active" ? "Answered on another device." : ENDED_COPY[data.status] || ENDED_COPY.ended));
    }
  }), [callId]);

  useEffect(() => {
    if (phase !== "ringing") return undefined;
    callAudio.startRinging();
    return () => callAudio.stopRinging();
  }, [phase]);

  useEffect(() => {
    if (phase !== "active") return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase === "ended") dismissNotificationsWhere((data) => data.callId === callId).catch(() => {});
  }, [phase, callId]);

  useEffect(() => () => control.current?.hangUp(), []);

  const answer = async () => {
    setBusy(true);
    answering.current = true;
    callAudio.stopRinging();
    try {
      if (!(await requestMicrophonePermission())) {
        answering.current = false;
        setReason("Allow the microphone to take calls.");
        return;
      }
      setPhase("connecting");
      control.current = await answerCall(callId, {
        onStatus: (status) => {
          if (status === "active") {
            setAnsweredAt((value) => value || Date.now());
            setPhase("active");
          } else if (status === "ended" || status === "failed") {
            control.current = null;
            setReason(ENDED_COPY[status]);
            setPhase("ended");
          }
        },
      });
    } catch (error) {
      control.current = null;
      setReason(error?.message || "Could not answer the call.");
      setPhase("ended");
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    await declineCall(callId).catch(() => {});
    setBusy(false);
    setReason(ENDED_COPY.declined);
    setPhase("ended");
  };

  const toggleMute = () => {
    control.current?.setMuted(!muted);
    setMuted(!muted);
  };

  const toggleSpeaker = () => {
    control.current?.setSpeaker(!speaker);
    setSpeaker(!speaker);
  };

  const name = call?.visitorName || "Website visitor";
  const status = {
    ringing: reason || "Calling from your website",
    connecting: "Connecting",
    active: formatDuration(now - answeredAt),
    ended: reason || ENDED_COPY.ended,
  }[phase];

  return (
    <Screen theme={theme} style={styles.screen}>
      <View style={styles.top}>
        <View style={[styles.avatar, { backgroundColor: theme.accentSoft, borderColor: phase === "ringing" ? theme.accent : "transparent" }]}>
          <Text style={[styles.initial, { color: theme.accent }]}>{name.slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={[styles.name, { color: theme.ink }]} numberOfLines={2}>{name}</Text>
        <Text style={[styles.status, { color: theme.soft }]}>{status}</Text>
      </View>

      {phase === "ringing" ? (
        <View style={styles.row}>
          <Button theme={theme} label="Decline" variant="danger" onPress={decline} disabled={busy} style={styles.big} />
          <Button theme={theme} label="Answer" variant="success" onPress={answer} busy={busy} style={styles.big} />
        </View>
      ) : null}

      {phase === "connecting" || phase === "active" ? (
        <View style={styles.controls}>
          <View style={styles.row}>
            <Button theme={theme} label={muted ? "Unmute" : "Mute"} variant={muted ? "primary" : "secondary"} onPress={toggleMute} style={styles.big} />
            <Button theme={theme} label={speaker ? "Earpiece" : "Speaker"} variant={speaker ? "primary" : "secondary"} onPress={toggleSpeaker} style={styles.big} />
          </View>
          <Button theme={theme} label="Hang up" variant="danger" onPress={() => control.current?.hangUp()} />
        </View>
      ) : null}

      {phase === "ended" ? (
        <View style={styles.controls}>
          {call?.visitorUid ? <Button theme={theme} label="Open chat" onPress={() => onOpenConversation(call.visitorUid)} /> : null}
          <Button theme={theme} label="Close" variant="secondary" onPress={onClose} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { justifyContent: "space-between", paddingHorizontal: 24, paddingVertical: 32 },
  top: { alignItems: "center", gap: 10, marginTop: 64 },
  avatar: { width: 112, height: 112, borderRadius: 56, borderWidth: 3, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  initial: { fontSize: 44, fontWeight: "700" },
  name: { fontSize: 28, fontWeight: "700", textAlign: "center" },
  status: { fontSize: 16, textAlign: "center", fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", gap: 14 },
  big: { flex: 1, minHeight: 60 },
  controls: { gap: 14, marginBottom: 24 },
});

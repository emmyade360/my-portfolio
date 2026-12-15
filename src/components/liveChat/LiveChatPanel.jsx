import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Send, X } from "lucide-react";
import { profile } from "../../data/profile";
import { HISTORY_KEY, MAX_MESSAGE_LENGTH, SEEN_KEY } from "./liveChatConfig";
import {
  currentVisitor,
  ensureConversation,
  getVisitor,
  sendVisitorMessage,
  startVisitorCall,
  watchConversation,
  watchMessages,
  watchOwnerPresence,
} from "./liveChatClient";

const AVATAR = "/images/adejoh-emmanuel-professional.webp";
const DETAILS_KEY = "live-chat-details";

const CALL_COPY = {
  connecting: "Connecting",
  ringing: `Ringing ${profile.firstName}'s phone`,
  active: "On call",
  declined: "I can't take the call right now. Send a message and I'll reply here.",
  missed: "No answer this time. Leave a message and it goes straight to my phone.",
  cancelled: "Call cancelled.",
  ended: "Call ended.",
  failed: "The call dropped. Check your connection and try again.",
};
const LIVE_STATES = new Set(["connecting", "ringing", "active"]);

const readStorage = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const writeStorage = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* optional */ }
};

const formatTime = (date) => date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const formatDuration = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

const micErrorMessage = (error) => {
  if (error?.name === "NotAllowedError") return "Microphone access is blocked. Allow it for this site in your browser, then call again.";
  if (error?.name === "NotFoundError") return "No microphone was found on this device.";
  return "The call could not start. Try again, or send a message instead.";
};

export default function LiveChatPanel({ open, onClose, onUnreadChange, onCallChange }) {
  const [uid, setUid] = useState(() => currentVisitor()?.uid || null);
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [ownerOnline, setOwnerOnline] = useState(false);
  const [details, setDetails] = useState(() => readStorage(DETAILS_KEY, { name: "", email: "" }));
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [seenAt, setSeenAt] = useState(() => readStorage(SEEN_KEY, 0));
  const [call, setCall] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  const callControl = useRef(null);
  const remoteAudio = useRef(null);
  const threadEnd = useRef(null);
  const nameInput = useRef(null);
  const draftInput = useRef(null);

  useEffect(() => watchOwnerPresence(setOwnerOnline), []);

  useEffect(() => {
    let active = true;
    if (readStorage(HISTORY_KEY, 0) === 1) getVisitor().then((user) => { if (active) setUid(user.uid); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    const stopConversation = watchConversation(uid, setConversation);
    const stopMessages = watchMessages(uid, setMessages);
    return () => { stopConversation(); stopMessages(); };
  }, [uid]);

  useEffect(() => {
    if (conversation?.visitorName && !details.name) {
      setDetails({ name: conversation.visitorName, email: conversation.visitorEmail || "" });
    }
  }, [conversation, details.name]);

  const latestOwnerMessage = useMemo(
    () => messages.reduce((latest, message) => (message.sender === "owner" ? Math.max(latest, message.createdAt.getTime()) : latest), 0),
    [messages],
  );

  useEffect(() => {
    if (open && latestOwnerMessage > seenAt) {
      setSeenAt(latestOwnerMessage);
      writeStorage(SEEN_KEY, latestOwnerMessage);
    }
  }, [open, latestOwnerMessage, seenAt]);

  useEffect(() => {
    onUnreadChange(open ? 0 : messages.filter((message) => message.sender === "owner" && message.createdAt.getTime() > seenAt).length);
  }, [open, messages, seenAt, onUnreadChange]);

  useEffect(() => {
    if (open) threadEnd.current?.scrollIntoView({ block: "end" });
  }, [open, messages.length]);

  useEffect(() => {
    if (open && !call) (details.name ? draftInput : nameInput).current?.focus({ preventScroll: true });
    // Focus only when the panel opens, not on every keystroke in the name field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const callLive = Boolean(call && LIVE_STATES.has(call.status));
  useEffect(() => { onCallChange(callLive); }, [callLive, onCallChange]);

  useEffect(() => {
    if (call?.status !== "active") return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [call?.status]);

  useEffect(() => () => callControl.current?.hangUp(), []);

  const hasConversation = Boolean(conversation);
  const name = details.name.trim();
  const email = details.email.trim();

  const updateDetails = (field) => (event) => {
    const next = { ...details, [field]: event.target.value };
    setDetails(next);
    writeStorage(DETAILS_KEY, next);
  };

  const requireName = () => {
    if (name) return true;
    setError("Add your name first so I know who I'm talking to.");
    nameInput.current?.focus();
    return false;
  };

  const handleSend = async (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending || !requireName()) return;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("That email doesn't look right. Fix it or leave it blank.");
      return;
    }

    setSending(true);
    setError("");
    try {
      await sendVisitorMessage({ text: text.slice(0, MAX_MESSAGE_LENGTH), name: name.slice(0, 80), email: email.slice(0, 160), conversationExists: hasConversation });
      writeStorage(HISTORY_KEY, 1);
      setUid(currentVisitor()?.uid || null);
      setDraft("");
    } catch {
      setError("Your message didn't send. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  const handleComposerKey = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form.requestSubmit();
    }
  };

  const handleCall = async () => {
    if (callLive || !requireName()) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      setError("This browser can't place calls. Send a message instead.");
      return;
    }

    setError("");
    setCall({ status: "connecting", startedAt: 0, muted: false });
    try {
      if (!hasConversation) {
        await ensureConversation({ name: name.slice(0, 80), email: email.slice(0, 160) });
        writeStorage(HISTORY_KEY, 1);
        setUid(currentVisitor()?.uid || null);
      }
      callControl.current = await startVisitorCall({
        name: name.slice(0, 80),
        onRemoteStream: (stream) => {
          if (remoteAudio.current) {
            remoteAudio.current.srcObject = stream;
            remoteAudio.current.play().catch(() => {});
          }
        },
        onStatus: (status) => {
          setCall((current) => ({ ...(current || {}), status, startedAt: status === "active" ? Date.now() : current?.startedAt || 0 }));
          if (!LIVE_STATES.has(status)) callControl.current = null;
        },
      });
    } catch (callError) {
      callControl.current = null;
      setCall(null);
      setError(micErrorMessage(callError));
    }
  };

  const toggleMute = () => {
    if (!call || !callControl.current) return;
    callControl.current.setMuted(!call.muted);
    setCall({ ...call, muted: !call.muted });
  };

  const hangUp = () => callControl.current?.hangUp();

  return (
    <section className={`live-chat-panel${open ? " is-open" : ""}`} role="dialog" aria-label={`Chat with ${profile.name}`} aria-hidden={!open} inert={!open}>
      <audio ref={remoteAudio} autoPlay playsInline />

      <header className="live-chat-header">
        <img src={AVATAR} alt="" className="live-chat-avatar" width="40" height="40" />
        <div className="live-chat-identity">
          <strong>{profile.name}</strong>
          <span><i className={`live-chat-presence${ownerOnline ? " is-online" : ""}`} aria-hidden="true" />{ownerOnline ? "Online now" : "Away, but notified on my phone"}</span>
        </div>
        <button type="button" className="live-chat-icon-button" onClick={handleCall} disabled={callLive} aria-label="Start a voice call" title="Voice call">
          <Phone className="h-4 w-4" />
        </button>
        <button type="button" className="live-chat-icon-button" onClick={onClose} aria-label="Close chat" title="Close">
          <X className="h-4 w-4" />
        </button>
      </header>

      {call ? (
        <div className="live-chat-call" aria-live="polite">
          <img src={AVATAR} alt="" className={`live-chat-call-avatar${call.status === "ringing" ? " is-ringing" : ""}`} width="96" height="96" />
          <p className="live-chat-call-name">{profile.name}</p>
          <p className="live-chat-call-status">
            {call.status === "active" ? formatDuration(now - call.startedAt) : CALL_COPY[call.status]}
          </p>
          {callLive ? (
            <div className="live-chat-call-controls">
              <button type="button" className={`live-chat-round${call.muted ? " is-active" : ""}`} onClick={toggleMute} disabled={call.status !== "active"} aria-pressed={call.muted} aria-label={call.muted ? "Unmute" : "Mute"}>
                {call.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>
              <button type="button" className="live-chat-round is-danger" onClick={hangUp} disabled={call.status === "connecting"} aria-label="Hang up">
                <PhoneOff className="h-5 w-5" />
              </button>
            </div>
          ) : (
            <button type="button" className="button button-secondary button-small" onClick={() => setCall(null)}>Back to chat</button>
          )}
        </div>
      ) : (
        <div className="live-chat-thread">
          <div className="live-chat-bubble is-owner">
            Hi, I'm {profile.firstName}. Messages here reach my phone straight away, and I reply right in this window. You can also call me with the phone button above.
          </div>
          {messages.map((message) => (
            <div key={message.id} className={`live-chat-bubble ${message.sender === "owner" ? "is-owner" : "is-visitor"}`}>
              {message.text}
              <time dateTime={message.createdAt.toISOString()}>{formatTime(message.createdAt)}</time>
            </div>
          ))}
          <div ref={threadEnd} />
        </div>
      )}

      {!call ? (
        <form className="live-chat-composer" onSubmit={handleSend}>
          {!hasConversation ? (
            <div className="live-chat-details">
              <input ref={nameInput} value={details.name} onChange={updateDetails("name")} placeholder="Your name" aria-label="Your name" maxLength={80} autoComplete="name" required />
              <input value={details.email} onChange={updateDetails("email")} placeholder="Email (optional)" aria-label="Email, optional" maxLength={160} type="email" autoComplete="email" />
            </div>
          ) : null}
          {error ? <p className="live-chat-error" role="alert">{error}</p> : null}
          <div className="live-chat-input-row">
            <textarea
              ref={draftInput}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleComposerKey}
              placeholder="Write a message"
              aria-label="Message"
              rows={1}
              maxLength={MAX_MESSAGE_LENGTH}
            />
            <button type="submit" className="live-chat-send" disabled={sending || !draft.trim()} aria-label="Send message">
              <Send className="h-4 w-4" />
            </button>
          </div>
          {!hasConversation ? <p className="live-chat-fineprint">Leave an email if you might close this tab, so I can still get back to you.</p> : null}
        </form>
      ) : null}
    </section>
  );
}

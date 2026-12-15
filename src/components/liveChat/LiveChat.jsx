import { lazy, Suspense, useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { HISTORY_KEY, isLiveChatConfigured } from "./liveChatConfig";
import "./liveChat.css";

const loadPanel = () => import("./LiveChatPanel");
const LiveChatPanel = lazy(loadPanel);

const hasHistory = () => {
  try { return localStorage.getItem(HISTORY_KEY) === "1"; } catch { return false; }
};

// Floating chat and call button. Firebase and the panel load on first use, or straight
// away for a returning visitor so replies that arrived while they were away show as unread.
export default function LiveChat() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(hasHistory);
  const [unread, setUnread] = useState(0);
  const [inCall, setInCall] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === "Escape" && !inCall) setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, inCall]);

  if (!isLiveChatConfigured) return null;

  const toggle = () => {
    setMounted(true);
    setOpen((value) => !value);
  };

  return (
    <div className="live-chat">
      {mounted ? (
        <Suspense fallback={open ? <div className="live-chat-panel live-chat-loading" role="status">Opening chat</div> : null}>
          <LiveChatPanel open={open} onClose={() => setOpen(false)} onUnreadChange={setUnread} onCallChange={setInCall} />
        </Suspense>
      ) : null}

      <button
        type="button"
        className={`live-chat-launcher${inCall && !open ? " is-in-call" : ""}`}
        onClick={toggle}
        onPointerEnter={loadPanel}
        onFocus={loadPanel}
        aria-expanded={open}
        aria-label={open ? "Close chat" : unread ? `Open chat, ${unread} unread` : "Chat or call me"}
      >
        {open ? <X className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
        {!open ? <span className="live-chat-launcher-label">{inCall ? "On a call" : "Chat or call"}</span> : null}
        {!open && unread > 0 ? <span className="live-chat-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span> : null}
      </button>
    </div>
  );
}

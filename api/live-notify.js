import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { json } from "./_lib/adminAuth.js";
import { adminDb, adminMessaging, isFirebaseConfigured } from "./_lib/firebaseAdmin.js";
import { verifyCaller } from "./_lib/firebaseToken.js";

// A visitor calls this right after writing a chat message or starting a call.
// It pushes a notification to every registered owner device. The visitor never
// chooses the notification text: it is read back from Firestore.

const MESSAGE_COOLDOWN_MS = 30 * 1000;
const CALL_MAX_AGE_MS = 60 * 1000;
const STALE_TOKEN_ERRORS = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// Claims the right to notify inside a transaction so two concurrent requests cannot both send.
const claimMessageNotification = (db, uid) => db.runTransaction(async (tx) => {
  const ref = db.doc(`conversations/${uid}`);
  const snap = await tx.get(ref);
  if (!snap.exists) return null;
  const data = snap.data();
  const last = data.lastNotifiedAt?.toMillis?.() || 0;
  if (Date.now() - last < MESSAGE_COOLDOWN_MS) return null;
  tx.update(ref, { lastNotifiedAt: FieldValue.serverTimestamp() });
  return data;
});

const claimCallNotification = (db, uid, callId) => db.runTransaction(async (tx) => {
  const ref = db.doc(`calls/${callId}`);
  const snap = await tx.get(ref);
  if (!snap.exists) return null;
  const data = snap.data();
  const age = Date.now() - (data.createdAt?.toMillis?.() || 0);
  if (data.visitorUid !== uid || data.status !== "ringing" || data.notifiedAt || age > CALL_MAX_AGE_MS) return null;
  tx.update(ref, { notifiedAt: Timestamp.now() });
  return data;
});

const buildMessage = (kind, details) => {
  if (kind === "call") {
    return {
      notification: { title: "Incoming call", body: `${details.visitorName} is calling from your website` },
      data: { type: "call", callId: details.callId, conversationId: details.visitorUid },
      android: {
        priority: "high",
        ttl: CALL_MAX_AGE_MS,
        notification: { channelId: "calls", tag: `call-${details.callId}`, visibility: "public", sound: "ring" },
      },
    };
  }
  return {
    notification: { title: details.visitorName, body: truncate(details.lastMessage || "New message", 180) },
    data: { type: "message", conversationId: details.visitorUid },
    android: {
      priority: "high",
      notification: { channelId: "messages", tag: `chat-${details.visitorUid}`, visibility: "private" },
    },
  };
};

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return json(response, 405, { error: "Method not allowed" });
  }
  if (!isFirebaseConfigured()) return json(response, 503, { error: "Live chat is not configured" });

  const caller = await verifyCaller(request);
  if (!caller) return json(response, 401, { error: "Sign in first" });

  const kind = request.body?.kind;
  const callId = String(request.body?.callId || "");
  if (kind !== "message" && kind !== "call") return json(response, 400, { error: "Unknown notification kind" });
  if (kind === "call" && !/^[A-Za-z0-9]{10,40}$/.test(callId)) return json(response, 400, { error: "Invalid call id" });

  try {
    const db = adminDb();
    const details = kind === "call"
      ? await claimCallNotification(db, caller.uid, callId)
      : await claimMessageNotification(db, caller.uid);
    if (!details) return json(response, 200, { sent: 0, skipped: true });

    const devices = (await db.collection("ownerDevices").get()).docs.filter((doc) => doc.data().token);
    if (!devices.length) return json(response, 200, { sent: 0 });

    const payload = buildMessage(kind, { ...details, callId, visitorUid: caller.uid });
    const tokens = devices.map((doc) => doc.data().token);
    const result = await adminMessaging().sendEachForMulticast({ tokens, ...payload });

    const stale = result.responses
      .map((item, index) => (!item.success && STALE_TOKEN_ERRORS.has(item.error?.code) ? devices[index] : null))
      .filter(Boolean);
    await Promise.all(stale.map((doc) => doc.ref.delete()));

    return json(response, 200, { sent: result.successCount });
  } catch (error) {
    console.error("live-notify failed", error);
    return json(response, 500, { error: "Could not send the notification" });
  }
}

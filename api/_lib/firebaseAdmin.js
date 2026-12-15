import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

// Firestore and messaging for the live-chat functions. Callers are verified in
// firebaseToken.js: firebase-admin/auth is not loaded here on purpose.
//
// FIREBASE_SERVICE_ACCOUNT holds the service-account JSON, either raw or base64-encoded,
// so it can be pasted into Vercel as a single environment variable.
const readServiceAccount = () => {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!raw) return null;
  const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return JSON.parse(text);
};

export const isFirebaseConfigured = () => Boolean((process.env.FIREBASE_SERVICE_ACCOUNT || "").trim());

export const firebaseApp = () => {
  const existing = getApps()[0];
  if (existing) return existing;
  const serviceAccount = readServiceAccount();
  if (!serviceAccount) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");
  return initializeApp({ credential: cert(serviceAccount) });
};

export const adminDb = () => getFirestore(firebaseApp());
export const adminMessaging = () => getMessaging(firebaseApp());

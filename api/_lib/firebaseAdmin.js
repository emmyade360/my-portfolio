import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

// FIREBASE_SERVICE_ACCOUNT holds the service-account JSON, either raw or base64-encoded,
// so it can be pasted into Vercel as a single environment variable.
const readServiceAccount = () => {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!raw) return null;
  const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return JSON.parse(text);
};

export const isFirebaseConfigured = () => Boolean((process.env.FIREBASE_SERVICE_ACCOUNT || "").trim());

const app = () => {
  const existing = getApps()[0];
  if (existing) return existing;
  const serviceAccount = readServiceAccount();
  if (!serviceAccount) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");
  return initializeApp({ credential: cert(serviceAccount) });
};

export const adminAuth = () => getAuth(app());
export const adminDb = () => getFirestore(app());
export const adminMessaging = () => getMessaging(app());

// Resolves the Firebase user behind `Authorization: Bearer <idToken>`, or null.
export const verifyCaller = async (request) => {
  const authorization = request.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return null;
  try {
    return await adminAuth().verifyIdToken(token);
  } catch {
    return null;
  }
};

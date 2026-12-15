// Firebase web config. These values are public by design (they ship in every
// Firebase web app); Firestore security rules are what protect the data.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// The chat button only renders once Firebase is configured, so an unconfigured
// deployment shows nothing instead of a button that fails.
export const isLiveChatConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

export const HISTORY_KEY = "live-chat-started";
export const SEEN_KEY = "live-chat-seen-at";
export const RING_TIMEOUT_MS = 45 * 1000;
export const MAX_MESSAGE_LENGTH = 2000;

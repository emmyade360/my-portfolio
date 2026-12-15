import AsyncStorage from "@react-native-async-storage/async-storage";
import { initializeApp } from "firebase/app";
import { getReactNativePersistence, initializeAuth } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";

// Same public web config the portfolio uses. Set in mobile/.env (see .env.example).
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || "").replace(/\/+$/, "");

const app = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;

// Persisted so you stay signed in between launches.
export const auth = app ? initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) }) : null;
export const db = app ? initializeFirestore(app, { experimentalAutoDetectLongPolling: true }) : null;

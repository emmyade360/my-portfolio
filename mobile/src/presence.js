import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { AppState } from "react-native";
import { db } from "./firebase";

// Shows "Online now" on the website while this app is open in the foreground.
export function startPresence() {
  let heartbeat;
  const write = (online) => setDoc(doc(db, "presence", "owner"), { online, lastSeen: serverTimestamp() }).catch(() => {});

  const onChange = (state) => {
    clearInterval(heartbeat);
    if (state === "active") {
      write(true);
      heartbeat = setInterval(() => write(true), 60 * 1000);
    } else {
      write(false);
    }
  };

  onChange(AppState.currentState);
  const subscription = AppState.addEventListener("change", onChange);
  return () => {
    subscription.remove();
    clearInterval(heartbeat);
    write(false);
  };
}

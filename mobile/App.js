import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { incomingCall } from "./modules/incoming-call";
import { auth, db, isFirebaseConfigured } from "./src/firebase";
import {
  createChannels,
  getPermissionState,
  notificationData,
  registerDevice,
  requestMicrophonePermission,
  requestNotificationPermission,
  unregisterDevice,
} from "./src/notifications";
import { startPresence } from "./src/presence";
import CallScreen from "./src/screens/CallScreen";
import ConversationScreen from "./src/screens/ConversationScreen";
import InboxScreen from "./src/screens/InboxScreen";
import SetupScreen from "./src/screens/SetupScreen";
import SignInScreen from "./src/screens/SignInScreen";
import { useTheme } from "./src/theme";
import { Button, Centered } from "./src/ui";

const SETUP_DONE_KEY = "setup-done";
const RING_WINDOW_MS = 60 * 1000;

export default function App() {
  const theme = useTheme();
  return (
    <SafeAreaProvider>
      <StatusBar style={theme.dark ? "light" : "dark"} />
      {isFirebaseConfigured
        ? <AuthGate theme={theme} />
        : <Centered theme={theme} title="Not configured" body="Copy mobile/.env.example to mobile/.env, fill in the Firebase values, then rebuild the app." />}
    </SafeAreaProvider>
  );
}

function AuthGate({ theme }) {
  const [user, setUser] = useState(undefined);
  const [isOwner, setIsOwner] = useState(false);

  useEffect(() => onAuthStateChanged(auth, async (nextUser) => {
    if (nextUser) {
      const token = await nextUser.getIdTokenResult(true).catch(() => null);
      setIsOwner(token?.claims?.owner === true);
    }
    setUser(nextUser);
  }), []);

  if (user === undefined) return <Centered theme={theme}><ActivityIndicator color={theme.accent} /></Centered>;
  if (!user) return <SignInScreen theme={theme} />;
  if (!isOwner) {
    return (
      <Centered theme={theme} title="Not the owner account" body={`${user.email} signed in, but it isn't marked as the site owner. Run scripts/live-chat-owner.mjs with this email, then sign in again.`}>
        <Button theme={theme} label="Sign out" variant="secondary" onPress={() => signOut(auth)} />
      </Centered>
    );
  }
  return <OwnerApp theme={theme} />;
}

function OwnerApp({ theme }) {
  const [permissions, setPermissions] = useState(null);
  const [setupDone, setSetupDone] = useState(null);
  const [route, setRoute] = useState({ name: "inbox" });
  const routeRef = useRef(route);
  routeRef.current = route;
  const handledResponse = useRef(null);
  const lastNotificationResponse = Notifications.useLastNotificationResponse();

  const refreshPermissions = useCallback(() => getPermissionState().then(setPermissions).catch(() => {}), []);

  useEffect(() => {
    refreshPermissions();
    AsyncStorage.getItem(SETUP_DONE_KEY).then((value) => setSetupDone(value === "1"));
    // Permissions can change in system settings while the app is in the background.
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") refreshPermissions(); });
    return () => subscription.remove();
  }, [refreshPermissions]);

  useEffect(() => {
    createChannels().catch(() => {});
    return startPresence();
  }, []);

  useEffect(() => {
    if (!permissions?.notifications) return undefined;
    let stop;
    registerDevice().then((unsubscribe) => { stop = unsubscribe; }).catch(() => {});
    return () => stop?.();
  }, [permissions?.notifications]);

  const openCall = useCallback((callId) => {
    if (routeRef.current.name !== "call") setRoute({ name: "call", callId });
  }, []);

  // The native ringing screen hands over a tap, Answer or Decline here.
  useEffect(() => {
    const take = () => {
      const action = incomingCall.takePendingAction();
      if (!action?.callId) return;
      const current = routeRef.current;
      if (current.name === "call" && current.callId !== action.callId && action.action !== "decline") return;
      setRoute({ name: "call", callId: action.callId, caller: action.caller, intent: { action: action.action, id: Date.now() } });
    };
    take();
    const subscription = incomingCall.addActionListener(take);
    return () => subscription.remove();
  }, []);

  // Only the call screen may show over the lock screen; everything else needs an unlock.
  useEffect(() => {
    if (route.name !== "call") incomingCall.setShowOverLockScreen(false);
  }, [route.name]);

  // Rings for calls that arrive while the app is open, even if the push is slow.
  useEffect(() => {
    const ringing = query(collection(db, "calls"), where("status", "==", "ringing"));
    return onSnapshot(ringing, (snap) => {
      const fresh = snap.docs
        .map((item) => ({ id: item.id, createdAt: item.data({ serverTimestamps: "estimate" }).createdAt?.toMillis?.() || 0 }))
        .filter((item) => Date.now() - item.createdAt < RING_WINDOW_MS)
        .sort((a, b) => b.createdAt - a.createdAt);
      if (fresh[0]) openCall(fresh[0].id);
    }, () => {});
  }, [openCall]);

  // Tapping a notification opens the matching call or conversation.
  useEffect(() => {
    if (!lastNotificationResponse) return;
    const id = lastNotificationResponse.notification.request.identifier;
    if (handledResponse.current === id) return;
    handledResponse.current = id;
    const data = notificationData(lastNotificationResponse.notification);
    if (data.type === "call" && data.callId) openCall(data.callId);
    else if (data.conversationId && routeRef.current.name !== "call") setRoute({ name: "conversation", id: data.conversationId });
  }, [lastNotificationResponse, openCall]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (routeRef.current.name === "conversation") {
        setRoute({ name: "inbox" });
        return true;
      }
      // Stay on the call screen; use its buttons to leave.
      return routeRef.current.name === "call";
    });
    return () => subscription.remove();
  }, []);

  const finishSetup = async () => {
    await AsyncStorage.setItem(SETUP_DONE_KEY, "1");
    setSetupDone(true);
  };

  const handleSignOut = async () => {
    await unregisterDevice();
    await AsyncStorage.removeItem(SETUP_DONE_KEY);
    await signOut(auth);
  };

  if (!permissions || setupDone === null) return <Centered theme={theme}><ActivityIndicator color={theme.accent} /></Centered>;

  if (!setupDone) {
    return (
      <SetupScreen
        theme={theme}
        permissions={permissions}
        onAllowNotifications={() => requestNotificationPermission().then(refreshPermissions)}
        onAllowMicrophone={() => requestMicrophonePermission().then(refreshPermissions)}
        onAllowFullScreen={() => incomingCall.openFullScreenIntentSettings()}
        onDone={finishSetup}
      />
    );
  }

  if (route.name === "call") {
    return (
      <CallScreen
        key={route.callId}
        theme={theme}
        callId={route.callId}
        caller={route.caller}
        intent={route.intent}
        onClose={() => setRoute({ name: "inbox" })}
        onOpenConversation={(id) => setRoute({ name: "conversation", id })}
      />
    );
  }

  if (route.name === "conversation") {
    return <ConversationScreen theme={theme} conversationId={route.id} onBack={() => setRoute({ name: "inbox" })} />;
  }

  return (
    <InboxScreen
      theme={theme}
      notificationsOff={!permissions.notifications}
      fullScreenOff={!permissions.fullScreen}
      onAllowFullScreen={() => incomingCall.openFullScreenIntentSettings()}
      onOpen={(id) => setRoute({ name: "conversation", id })}
      onSignOut={handleSignOut}
    />
  );
}

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { PermissionsAndroid, Platform } from "react-native";
import { incomingCall } from "../modules/incoming-call";
import { db } from "./firebase";

let openConversationId = null;

// Lets the open chat screen silence banners for its own conversation.
export function setOpenConversation(id) {
  openConversationId = id;
}

export function notificationData(notification) {
  const content = notification?.request?.content?.data || {};
  const remote = notification?.request?.trigger?.remoteMessage?.data || {};
  return { ...remote, ...content };
}

// While the app is open, calls ring on the in-app call screen instead of a banner.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notificationData(notification);
    const show = data.type !== "call" && !(data.type === "message" && data.conversationId === openConversationId);
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

// The "messages" id must match api/live-notify.js. Calls ring on their own native
// channel (modules/incoming-call), which replaced the old "calls" banner channel.
export async function createChannels() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("messages", {
    name: "Messages",
    description: "New chat messages from your website",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
  await Notifications.deleteNotificationChannelAsync("calls").catch(() => {});
}

export async function getPermissionState() {
  const notifications = await Notifications.getPermissionsAsync();
  const microphone = Platform.OS === "android"
    ? await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)
    : true;
  return { notifications: notifications.granted, microphone, fullScreen: incomingCall.canUseFullScreenIntent() };
}

export async function requestNotificationPermission() {
  const result = await Notifications.requestPermissionsAsync();
  return result.granted;
}

export async function requestMicrophonePermission() {
  if (Platform.OS !== "android") return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: "Microphone for calls",
    message: "Visitors can call you from your website. The microphone is only used while you are on a call.",
    buttonPositive: "Allow",
    buttonNegative: "Not now",
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

async function getDeviceId() {
  let id = await AsyncStorage.getItem("device-id");
  if (!id) {
    id = `${Platform.OS}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem("device-id", id);
  }
  return id;
}

async function saveToken(token) {
  const id = await getDeviceId();
  await setDoc(doc(db, "ownerDevices", id), {
    token,
    platform: Platform.OS,
    model: Device.modelName || "",
    updatedAt: serverTimestamp(),
  });
}

// Stores this phone's FCM token so the site's notify function can reach it.
export async function registerDevice() {
  const { data: token } = await Notifications.getDevicePushTokenAsync();
  await saveToken(token);
  const subscription = Notifications.addPushTokenListener(({ data }) => { saveToken(data).catch(() => {}); });
  return () => subscription.remove();
}

export async function unregisterDevice() {
  const id = await getDeviceId();
  await deleteDoc(doc(db, "ownerDevices", id)).catch(() => {});
}

export async function dismissNotificationsWhere(match) {
  const presented = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(presented
    .filter((notification) => match(notificationData(notification)))
    .map((notification) => Notifications.dismissNotificationAsync(notification.request.identifier)));
}

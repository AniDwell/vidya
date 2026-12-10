import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "../config/firebase";

export async function registerForPushNotificationsAsync(firebaseUid) {
  if (!firebaseUid) return null;
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Redo Messages & Alerts",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#0084FF",
        sound: "default",
      });
    }

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") return null;

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ||
      Constants?.easConfig?.projectId;

    const tokenRes = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const token = tokenRes?.data;
    if (token) {
      await updateDoc(doc(db, "users", firebaseUid), {
        expoPushToken: token,
      }).catch(() => {});
    }
    return token;
  } catch (err) {
    console.log("Push token error:", err?.message);
    return null;
  }
}

export async function sendRemotePushNotification({
  tokens = [],
  title,
  body,
  data = {},
}) {
  const validTokens = [...new Set(tokens)].filter(
    (t) => typeof t === "string" && t.startsWith("ExponentPushToken")
  );
  if (validTokens.length === 0) return;

  const payloads = validTokens.map((to) => ({
    to,
    sound: "default",
    priority: "high",
    channelId: "default",
    title,
    body,
    data,
  }));

  try {
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payloads),
    });
  } catch (err) {
    console.log("Push send failed:", err?.message);
  }
}

import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAuth, getReactNativePersistence, getAuth } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";

const firebaseConfig = {
  apiKey: "AIzaSyAYmtczK44xOzD3yEjPhKrLG_N4XrY_1Us",
  authDomain: "yashraj-3615.firebaseapp.com",
  projectId: "yashraj-3615",
  storageBucket: "yashraj-3615.firebasestorage.app",
  messagingSenderId: "495334372229",
  appId: "1:495334372229:web:4d64a9c58758ae04bc0aec",
  measurementId: "G-0LMKDVCP2N"
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

let auth;
try {
  auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
} catch (e) {
  auth = getAuth(app);
}

const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
});

export { auth, db };

const FREEIMAGE_KEY = "6d207e02198a847aa98d0a2a901485a5";

// Supports both local file URI and base64 JPEG (from PDF scraper)
export const uploadImageToHost = async (source, isBase64 = false) => {
  const formData = new FormData();
  formData.append("key", FREEIMAGE_KEY);
  formData.append("action", "upload");
  formData.append("format", "json");

  if (isBase64) {
    const cleanBase64 = source.replace(/^data:image\/\w+;base64,/, "");
    formData.append("source", cleanBase64);
  } else {
    formData.append("source", {
      uri: source,
      type: "image/jpeg",
      name: `educhat_${Date.now()}.jpg`,
    });
  }

  const response = await fetch("https://freeimage.host/api/1/upload", {
    method: "POST",
    body: formData,
  });

  const data = await response.json();
  if (data && data.status_code === 200 && data.image?.url) {
    return data.image.url;
  }
  throw new Error(data?.error?.message || "Image upload failed");
};

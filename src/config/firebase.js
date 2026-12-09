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

// Fixed Image Hosting API Upload Function (No manual Content-Type header)
export const uploadImageToHost = async (imageUri) => {
  const formData = new FormData();
  formData.append("key", "6d207e02198a847aa98d0a2a901485a5");
  formData.append("action", "upload");
  formData.append("source", {
    uri: imageUri,
    type: "image/jpeg",
    name: `upload_${Date.now()}.jpg`,
  });
  formData.append("format", "json");

  const response = await fetch("https://freeimage.host/api/1/upload", {
    method: "POST",
    body: formData,
  });

  const data = await response.json();
  if (data && data.status_code === 200 && data.image?.url) {
    return data.image.url;
  } else {
    throw new Error(data?.error?.message || "Image upload failed");
  }
};

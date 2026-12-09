import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAYmtczK44xOzD3yEjPhKrLG_N4XrY_1Us",
  authDomain: "yashraj-3615.firebaseapp.com",
  projectId: "yashraj-3615",
  storageBucket: "yashraj-3615.firebasestorage.app",
  messagingSenderId: "495334372229",
  appId: "1:495334372229:web:4d64a9c58758ae04bc0aec",
  measurementId: "G-0LMKDVCP2N"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Image Hosting API Upload Function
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
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });

  const data = await response.json();
  if (data.status_code === 200) {
    return data.image.url;
  } else {
    throw new Error("Image upload failed");
  }
};

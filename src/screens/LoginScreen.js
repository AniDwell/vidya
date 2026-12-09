import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  ActivityIndicator,
  Switch,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithCredential,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db, uploadImageToHost } from "../config/firebase";

WebBrowser.maybeCompleteAuthSession();

const CREDENTIALS_STORAGE_KEY = "@educhat_saved_credentials_v1";

// Google 401 fix: Google Cloud Console -> Credentials se apni asli IDs yahan paste karein
const GOOGLE_AUTH_CONFIG = {
  androidClientId: "YOUR_ANDROID_CLIENT_ID.apps.googleusercontent.com",
  webClientId: "YOUR_WEB_CLIENT_ID.apps.googleusercontent.com",
};

export default function LoginScreen({ onLoginSuccess }) {
  const [step, setStep] = useState("AUTH"); // "AUTH" | "PROFILE_SETUP"
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberCredentials, setRememberCredentials] = useState(true);

  // Profile Setup States
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [photoUri, setPhotoUri] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest(
    GOOGLE_AUTH_CONFIG
  );

  // Saved credentials load karein
  useEffect(() => {
    const loadSavedCredentials = async () => {
      try {
        const raw = await AsyncStorage.getItem(CREDENTIALS_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved.email) setEmail(saved.email);
          if (saved.password) setPassword(saved.password);
          if (typeof saved.remember === "boolean") {
            setRememberCredentials(saved.remember);
          }
        }
      } catch (e) {
        // Ignore storage read error
      }
    };
    loadSavedCredentials();
  }, []);

  // Google Auth response handle karein
  useEffect(() => {
    if (response?.type === "success") {
      const { id_token } = response.params;
      if (id_token) {
        handleFirebaseGoogleSignIn(id_token);
      }
    } else if (response?.type === "error") {
      setErrorMsg("Google sign-in fail ho gaya. Client ID check karein.");
    }
  }, [response]);

  const persistCredentialsIfNeeded = async (userEmail, userPassword) => {
    try {
      if (rememberCredentials) {
        await AsyncStorage.setItem(
          CREDENTIALS_STORAGE_KEY,
          JSON.stringify({
            email: userEmail,
            password: userPassword,
            remember: true,
          })
        );
      } else {
        await AsyncStorage.removeItem(CREDENTIALS_STORAGE_KEY);
      }
    } catch (e) {
      // Ignore storage write error
    }
  };

  const generateUniqueUID = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "EDU-";
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  };

  const routeAfterFirebaseAuth = async (firebaseUser) => {
    const userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
    if (userDoc.exists()) {
      onLoginSuccess(userDoc.data());
    } else {
      if (firebaseUser.displayName && !username) {
        setUsername(firebaseUser.displayName);
      }
      if (firebaseUser.photoURL && !photoUri) {
        setPhotoUri(firebaseUser.photoURL);
      }
      setStep("PROFILE_SETUP");
    }
  };

  const handleGooglePress = () => {
    setErrorMsg("");
    if (
      GOOGLE_AUTH_CONFIG.androidClientId.includes("YOUR_ANDROID_CLIENT_ID") ||
      GOOGLE_AUTH_CONFIG.webClientId.includes("YOUR_WEB_CLIENT_ID")
    ) {
      return setErrorMsg(
        "Google Login ke liye GOOGLE_AUTH_CONFIG mein apni asli Client IDs daalein."
      );
    }
    promptAsync();
  };

  const handleFirebaseGoogleSignIn = async (idToken) => {
    setErrorMsg("");
    setLoading(true);
    try {
      const credential = GoogleAuthProvider.credential(idToken);
      const userCred = await signInWithCredential(auth, credential);
      await routeAfterFirebaseAuth(userCred.user);
    } catch (err) {
      setErrorMsg(err?.message || "Google authentication error.");
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async () => {
    setErrorMsg("");
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      return setErrorMsg("Email aur password daalein.");
    }
    setLoading(true);
    try {
      await persistCredentialsIfNeeded(cleanEmail, password);

      if (isRegister) {
        const userCred = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );
        await routeAfterFirebaseAuth(userCred.user);
      } else {
        const userCred = await signInWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );
        await routeAfterFirebaseAuth(userCred.user);
      }
    } catch (err) {
      setErrorMsg(err?.message || "Login failed.");
    } finally {
      setLoading(false);
    }
  };

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!res.canceled) setPhotoUri(res.assets[0].uri);
  };

  const completeProfile = async () => {
    setErrorMsg("");
    if (!username.trim()) return setErrorMsg("Username likhna zaroori hai.");
    if (!auth.currentUser) return setErrorMsg("User session expired. Dobara login karein.");

    setLoading(true);
    try {
      let photoUrl = "https://ui-avatars.com/api/?name=" + encodeURIComponent(username.trim()) + "&background=0084FF&color=fff";
      if (photoUri) {
        if (photoUri.startsWith("http")) {
          photoUrl = photoUri;
        } else {
          try {
            photoUrl = await uploadImageToHost(photoUri);
          } catch (uploadErr) {
            // Agar image host fail ho toh default avatar ke saath profile save ho jayegi
            console.log("Image upload skipped:", uploadErr?.message);
          }
        }
      }

      const customUid = generateUniqueUID();
      const userData = {
        firebaseUid: auth.currentUser.uid,
        customUid,
        username: username.trim(),
        bio: bio.trim() || "Hey there! I am using EduChat.",
        photoUrl,
        email: auth.currentUser.email || "",
        createdAt: Date.now(),
      };

      await setDoc(doc(db, "users", auth.currentUser.uid), userData);
      await setDoc(doc(db, "uid_lookup", customUid), {
        firebaseUid: auth.currentUser.uid,
      });

      onLoginSuccess(userData);
    } catch (err) {
      setErrorMsg("Save Error: " + (err?.message || "Firestore write failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.webCard}>
        <Image source={require("../../assets/icon.png")} style={styles.logo} />
        <Text style={styles.title}>
          {step === "AUTH"
            ? isRegister
              ? "Create Web Account"
              : "Sign in to EduChat"
            : "Setup Your Profile"}
        </Text>
        <Text style={styles.subtitle}>
          {step === "AUTH"
            ? "Connected to yashraj-3615 Firebase"
            : "Apni photo aur bio add karein"}
        </Text>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        {step === "AUTH" ? (
          <>
            <TextInput
              style={styles.input}
              placeholder="Email Address"
              placeholderTextColor="#666"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#666"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />

            <View style={styles.rememberRow}>
              <Text style={styles.rememberText}>Remember login credentials</Text>
              <Switch
                value={rememberCredentials}
                onValueChange={setRememberCredentials}
                trackColor={{ false: "#1E293B", true: "#0084FF" }}
                thumbColor="#FFFFFF"
              />
            </View>

            <TouchableOpacity
              style={

import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db, uploadImageToHost } from "../config/firebase";

const SAVED_EDUID_KEY = "@educhat_last_eduid";
const HEAD_ADMIN_ID = "EDU-AMNIN";
const HEAD_ADMIN_PASS = "admin123";
const HEAD_ADMIN_EMAIL = "headadmin@educhat.app";

export default function LoginScreen({ onLoginSuccess }) {
  const [mode, setMode] = useState("LOGIN"); // "LOGIN" | "SIGNUP"
  const [eduIdInput, setEduIdInput] = useState("");
  const [password, setPassword] = useState("");

  // Sign Up Fields
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [bio, setBio] = useState("");
  const [channelTag, setChannelTag] = useState("");
  const [photoUri, setPhotoUri] = useState(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    AsyncStorage.getItem(SAVED_EDUID_KEY).then((val) => {
      if (val) setEduIdInput(val);
    });
  }, []);

  const generateUniqueUID = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "EDU-";
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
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

  const handleHeadAdminLogin = async () => {
    let userCred;
    try {
      userCred = await signInWithEmailAndPassword(
        auth,
        HEAD_ADMIN_EMAIL,
        HEAD_ADMIN_PASS
      );
    } catch {
      userCred = await createUserWithEmailAndPassword(
        auth,
        HEAD_ADMIN_EMAIL,
        HEAD_ADMIN_PASS
      );
    }

    const uid = userCred.user.uid;
    const existingSnap = await getDoc(doc(db, "users", uid));
    const existingData = existingSnap.exists() ? existingSnap.data() : {};

    const adminProfile = {
      firebaseUid: uid,
      customUid: HEAD_ADMIN_ID,
      username: existingData.username || "EduChat Official",
      email: HEAD_ADMIN_EMAIL,
      bio: existingData.bio || "Official Head Administrator • EduChat",
      bioChannels: existingData.bioChannels || [],
      photoUrl:
        existingData.photoUrl ||
        "https://ui-avatars.com/api/?name=Official+Admin&background=0084FF&color=fff",
      isHeadAdmin: true,
      blueTick: true,
      officialTag: "Official",
      canCreateCommunity: true,
      canUploadBooks: true,
      isBanned: false,
      lastActive: Date.now(),
      createdAt: existingData.createdAt || Date.now(),
    };

    await setDoc(doc(db, "users", uid), adminProfile, { merge: true });
    await setDoc(
      doc(db, "uid_lookup", HEAD_ADMIN_ID),
      { firebaseUid: uid, email: HEAD_ADMIN_EMAIL },
      { merge: true }
    );
    await AsyncStorage.setItem(SAVED_EDUID_KEY, HEAD_ADMIN_ID);
    onLoginSuccess(adminProfile);
  };

  const handleLogin = async () => {
    setErrorMsg("");
    const cleanId = eduIdInput.trim().toUpperCase();
    if (!cleanId || !password) {
      return setErrorMsg("Edu ID aur Password dono daalein.");
    }
    setLoading(true);
    try {
      // Head Admin Special Credentials Check
      if (cleanId === HEAD_ADMIN_ID && password === HEAD_ADMIN_PASS) {
        await handleHeadAdminLogin();
        return;
      }

      const lookupSnap = await getDoc(doc(db, "uid_lookup", cleanId));
      if (!lookupSnap.exists() || !lookupSnap.data().email) {
        setLoading(false);
        return setErrorMsg("Invalid Edu ID. Pehle Sign Up karein.");
      }
      const userEmail = lookupSnap.data().email;
      const userCred = await signInWithEmailAndPassword(
        auth,
        userEmail,
        password
      );
      await AsyncStorage.setItem(SAVED_EDUID_KEY, cleanId);

      const userDoc = await getDoc(doc(db, "users", userCred.user.uid));
      if (userDoc.exists()) {
        onLoginSuccess(userDoc.data());
      } else {
        setErrorMsg("User profile missing.");
      }
    } catch (err) {
      setErrorMsg("Login failed: " + (err?.message || "Check credentials"));
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async () => {
    setErrorMsg("");
    if (!username.trim() || !email.trim() || !password) {
      return setErrorMsg("Username, Email aur Password zaroori hai.");
    }
    setLoading(true);
    try {
      const userCred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      let photoUrl =
        "https://ui-avatars.com/api/?name=" +
        encodeURIComponent(username.trim()) +
        "&background=0084FF&color=fff";

      if (photoUri) {
        try {
          photoUrl = await uploadImageToHost(photoUri);
        } catch {}
      }

      const customUid = generateUniqueUID();
      const bioChannels = channelTag.trim()
        ? [{ name: channelTag.trim(), chatId: "" }]
        : [];

      const userData = {
        firebaseUid: userCred.user.uid,
        customUid,
        username: username.trim(),
        email: email.trim(),
        bio: bio.trim() || "Learning on EduChat",
        bioChannels,
        photoUrl,
        isHeadAdmin: false,
        blueTick: false,
        officialTag: "",
        canCreateCommunity: false,
        canUploadBooks: true,
        isBanned: false,
        lastActive: Date.now(),
        createdAt: Date.now(),
      };

      await setDoc(doc(db, "users", userCred.user.uid), userData);
      await setDoc(doc(db, "uid_lookup", customUid), {
        firebaseUid: userCred.user.uid,
        email: email.trim(),
      });
      await AsyncStorage.setItem(SAVED_EDUID_KEY, customUid);

      onLoginSuccess(userData);
    } catch (err) {
      setErrorMsg("Sign Up Error: " + (err?.message || "Failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <Image source={require("../../assets/icon.png")} style={styles.logo} />
        <Text style={styles.brand}>EDUCHAT</Text>
        <Text style={styles.sub}>
          {mode === "LOGIN"
            ? "Sign in with your Edu ID"
            : "Create your EduChat account"}
        </Text>

        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabBtn, mode === "LOGIN" && styles.tabBtnActive]}
            onPress={() => {
              setMode("LOGIN");
              setErrorMsg("");
            }}
          >
            <Text
              style={[
                styles.tabText,
                mode === "LOGIN" && styles.tabTextActive,
              ]}
            >
              Sign In
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, mode === "SIGNUP" && styles.tabBtnActive]}
            onPress={() => {
              setMode("SIGNUP");
              setErrorMsg("");
            }}
          >
            <Text
              style={[
                styles.tabText,
                mode === "SIGNUP" && styles.tabTextActive,
              ]}
            >
              Sign Up
            </Text>
          </TouchableOpacity>
        </View>

        {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

        {mode === "LOGIN" ? (
          <>
            <TextInput
              style={styles.input}
              placeholder="Edu ID (e.g. EDU-9X2A1B)"
              placeholderTextColor="#64748B"
              value={eduIdInput}
              onChangeText={setEduIdInput}
              autoCapitalize="characters"
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#64748B"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleLogin}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.primaryText}>Enter App</Text>
              )}
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity onPress={pickAvatar} style={styles.avatarBox}>
              {photoUri ? (
                <Image source={{ uri: photoUri }} style={styles.avatar} />
              ) : (
                <Text style={styles.avatarHint}>+ Photo</Text>
              )}
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              placeholder="Full Name / Username"
              placeholderTextColor="#64748B"
              value={username}
              onChangeText={setUsername}
            />
            <TextInput
              style={styles.input}
              placeholder="Email Address"
              placeholderTextColor="#64748B"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <TextInput
              style={styles.input}
              placeholder="Password (min 6 chars)"
              placeholderTextColor="#64748B"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            <TextInput
              style={[styles.input, { height: 74 }]}
              placeholder="Bio (about you)"
              placeholderTextColor="#64748B"
              value={bio}
              onChangeText={setBio}
              multiline
            />
            <TextInput
              style={styles.input}
              placeholder="Channel Name for Bio (Optional)"
              placeholderTextColor="#64748B"
              value={channelTag}
              onChangeText={setChannelTag}
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleSignUp}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.primaryText}>
                  Create Account & Generate Edu ID
                </Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  scrollContent: { flexGrow: 1, justifyContent: "center", padding: 20 },
  card: {
    backgroundColor: "#0B111A",
    borderRadius: 18,
    padding: 22,
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  logo: { width: 64, height: 64, marginBottom: 8 },
  brand: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 2,
  },
  sub: { color: "#94A3B8", fontSize: 13, marginBottom: 18 },
  tabRow: {
    flexDirection: "row",
    backgroundColor: "#000000",
    borderRadius: 10,
    padding: 4,
    width: "100%",
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 8,
  },
  tabBtnActive: { backgroundColor: "#0084FF" },
  tabText: { color: "#94A3B8", fontWeight: "700", fontSize: 14 },
  tabTextActive: { color: "#FFFFFF" },
  error: {
    color: "#EF4444",
    fontSize: 13,
    marginBottom: 12,
    textAlign: "center",
  },
  input: {
    width: "100%",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 13,
    color: "#FFFFFF",
    marginBottom: 11,
    fontSize: 14,
  },
  primaryBtn: {
    width: "100%",
    backgroundColor: "#0084FF",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 4,
  },
  primaryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  avatarBox: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: "#000000",
    borderWidth: 1.5,
    borderColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
    overflow: "hidden",
  },
  avatar: { width: "100%", height: "100%" },
  avatarHint: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
});

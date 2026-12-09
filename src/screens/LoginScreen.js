import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, Image, StyleSheet, ActivityIndicator
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db, uploadImageToHost } from "../config/firebase";

export default function LoginScreen({ onLoginSuccess }) {
  const [step, setStep] = useState("AUTH"); // AUTH or PROFILE_SETUP
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  
  // Profile Setup States
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [photoUri, setPhotoUri] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const generateUniqueUID = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "EDU-";
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  };

  const handleAuth = async () => {
    setErrorMsg("");
    if (!email || !password) return setErrorMsg("Email aur password daalein.");
    setLoading(true);
    try {
      let userCred;
      if (isRegister) {
        userCred = await createUserWithEmailAndPassword(auth, email, password);
        setStep("PROFILE_SETUP");
      } else {
        userCred = await signInWithEmailAndPassword(auth, email, password);
        const userDoc = await getDoc(doc(db, "users", userCred.user.uid));
        if (userDoc.exists()) {
          onLoginSuccess(userDoc.data());
        } else {
          setStep("PROFILE_SETUP");
        }
      }
    } catch (err) {
      setErrorMsg(err.message);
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
    if (!username.trim()) return setErrorMsg("Username likhna zaroori hai.");
    setLoading(true);
    try {
      let photoUrl = "https://iili.io/default-avatar.png";
      if (photoUri) {
        photoUrl = await uploadImageToHost(photoUri);
      }
      const customUid = generateUniqueUID();
      const userData = {
        firebaseUid: auth.currentUser.uid,
        customUid,
        username: username.trim(),
        bio: bio.trim() || "Hey there! I am using EduChat.",
        photoUrl,
        email: auth.currentUser.email,
        createdAt: Date.now(),
      };
      await setDoc(doc(db, "users", auth.currentUser.uid), userData);
      await setDoc(doc(db, "uid_lookup", customUid), {
        firebaseUid: auth.currentUser.uid,
      });
      onLoginSuccess(userData);
    } catch (err) {
      setErrorMsg("Profile save karne mein error aaya.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.webCard}>
        <Image source={require("../../assets/icon.png")} style={styles.logo} />
        <Text style={styles.title}>
          {step === "AUTH" ? (isRegister ? "Create Web Account" : "Sign in to EduChat") : "Setup Your Profile"}
        </Text>
        <Text style={styles.subtitle}>
          {step === "AUTH" ? "Connected to yashraj-3615 Firebase" : "Apni photo aur bio add karein"}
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
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#666"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleAuth} disabled={loading}>
              {loading ? <ActivityIndicator color="#000" /> : (
                <Text style={styles.primaryBtnText}>{isRegister ? "Continue" : "Login"}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setIsRegister(!isRegister)}>
              <Text style={styles.switchText}>
                {isRegister ? "Already have an account? Sign In" : "New user? Create Account"}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity onPress={pickAvatar} style={styles.avatarBox}>
              {photoUri ? (
                <Image source={{ uri: photoUri }} style={styles.avatar} />
              ) : (
                <Text style={styles.avatarPlaceholder}>+ Upload Photo</Text>
              )}
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              placeholder="Enter Username"
              placeholderTextColor="#666"
              value={username}
              onChangeText={setUsername}
            />
            <TextInput
              style={[styles.input, { height: 80 }]}
              placeholder="Write your bio..."
              placeholderTextColor="#666"
              value={bio}
              onChangeText={setBio}
              multiline
            />
            <TouchableOpacity style={styles.orangeBtn} onPress={completeProfile} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFF" /> : (
                <Text style={styles.orangeBtnText}>Generate UID & Enter App</Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000", justifyContent: "center", padding: 20 },
  webCard: {
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  logo: { width: 70, height: 70, marginBottom: 12 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "700" },
  subtitle: { color: "#94A3B8", fontSize: 13, marginBottom: 20 },
  errorText: { color: "#FF6B00", marginBottom: 10, fontSize: 13 },
  input: {
    width: "100%",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 14,
    color: "#FFFFFF",
    marginBottom: 12,
  },
  primaryBtn: {
    width: "100%",
    backgroundColor: "#0084FF",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 6,
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
  orangeBtn: {
    width: "100%",
    backgroundColor: "#FF6B00",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 6,
  },
  orangeBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
  switchText: { color: "#0084FF", marginTop: 16, fontSize: 14 },
  avatarBox: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: "#000",
    borderWidth: 2,
    borderColor: "#FF6B00",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    overflow: "hidden",
  },
  avatar: { width: "100%", height: "100%" },
  avatarPlaceholder: { color: "#FF6B00", fontSize: 12, fontWeight: "600" },
});

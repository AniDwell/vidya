import React, { useState, useEffect } from "react";
import { View, Text, Image, TouchableOpacity, ScrollView, FlatList, StyleSheet } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { signOut } from "firebase/auth";
import { doc, updateDoc, arrayUnion, collection, query, where, onSnapshot } from "firebase/firestore";
import { LogOut, Plus, Globe } from "lucide-react-native";
import { auth, db } from "../config/firebase";
import { FullPfpModal, HalfBottomSheet } from "../components/BottomSheetModal";

export default function ProfileScreen({ currentUser, onLogout }) {
  const [pfpVisible, setPfpVisible] = useState(false);
  const [channelSheet, setChannelSheet] = useState(false);
  const [myCommunities, setMyCommunities] = useState([]);
  const [bioChannels, setBioChannels] = useState(currentUser.bioChannels || []);

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      setMyCommunities(
        snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.type === "COMMUNITY")
      );
    });
  }, []);

  const addChannelToBio = async (comm) => {
    const entry = { name: comm.name, chatId: comm.id };
    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      bioChannels: arrayUnion(entry),
    });
    setBioChannels((prev) => [...prev, entry]);
    setChannelSheet(false);
  };

  const handleLogout = async () => {
    await signOut(auth);
    onLogout();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => setPfpVisible(true)}>
        <Image source={{ uri: currentUser.photoUrl }} style={styles.avatar} />
      </TouchableOpacity>
      <Text style={styles.name}>{currentUser.username}</Text>
      <Text style={styles.bio}>{currentUser.bio}</Text>

      {/* Channels in Bio */}
      <View style={styles.bioChannelsBox}>
        <View style={styles.bioHeaderRow}>
          <Text style={styles.sectionLabel}>CHANNELS IN BIO</Text>
          <TouchableOpacity onPress={() => setChannelSheet(true)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Plus color="#0084FF" size={14} />
            <Text style={{ color: "#0084FF", fontSize: 12, fontWeight: "700" }}>Add Channel</Text>
          </TouchableOpacity>
        </View>
        {bioChannels.length === 0 ? (
          <Text style={{ color: "#64748B", fontSize: 12 }}>No channels linked in bio yet.</Text>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {bioChannels.map((ch, idx) => (
              <View key={idx} style={styles.channelTag}>
                <Globe color="#0084FF" size={12} />
                <Text style={styles.channelTagText}>{ch.name}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Unique Edu ID & QR Card */}
      <View style={styles.qrCard}>
        <Text style={styles.uidLabel}>YOUR EDU ID</Text>
        <Text style={styles.uidCode}>{currentUser.customUid}</Text>
        <View style={styles.qrWrapper}>
          <QRCode value={currentUser.customUid} size={170} color="#000000" backgroundColor="#FFFFFF" />
        </View>
        <Text style={styles.hint}>Scan this QR or enter Edu ID to connect</Text>
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <LogOut color="#EF4444" size={18} />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>

      <HalfBottomSheet
        visible={channelSheet}
        onClose={() => setChannelSheet(false)}
        title="Add Community to Bio"
      >
        <FlatList
          data={myCommunities}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.commRow} onPress={() => addChannelToBio(item)}>
              <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "600" }}>{item.name}</Text>
              <Text style={{ color: "#0084FF", fontWeight: "700" }}>Add</Text>
            </TouchableOpacity>
          )}
        />
      </HalfBottomSheet>

      <FullPfpModal
        visible={pfpVisible}
        imageUrl={currentUser.photoUrl}
        name={currentUser.username}
        onClose={() => setPfpVisible(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  content: { alignItems: "center", paddingTop: 64, paddingHorizontal: 20, paddingBottom: 40 },
  avatar: { width: 96, height: 96, borderRadius: 48, borderWidth: 2, borderColor: "#0084FF", marginBottom: 12 },
  name: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  bio: { color: "#94A3B8", fontSize: 14, textAlign: "center", marginTop: 4, marginBottom: 20 },
  bioChannelsBox: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 16,
  },
  bioHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  sectionLabel: { color: "#94A3B8", fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  channelTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  channelTagText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  qrCard: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 18,
    padding: 22,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  uidLabel: { color: "#94A3B8", fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  uidCode: { color: "#0084FF", fontSize: 24, fontWeight: "800", marginVertical: 6 },
  qrWrapper: { backgroundColor: "#FFFFFF", padding: 12, borderRadius: 14, marginVertical: 12 },
  hint: { color: "#64748B", fontSize: 12 },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 22,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  logoutText: { color: "#EF4444", fontWeight: "700", fontSize: 14 },
  commRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
});

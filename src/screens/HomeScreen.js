import React, { useState, useEffect } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, Modal, StyleSheet
} from "react-native";
import { Search, Plus, UserPlus, Users, Globe, QrCode, Image as ImageIcon } from "lucide-react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { collection, query, where, onSnapshot, doc, getDoc, setDoc, addDoc } from "firebase/firestore";
import { db } from "../config/firebase";

export default function HomeScreen({ currentUser, navigation }) {
  const [chats, setChats] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [plusMenuVisible, setPlusMenuVisible] = useState(false);
  const [addContactModal, setAddContactModal] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [targetUid, setTargetUid] = useState("");
  const [permission, requestPermission] = useCameraPermissions();

  // Group / Community Creation Modal
  const [createType, setCreateType] = useState(null); // "GROUP" | "COMMUNITY"
  const [roomName, setRoomName] = useState("");

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setChats(list);
    });
    return unsub;
  }, []);

  const handleStartChatWithUid = async (uidInput) => {
    const cleanUid = uidInput.trim().toUpperCase();
    if (!cleanUid || cleanUid === currentUser.customUid) return;

    const lookupSnap = await getDoc(doc(db, "uid_lookup", cleanUid));
    if (!lookupSnap.exists()) return;

    const otherFirebaseUid = lookupSnap.data().firebaseUid;
    const otherUserSnap = await getDoc(doc(db, "users", otherFirebaseUid));
    const otherUser = otherUserSnap.data();

    const chatId = [currentUser.firebaseUid, otherFirebaseUid].sort().join("_");
    await setDoc(doc(db, "chats", chatId), {
      type: "DIRECT",
      participants: [currentUser.firebaseUid, otherFirebaseUid],
      userDetails: {
        [currentUser.firebaseUid]: { name: currentUser.username, photo: currentUser.photoUrl },
        [otherFirebaseUid]: { name: otherUser.username, photo: otherUser.photoUrl },
      },
      lastMessage: "Chat started",
      updatedAt: Date.now(),
    }, { merge: true });

    setAddContactModal(false);
    setScannerOpen(false);
    setTargetUid("");
    navigation.navigate("ChatRoom", { chatId, title: otherUser.username, type: "DIRECT" });
  };

  const handleCreateRoom = async () => {
    if (!roomName.trim()) return;
    const docRef = await addDoc(collection(db, "chats"), {
      type: createType,
      name: roomName.trim(),
      adminId: currentUser.firebaseUid,
      participants: [currentUser.firebaseUid],
      lastMessage: `${createType} created`,
      updatedAt: Date.now(),
    });
    setCreateType(null);
    setRoomName("");
    navigation.navigate("ChatRoom", { chatId: docRef.id, title: roomName.trim(), type: createType });
  };

  const scanQrFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });
    if (!res.canceled) {
      // BarCodeScanner.scanFromURLAsync(res.assets[0].uri) se QR decode karke handleStartChatWithUid call karein
    }
  };

  const filteredChats = chats.filter((c) => {
    const displayTitle = c.type === "DIRECT"
      ? Object.entries(c.userDetails || {}).find(([k]) => k !== currentUser.firebaseUid)?.[1]?.name
      : c.name;
    return (displayTitle || "").toLowerCase().includes(searchQuery.toLowerCase());
  });

  return (
    <View style={styles.container}>
      {/* Top Header & Search Bar */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>EduChat</Text>
        <View style={styles.searchBar}>
          <Search color="#94A3B8" size={18} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search chats, groups..."
            placeholderTextColor="#64748B"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      {/* Chats List */}
      <FlatList
        data={filteredChats}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const otherInfo = item.type === "DIRECT"
            ? Object.entries(item.userDetails || {}).find(([k]) => k !== currentUser.firebaseUid)?.[1]
            : null;
          const title = item.type === "DIRECT" ? otherInfo?.name : item.name;
          const avatar = item.type === "DIRECT" ? otherInfo?.photo : null;

          return (
            <TouchableOpacity
              style={styles.chatRow}
              onPress={() => navigation.navigate("ChatRoom", { chatId: item.id, title, type: item.type, adminId: item.adminId })}
            >
              <Image
                source={avatar ? { uri: avatar } : require("../../assets/icon.png")}
                style={styles.chatAvatar}
              />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.chatName}>{title}</Text>
                  {item.type !== "DIRECT" && (
                    <Text style={styles.badge}>{item.type}</Text>
                  )}
                </View>
                <Text style={styles.lastMsg} numberOfLines={1}>{item.lastMessage}</Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* Floating Orange + Button */}
      <TouchableOpacity style={styles.fab} onPress={() => setPlusMenuVisible(true)}>
        <Plus color="#FFFFFF" size={28} />
      </TouchableOpacity>

      {/* Floating Menu Options Modal */}
      <Modal visible={plusMenuVisible} transparent animationType="fade">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setPlusMenuVisible(false)}>
          <View style={styles.menuBox}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => { setPlusMenuVisible(false); setAddContactModal(true); }}
            >
              <UserPlus color="#0084FF" size={20} />
              <Text style={styles.menuText}>Add New Contact</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => { setPlusMenuVisible(false); setCreateType("GROUP"); }}
            >
              <Users color="#FF6B00" size={20} />
              <Text style={styles.menuText}>Create Group</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => { setPlusMenuVisible(false); setCreateType("COMMUNITY"); }}
            >
              <Globe color="#0084FF" size={20} />
              <Text style={styles.menuText}>Create Community</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Add Contact (UID + QR Scanner) Modal */}
      <Modal visible={addContactModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Add New Contact</Text>
            {scannerOpen ? (
              <View style={{ height: 240, width: "100%", borderRadius: 12, overflow: "hidden", marginBottom: 12 }}>
                <CameraView
                  style={{ flex: 1 }}
                  barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                  onBarcodeScanned={({ data }) => handleStartChatWithUid(data)}
                />
              </View>
            ) : (
              <TextInput
                style={styles.input}
                placeholder="Enter User UID (e.g. EDU-9X2A1B)"
                placeholderTextColor="#666"
                value={targetUid}
                onChangeText={setTargetUid}
                autoCapitalize="characters"
              />
            )}

            <View style={{ flexDirection: "row", gap: 10, width: "100%", marginBottom: 12 }}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { flex: 1 }]}
                onPress={async () => {
                  if (!permission?.granted) await requestPermission();
                  setScannerOpen(!scannerOpen);
                }}
              >
                <QrCode color="#0084FF" size={18} />
                <Text style={styles.secondaryBtnText}>{scannerOpen ? "Enter UID" : "Scan QR"}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={scanQrFromGallery}>
                <ImageIcon color="#FF6B00" size={18} />
                <Text style={styles.secondaryBtnText}>QR from Phone</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={() => handleStartChatWithUid(targetUid)}>
              <Text style={styles.primaryBtnText}>Start Chat</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setAddContactModal(false); setScannerOpen(false); }}>
              <Text style={{ color: "#94A3B8", marginTop: 12 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Create Group / Community Modal */}
      <Modal visible={!!createType} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>New {createType}</Text>
            <TextInput
              style={styles.input}
              placeholder={`Enter ${createType} Name`}
              placeholderTextColor="#666"
              value={roomName}
              onChangeText={setRoomName}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateRoom}>
              <Text style={styles.primaryBtnText}>Create</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCreateType(null)}>
              <Text style={{ color: "#94A3B8", marginTop: 12 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: { paddingTop: 48, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: "#0B111A" },
  headerTitle: { color: "#FFFFFF", fontSize: 24, fontWeight: "800", marginBottom: 12 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#000000",
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  searchInput: { flex: 1, color: "#FFFFFF", paddingVertical: 10, paddingLeft: 8 },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
  },
  chatAvatar: { width: 50, height: 50, borderRadius: 25, marginRight: 12, borderWidth: 1, borderColor: "#0084FF" },
  chatName: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  badge: {
    backgroundColor: "#FF6B00",
    color: "#FFF",
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  lastMsg: { color: "#94A3B8", fontSize: 13, marginTop: 3 },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#FF6B00",
    justifyContent: "center",
    alignItems: "center",
    elevation: 6,
  },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "center", alignItems: "center", padding: 20 },
  menuBox: {
    position: "absolute",
    right: 20,
    bottom: 95,
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    borderColor: "#1E293B",
    width: 210,
  },
  menuItem: { flexDirection: "row", alignItems: "center", padding: 12, gap: 10 },
  menuText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  dialogCard: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  dialogTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", marginBottom: 14 },
  input: {
    width: "100%",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    color: "#FFFFFF",
    marginBottom: 12,
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#000000",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  secondaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  primaryBtn: { width: "100%", backgroundColor: "#0084FF", padding: 13, borderRadius: 10, alignItems: "center" },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
});

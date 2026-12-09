import React, { useState, useEffect, useRef } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, Modal, StyleSheet
} from "react-native";
import { Search, Plus, UserPlus, Users, Globe, QrCode, Trash2 } from "lucide-react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import {
  collection, query, where, onSnapshot, doc, getDoc, setDoc, addDoc, deleteDoc, updateDoc
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import { ConfirmModal, FullPfpModal } from "../components/BottomSheetModal";

export default function HomeScreen({ currentUser, navigation, filterType = "ALL" }) {
  const [chats, setChats] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [plusMenuVisible, setPlusMenuVisible] = useState(false);
  const [addContactModal, setAddContactModal] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [targetUid, setTargetUid] = useState("");
  const [permission, requestPermission] = useCameraPermissions();

  // Create Group / Community
  const [createType, setCreateType] = useState(null);
  const [roomName, setRoomName] = useState("");
  const [roomPfpUri, setRoomPfpUri] = useState(null);
  const [creating, setCreating] = useState(false);

  // Delete Chat & Full PFP
  const [chatToDelete, setChatToDelete] = useState(null);
  const [pfpPreview, setPfpPreview] = useState({ visible: false, url: "", name: "" });

  const prevUpdatedMap = useRef({});

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

      // Trigger local notification if a new message arrives from someone else
      list.forEach((c) => {
        const prevTime = prevUpdatedMap.current[c.id];
        if (
          prevTime &&
          c.updatedAt > prevTime &&
          c.lastSenderId &&
          c.lastSenderId !== currentUser.firebaseUid
        ) {
          Notifications.scheduleNotificationAsync({
            content: {
              title: c.name || c.lastSenderName || "New Message",
              body: c.lastMessage || "Sent an attachment",
            },
            trigger: null,
          });
        }
        prevUpdatedMap.current[c.id] = c.updatedAt || 0;
      });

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
    await setDoc(
      doc(db, "chats", chatId),
      {
        type: "DIRECT",
        participants: [currentUser.firebaseUid, otherFirebaseUid],
        userDetails: {
          [currentUser.firebaseUid]: { name: currentUser.username, photo: currentUser.photoUrl },
          [otherFirebaseUid]: { name: otherUser.username, photo: otherUser.photoUrl },
        },
        unreadCounts: { [currentUser.firebaseUid]: 0, [otherFirebaseUid]: 0 },
        lastMessage: "Chat started",
        updatedAt: Date.now(),
      },
      { merge: true }
    );

    setAddContactModal(false);
    setScannerOpen(false);
    setTargetUid("");
    navigation.navigate("ChatRoom", {
      chatId,
      title: otherUser.username,
      type: "DIRECT",
      otherPhoto: otherUser.photoUrl,
    });
  };

  const pickRoomPfp = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!res.canceled) setRoomPfpUri(res.assets[0].uri);
  };

  const handleCreateRoom = async () => {
    if (!roomName.trim()) return;
    setCreating(true);
    try {
      let photoUrl = "";
      if (roomPfpUri) {
        photoUrl = await uploadImageToHost(roomPfpUri);
      }
      const docRef = await addDoc(collection(db, "chats"), {
        type: createType,
        name: roomName.trim(),
        photoUrl,
        adminId: currentUser.firebaseUid,
        participants: [currentUser.firebaseUid],
        linkedSyllabusIds: [],
        unreadCounts: { [currentUser.firebaseUid]: 0 },
        lastMessage: `${createType} created`,
        updatedAt: Date.now(),
      });
      setCreateType(null);
      setRoomName("");
      setRoomPfpUri(null);
      navigation.navigate("ChatRoom", {
        chatId: docRef.id,
        title: roomName.trim(),
        type: createType,
        adminId: currentUser.firebaseUid,
        otherPhoto: photoUrl,
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteChat = async () => {
    if (!chatToDelete) return;
    await deleteDoc(doc(db, "chats", chatToDelete.id));
    setChatToDelete(null);
  };

  const openChat = async (item, title, avatar) => {
    // Clear unread count for current user
    await updateDoc(doc(db, "chats", item.id), {
      [`unreadCounts.${currentUser.firebaseUid}`]: 0,
    }).catch(() => {});

    navigation.navigate("ChatRoom", {
      chatId: item.id,
      title,
      type: item.type,
      adminId: item.adminId,
      otherPhoto: avatar,
    });
  };

  const visibleChats = chats.filter((c) => {
    if (filterType === "COMMUNITY" && c.type !== "COMMUNITY") return false;
    const displayTitle =
      c.type === "DIRECT"
        ? Object.entries(c.userDetails || {}).find(([k]) => k !== currentUser.firebaseUid)?.[1]?.name
        : c.name;
    return (displayTitle || "").toLowerCase().includes(searchQuery.toLowerCase());
  });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>
          {filterType === "COMMUNITY" ? "Communities" : "EduChat"}
        </Text>
        <View style={styles.searchBar}>
          <Search color="#64748B" size={18} />
          <TextInput
            style={styles.searchInput}
            placeholder={filterType === "COMMUNITY" ? "Search communities..." : "Search chats, groups..."}
            placeholderTextColor="#64748B"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      <FlatList
        data={visibleChats}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const otherInfo =
            item.type === "DIRECT"
              ? Object.entries(item.userDetails || {}).find(([k]) => k !== currentUser.firebaseUid)?.[1]
              : null;
          const title = item.type === "DIRECT" ? otherInfo?.name : item.name;
          const avatar = item.type === "DIRECT" ? otherInfo?.photo : item.photoUrl;
          const unread = item.unreadCounts?.[currentUser.firebaseUid] || 0;

          return (
            <TouchableOpacity
              style={styles.chatRow}
              onPress={() => openChat(item, title, avatar)}
              onLongPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setChatToDelete({ id: item.id, title });
              }}
            >
              <TouchableOpacity
                onPress={() =>
                  avatar && setPfpPreview({ visible: true, url: avatar, name: title })
                }
              >
                <Image
                  source={avatar ? { uri: avatar } : require("../../assets/icon.png")}
                  style={styles.chatAvatar}
                />
              </TouchableOpacity>

              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.chatName}>{title}</Text>
                  {item.type !== "DIRECT" && <Text style={styles.badge}>{item.type}</Text>}
                </View>
                <Text style={styles.lastMsg} numberOfLines={1}>
                  {item.lastMessage}
                </Text>
              </View>

              {unread > 0 && (
                <View style={styles.unreadBadge}>
                  <Text style={styles.unreadText}>{unread > 99 ? "99+" : unread}</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        }}
      />

      {/* Floating + Button */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => {
          if (filterType === "COMMUNITY") setCreateType("COMMUNITY");
          else setPlusMenuVisible(true);
        }}
      >
        <Plus color="#FFFFFF" size={26} />
      </TouchableOpacity>

      {/* Plus Menu Modal */}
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
              <Users color="#0084FF" size={20} />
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

      {/* Add Contact Modal */}
      <Modal visible={addContactModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Add New Contact</Text>
            {scannerOpen ? (
              <View style={{ height: 230, width: "100%", borderRadius: 12, overflow: "hidden", marginBottom: 12 }}>
                <CameraView
                  style={{ flex: 1 }}
                  barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                  onBarcodeScanned={({ data }) => handleStartChatWithUid(data)}
                />
              </View>
            ) : (
              <TextInput
                style={styles.input}
                placeholder="Enter Edu ID (e.g. EDU-9X2A1B)"
                placeholderTextColor="#64748B"
                value={targetUid}
                onChangeText={setTargetUid}
                autoCapitalize="characters"
              />
            )}
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={async () => {
                if (!permission?.granted) await requestPermission();
                setScannerOpen(!scannerOpen);
              }}
            >
              <QrCode color="#0084FF" size={18} />
              <Text style={styles.secondaryBtnText}>{scannerOpen ? "Enter Edu ID" : "Scan QR Code"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => handleStartChatWithUid(targetUid)}>
              <Text style={styles.primaryBtnText}>Start Chat</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setAddContactModal(false); setScannerOpen(false); }}>
              <Text style={{ color: "#94A3B8", marginTop: 12 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Create Group / Community with Custom PFP */}
      <Modal visible={!!createType} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Create {createType}</Text>
            <TouchableOpacity onPress={pickRoomPfp} style={styles.roomAvatarPicker}>
              {roomPfpUri ? (
                <Image source={{ uri: roomPfpUri }} style={{ width: "100%", height: "100%" }} />
              ) : (
                <Text style={{ color: "#0084FF", fontSize: 12, fontWeight: "700" }}>+ PFP</Text>
              )}
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              placeholder={`${createType} Name`}
              placeholderTextColor="#64748B"
              value={roomName}
              onChangeText={setRoomName}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateRoom} disabled={creating}>
              <Text style={styles.primaryBtnText}>{creating ? "Creating..." : "Create"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setCreateType(null); setRoomPfpUri(null); }}>
              <Text style={{ color: "#94A3B8", marginTop: 12 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Custom Delete Chat Confirmation */}
      <ConfirmModal
        visible={!!chatToDelete}
        title="Delete Chat"
        message={`Remove "${chatToDelete?.title}" from your chats permanently?`}
        confirmText="Delete"
        danger
        onConfirm={handleDeleteChat}
        onCancel={() => setChatToDelete(null)}
      />

      {/* Fullscreen PFP Viewer */}
      <FullPfpModal
        visible={pfpPreview.visible}
        imageUrl={pfpPreview.url}
        name={pfpPreview.name}
        onClose={() => setPfpPreview({ visible: false, url: "", name: "" })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: {
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  headerTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginBottom: 10 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#000000",
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  searchInput: { flex: 1, color: "#FFFFFF", paddingVertical: 9, paddingLeft: 8 },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
  },
  chatAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginRight: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  chatName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  badge: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    color: "#0084FF",
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  lastMsg: { color: "#94A3B8", fontSize: 13, marginTop: 2 },
  unreadBadge: {
    backgroundColor: "#0084FF",
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  unreadText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 24,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.8)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  menuBox: {
    position: "absolute",
    right: 20,
    bottom: 90,
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    borderColor: "#1E293B",
    width: 210,
  },
  menuItem: { flexDirection: "row", alignItems: "center", padding: 12, gap: 10 },
  menuText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  dialogCard: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  dialogTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "700", marginBottom: 14 },
  roomAvatarPicker: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#000000",
    borderWidth: 1.5,
    borderColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
    overflow: "hidden",
  },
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
    gap: 8,
    backgroundColor: "#000000",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#1E293B",
    width: "100%",
    marginBottom: 10,
  },
  secondaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  primaryBtn: { width: "100%", backgroundColor: "#0084FF", padding: 13, borderRadius: 10, alignItems: "center" },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
});

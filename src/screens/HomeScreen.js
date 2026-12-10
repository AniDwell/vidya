import React, { useState, useEffect, useRef } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, Modal, StyleSheet
} from "react-native";
import {
  Search, Plus, UserPlus, Users, Globe, QrCode, MoreVertical, Pin, BellOff, FolderInput, Trash2
} from "lucide-react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import {
  collection, query, where, onSnapshot, doc, getDoc, setDoc, addDoc, deleteDoc, updateDoc
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import { ConfirmModal, FullPfpModal, HalfBottomSheet } from "../components/BottomSheetModal";

const CHAT_TABS = ["All", "Unread", "General", "Requests"];

const formatLastActive = (ts) => {
  if (!ts) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 2) return "Active now";
  if (diffMin < 60) return `Active ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Active ${diffHr}h ago`;
  return `Active ${Math.floor(diffHr / 24)}d ago`;
};

export default function HomeScreen({ currentUser, navigation, filterType = "ALL" }) {
  const [chats, setChats] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const [activeTab, setActiveTab] = useState("All");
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

  // 3-Dot Menu, Delete & Full PFP
  const [menuChat, setMenuChat] = useState(null);
  const [chatToDelete, setChatToDelete] = useState(null);
  const [pfpPreview, setPfpPreview] = useState({ visible: false, url: "", name: "" });

  const prevUpdatedMap = useRef({});

  // Listen to users for live online/lastActive status
  useEffect(() => {
    return onSnapshot(collection(db, "users"), (snap) => {
      const map = {};
      snap.docs.forEach((d) => { map[d.id] = d.data(); });
      setUsersMap(map);
    });
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => {
        const aPin = a.pinnedBy?.[currentUser.firebaseUid] ? 1 : 0;
        const bPin = b.pinnedBy?.[currentUser.firebaseUid] ? 1 : 0;
        if (bPin !== aPin) return bPin - aPin;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });

      list.forEach((c) => {
        const isMuted = c.mutedBy?.[currentUser.firebaseUid];
        const prevTime = prevUpdatedMap.current[c.id];
        if (
          !isMuted &&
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
      otherUid: otherFirebaseUid,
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
      if (roomPfpUri) photoUrl = await uploadImageToHost(roomPfpUri);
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

  const toggleChatFlag = async (chat, field) => {
    const currentVal = !!chat[field]?.[currentUser.firebaseUid];
    await updateDoc(doc(db, "chats", chat.id), {
      [`${field}.${currentUser.firebaseUid}`]: !currentVal,
    });
    setMenuChat(null);
  };

  const openChat = async (item, title, avatar, otherUid) => {
    await updateDoc(doc(db, "chats", item.id), {
      [`unreadCounts.${currentUser.firebaseUid}`]: 0,
      [`seenBy.${currentUser.firebaseUid}`]: Date.now(),
    }).catch(() => {});

    navigation.navigate("ChatRoom", {
      chatId: item.id,
      title,
      type: item.type,
      adminId: item.adminId,
      otherUid,
      otherPhoto: avatar,
    });
  };

  const visibleChats = chats.filter((c) => {
    if (filterType === "COMMUNITY" && c.type !== "COMMUNITY") return false;
    if (filterType !== "COMMUNITY") {
      const unread = c.unreadCounts?.[currentUser.firebaseUid] || 0;
      const inGeneral = !!c.generalBy?.[currentUser.firebaseUid];
      const isRequest = !!c.requestFor?.[currentUser.firebaseUid];

      if (activeTab === "Unread" && unread === 0) return false;
      if (activeTab === "General" && !inGeneral) return false;
      if (activeTab === "Requests" && !isRequest) return false;
    }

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

        {/* Instagram-style Filter Tabs */}
        {filterType !== "COMMUNITY" && (
          <View style={styles.tabsRow}>
            {CHAT_TABS.map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.tabPill, activeTab === t && styles.tabPillActive]}
                onPress={() => setActiveTab(t)}
              >
                <Text style={[styles.tabPillText, activeTab === t && { color: "#FFFFFF" }]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <FlatList
        data={visibleChats}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const otherEntry =
            item.type === "DIRECT"
              ? Object.entries(item.userDetails || {}).find(([k]) => k !== currentUser.firebaseUid)
              : null;
          const otherUid = otherEntry?.[0];
          const otherUserLive = otherUid ? usersMap[otherUid] : null;
          const title = item.type === "DIRECT" ? otherEntry?.[1]?.name : item.name;
          const avatar = item.type === "DIRECT" ? otherEntry?.[1]?.photo : item.photoUrl;
          const unread = item.unreadCounts?.[currentUser.firebaseUid] || 0;
          const isPinned = !!item.pinnedBy?.[currentUser.firebaseUid];
          const isMuted = !!item.mutedBy?.[currentUser.firebaseUid];
          const isOnline = otherUserLive?.lastActive && Date.now() - otherUserLive.lastActive < 120000;

          // Instagram-style subtitle: Reaction > Unread/Last Msg > Seen > Last Active
          const lastSeenOther = otherUid ? item.seenBy?.[otherUid] : 0;
          const isSeen =
            item.lastSenderId === currentUser.firebaseUid &&
            lastSeenOther &&
            lastSeenOther >= (item.updatedAt || 0);

          let subtitle = item.lastReactionText || item.lastMessage || "";
          if (isSeen && !item.lastReactionText) subtitle = `Seen • ${subtitle}`;
          else if (!subtitle && otherUserLive?.lastActive) subtitle = formatLastActive(otherUserLive.lastActive);

          return (
            <TouchableOpacity
              style={styles.chatRow}
              onPress={() => openChat(item, title, avatar, otherUid)}
            >
              <TouchableOpacity
                onPress={() => avatar && setPfpPreview({ visible: true, url: avatar, name: title })}
                style={styles.avatarWrap}
              >
                <Image
                  source={avatar ? { uri: avatar } : require("../../assets/icon.png")}
                  style={styles.chatAvatar}
                />
                {isOnline && <View style={styles.activeDot} />}
              </TouchableOpacity>

              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.chatName}>{title}</Text>
                  {isPinned && <Pin color="#0084FF" size={12} />}
                  {isMuted && <BellOff color="#64748B" size={12} />}
                  {item.type !== "DIRECT" && <Text style={styles.badge}>{item.type}</Text>}
                </View>
                <Text
                  style={[styles.lastMsg, unread > 0 && { color: "#FFFFFF", fontWeight: "700" }]}
                  numberOfLines={1}
                >
                  {subtitle}
                </Text>
                {item.type === "DIRECT" && otherUserLive?.lastActive && (
                  <Text style={styles.activeSub}>{formatLastActive(otherUserLive.lastActive)}</Text>
                )}
              </View>

              {unread > 0 && (
                <View style={styles.unreadBadge}>
                  <Text style={styles.unreadText}>{unread > 99 ? "99+" : unread}</Text>
                </View>
              )}

              {/* Three Dots Menu per Chat */}
              <TouchableOpacity
                style={styles.dotsBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setMenuChat({ ...item, displayTitle: title });
                }}
              >
                <MoreVertical color="#94A3B8" size={20} />
              </TouchableOpacity>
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

      {/* 3-Dot Chat Options Half-Sheet */}
      <HalfBottomSheet
        visible={!!menuChat}
        onClose={() => setMenuChat(null)}
        title={menuChat?.displayTitle || "Chat Options"}
      >
        <TouchableOpacity style={styles.sheetRow} onPress={() => toggleChatFlag(menuChat, "pinnedBy")}>
          <Pin color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>
            {menuChat?.pinnedBy?.[currentUser.firebaseUid] ? "Unpin Chat" : "Pin Chat"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sheetRow} onPress={() => toggleChatFlag(menuChat, "mutedBy")}>
          <BellOff color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>
            {menuChat?.mutedBy?.[currentUser.firebaseUid] ? "Unmute Messages" : "Mute Messages"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sheetRow} onPress={() => toggleChatFlag(menuChat, "generalBy")}>
          <FolderInput color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>
            {menuChat?.generalBy?.[currentUser.firebaseUid] ? "Move to Primary" : "Move to General"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            const target = { id: menuChat.id, title: menuChat.displayTitle };
            setMenuChat(null);
            setChatToDelete(target);
          }}
        >
          <Trash2 color="#EF4444" size={20} />
          <Text style={[styles.sheetRowText, { color: "#EF4444" }]}>Delete Chat</Text>
        </TouchableOpacity>
      </HalfBottomSheet>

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

      {/* Create Group / Community Modal */}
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

      <ConfirmModal
        visible={!!chatToDelete}
        title="Delete Chat"
        message={`Remove "${chatToDelete?.title}" permanently?`}
        confirmText="Delete"
        danger
        onConfirm={async () => {
          await deleteDoc(doc(db, "chats", chatToDelete.id));
          setChatToDelete(null);
        }}
        onCancel={() => setChatToDelete(null)}
      />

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
    paddingBottom: 10,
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
  tabsRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  tabPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  tabPillActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  tabPillText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    paddingLeft: 14,
    paddingRight: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
  },
  avatarWrap: { position: "relative", marginRight: 12 },
  chatAvatar: { width: 50, height: 50, borderRadius: 25, borderWidth: 1, borderColor: "#1E293B" },
  activeDot: {
    position: "absolute",
    right: 1,
    bottom: 1,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: "#000000",
  },
  chatName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  badge: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    color: "#0084FF",
    fontSize: 9,
    fontWeight: "700",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  lastMsg: { color: "#94A3B8", fontSize: 13, marginTop: 2 },
  activeSub: { color: "#64748B", fontSize: 11, marginTop: 1 },
  unreadBadge: {
    backgroundColor: "#0084FF",
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 6,
    marginRight: 4,
  },
  unreadText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  dotsBtn: { padding: 8 },
  sheetRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#1E293B" },
  sheetRowText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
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
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "center", alignItems: "center", padding: 20 },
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

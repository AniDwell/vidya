import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  StyleSheet,
} from "react-native";
import {
  Search,
  Plus,
  UserPlus,
  Users,
  Globe,
  QrCode,
  Pin,
  BellOff,
  FolderInput,
  Trash2,
  LayoutGrid,
  Check,
  CheckCheck,
  X,
} from "lucide-react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  getDoc,
  setDoc,
  addDoc,
  deleteDoc,
  updateDoc,
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import {
  ConfirmModal,
  FullPfpModal,
  HalfBottomSheet,
} from "../components/BottomSheetModal";

const formatMsgTime = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  let hrs = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, "0");
  const ampm = hrs >= 12 ? "pm" : "am";
  hrs = hrs % 12 || 12;
  return `${String(hrs).padStart(2, "0")}:${mins} ${ampm}`;
};

export default function HomeScreen({ currentUser, navigation, filterType = "ALL" }) {
  const [chats, setChats] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const [activeTab, setActiveTab] = useState(
    filterType === "COMMUNITY" ? "GROUP" : "DIRECT"
  ); // "DIRECT" | "GROUP" | "GENERAL"
  const [searchOpen, setSearchOpen] = useState(false);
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

  // Chat Options, Delete & Full PFP
  const [menuChat, setMenuChat] = useState(null);
  const [chatToDelete, setChatToDelete] = useState(null);
  const [pfpPreview, setPfpPreview] = useState({ visible: false, url: "", name: "" });

  const prevUpdatedMap = useRef({});

  useEffect(() => {
    if (filterType === "COMMUNITY") setActiveTab("GROUP");
  }, [filterType]);

  useEffect(() => {
    return onSnapshot(collection(db, "users"), (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        map[d.id] = d.data();
      });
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
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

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
          [currentUser.firebaseUid]: {
            name: currentUser.username,
            photo: currentUser.photoUrl,
          },
          [otherFirebaseUid]: {
            name: otherUser.username,
            photo: otherUser.photoUrl,
          },
        },
        unreadCounts: { [currentUser.firebaseUid]: 0, [otherFirebaseUid]: 0 },
        lastMessage: "Hey! Connected on EduChat",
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

  // Counts for Hero Header & Pill Badges
  const totalUnreadMessages = chats.reduce(
    (sum, c) => sum + (c.unreadCounts?.[currentUser.firebaseUid] || 0),
    0
  );
  const directChats = chats.filter((c) => c.type === "DIRECT");
  const groupOrCommChats = chats.filter((c) =>
    filterType === "COMMUNITY" ? c.type === "COMMUNITY" : c.type !== "DIRECT"
  );

  // Horizontal Contact List items
  const contactItems = directChats.map((c) => {
    const otherEntry = Object.entries(c.userDetails || {}).find(
      ([k]) => k !== currentUser.firebaseUid
    );
    const otherUid = otherEntry?.[0];
    const liveUser = otherUid ? usersMap[otherUid] : null;
    const isOnline =
      liveUser?.lastActive && Date.now() - liveUser.lastActive < 120000;
    return {
      chat: c,
      otherUid,
      name: otherEntry?.[1]?.name || "User",
      photo: otherEntry?.[1]?.photo,
      isOnline,
    };
  });

  // Filtered chats for current pill tab
  const filteredList = chats.filter((c) => {
    if (filterType === "COMMUNITY" && c.type !== "COMMUNITY") return false;
    if (filterType !== "COMMUNITY") {
      if (activeTab === "DIRECT" && c.type !== "DIRECT") return false;
      if (activeTab === "GROUP" && c.type === "DIRECT") return false;
      if (activeTab === "GENERAL" && !c.generalBy?.[currentUser.firebaseUid])
        return false;
    }

    const displayTitle =
      c.type === "DIRECT"
        ? Object.entries(c.userDetails || {}).find(
            ([k]) => k !== currentUser.firebaseUid
          )?.[1]?.name
        : c.name;
    return (displayTitle || "")
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
  });

  const pinnedChats = filteredList.filter(
    (c) => !!c.pinnedBy?.[currentUser.firebaseUid]
  );
  const unpinnedChats = filteredList.filter(
    (c) => !c.pinnedBy?.[currentUser.firebaseUid]
  );

  const renderChatRow = (item) => {
    const otherEntry =
      item.type === "DIRECT"
        ? Object.entries(item.userDetails || {}).find(
            ([k]) => k !== currentUser.firebaseUid
          )
        : null;
    const otherUid = otherEntry?.[0];
    const liveUser = otherUid ? usersMap[otherUid] : null;
    const title = item.type === "DIRECT" ? otherEntry?.[1]?.name : item.name;
    const avatar = item.type === "DIRECT" ? otherEntry?.[1]?.photo : item.photoUrl;
    const unread = item.unreadCounts?.[currentUser.firebaseUid] || 0;
    const isOnline =
      liveUser?.lastActive && Date.now() - liveUser.lastActive < 120000;

    const lastSeenOther = otherUid ? item.seenBy?.[otherUid] : 0;
    const isSeenByOther =
      item.lastSenderId === currentUser.firebaseUid &&
      lastSeenOther &&
      lastSeenOther >= (item.updatedAt || 0);

    const previewText = item.lastReactionText || item.lastMessage || "";

    return (
      <TouchableOpacity
        key={item.id}
        style={styles.chatRow}
        activeOpacity={0.8}
        onPress={() => openChat(item, title, avatar, otherUid)}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setMenuChat({ ...item, displayTitle: title });
        }}
      >
        <TouchableOpacity
          onPress={() =>
            avatar && setPfpPreview({ visible: true, url: avatar, name: title })
          }
          style={styles.rowAvatarWrap}
        >
          <Image
            source={avatar ? { uri: avatar } : require("../../assets/icon.png")}
            style={styles.rowAvatar}
          />
          <View
            style={[
              styles.rowStatusBadge,
              { backgroundColor: isOnline ? "#22C55E" : "#0084FF" },
            ]}
          >
            <Check color="#FFFFFF" size={8} strokeWidth={3} />
          </View>
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <View style={styles.rowTopLine}>
            <Text style={styles.rowName} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.rowTime}>{formatMsgTime(item.updatedAt)}</Text>
          </View>

          <View style={styles.rowBottomLine}>
            <Text
              style={[
                styles.rowMsg,
                unread > 0 && { color: "#FFFFFF", fontWeight: "700" },
              ]}
              numberOfLines={1}
            >
              {previewText}
            </Text>

            {unread > 0 ? (
              <View style={styles.unreadPill}>
                <Text style={styles.unreadPillText}>{unread}</Text>
              </View>
            ) : item.lastSenderId === currentUser.firebaseUid ? (
              <CheckCheck
                color={isSeenByOther ? "#0084FF" : "#64748B"}
                size={16}
              />
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Curved Electric Blue Hero Header (Matching Reference Image 1) */}
      <View style={styles.heroHeader}>
        <View style={styles.greetingRow}>
          <View>
            <Text style={styles.greetingSmall}>
              Hi, {currentUser.username?.split(" ")[0] || "Student"}!
            </Text>
            <Text style={styles.youReceived}>You Received</Text>
            <Text style={styles.msgCountHeadline}>
              {totalUnreadMessages > 0
                ? `${totalUnreadMessages} Messages`
                : `${chats.length} Chats`}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.gridIconBtn}
            onPress={() => setPlusMenuVisible(true)}
          >
            <LayoutGrid color="#FFFFFF" size={22} />
          </TouchableOpacity>
        </View>

        {/* Horizontal Contact List */}
        {contactItems.length > 0 && (
          <View style={{ marginTop: 14 }}>
            <Text style={styles.contactListLabel}>Contact List</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 14, paddingRight: 12 }}
            >
              {contactItems.map((ct) => (
                <TouchableOpacity
                  key={ct.chat.id}
                  style={styles.contactItem}
                  onPress={() =>
                    openChat(ct.chat, ct.name, ct.photo, ct.otherUid)
                  }
                >
                  <View style={styles.contactRing}>
                    <Image
                      source={
                        ct.photo
                          ? { uri: ct.photo }
                          : require("../../assets/icon.png")
                      }
                      style={styles.contactAvatar}
                    />
                    <View
                      style={[
                        styles.contactCheckBadge,
                        { backgroundColor: ct.isOnline ? "#22C55E" : "#0B111A" },
                      ]}
                    >
                      <Check color="#FFFFFF" size={9} strokeWidth={3} />
                    </View>
                  </View>
                  <Text style={styles.contactName} numberOfLines={1}>
                    {ct.name.split(" ")[0]}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </View>

      {/* Pure Black Chat Sheet Body */}
      <View style={styles.sheetBody}>
        {/* Search Icon + Pill Tabs Row */}
        <View style={styles.filterBarRow}>
          <TouchableOpacity
            style={styles.searchCircleBtn}
            onPress={() => {
              setSearchOpen((v) => !v);
              if (searchOpen) setSearchQuery("");
            }}
          >
            {searchOpen ? (
              <X color="#FFFFFF" size={18} />
            ) : (
              <Search color="#FFFFFF" size={18} />
            )}
          </TouchableOpacity>

          {searchOpen ? (
            <TextInput
              style={styles.inlineSearchInput}
              placeholder="Search messages or contacts..."
              placeholderTextColor="#64748B"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
            />
          ) : filterType === "COMMUNITY" ? (
            <View style={[styles.pillTab, styles.pillTabActive]}>
              <Text style={styles.pillTabTextActive}>Communities</Text>
              <View style={styles.pillCountCircle}>
                <Text style={styles.pillCountText}>{groupOrCommChats.length}</Text>
              </View>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              <TouchableOpacity
                style={[
                  styles.pillTab,
                  activeTab === "DIRECT" && styles.pillTabActive,
                ]}
                onPress={() => setActiveTab("DIRECT")}
              >
                <Text
                  style={[
                    styles.pillTabText,
                    activeTab === "DIRECT" && styles.pillTabTextActive,
                  ]}
                >
                  Direct Message
                </Text>
                <View style={styles.pillCountCircle}>
                  <Text style={styles.pillCountText}>{directChats.length}</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.pillTab,
                  activeTab === "GROUP" && styles.pillTabActive,
                ]}
                onPress={() => setActiveTab("GROUP")}
              >
                <Text
                  style={[
                    styles.pillTabText,
                    activeTab === "GROUP" && styles.pillTabTextActive,
                  ]}
                >
                  Group
                </Text>
                <View style={styles.pillCountCircle}>
                  <Text style={styles.pillCountText}>
                    {groupOrCommChats.length}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.pillTab,
                  activeTab === "GENERAL" && styles.pillTabActive,
                ]}
                onPress={() => setActiveTab("GENERAL")}
              >
                <Text
                  style={[
                    styles.pillTabText,
                    activeTab === "GENERAL" && styles.pillTabTextActive,
                  ]}
                >
                  General
                </Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>

        {/* Pinned Message(X) & All Message(X) Sections */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 95 }}
        >
          {pinnedChats.length > 0 && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeader}>
                Pinned Message ({pinnedChats.length})
              </Text>
              {pinnedChats.map((item) => renderChatRow(item))}
            </View>
          )}

          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>
              All Message ({unpinnedChats.length})
            </Text>
            {unpinnedChats.length === 0 ? (
              <Text style={styles.emptyText}>
                No conversations yet. Tap + to add an Edu ID or create a group.
              </Text>
            ) : (
              unpinnedChats.map((item) => renderChatRow(item))
            )}
          </View>
        </ScrollView>
      </View>

      {/* Circular Floating + Button */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => {
          if (filterType === "COMMUNITY") setCreateType("COMMUNITY");
          else setPlusMenuVisible(true);
        }}
      >
        <Plus color="#FFFFFF" size={26} />
      </TouchableOpacity>

      {/* Long-Press Chat Options Half-Sheet */}
      <HalfBottomSheet
        visible={!!menuChat}
        onClose={() => setMenuChat(null)}
        title={menuChat?.displayTitle || "Chat Options"}
      >
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => toggleChatFlag(menuChat, "pinnedBy")}
        >
          <Pin color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>
            {menuChat?.pinnedBy?.[currentUser.firebaseUid]
              ? "Unpin Chat"
              : "Pin Chat"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => toggleChatFlag(menuChat, "mutedBy")}
        >
          <BellOff color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>
            {menuChat?.mutedBy?.[currentUser.firebaseUid]
              ? "Unmute Messages"
              : "Mute Messages"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => toggleChatFlag(menuChat, "generalBy")}
        >
          <FolderInput color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>
            {menuChat?.generalBy?.[currentUser.firebaseUid]
              ? "Move to Primary"
              : "Move to General"}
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
          <Text style={[styles.sheetRowText, { color: "#EF4444" }]}>
            Delete Chat
          </Text>
        </TouchableOpacity>
      </HalfBottomSheet>

      {/* Floating + Menu Modal */}
      <Modal visible={plusMenuVisible} transparent animationType="fade">
        <TouchableOpacity
          style={styles.modalOverlay}
          onPress={() => setPlusMenuVisible(false)}
        >
          <View style={styles.menuBox}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                setPlusMenuVisible(false);
                setAddContactModal(true);
              }}
            >
              <UserPlus color="#0084FF" size={20} />
              <Text style={styles.menuText}>Add New Contact</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                setPlusMenuVisible(false);
                setCreateType("GROUP");
              }}
            >
              <Users color="#0084FF" size={20} />
              <Text style={styles.menuText}>Create Group</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                setPlusMenuVisible(false);
                setCreateType("COMMUNITY");
              }}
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
              <View
                style={{
                  height: 230,
                  width: "100%",
                  borderRadius: 12,
                  overflow: "hidden",
                  marginBottom: 12,
                }}
              >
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
              <Text style={styles.secondaryBtnText}>
                {scannerOpen ? "Enter Edu ID" : "Scan QR Code"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => handleStartChatWithUid(targetUid)}
            >
              <Text style={styles.primaryBtnText}>Start Chat</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setAddContactModal(false);
                setScannerOpen(false);
              }}
            >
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
            <TouchableOpacity
              onPress={pickRoomPfp}
              style={styles.roomAvatarPicker}
            >
              {roomPfpUri ? (
                <Image
                  source={{ uri: roomPfpUri }}
                  style={{ width: "100%", height: "100%" }}
                />
              ) : (
                <Text
                  style={{ color: "#0084FF", fontSize: 12, fontWeight: "700" }}
                >
                  + PFP
                </Text>
              )}
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              placeholder={`${createType} Name`}
              placeholderTextColor="#64748B"
              value={roomName}
              onChangeText={setRoomName}
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleCreateRoom}
              disabled={creating}
            >
              <Text style={styles.primaryBtnText}>
                {creating ? "Creating..." : "Create"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setCreateType(null);
                setRoomPfpUri(null);
              }}
            >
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
  heroHeader: {
    backgroundColor: "#0084FF",
    paddingTop: 44,
    paddingHorizontal: 20,
    paddingBottom: 22,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  greetingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  greetingSmall: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "600",
  },
  youReceived: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "400",
    marginTop: 4,
  },
  msgCountHeadline: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "800",
    textDecorationLine: "underline",
  },
  gridIconBtn: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  contactListLabel: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 10,
  },
  contactItem: { alignItems: "center", width: 58 },
  contactRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    padding: 2,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    position: "relative",
  },
  contactAvatar: { width: "100%", height: "100%", borderRadius: 25 },
  contactCheckBadge: {
    position: "absolute",
    right: -1,
    bottom: -1,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  contactName: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 5,
  },
  sheetBody: { flex: 1, backgroundColor: "#000000", paddingHorizontal: 18, paddingTop: 16 },
  filterBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
  },
  searchCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  inlineSearchInput: {
    flex: 1,
    height: 40,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    borderRadius: 20,
    paddingHorizontal: 14,
    color: "#FFFFFF",
    fontSize: 13,
  },
  pillTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  pillTabActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  pillTabText: { color: "#94A3B8", fontSize: 13, fontWeight: "700" },
  pillTabTextActive: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  pillCountCircle: {
    backgroundColor: "#000000",
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 5,
  },
  pillCountText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  sectionBlock: { marginBottom: 18 },
  sectionHeader: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 10,
  },
  emptyText: { color: "#64748B", fontSize: 13, marginTop: 8 },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
    gap: 12,
  },
  rowAvatarWrap: { position: "relative" },
  rowAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  rowStatusBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#000000",
  },
  rowTopLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  rowName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", flex: 1 },
  rowTime: { color: "#64748B", fontSize: 11, fontWeight: "600" },
  rowBottomLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
    gap: 8,
  },
  rowMsg: { color: "#94A3B8", fontSize: 13, flex: 1 },
  unreadPill: {
    backgroundColor: "#0084FF",
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  unreadPillText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 22,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  sheetRowText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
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
  primaryBtn: {
    width: "100%",
    backgroundColor: "#0084FF",
    padding: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
});

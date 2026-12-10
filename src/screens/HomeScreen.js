import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  Animated,
  StyleSheet,
} from "react-native";
import {
  Search,
  Plus,
  UserPlus,
  Users,
  Globe,
  Lock,
  QrCode,
  Pin,
  BellOff,
  FolderInput,
  Trash2,
  Check,
  CheckCheck,
  X,
  ArrowLeft,
  Image as ImageIcon,
  ShieldCheck,
  BadgeCheck,
} from "lucide-react-native";
import { CameraView, Camera, useCameraPermissions } from "expo-camera";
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
  arrayUnion,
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

export default function HomeScreen({ currentUser, navigation }) {
  const [chats, setChats] = useState([]);
  const [publicCommunities, setPublicCommunities] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const [activeTab, setActiveTab] = useState("DIRECT");
  const [searchQuery, setSearchQuery] = useState("");

  // Rotating + Icon & Smooth Drawer Animation
  const [drawerOpen, setDrawerOpen] = useState(false);
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const drawerAnim = useRef(new Animated.Value(0)).current;

  // Full-Page Add Contact Modal
  const [addContactPage, setAddContactPage] = useState(false);
  const [scannerMode, setScannerMode] = useState("CAMERA");
  const [targetUid, setTargetUid] = useState("");
  const [scanError, setScanError] = useState("");
  const [permission, requestPermission] = useCameraPermissions();

  // Create Group / Community Full-Page Modal
  const [createType, setCreateType] = useState(null); // "GROUP" | "COMMUNITY"
  const [roomName, setRoomName] = useState("");
  const [roomDesc, setRoomDesc] = useState("");
  const [roomPrivacy, setRoomPrivacy] = useState("PUBLIC"); // "PUBLIC" | "PRIVATE"
  const [roomPfpUri, setRoomPfpUri] = useState(null);
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [specialPosters, setSpecialPosters] = useState([]);
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);
  const [commPermNotice, setCommPermNotice] = useState(false);

  // Chat Options, Delete & Full PFP
  const [menuChat, setMenuChat] = useState(null);
  const [chatToDelete, setChatToDelete] = useState(null);
  const [pfpPreview, setPfpPreview] = useState({
    visible: false,
    url: "",
    name: "",
  });

  const prevUpdatedMap = useRef({});
  const isHeadAdmin =
    currentUser?.isHeadAdmin || currentUser?.customUid === "EDU-AMNIN";
  const canCreateCommunity =
    isHeadAdmin || !!currentUser?.canCreateCommunity;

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

  // Listen to Public Communities so anyone can discover & join them
  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("type", "==", "COMMUNITY"),
      where("privacy", "==", "PUBLIC")
    );
    return onSnapshot(q, (snap) => {
      setPublicCommunities(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter(
            (c) => !(c.participants || []).includes(currentUser.firebaseUid)
          )
      );
    });
  }, [currentUser.firebaseUid]);

  const togglePlusDrawer = () => {
    const next = !drawerOpen;
    setDrawerOpen(next);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.parallel([
      Animated.timing(rotateAnim, {
        toValue: next ? 1 : 0,
        duration: 240,
        useNativeDriver: true,
      }),
      Animated.timing(drawerAnim, {
        toValue: next ? 1 : 0,
        duration: 240,
        useNativeDriver: false,
      }),
    ]).start();
  };

  const closePlusDrawer = () => {
    setDrawerOpen(false);
    Animated.parallel([
      Animated.timing(rotateAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(drawerAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: false,
      }),
    ]).start();
  };

  const spinInterpolate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "45deg"],
  });

  const drawerHeight = drawerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 146],
  });

  const handleStartChatWithUid = async (uidInput) => {
    setScanError("");
    const cleanUid = (uidInput || "").trim().toUpperCase();
    if (!cleanUid) return setScanError("Enter a valid Edu ID.");
    if (cleanUid === currentUser.customUid)
      return setScanError("You cannot add your own Edu ID.");

    const lookupSnap = await getDoc(doc(db, "uid_lookup", cleanUid));
    if (!lookupSnap.exists()) {
      return setScanError("No user found with this Edu ID.");
    }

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

    setAddContactPage(false);
    setTargetUid("");
    navigation.navigate("ChatRoom", {
      chatId,
      title: otherUser.username,
      type: "DIRECT",
      otherUid: otherFirebaseUid,
      otherPhoto: otherUser.photoUrl,
    });
  };

  const handleScanQrFromLibrary = async () => {
    setScanError("");
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });
    if (res.canceled || !res.assets?.[0]?.uri) return;

    try {
      if (Camera?.scanFromURLAsync) {
        const scanned = await Camera.scanFromURLAsync(res.assets[0].uri, [
          "qr",
        ]);
        if (scanned && scanned.length > 0 && scanned[0].data) {
          await handleStartChatWithUid(scanned[0].data);
          return;
        }
      }
      setScanError("Could not detect a QR code. Try a clearer QR or Edu ID.");
    } catch {
      setScanError("Unable to decode QR from image. Enter Edu ID manually.");
    }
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

  const openRoomCreator = (type) => {
    closePlusDrawer();
    if (type === "COMMUNITY" && !canCreateCommunity) {
      setCommPermNotice(true);
      return;
    }
    setCreateType(type);
    setRoomName("");
    setRoomDesc("");
    setRoomPrivacy("PUBLIC");
    setRoomPfpUri(null);
    setSelectedMembers([]);
    setSpecialPosters([]);
    setCreateError("");
  };

  const toggleMember = (uid) => {
    setSelectedMembers((prev) => {
      const exists = prev.includes(uid);
      if (exists) {
        setSpecialPosters((sp) => sp.filter((x) => x !== uid));
        return prev.filter((x) => x !== uid);
      }
      return [...prev, uid];
    });
  };

  const toggleSpecialPoster = (uid) => {
    setSpecialPosters((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleCreateRoom = async () => {
    setCreateError("");
    if (!roomName.trim()) return setCreateError("Please enter a name.");
    if (createType === "GROUP" && selectedMembers.length < 2) {
      return setCreateError("Select at least 2 contacts for a Group.");
    }

    setCreating(true);
    try {
      let photoUrl = "";
      if (roomPfpUri) photoUrl = await uploadImageToHost(roomPfpUri);

      const allParticipants = [
        ...new Set([currentUser.firebaseUid, ...selectedMembers]),
      ];
      const allowedSenders =
        createType === "COMMUNITY"
          ? [...new Set([currentUser.firebaseUid, ...specialPosters])]
          : allParticipants;

      const docRef = await addDoc(collection(db, "chats"), {
        type: createType,
        name: roomName.trim(),
        description: roomDesc.trim(),
        privacy: createType === "COMMUNITY" ? roomPrivacy : "PRIVATE",
        photoUrl,
        adminId: currentUser.firebaseUid,
        groupAdmins: [currentUser.firebaseUid],
        specialAdmins: allowedSenders,
        onlyAdminsCanSend: false,
        rules: "",
        participants: allParticipants,
        linkedSyllabusIds: [],
        unreadCounts: { [currentUser.firebaseUid]: 0 },
        lastMessage:
          roomDesc.trim() || `${createType} created by ${currentUser.username}`,
        updatedAt: Date.now(),
      });

      setCreateType(null);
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

  const joinPublicCommunity = async (comm) => {
    await updateDoc(doc(db, "chats", comm.id), {
      participants: arrayUnion(currentUser.firebaseUid),
    });
    openChat(comm, comm.name, comm.photoUrl, null);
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

  const getUnseenFor = (list) =>
    list.reduce(
      (sum, c) => sum + (c.unreadCounts?.[currentUser.firebaseUid] || 0),
      0
    );

  const directChats = chats.filter((c) => c.type === "DIRECT");
  const groupChats = chats.filter((c) => c.type === "GROUP");
  const communityChats = chats.filter((c) => c.type === "COMMUNITY");
  const generalChats = chats.filter(
    (c) => !!c.generalBy?.[currentUser.firebaseUid]
  );

  const unseenDirect = getUnseenFor(directChats);
  const unseenGroup = getUnseenFor(groupChats);
  const unseenCommunity = getUnseenFor(communityChats);
  const unseenGeneral = getUnseenFor(generalChats);
  const totalUnseen = getUnseenFor(chats);

  // ONLY Contacts (people with whom the user has an existing DIRECT chat)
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
      userDoc: liveUser,
      name: otherEntry?.[1]?.name || "User",
      photo: otherEntry?.[1]?.photo,
      isOnline,
    };
  });

  // Contacts only for Group/Community member picker
  const myContactUsers = contactItems
    .map((ct) => ct.userDoc)
    .filter((u) => u && u.firebaseUid);

  const filteredList = chats.filter((c) => {
    if (activeTab === "DIRECT" && c.type !== "DIRECT") return false;
    if (activeTab === "GROUP" && c.type !== "GROUP") return false;
    if (activeTab === "COMMUNITY" && c.type !== "COMMUNITY") return false;
    if (activeTab === "GENERAL" && !c.generalBy?.[currentUser.firebaseUid])
      return false;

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
    const avatar =
      item.type === "DIRECT" ? otherEntry?.[1]?.photo : item.photoUrl;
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
          {isOnline && <View style={styles.onlineOnlyDot} />}
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <View style={styles.rowTopLine}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                flex: 1,
              }}
            >
              <Text style={styles.rowName} numberOfLines={1}>
                {title}
              </Text>
              {liveUser?.isVerified && (
                <BadgeCheck color="#0084FF" size={15} />
              )}
              {item.type === "COMMUNITY" && item.privacy === "PRIVATE" && (
                <Lock color="#64748B" size={12} />
              )}
            </View>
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
      {/* Curved Electric Blue Hero Header */}
      <View style={styles.heroHeader}>
        <View style={styles.topSearchRow}>
          <View style={styles.topSearchBox}>
            <Search color="rgba(255,255,255,0.8)" size={17} />
            <TextInput
              style={styles.topSearchInput}
              placeholder="Search chats, groups, communities..."
              placeholderTextColor="rgba(255,255,255,0.7)"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <X color="#FFFFFF" size={16} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.plusRotateBtn}
            onPress={togglePlusDrawer}
            activeOpacity={0.85}
          >
            <Animated.View style={{ transform: [{ rotate: spinInterpolate }] }}>
              <Plus color="#FFFFFF" size={24} />
            </Animated.View>
          </TouchableOpacity>
        </View>

        <Animated.View
          style={[
            styles.slidingDrawer,
            { height: drawerHeight, opacity: drawerAnim },
          ]}
        >
          <TouchableOpacity
            style={styles.drawerOption}
            onPress={async () => {
              closePlusDrawer();
              if (!permission?.granted) await requestPermission();
              setScannerMode("CAMERA");
              setScanError("");
              setAddContactPage(true);
            }}
          >
            <UserPlus color="#FFFFFF" size={18} />
            <Text style={styles.drawerOptionText}>Add to Contact</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.drawerOption}
            onPress={() => openRoomCreator("GROUP")}
          >
            <Users color="#FFFFFF" size={18} />
            <Text style={styles.drawerOptionText}>Create Group</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.drawerOption, { borderBottomWidth: 0 }]}
            onPress={() => openRoomCreator("COMMUNITY")}
          >
            <Globe color="#FFFFFF" size={18} />
            <Text style={styles.drawerOptionText}>Create Community</Text>
          </TouchableOpacity>
        </Animated.View>

        <View style={{ marginTop: 8 }}>
          <Text style={styles.greetingSmall}>
            Hi, {currentUser.username?.split(" ")[0] || "Student"}!
          </Text>
          <Text style={styles.msgCountHeadline}>
            {totalUnseen > 0
              ? `${totalUnseen} Unseen Messages`
              : "All Caught Up"}
          </Text>
        </View>

        {contactItems.length > 0 && (
          <View style={{ marginTop: 12 }}>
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
                    {ct.isOnline && <View style={styles.contactOnlineDot} />}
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

      {/* Pure Black Chat List Body */}
      <View style={styles.sheetBody}>
        <View style={{ marginBottom: 14 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {[
              { key: "DIRECT", label: "Direct Message", unseen: unseenDirect },
              { key: "GROUP", label: "Group", unseen: unseenGroup },
              {
                key: "COMMUNITY",
                label: "Community",
                unseen: unseenCommunity,
              },
              { key: "GENERAL", label: "General", unseen: unseenGeneral },
            ].map((tab) => {
              const active = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.pillTab, active && styles.pillTabActive]}
                  onPress={() => setActiveTab(tab.key)}
                >
                  <Text
                    style={[
                      styles.pillTabText,
                      active && styles.pillTabTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                  {tab.unseen > 0 && (
                    <View style={styles.pillCountCircle}>
                      <Text style={styles.pillCountText}>{tab.unseen}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 30 }}
        >
          {pinnedChats.length > 0 && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeader}>
                Pinned ({pinnedChats.length})
              </Text>
              {pinnedChats.map((item) => renderChatRow(item))}
            </View>
          )}

          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>
              {activeTab === "DIRECT"
                ? "Direct Messages"
                : activeTab === "GROUP"
                ? "Groups"
                : activeTab === "COMMUNITY"
                ? "My Communities"
                : "General"}
            </Text>
            {unpinnedChats.length === 0 ? (
              <Text style={styles.emptyText}>
                No conversations here yet. Tap + at the top to start.
              </Text>
            ) : (
              unpinnedChats.map((item) => renderChatRow(item))
            )}
          </View>

          {/* Discover Public Communities */}
          {activeTab === "COMMUNITY" && publicCommunities.length > 0 && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeader}>Discover Public Communities</Text>
              {publicCommunities.map((comm) => (
                <View key={comm.id} style={styles.chatRow}>
                  <Image
                    source={
                      comm.photoUrl
                        ? { uri: comm.photoUrl }
                        : require("../../assets/icon.png")
                    }
                    style={styles.rowAvatar}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName}>{comm.name}</Text>
                    <Text style={styles.rowMsg} numberOfLines={1}>
                      {comm.description || "Public Community"} •{" "}
                      {(comm.participants || []).length} members
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.joinPublicBtn}
                    onPress={() => joinPublicCommunity(comm)}
                  >
                    <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 12 }}>
                      Join
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </View>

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

      {/* FULL-PAGE Add Contact Screen */}
      <Modal
        visible={addContactPage}
        animationType="slide"
        onRequestClose={() => setAddContactPage(false)}
      >
        <View style={styles.fullPageContainer}>
          <View style={styles.fullPageHeader}>
            <TouchableOpacity
              onPress={() => setAddContactPage(false)}
              style={{ padding: 6 }}
            >
              <ArrowLeft color="#FFFFFF" size={22} />
            </TouchableOpacity>
            <Text style={styles.fullPageTitle}>Add New Contact</Text>
          </View>

          <View style={styles.modeSwitchRow}>
            <TouchableOpacity
              style={[
                styles.modeSwitchBtn,
                scannerMode === "CAMERA" && styles.modeSwitchActive,
              ]}
              onPress={async () => {
                if (!permission?.granted) await requestPermission();
                setScannerMode("CAMERA");
              }}
            >
              <QrCode color="#FFFFFF" size={16} />
              <Text style={styles.modeSwitchText}>Scan QR Camera</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeSwitchBtn,
                scannerMode === "CODE" && styles.modeSwitchActive,
              ]}
              onPress={() => setScannerMode("CODE")}
            >
              <UserPlus color="#FFFFFF" size={16} />
              <Text style={styles.modeSwitchText}>Enter Edu ID</Text>
            </TouchableOpacity>
          </View>

          {scanError ? (
            <Text style={styles.errorBanner}>{scanError}</Text>
          ) : null}

          {scannerMode === "CAMERA" ? (
            <View style={{ flex: 1 }}>
              <CameraView
                style={{ flex: 1 }}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={({ data }) => handleStartChatWithUid(data)}
              />
              <View style={styles.viewfinderOverlay} pointerEvents="none">
                <View style={styles.viewfinderBox} />
                <Text style={styles.viewfinderHint}>
                  Align friend's EduChat QR inside the frame
                </Text>
              </View>
              <View style={styles.cameraBottomActions}>
                <TouchableOpacity
                  style={styles.libraryQrBtn}
                  onPress={handleScanQrFromLibrary}
                >
                  <ImageIcon color="#0084FF" size={18} />
                  <Text style={styles.libraryQrText}>
                    Select QR from Library
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={{ padding: 20, gap: 14 }}>
              <Text style={{ color: "#94A3B8", fontSize: 13 }}>
                Enter your friend's unique Edu ID:
              </Text>
              <TextInput
                style={styles.fullInput}
                placeholder="e.g. EDU-9X2A1B"
                placeholderTextColor="#64748B"
                value={targetUid}
                onChangeText={setTargetUid}
                autoCapitalize="characters"
              />
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => handleStartChatWithUid(targetUid)}
              >
                <Text style={styles.primaryBtnText}>Start Conversation</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.libraryQrBtn}
                onPress={handleScanQrFromLibrary}
              >
                <ImageIcon color="#0084FF" size={18} />
                <Text style={styles.libraryQrText}>Select QR from Library</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>

      {/* FULL-PAGE Create Group / Community Screen (Contacts-Only Members + Public/Private Community) */}
      <Modal
        visible={!!createType}
        animationType="slide"
        onRequestClose={() => setCreateType(null)}
      >
        <View style={styles.fullPageContainer}>
          <View style={styles.fullPageHeader}>
            <TouchableOpacity
              onPress={() => setCreateType(null)}
              style={{ padding: 6 }}
            >
              <ArrowLeft color="#FFFFFF" size={22} />
            </TouchableOpacity>
            <Text style={styles.fullPageTitle}>
              {createType === "GROUP" ? "New Group" : "New Community"}
            </Text>
          </View>

          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
            <TouchableOpacity
              onPress={pickRoomPfp}
              style={styles.dottedCirclePicker}
            >
              {roomPfpUri ? (
                <Image
                  source={{ uri: roomPfpUri }}
                  style={{ width: "100%", height: "100%", borderRadius: 45 }}
                />
              ) : (
                <Plus color="#0084FF" size={32} />
              )}
            </TouchableOpacity>

            {createError ? (
              <Text style={styles.errorBanner}>{createError}</Text>
            ) : null}

            <TextInput
              style={styles.fullInput}
              placeholder={
                createType === "GROUP" ? "Group Name *" : "Community Name *"
              }
              placeholderTextColor="#64748B"
              value={roomName}
              onChangeText={setRoomName}
            />

            <TextInput
              style={[
                styles.fullInput,
                { height: 80, textAlignVertical: "top" },
              ]}
              placeholder="Set a description..."
              placeholderTextColor="#64748B"
              value={roomDesc}
              onChangeText={setRoomDesc}
              multiline
            />

            {/* Public vs Private Selector for Community */}
            {createType === "COMMUNITY" && (
              <View style={{ marginBottom: 14 }}>
                <Text style={styles.memberSectionTitle}>COMMUNITY PRIVACY</Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <TouchableOpacity
                    style={[
                      styles.privacyCard,
                      roomPrivacy === "PUBLIC" && styles.privacyCardActive,
                    ]}
                    onPress={() => setRoomPrivacy("PUBLIC")}
                  >
                    <Globe color="#FFFFFF" size={16} />
                    <Text style={styles.privacyTitle}>Public</Text>
                    <Text style={styles.privacySub}>Anyone can discover & join</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.privacyCard,
                      roomPrivacy === "PRIVATE" && styles.privacyCardActive,
                    ]}
                    onPress={() => setRoomPrivacy("PRIVATE")}
                  >
                    <Lock color="#FFFFFF" size={16} />
                    <Text style={styles.privacyTitle}>Private</Text>
                    <Text style={styles.privacySub}>Invite or added members only</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <Text style={styles.memberSectionTitle}>
              {createType === "GROUP"
                ? `SELECT FROM YOUR CONTACTS (Min 2 • Selected: ${selectedMembers.length})`
                : `ADD FROM CONTACTS (Optional • Selected: ${selectedMembers.length})`}
            </Text>

            {myContactUsers.length === 0 ? (
              <Text style={{ color: "#64748B", fontSize: 13, marginBottom: 12 }}>
                No contacts yet. Add friends via Edu ID or QR first!
              </Text>
            ) : (
              myContactUsers.map((u) => {
                const isAdded = selectedMembers.includes(u.firebaseUid);
                const isSpecial = specialPosters.includes(u.firebaseUid);
                return (
                  <View key={u.firebaseUid} style={styles.memberSelectRow}>
                    <TouchableOpacity
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        flex: 1,
                        gap: 10,
                      }}
                      onPress={() => toggleMember(u.firebaseUid)}
                    >
                      <Image
                        source={{ uri: u.photoUrl }}
                        style={styles.memberAvatar}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberName}>{u.username}</Text>
                        <Text style={styles.memberUid}>{u.customUid}</Text>
                      </View>
                    </TouchableOpacity>

                    {createType === "COMMUNITY" && isAdded && (
                      <TouchableOpacity
                        style={[
                          styles.specialChip,
                          isSpecial && styles.specialChipActive,
                        ]}
                        onPress={() => toggleSpecialPoster(u.firebaseUid)}
                      >
                        <ShieldCheck
                          color={isSpecial ? "#FFFFFF" : "#0084FF"}
                          size={14}
                        />
                        <Text
                          style={{
                            color: isSpecial ? "#FFFFFF" : "#0084FF",
                            fontSize: 11,
                            fontWeight: "700",
                          }}
                        >
                          {isSpecial ? "Can Post" : "Allow Post"}
                        </Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      onPress={() => toggleMember(u.firebaseUid)}
                      style={[
                        styles.memberCheckCircle,
                        isAdded && styles.memberCheckActive,
                      ]}
                    >
                      {isAdded && <Check color="#FFFFFF" size={14} />}
                    </TouchableOpacity>
                  </View>
                );
              })
            )}

            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 18 }]}
              onPress={handleCreateRoom}
              disabled={creating}
            >
              <Text style={styles.primaryBtnText}>
                {creating
                  ? "Creating..."
                  : createType === "GROUP"
                  ? "Create Group"
                  : "Create Community"}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      <ConfirmModal
        visible={commPermNotice}
        title="Community Permission Required"
        message="Ask Head Admin (EDU-AMNIN) to grant you Community creation permission."
        confirmText="OK"
        onConfirm={() => setCommPermNotice(false)}
        onCancel={() => setCommPermNotice(false)}
      />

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
    paddingTop: 42,
    paddingHorizontal: 18,
    paddingBottom: 20,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  topSearchRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  topSearchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.22)",
    borderRadius: 22,
    paddingHorizontal: 14,
    height: 42,
  },
  topSearchInput: { flex: 1, color: "#FFFFFF", paddingLeft: 8, fontSize: 13 },
  plusRotateBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.25)",
    justifyContent: "center",
    alignItems: "center",
  },
  slidingDrawer: {
    overflow: "hidden",
    backgroundColor: "rgba(0,0,0,0.28)",
    borderRadius: 16,
    marginTop: 10,
    paddingHorizontal: 14,
  },
  drawerOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    height: 48,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.12)",
  },
  drawerOptionText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  greetingSmall: {
    color: "rgba(255,255,255,0.88)",
    fontSize: 13,
    fontWeight: "600",
  },
  msgCountHeadline: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
    marginTop: 2,
  },
  contactListLabel: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 8,
  },
  contactItem: { alignItems: "center", width: 56 },
  contactRing: {
    width: 52,
    height: 52,
    borderRadius: 26,
    padding: 2,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    position: "relative",
  },
  contactAvatar: { width: "100%", height: "100%", borderRadius: 24 },
  contactOnlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: "#0084FF",
  },
  contactName: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 4,
  },
  sheetBody: {
    flex: 1,
    backgroundColor: "#000000",
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  pillTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 15,
    paddingVertical: 9,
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
    minWidth: 20,
    height: 20,
    borderRadius: 10,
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
  onlineOnlyDot: {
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
  rowTopLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  rowName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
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
  joinPublicBtn: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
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
  fullPageContainer: { flex: 1, backgroundColor: "#000000" },
  fullPageHeader: {
    paddingTop: 44,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: "#0B111A",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  fullPageTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  modeSwitchRow: {
    flexDirection: "row",
    padding: 12,
    gap: 10,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  modeSwitchBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  modeSwitchActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  modeSwitchText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  errorBanner: {
    color: "#EF4444",
    backgroundColor: "#0B111A",
    padding: 10,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 10,
    borderRadius: 8,
  },
  viewfinderOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
  viewfinderBox: {
    width: 230,
    height: 230,
    borderRadius: 22,
    borderWidth: 2.5,
    borderColor: "#0084FF",
  },
  viewfinderHint: {
    color: "#FFFFFF",
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
    fontSize: 12,
    marginTop: 16,
  },
  cameraBottomActions: {
    position: "absolute",
    bottom: 28,
    left: 20,
    right: 20,
  },
  libraryQrBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingVertical: 14,
    borderRadius: 12,
  },
  libraryQrText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  fullInput: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    padding: 14,
    color: "#FFFFFF",
    marginBottom: 12,
    fontSize: 14,
  },
  primaryBtn: {
    width: "100%",
    backgroundColor: "#0084FF",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  dottedCirclePicker: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#0084FF",
    backgroundColor: "#0B111A",
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "center",
    marginBottom: 18,
  },
  privacyCard: {
    flex: 1,
    backgroundColor: "#0B111A",
    borderWidth: 1.5,
    borderColor: "#1E293B",
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  privacyCardActive: {
    backgroundColor: "#07192E",
    borderColor: "#0084FF",
  },
  privacyTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  privacySub: { color: "#94A3B8", fontSize: 11 },
  memberSectionTitle: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    marginTop: 6,
    marginBottom: 10,
  },
  memberSelectRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
    gap: 10,
  },
  memberAvatar: { width: 42, height: 42, borderRadius: 21 },
  memberName: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  memberUid: { color: "#64748B", fontSize: 11 },
  specialChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#0084FF",
    backgroundColor: "#0B111A",
  },
  specialChipActive: { backgroundColor: "#0084FF" },
  memberCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#475569",
    justifyContent: "center",
    alignItems: "center",
  },
  memberCheckActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
});

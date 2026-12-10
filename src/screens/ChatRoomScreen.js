import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Image,
  ScrollView,
  Modal,
  Animated,
  Switch,
  StyleSheet,
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Svg, { Path } from "react-native-svg";
import {
  ArrowLeft,
  Pin,
  Forward,
  Reply,
  Image as ImageIcon,
  Camera,
  Smile,
  BookOpen,
  Link2,
  Plus,
  ChevronDown,
  BellOff,
  FolderInput,
  Bookmark,
  Trash2,
  Check,
  X,
  MoreHorizontal,
  MessageSquare,
  ShieldCheck,
  BadgeCheck,
} from "lucide-react-native";
import {
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  where,
  arrayUnion,
  arrayRemove,
  increment,
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import {
  HalfBottomSheet,
  FullPfpModal,
  InstagramShareSheet,
  ConfirmModal,
} from "../components/BottomSheetModal";
import ChatWallpaperSvg from "../components/ChatWallpaperSvg";
import MediaEditorModal, {
  WhatsAppCameraModal,
  WhatsAppGalleryModal,
  FullscreenImageViewerModal,
} from "../components/MediaEditorModal";
import { EMOJI_CATEGORIES } from "../constants/emojis";

const CHAT_THEMES = [
  { name: "Electric Blue", color: "#0084FF" },
  { name: "Crimson", color: "#EF4444" },
  { name: "Emerald", color: "#10B981" },
  { name: "Royal Violet", color: "#8B5CF6" },
  { name: "Sunset Orange", color: "#F97316" },
  { name: "Slate", color: "#3B82F6" },
];

const QUICK_REACT_BAR = ["❤️", "😂", "🔥", "👍", "😮"];
const DEFAULT_REACT_STORAGE_KEY = "@educhat_default_doubletap_emoji";

function CustomSendSvg() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.4 20.4L20.85 12.92C21.66 12.57 21.66 11.43 20.85 11.08L3.4 3.6C2.74 3.31 2.01 3.8 2.01 4.51L2 9.12C2 9.62 2.37 10.05 2.87 10.11L15 12L2.87 13.88C2.37 13.95 2 14.38 2 14.88L2.01 19.49C2.01 20.2 2.74 20.69 3.4 20.4Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

const formatBubbleTime = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  let hrs = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, "0");
  const ampm = hrs >= 12 ? "pm" : "am";
  hrs = hrs % 12 || 12;
  return `${String(hrs).padStart(2, "0")}:${mins} ${ampm}`;
};

const formatLastOnline = (ts) => {
  if (!ts) return "Offline";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 2) return "Online";
  if (diffMin < 60) return `Last seen ${diffMin}m ago`;
  return `Last seen ${Math.floor(diffMin / 60)}h ago`;
};

export default function ChatRoomScreen({ route, navigation, currentUser }) {
  const { chatId, title, type, adminId, otherPhoto, otherUid } = route.params;
  const [chatMeta, setChatMeta] = useState(null);
  const [otherUserLive, setOtherUserLive] = useState(null);
  const [allUsersMap, setAllUsersMap] = useState({});
  const [rulesDraft, setRulesDraft] = useState("");
  const [rulesSavedToast, setRulesSavedToast] = useState(false);

  const [messages, setMessages] = useState([]);
  const [pendingMessages, setPendingMessages] = useState([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);

  // Default double-tap emoji + Full hardcoded emoji picker
  const [defaultDoubleTapEmoji, setDefaultDoubleTapEmoji] = useState("❤️");
  const [emojiPickerMode, setEmojiPickerMode] = useState(null); // "REACT" | "DEFAULT_SETTING" | null
  const [emojiCategoryIdx, setEmojiCategoryIdx] = useState(0);

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState([]);
  const lastTapMap = useRef({});

  // Scroll & Jump-to-Latest
  const flatListRef = useRef(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const prevMsgCount = useRef(0);

  // Rotating + Icon & Slide-Up Attachment Drawer
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const attachRotate = useRef(new Animated.Value(0)).current;
  const attachSlide = useRef(new Animated.Value(0)).current;

  // WhatsApp Camera, Multi-Select Gallery & Editor Modals
  const [cameraOpen, setCameraOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [editorBase64, setEditorBase64] = useState(null);

  // Clean Fullscreen Image Viewer (ONLY Image + 3-Dots + Pinch Zoom + Swipe)
  const [viewerState, setViewerState] = useState({ visible: false, index: 0 });

  // 3-Dots Quick Settings Sheet & Top-Bar Full Chat Details Modal
  const [dotsMenuOpen, setDotsMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState("MEDIA");
  const [mediaToDelete, setMediaToDelete] = useState(null);

  // Community Comments Sheet
  const [commentMsg, setCommentMsg] = useState(null);
  const [commentsList, setCommentsList] = useState([]);
  const [commentInput, setCommentInput] = useState("");

  // Forward Sheet, Stickers, Syllabus Link, PFP Viewer
  const [forwardMessages, setForwardMessages] = useState([]);
  const [myChats, setMyChats] = useState([]);
  const [stickerSheetOpen, setStickerSheetOpen] = useState(false);
  const [stickerPacks, setStickerPacks] = useState([]);
  const [creatingPack, setCreatingPack] = useState(false);
  const [newPackName, setNewPackName] = useState("");
  const [newPackStickers, setNewPackStickers] = useState([]);
  const [syllabusLinkSheet, setSyllabusLinkSheet] = useState(false);
  const [allSyllabus, setAllSyllabus] = useState([]);
  const [bookmarks, setBookmarks] = useState(currentUser.bookmarks || []);
  const [pfpModal, setPfpModal] = useState({ visible: false, url: "", name: "" });

  const themeColor = chatMeta?.themeColor || "#0084FF";

  // Group & Community Permissions
  const isGroupOwner = (chatMeta?.adminId || adminId) === currentUser.firebaseUid;
  const groupAdminsList = chatMeta?.groupAdmins || [chatMeta?.adminId || adminId];
  const isGroupAdmin =
    isGroupOwner || groupAdminsList.includes(currentUser.firebaseUid);
  const isGroupRestricted =
    type === "GROUP" && !!chatMeta?.onlyAdminsCanSend && !isGroupAdmin;

  const specialPosters = chatMeta?.specialAdmins || [chatMeta?.adminId || adminId];
  const isCommunityReadOnly =
    type === "COMMUNITY" &&
    (chatMeta?.adminId || adminId) !== currentUser.firebaseUid &&
    !specialPosters.includes(currentUser.firebaseUid);

  const isInputLocked = isCommunityReadOnly || isGroupRestricted;

  const visibleMessages = useMemo(() => {
    const confirmed = messages.filter(
      (m) => !m.deletedFor?.[currentUser.firebaseUid]
    );
    return [...confirmed, ...pendingMessages];
  }, [messages, pendingMessages, currentUser.firebaseUid]);

  const isMultiSelectMode = selectedIds.length > 0;
  const singleSelectedMsg =
    selectedIds.length === 1
      ? visibleMessages.find((m) => m.id === selectedIds[0])
      : null;

  // All chat images flattened for smooth horizontal swipe in FullscreenImageViewerModal
  const allChatViewerImages = useMemo(() => {
    const out = [];
    visibleMessages.forEach((m) => {
      if (m.bookId) return;
      if (m.imageUrls && m.imageUrls.length > 0) {
        m.imageUrls.forEach((u) => {
          out.push({ id: m.id, url: u, senderId: m.senderId });
        });
      } else if (m.imageUrl) {
        out.push({ id: m.id, url: m.imageUrl, senderId: m.senderId });
      }
    });
    return out;
  }, [visibleMessages]);

  useEffect(() => {
    AsyncStorage.getItem(DEFAULT_REACT_STORAGE_KEY).then((val) => {
      if (val) setDefaultDoubleTapEmoji(val);
    });
  }, []);

  useEffect(() => {
    return onSnapshot(doc(db, "chats", chatId), (snap) => {
      if (snap.exists()) setChatMeta(snap.data());
    });
  }, [chatId]);

  useEffect(() => {
    if (chatMeta?.rules !== undefined) {
      setRulesDraft(chatMeta.rules);
    }
  }, [chatMeta?.rules]);

  useEffect(() => {
    return onSnapshot(collection(db, "users"), (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        map[d.id] = d.data();
      });
      setAllUsersMap(map);
    });
  }, []);

  useEffect(() => {
    if (!otherUid) return;
    return onSnapshot(doc(db, "users", otherUid), (snap) => {
      if (snap.exists()) setOtherUserLive(snap.data());
    });
  }, [otherUid]);

  useEffect(() => {
    return onSnapshot(doc(db, "users", currentUser.firebaseUid), (snap) => {
      if (snap.exists()) setBookmarks(snap.data().bookmarks || []);
    });
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, "chats", chatId, "messages"),
      orderBy("createdAt", "asc")
    );
    return onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        status: "sent",
        ...d.data(),
      }));
      setMessages(list);

      updateDoc(doc(db, "chats", chatId), {
        [`seenBy.${currentUser.firebaseUid}`]: Date.now(),
        [`unreadCounts.${currentUser.firebaseUid}`]: 0,
      }).catch(() => {});

      if (list.length > prevMsgCount.current) {
        const last = list[list.length - 1];
        if (last?.senderId === currentUser.firebaseUid || isAtBottom) {
          setTimeout(
            () => flatListRef.current?.scrollToEnd({ animated: true }),
            80
          );
          setHasNewBelow(false);
        } else {
          setHasNewBelow(true);
        }
      }
      prevMsgCount.current = list.length;
    });
  }, [chatId, isAtBottom]);

  useEffect(() => {
    if (!commentMsg) return;
    const q = query(
      collection(db, "chats", chatId, "messages", commentMsg.id, "comments"),
      orderBy("createdAt", "asc")
    );
    return onSnapshot(q, (snap) => {
      setCommentsList(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [chatId, commentMsg?.id]);

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      setMyChats(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  useEffect(() => {
    return onSnapshot(collection(db, "sticker_packs"), (snap) => {
      setStickerPacks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  useEffect(() => {
    return onSnapshot(collection(db, "public_syllabus"), (snap) => {
      setAllSyllabus(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  const toggleAttachMenu = () => {
    const next = !attachMenuOpen;
    setAttachMenuOpen(next);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.parallel([
      Animated.timing(attachRotate, {
        toValue: next ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(attachSlide, {
        toValue: next ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const closeAttachMenu = () => {
    setAttachMenuOpen(false);
    Animated.parallel([
      Animated.timing(attachRotate, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(attachSlide, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const attachSpin = attachRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "45deg"],
  });

  const attachTranslateY = attachSlide.interpolate({
    inputRange: [0, 1],
    outputRange: [20, 0],
  });

  const handleTyping = (val) => {
    setText(val);
    updateDoc(doc(db, "chats", chatId), {
      [`typing.${currentUser.firebaseUid}`]:
        val.length > 0 ? currentUser.username : null,
    }).catch(() => {});
  };

  const bumpMeta = async (previewText) => {
    const updates = {
      lastMessage: previewText,
      lastReactionText: null,
      lastSenderId: currentUser.firebaseUid,
      lastSenderName: currentUser.username,
      updatedAt: Date.now(),
      [`typing.${currentUser.firebaseUid}`]: null,
    };
    (chatMeta?.participants || []).forEach((pid) => {
      if (pid !== currentUser.firebaseUid) {
        updates[`unreadCounts.${pid}`] = increment(1);
      }
    });
    await updateDoc(doc(db, "chats", chatId), updates).catch(() => {});
  };

  // Instant optimistic send helper ("Sending..." -> "Sent")
  const sendWithOptimisticStatus = async ({
    localPreviewPayload,
    uploadFn,
    previewText,
  }) => {
    const tempId = `pending_${Date.now()}_${Math.random()}`;
    const currentReply = replyTo
      ? {
          id: replyTo.id,
          text: replyTo.text || "Media",
          senderName: replyTo.senderName,
        }
      : null;

    const tempMsg = {
      id: tempId,
      senderId: currentUser.firebaseUid,
      senderName: currentUser.username,
      senderPhoto: currentUser.photoUrl,
      replyTo: currentReply,
      reactions: {},
      viewLimit: 0,
      viewedBy: {},
      commentCount: 0,
      pinned: false,
      createdAt: Date.now(),
      status: "sending",
      ...localPreviewPayload,
    };

    setPendingMessages((prev) => [...prev, tempMsg]);
    setText("");
    setReplyTo(null);
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 60);

    try {
      const uploadedFields = uploadFn ? await uploadFn() : {};
      await addDoc(collection(db, "chats", chatId, "messages"), {
        text: tempMsg.text || "",
        senderId: currentUser.firebaseUid,
        senderName: currentUser.username,
        senderPhoto: currentUser.photoUrl,
        replyTo: currentReply,
        reactions: {},
        viewLimit: tempMsg.viewLimit || 0,
        viewedBy: {},
        commentCount: 0,
        pinned: false,
        createdAt: Date.now(),
        ...localPreviewPayload,
        ...uploadedFields,
      });
      await bumpMeta(previewText);
    } finally {
      setPendingMessages((prev) => prev.filter((p) => p.id !== tempId));
    }
  };

  const sendTextOrSticker = async (extra = {}) => {
    const clean = text.trim();
    if (!clean && !extra.stickerUrl) return;
    await sendWithOptimisticStatus({
      localPreviewPayload: { text: clean, ...extra },
      previewText: extra.stickerUrl ? "Sent a sticker" : clean,
    });
  };

  const handleSendGalleryAssets = async (assets, { caption, viewLimit }) => {
    setGalleryOpen(false);
    const localUris = assets.map((a) => a.uri);

    await sendWithOptimisticStatus({
      localPreviewPayload: {
        text: caption || "",
        imageUrl: localUris[0],
        imageUrls: localUris.length > 1 ? localUris : null,
        viewLimit: viewLimit || 0,
      },
      previewText:
        localUris.length > 1
          ? `Sent ${localUris.length} photos`
          : viewLimit
          ? `Sent a View-${viewLimit}x photo`
          : "Sent a photo",
      uploadFn: async () => {
        const uploadedUrls = [];
        for (const a of assets) {
          const u = await uploadImageToHost(a.uri);
          uploadedUrls.push(u);
        }
        return {
          imageUrl: uploadedUrls[0],
          imageUrls: uploadedUrls.length > 1 ? uploadedUrls : null,
        };
      },
    });
  };

  const handleEditedMediaSend = async (dataUrl, { caption, viewLimit }) => {
    setEditorBase64(null);
    await sendWithOptimisticStatus({
      localPreviewPayload: {
        text: caption || "",
        imageUrl: dataUrl,
        viewLimit: viewLimit || 0,
      },
      previewText: viewLimit
        ? `Sent a View-${viewLimit}x photo`
        : "Sent a photo",
      uploadFn: async () => {
        const remoteUrl = await uploadImageToHost(dataUrl, true);
        return { imageUrl: remoteUrl };
      },
    });
  };

  const handleOpenImageViewer = async (msg, clickedUrl) => {
    if (isMultiSelectMode) {
      toggleMessageSelection(msg.id);
      return;
    }

    const views = msg.viewedBy?.[currentUser.firebaseUid] || 0;
    if (msg.viewLimit > 0 && msg.senderId !== currentUser.firebaseUid) {
      if (views >= msg.viewLimit) return;
      await updateDoc(doc(db, "chats", chatId, "messages", msg.id), {
        [`viewedBy.${currentUser.firebaseUid}`]: views + 1,
      }).catch(() => {});
    }

    const targetUrl = clickedUrl || msg.imageUrl;
    const foundIdx = allChatViewerImages.findIndex(
      (x) => x.id === msg.id && x.url === targetUrl
    );
    setViewerState({
      visible: true,
      index: foundIdx >= 0 ? foundIdx : 0,
    });
  };

  const handleViewerSaveImage = async (item) => {
    if (!item?.url) return;
    try {
      const fileUri = FileSystem.documentDirectory + `educhat_${Date.now()}.jpg`;
      const { uri } = await FileSystem.downloadAsync(item.url, fileUri);
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === "granted") {
        await MediaLibrary.createAssetAsync(uri);
      }
    } catch {}
  };

  const handleViewerDeleteForMe = async (item) => {
    if (!item?.id || item.id.startsWith("pending_")) return;
    await updateDoc(doc(db, "chats", chatId, "messages", item.id), {
      [`deletedFor.${currentUser.firebaseUid}`]: true,
    }).catch(() => {});
  };

  const handleViewerUnsend = async (item) => {
    if (!item?.id || item.id.startsWith("pending_")) return;
    await deleteDoc(doc(db, "chats", chatId, "messages", item.id)).catch(
      () => {}
    );
  };

  const postCommunityComment = async () => {
    if (!commentMsg || !commentInput.trim()) return;
    await addDoc(
      collection(db, "chats", chatId, "messages", commentMsg.id, "comments"),
      {
        text: commentInput.trim(),
        senderId: currentUser.firebaseUid,
        senderName: currentUser.username,
        senderPhoto: currentUser.photoUrl,
        createdAt: Date.now(),
      }
    );
    await updateDoc(doc(db, "chats", chatId, "messages", commentMsg.id), {
      commentCount: increment(1),
    });
    setCommentInput("");
  };

  const toggleMessageSelection = (msgId) => {
    if (msgId.startsWith("pending_")) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedIds((prev) =>
      prev.includes(msgId) ? prev.filter((x) => x !== msgId) : [...prev, msgId]
    );
  };

  const deleteSelectedMessages = async () => {
    const toDelete = [...selectedIds];
    setSelectedIds([]);
    for (const mid of toDelete) {
      await deleteDoc(doc(db, "chats", chatId, "messages", mid)).catch(() => {});
    }
  };

  const handleBubblePress = async (msg) => {
    if (isMultiSelectMode) {
      toggleMessageSelection(msg.id);
      return;
    }
    const now = Date.now();
    const prev = lastTapMap.current[msg.id] || 0;
    if (now - prev < 300) {
      lastTapMap.current[msg.id] = 0;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const existingReaction = msg.reactions?.[currentUser.firebaseUid];
      if (existingReaction) {
        await applyReaction(msg, null);
      } else {
        await applyReaction(msg, defaultDoubleTapEmoji);
      }
    } else {
      lastTapMap.current[msg.id] = now;
    }
  };

  const applyReaction = async (msg, emoji) => {
    if (!msg || msg.id.startsWith("pending_")) return;
    await updateDoc(doc(db, "chats", chatId, "messages", msg.id), {
      [`reactions.${currentUser.firebaseUid}`]: emoji,
    });
    if (emoji) {
      await updateDoc(doc(db, "chats", chatId), {
        lastReactionText: `${currentUser.username} reacted ${emoji} to a message`,
        updatedAt: Date.now(),
      });
    }
    setSelectedIds([]);
    setEmojiPickerMode(null);
  };

  const saveDefaultDoubleTapEmoji = async (emoji) => {
    setDefaultDoubleTapEmoji(emoji);
    await AsyncStorage.setItem(DEFAULT_REACT_STORAGE_KEY, emoji);
    setEmojiPickerMode(null);
  };

  const handleForwardToSelectedChats = async (chosenChats) => {
    for (const targetChat of chosenChats) {
      for (const m of forwardMessages) {
        await addDoc(collection(db, "chats", targetChat.id, "messages"), {
          text: m.text || "",
          imageUrl: m.imageUrl || null,
          imageUrls: m.imageUrls || null,
          stickerUrl: m.stickerUrl || null,
          wholeBook: !!m.wholeBook,
          bookKey: m.bookKey || null,
          bookId: m.bookId || null,
          bookTitle: m.bookTitle || null,
          bookCover: m.bookCover || null,
          forwarded: true,
          senderId: currentUser.firebaseUid,
          senderName: currentUser.username,
          senderPhoto: currentUser.photoUrl,
          reactions: {},
          pinned: false,
          createdAt: Date.now(),
        });
      }
      await updateDoc(doc(db, "chats", targetChat.id), {
        lastMessage:
          forwardMessages.length > 1
            ? `Forwarded ${forwardMessages.length} messages`
            : forwardMessages[0]?.text || "Forwarded media",
        updatedAt: Date.now(),
      });
    }
    setForwardMessages([]);
    setSelectedIds([]);
  };

  const toggleBookmark = async (bookId) => {
    const exists = bookmarks.includes(bookId);
    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      bookmarks: exists ? arrayRemove(bookId) : arrayUnion(bookId),
    });
  };

  const toggleChatFlag = async (field) => {
    const val = !!chatMeta?.[field]?.[currentUser.firebaseUid];
    await updateDoc(doc(db, "chats", chatId), {
      [`${field}.${currentUser.firebaseUid}`]: !val,
    });
  };

  const updateChatTheme = async (hex) => {
    await updateDoc(doc(db, "chats", chatId), { themeColor: hex });
  };

  const saveGroupRules = async () => {
    await updateDoc(doc(db, "chats", chatId), { rules: rulesDraft.trim() });
    setRulesSavedToast(true);
    setTimeout(() => setRulesSavedToast(false), 1800);
  };

  const addStickerToNewPack = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!res.canceled) {
      const url = await uploadImageToHost(res.assets[0].uri);
      setNewPackStickers((prev) => [...prev, url]);
    }
  };

  const savePublicStickerPack = async () => {
    if (!newPackName.trim() || newPackStickers.length === 0) return;
    await addDoc(collection(db, "sticker_packs"), {
      name: newPackName.trim(),
      stickers: newPackStickers,
      createdBy: currentUser.username,
      createdAt: Date.now(),
    });
    setCreatingPack(false);
    setNewPackName("");
    setNewPackStickers([]);
  };

  const activeTypers = Object.entries(chatMeta?.typing || {})
    .filter(([uid, name]) => uid !== currentUser.firebaseUid && !!name)
    .map(([, name]) => name);

  const isOnlineNow =
    otherUserLive?.lastActive &&
    Date.now() - otherUserLive.lastActive < 120000;

  const statusText =
    activeTypers.length > 0
      ? `${activeTypers.join(", ")} is typing...`
      : type === "DIRECT" && otherUserLive?.lastActive
      ? formatLastOnline(otherUserLive.lastActive)
      : type === "GROUP" || type === "COMMUNITY"
      ? `${(chatMeta?.participants || []).length} members${
          type === "COMMUNITY" && chatMeta?.privacy
            ? ` • ${chatMeta.privacy}`
            : ""
        }`
      : type;

  const pinnedMessages = visibleMessages.filter((m) => m.pinned);
  const linkedSyllabusItems = allSyllabus.filter((s) =>
    (chatMeta?.linkedSyllabusIds || []).includes(s.id)
  );

  const sharedMedia = visibleMessages.filter(
    (m) => m.imageUrl && !m.bookId && (!m.viewLimit || m.viewLimit === 0)
  );
  const sharedLinks = visibleMessages.filter((m) =>
    (m.text || "").includes("http")
  );
  const sharedBooks = visibleMessages.filter((m) => m.bookId);

  const otherSeenTs = otherUid ? chatMeta?.seenBy?.[otherUid] : 0;

  return (
    <View style={styles.container}>
      <ChatWallpaperSvg />

      {/* Top Bar */}
      {isMultiSelectMode ? (
        <View style={[styles.selectHeader, { borderBottomColor: themeColor }]}>
          <TouchableOpacity
            onPress={() => setSelectedIds([])}
            style={{ padding: 6 }}
          >
            <X color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <Text style={styles.selectCount}>{selectedIds.length} Selected</Text>
          <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
            {singleSelectedMsg && (
              <>
                <TouchableOpacity
                  onPress={() => {
                    setReplyTo(singleSelectedMsg);
                    setSelectedIds([]);
                  }}
                >
                  <Reply color="#FFFFFF" size={20} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    await updateDoc(
                      doc(
                        db,
                        "chats",
                        chatId,
                        "messages",
                        singleSelectedMsg.id
                      ),
                      { pinned: !singleSelectedMsg.pinned }
                    );
                    setSelectedIds([]);
                  }}
                >
                  <Pin color={themeColor} size={20} />
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity
              onPress={() => {
                const msgs = visibleMessages.filter((m) =>
                  selectedIds.includes(m.id)
                );
                setForwardMessages(msgs);
              }}
            >
              <Forward color={themeColor} size={21} />
            </TouchableOpacity>
            <TouchableOpacity onPress={deleteSelectedMessages}>
              <Trash2 color="#EF4444" size={21} />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={[styles.curvedHeader, { backgroundColor: themeColor }]}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.headerIconBtn}
          >
            <ArrowLeft color="#FFFFFF" size={22} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerProfileTap}
            onPress={() => setInfoOpen(true)}
          >
            <View style={{ position: "relative" }}>
              <Image
                source={
                  otherPhoto
                    ? { uri: otherPhoto }
                    : require("../../assets/icon.png")
                }
                style={styles.headerPfp}
              />
              {isOnlineNow && <View style={styles.headerOnlineDot} />}
            </View>

            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {title}
                </Text>
                {otherUserLive?.isVerified && (
                  <BadgeCheck color="#FFFFFF" fill="#0084FF" size={16} />
                )}
              </View>
              <Text style={styles.headerSub} numberOfLines={1}>
                {statusText}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => setDotsMenuOpen(true)}
          >
            <MoreHorizontal color="#FFFFFF" size={22} />
          </TouchableOpacity>
        </View>
      )}

      {/* Quick Reaction Bar */}
      {singleSelectedMsg && (
        <View style={styles.quickReactBar}>
          {QUICK_REACT_BAR.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={styles.reactChip}
              onPress={() => applyReaction(singleSelectedMsg, emoji)}
            >
              <Text style={{ fontSize: 20 }}>{emoji}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.plusReactBtn, { backgroundColor: themeColor }]}
            onPress={() => setEmojiPickerMode("REACT")}
          >
            <Plus color="#FFFFFF" size={18} />
          </TouchableOpacity>
        </View>
      )}

      {/* Linked Syllabus Strip */}
      {type === "COMMUNITY" && linkedSyllabusItems.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.syllabusStrip}
        >
          {linkedSyllabusItems.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={[styles.syllabusPill, { borderColor: themeColor }]}
              onPress={() =>
                navigation.navigate("MainTabs", {
                  screen: "Syllabus",
                  params: { openItemId: item.id },
                })
              }
            >
              <BookOpen color={themeColor} size={14} />
              <Text style={styles.syllabusPillText}>{item.title}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Pinned Banner */}
      {pinnedMessages.length > 0 && (
        <View style={styles.pinnedBar}>
          <Pin color={themeColor} size={14} />
          <Text style={styles.pinnedText} numberOfLines={1}>
            Pinned: {pinnedMessages[pinnedMessages.length - 1].text || "Media"}
          </Text>
        </View>
      )}

      {/* Messages List */}
      <FlatList
        ref={flatListRef}
        data={visibleMessages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 14, paddingBottom: 24 }}
        onScroll={(e) => {
          const { layoutMeasurement, contentOffset, contentSize } =
            e.nativeEvent;
          const nearBottom =
            layoutMeasurement.height + contentOffset.y >=
            contentSize.height - 80;
          setIsAtBottom(nearBottom);
          if (nearBottom) setHasNewBelow(false);
        }}
        scrollEventThrottle={100}
        renderItem={({ item, index }) => {
          const isMe = item.senderId === currentUser.firebaseUid;
          const isSelected = selectedIds.includes(item.id);
          const isPending = item.status === "sending";
          const reactionValues = Object.values(item.reactions || {}).filter(
            Boolean
          );
          const myViews = item.viewedBy?.[currentUser.firebaseUid] || 0;
          const isExpired =
            item.viewLimit > 0 && !isMe && myViews >= item.viewLimit;

          const multiImgs =
            item.imageUrls && item.imageUrls.length > 1 ? item.imageUrls : null;

          const isLastMessage = index === visibleMessages.length - 1;
          const isSeenByOther =
            !isPending &&
            isMe &&
            otherSeenTs &&
            otherSeenTs >= item.createdAt;

          return (
            <Swipeable
              activeOffsetX={[-20, 20]}
              failOffsetY={[-12, 12]}
              friction={1.6}
              renderLeftActions={() => (
                <View style={styles.swipeIcon}>
                  <Reply color={themeColor} size={20} />
                </View>
              )}
              onSwipeableLeftOpen={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setReplyTo(item);
              }}
              renderRightActions={() => (
                <View style={styles.swipeIcon}>
                  <Forward color={themeColor} size={20} />
                </View>
              )}
              onSwipeableRightOpen={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setForwardMessages([item]);
              }}
            >
              <View style={{ marginBottom: 14 }}>
                <Text
                  style={[
                    styles.bubbleTimeLabel,
                    isMe ? { alignSelf: "flex-end" } : { marginLeft: 40 },
                  ]}
                >
                  {formatBubbleTime(item.createdAt)}
                </Text>

                <TouchableOpacity
                  activeOpacity={0.92}
                  onPress={() => handleBubblePress(item)}
                  onLongPress={() => toggleMessageSelection(item.id)}
                  style={[
                    styles.msgRow,
                    isMe && { justifyContent: "flex-end" },
                    isSelected && styles.selectedRowHighlight,
                  ]}
                >
                  {isMultiSelectMode && (
                    <View
                      style={[
                        styles.rowCheck,
                        isSelected && {
                          backgroundColor: themeColor,
                          borderColor: themeColor,
                        },
                      ]}
                    >
                      {isSelected && <Check color="#FFFFFF" size={12} />}
                    </View>
                  )}

                  {!isMe && (
                    <TouchableOpacity
                      onPress={() =>
                        item.senderPhoto &&
                        setPfpModal({
                          visible: true,
                          url: item.senderPhoto,
                          name: item.senderName,
                        })
                      }
                    >
                      <Image
                        source={
                          item.senderPhoto
                            ? { uri: item.senderPhoto }
                            : require("../../assets/icon.png")
                        }
                        style={styles.msgAvatar}
                      />
                    </TouchableOpacity>
                  )}

                  <View style={{ maxWidth: "78%" }}>
                    <View
                      style={[
                        styles.bubble,
                        isMe
                          ? [styles.myBubble, { backgroundColor: themeColor }]
                          : styles.otherBubble,
                        item.stickerUrl && {
                          backgroundColor: "transparent",
                          borderWidth: 0,
                          padding: 2,
                        },
                        (multiImgs ||
                          (item.imageUrl &&
                            !item.text &&
                            !item.viewLimit &&
                            !item.bookId)) && {
                          padding: 0,
                          overflow: "hidden",
                          borderWidth: 0,
                          backgroundColor: "transparent",
                        },
                      ]}
                    >
                      {item.forwarded && (
                        <Text style={styles.forwardedLabel}>Forwarded</Text>
                      )}
                      {!isMe && type !== "DIRECT" && (
                        <Text
                          style={[styles.senderName, { color: themeColor }]}
                        >
                          {item.senderName}
                        </Text>
                      )}

                      {item.replyTo && (
                        <View style={styles.replyPreview}>
                          <Text style={styles.replyAuthor}>
                            {item.replyTo.senderName}
                          </Text>
                          <Text style={styles.replyBody} numberOfLines={1}>
                            {item.replyTo.text}
                          </Text>
                        </View>
                      )}

                      {item.stickerUrl && (
                        <Image
                          source={{ uri: item.stickerUrl }}
                          style={styles.stickerImg}
                        />
                      )}

                      {/* Shared Whole Book OR Single Chapter Card */}
                      {item.bookId && (
                        <TouchableOpacity
                          style={styles.bookBubbleCard}
                          onLongPress={() => toggleMessageSelection(item.id)}
                          onPress={() => {
                            if (isMultiSelectMode)
                              return toggleMessageSelection(item.id);
                            navigation.navigate("MainTabs", {
                              screen: "Syllabus",
                              params:
                                item.wholeBook && item.bookKey
                                  ? { openBookKey: item.bookKey }
                                  : { openItemId: item.bookId },
                            });
                          }}
                        >
                          <Image
                            source={{ uri: item.bookCover || item.imageUrl }}
                            style={styles.bookBubbleCover}
                          />
                          <View style={styles.bookBubbleFooter}>
                            <View style={{ flex: 1 }}>
                              <Text
                                style={styles.bookBubbleTitle}
                                numberOfLines={1}
                              >
                                {item.bookTitle}
                              </Text>
                              <Text
                                style={[
                                  styles.bookBubbleSub,
                                  { color: themeColor },
                                ]}
                              >
                                {item.wholeBook
                                  ? "Tap to view full book"
                                  : "Tap to read chapter"}
                              </Text>
                            </View>
                            <TouchableOpacity
                              onPress={() => toggleBookmark(item.bookId)}
                              style={{ padding: 6 }}
                            >
                              <Bookmark
                                color={themeColor}
                                fill={
                                  bookmarks.includes(item.bookId)
                                    ? themeColor
                                    : "none"
                                }
                                size={18}
                              />
                            </TouchableOpacity>
                          </View>
                        </TouchableOpacity>
                      )}

                      {multiImgs ? (
                        <View style={styles.multiImgGrid}>
                          {multiImgs.map((u, idx) => (
                            <TouchableOpacity
                              key={idx}
                              style={styles.multiImgCell}
                              onLongPress={() =>
                                toggleMessageSelection(item.id)
                              }
                              onPress={() => handleOpenImageViewer(item, u)}
                            >
                              <Image
                                source={{ uri: u }}
                                style={styles.borderlessImg}
                              />
                            </TouchableOpacity>
                          ))}
                        </View>
                      ) : (
                        item.imageUrl &&
                        !item.bookId &&
                        (item.viewLimit > 0 ? (
                          <TouchableOpacity
                            style={[
                              styles.instaViewOnceCapsule,
                              isExpired && { opacity: 0.45 },
                            ]}
                            onLongPress={() => toggleMessageSelection(item.id)}
                            onPress={() =>
                              handleOpenImageViewer(item, item.imageUrl)
                            }
                            disabled={isExpired}
                          >
                            <View
                              style={[
                                styles.viewOnceDashedCircle,
                                {
                                  borderColor: isExpired
                                    ? "#64748B"
                                    : "#FFFFFF",
                                },
                              ]}
                            >
                              <Text style={styles.viewOnceDigit}>
                                {isExpired ? "✓" : item.viewLimit}
                              </Text>
                            </View>
                            <Text style={styles.viewOnceLabel}>
                              {isExpired
                                ? "Opened"
                                : item.viewLimit === 1
                                ? "View photo"
                                : `View photo (${Math.max(
                                    0,
                                    item.viewLimit - myViews
                                  )} left)`}
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity
                            onLongPress={() => toggleMessageSelection(item.id)}
                            onPress={() =>
                              handleOpenImageViewer(item, item.imageUrl)
                            }
                          >
                            <Image
                              source={{ uri: item.imageUrl }}
                              style={styles.instaMediaImg}
                            />
                          </TouchableOpacity>
                        ))
                      )}

                      {item.text ? (
                        <Text style={styles.msgText}>{item.text}</Text>
                      ) : null}

                      {type === "COMMUNITY" && !isPending && (
                        <TouchableOpacity
                          style={styles.commentTriggerRow}
                          onPress={() => setCommentMsg(item)}
                        >
                          <MessageSquare color="#93C5FD" size={14} />
                          <Text style={styles.commentTriggerText}>
                            {item.commentCount || 0} Comments
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {reactionValues.length > 0 && (
                      <TouchableOpacity
                        onPress={() => applyReaction(item, null)}
                        style={[
                          styles.instaReactionBubble,
                          isMe
                            ? { alignSelf: "flex-end", marginRight: 8 }
                            : { alignSelf: "flex-start", marginLeft: 8 },
                        ]}
                      >
                        <Text style={{ fontSize: 13 }}>
                          {reactionValues.slice(0, 5).join(" ")}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {/* Instant Sending... -> Sent / Seen Status Label */}
                    {isMe && (isPending || isLastMessage) && (
                      <Text
                        style={[
                          styles.statusReceiptLabel,
                          isPending && { color: themeColor },
                        ]}
                      >
                        {isPending
                          ? "Sending..."
                          : isSeenByOther
                          ? "Seen"
                          : "Sent"}
                      </Text>
                    )}
                  </View>
                </TouchableOpacity>
              </View>
            </Swipeable>
          );
        }}
      />

      {/* Jump-to-Latest Down Arrow */}
      {(!isAtBottom || hasNewBelow) && (
        <TouchableOpacity
          style={[styles.jumpDownBtn, { borderColor: themeColor }]}
          onPress={() => {
            flatListRef.current?.scrollToEnd({ animated: true });
            setHasNewBelow(false);
          }}
        >
          <ChevronDown color="#FFFFFF" size={22} />
          {hasNewBelow && (
            <View style={[styles.newDot, { backgroundColor: themeColor }]} />
          )}
        </TouchableOpacity>
      )}

      {/* Reply Bar */}
      {replyTo && (
        <View style={styles.replyingBar}>
          <Text style={{ color: themeColor, fontSize: 12 }} numberOfLines={1}>
            Replying to {replyTo.senderName}: {replyTo.text || "Media"}
          </Text>
          <TouchableOpacity onPress={() => setReplyTo(null)}>
            <Text style={{ color: "#94A3B8", fontWeight: "700" }}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Slide-Up Options Floating Above Rotating + Icon */}
      {attachMenuOpen && !isInputLocked && (
        <Animated.View
          style={[
            styles.slideUpAttachMenu,
            {
              opacity: attachSlide,
              transform: [{ translateY: attachTranslateY }],
            },
          ]}
        >
          <TouchableOpacity
            style={styles.attachOptionRow}
            onPress={() => {
              closeAttachMenu();
              setCameraOpen(true);
            }}
          >
            <Camera color={themeColor} size={18} />
            <Text style={styles.attachOptionText}>Camera</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.attachOptionRow}
            onPress={() => {
              closeAttachMenu();
              setGalleryOpen(true);
            }}
          >
            <ImageIcon color={themeColor} size={18} />
            <Text style={styles.attachOptionText}>Gallery</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.attachOptionRow,
              type !== "COMMUNITY" && { borderBottomWidth: 0 },
            ]}
            onPress={() => {
              closeAttachMenu();
              setStickerSheetOpen(true);
            }}
          >
            <Smile color={themeColor} size={18} />
            <Text style={styles.attachOptionText}>Stickers</Text>
          </TouchableOpacity>

          {type === "COMMUNITY" && (
            <TouchableOpacity
              style={[styles.attachOptionRow, { borderBottomWidth: 0 }]}
              onPress={() => {
                closeAttachMenu();
                setSyllabusLinkSheet(true);
              }}
            >
              <Link2 color={themeColor} size={18} />
              <Text style={styles.attachOptionText}>Link Syllabus</Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      )}

      {/* Bottom Input Bar OR Admin-Only Locked Banner */}
      {isInputLocked ? (
        <View style={styles.readOnlyBar}>
          <Text style={{ color: "#94A3B8", fontSize: 12 }}>
            {isGroupRestricted
              ? "Only group admins can send messages"
              : "Only selected creators can post • Tap Comments on any post to reply"}
          </Text>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <TouchableOpacity
            style={styles.plusCircleBtn}
            onPress={toggleAttachMenu}
          >
            <Animated.View style={{ transform: [{ rotate: attachSpin }] }}>
              <Plus color="#FFFFFF" size={20} />
            </Animated.View>
          </TouchableOpacity>

          <View style={styles.pillInputWrap}>
            <TextInput
              style={styles.pillInput}
              placeholder="Type Message"
              placeholderTextColor="#64748B"
              value={text}
              onChangeText={handleTyping}
            />
            <TouchableOpacity
              onPress={() => setStickerSheetOpen(true)}
              style={{ padding: 4 }}
            >
              <Smile color="#94A3B8" size={20} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: themeColor }]}
            onPress={() => sendTextOrSticker()}
          >
            <CustomSendSvg />
          </TouchableOpacity>
        </View>
      )}

      {/* 3-Dots Quick Chat Settings Sheet (ONLY place for Change Double-Tap Reaction Emoji) */}
      <HalfBottomSheet
        visible={dotsMenuOpen}
        onClose={() => setDotsMenuOpen(false)}
        title="Quick Chat Settings"
      >
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            toggleChatFlag("pinnedBy");
            setDotsMenuOpen(false);
          }}
        >
          <Pin color={themeColor} size={20} />
          <Text style={styles.sheetRowText}>
            {chatMeta?.pinnedBy?.[currentUser.firebaseUid]
              ? "Unpin Chat"
              : "Pin Chat"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            toggleChatFlag("mutedBy");
            setDotsMenuOpen(false);
          }}
        >
          <BellOff color={themeColor} size={20} />
          <Text style={styles.sheetRowText}>
            {chatMeta?.mutedBy?.[currentUser.firebaseUid]
              ? "Unmute Messages"
              : "Mute Messages"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            toggleChatFlag("generalBy");
            setDotsMenuOpen(false);
          }}
        >
          <FolderInput color={themeColor} size={20} />
          <Text style={styles.sheetRowText}>
            {chatMeta?.generalBy?.[currentUser.firebaseUid]
              ? "Move to Primary"
              : "Move to General"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            setDotsMenuOpen(false);
            setEmojiPickerMode("DEFAULT_SETTING");
          }}
        >
          <Text style={{ fontSize: 20 }}>{defaultDoubleTapEmoji}</Text>
          <Text style={styles.sheetRowText}>
            Change Double-Tap Reaction Emoji
          </Text>
        </TouchableOpacity>
      </HalfBottomSheet>

      {/* Hardcoded Full Emoji Picker */}
      <HalfBottomSheet
        visible={!!emojiPickerMode}
        onClose={() => setEmojiPickerMode(null)}
        title={
          emojiPickerMode === "DEFAULT_SETTING"
            ? "Choose Default Double-Tap Emoji"
            : "Choose Reaction Emoji"
        }
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ maxHeight: 38, marginBottom: 10 }}
        >
          {EMOJI_CATEGORIES.map((cat, idx) => (
            <TouchableOpacity
              key={cat.title}
              style={[
                styles.catPill,
                emojiCategoryIdx === idx && {
                  backgroundColor: themeColor,
                  borderColor: themeColor,
                },
              ]}
              onPress={() => setEmojiCategoryIdx(idx)}
            >
              <Text
                style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "700" }}
              >
                {cat.title}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <ScrollView>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(EMOJI_CATEGORIES[emojiCategoryIdx]?.emojis || []).map((em, i) => (
              <TouchableOpacity
                key={`${em}_${i}`}
                style={styles.emojiGridCell}
                onPress={() => {
                  if (emojiPickerMode === "DEFAULT_SETTING") {
                    saveDefaultDoubleTapEmoji(em);
                  } else {
                    applyReaction(singleSelectedMsg, em);
                  }
                }}
              >
                <Text style={{ fontSize: 25 }}>{em}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </HalfBottomSheet>

      {/* Community Comments Half-Sheet */}
      <HalfBottomSheet
        visible={!!commentMsg}
        onClose={() => setCommentMsg(null)}
        title={`Comments (${commentsList.length})`}
      >
        <FlatList
          data={commentsList}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingBottom: 60 }}
          renderItem={({ item }) => (
            <View style={styles.commentRow}>
              <Image
                source={{ uri: item.senderPhoto }}
                style={styles.commentAvatar}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.commentAuthor}>{item.senderName}</Text>
                <Text style={styles.commentBody}>{item.text}</Text>
              </View>
            </View>
          )}
        />
        <View style={styles.commentInputBar}>
          <TextInput
            style={styles.commentField}
            placeholder="Write a comment..."
            placeholderTextColor="#64748B"
            value={commentInput}
            onChangeText={setCommentInput}
          />
          <TouchableOpacity
            style={[styles.commentPostBtn, { backgroundColor: themeColor }]}
            onPress={postCommunityComment}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
              Post
            </Text>
          </TouchableOpacity>
        </View>
      </HalfBottomSheet>

      {/* Top-Bar Click: Curved Theme Card Chat Details + Group Rules/Admins + Members List + Shared Media/Links/Books */}
      <Modal
        visible={infoOpen}
        animationType="slide"
        onRequestClose={() => setInfoOpen(false)}
      >
        <View style={styles.infoContainer}>
          <ScrollView contentContainerStyle={{ paddingBottom: 36 }}>
            <View
              style={[
                styles.infoCurvedHero,
                { backgroundColor: themeColor },
              ]}
            >
              <View style={styles.infoTopNav}>
                <TouchableOpacity
                  onPress={() => setInfoOpen(false)}
                  style={{ padding: 6 }}
                >
                  <ArrowLeft color="#FFFFFF" size={22} />
                </TouchableOpacity>
                <Text style={styles.infoHeaderTitle}>Chat Settings & Media</Text>
              </View>

              <View style={{ alignItems: "center", marginTop: 6 }}>
                <TouchableOpacity
                  onPress={() =>
                    otherPhoto &&
                    setPfpModal({
                      visible: true,
                      url: otherPhoto,
                      name: title,
                    })
                  }
                >
                  <Image
                    source={
                      otherPhoto
                        ? { uri: otherPhoto }
                        : require("../../assets/icon.png")
                    }
                    style={styles.bigPfp}
                  />
                </TouchableOpacity>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.infoName}>{title}</Text>
                  {otherUserLive?.isVerified && (
                    <BadgeCheck color="#FFFFFF" fill="#0084FF" size={20} />
                  )}
                </View>
                <Text style={styles.infoSub}>{statusText}</Text>
                {chatMeta?.description ? (
                  <Text style={styles.infoDesc}>{chatMeta.description}</Text>
                ) : null}
              </View>
            </View>

            <View style={{ paddingHorizontal: 18, paddingTop: 18 }}>
              {/* Custom Chat Themes */}
              <Text style={styles.settingGroupLabel}>CUSTOM CHAT THEME</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 18 }}
              >
                {CHAT_THEMES.map((th) => (
                  <TouchableOpacity
                    key={th.color}
                    style={[
                      styles.themeSwatchPill,
                      themeColor === th.color && { borderColor: "#FFFFFF" },
                    ]}
                    onPress={() => updateChatTheme(th.color)}
                  >
                    <View
                      style={[
                        styles.themeDot,
                        { backgroundColor: th.color },
                      ]}
                    />
                    <Text
                      style={{
                        color: "#FFFFFF",
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      {th.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Quick Settings Row */}
              <View style={styles.settingsRow}>
                <TouchableOpacity
                  style={styles.settingChip}
                  onPress={() => toggleChatFlag("mutedBy")}
                >
                  <BellOff color={themeColor} size={18} />
                  <Text style={styles.settingChipText}>
                    {chatMeta?.mutedBy?.[currentUser.firebaseUid]
                      ? "Unmute"
                      : "Mute"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.settingChip}
                  onPress={() => toggleChatFlag("generalBy")}
                >
                  <FolderInput color={themeColor} size={18} />
                  <Text style={styles.settingChipText}>
                    {chatMeta?.generalBy?.[currentUser.firebaseUid]
                      ? "Primary"
                      : "General"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.settingChip}
                  onPress={() => toggleChatFlag("pinnedBy")}
                >
                  <Pin color={themeColor} size={18} />
                  <Text style={styles.settingChipText}>
                    {chatMeta?.pinnedBy?.[currentUser.firebaseUid]
                      ? "Unpin"
                      : "Pin"}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Group Settings, Rules, and Group / Community Members List */}
              {(type === "GROUP" || type === "COMMUNITY") && (
                <View style={{ marginBottom: 18 }}>
                  {type === "GROUP" && isGroupAdmin && (
                    <View style={styles.groupAdminBox}>
                      <Text style={styles.settingGroupLabel}>
                        GROUP SETTINGS & RULES
                      </Text>

                      <View style={styles.switchRow}>
                        <Text style={styles.switchLabel}>
                          Only Admins Can Send Messages
                        </Text>
                        <Switch
                          value={!!chatMeta?.onlyAdminsCanSend}
                          onValueChange={(val) =>
                            updateDoc(doc(db, "chats", chatId), {
                              onlyAdminsCanSend: val,
                            })
                          }
                          trackColor={{ false: "#1E293B", true: themeColor }}
                          thumbColor="#FFFFFF"
                        />
                      </View>

                      <TextInput
                        style={styles.rulesInput}
                        placeholder="Write group rules..."
                        placeholderTextColor="#64748B"
                        value={rulesDraft}
                        onChangeText={setRulesDraft}
                        multiline
                      />
                      <TouchableOpacity
                        style={[
                          styles.saveRulesBtn,
                          { backgroundColor: themeColor },
                        ]}
                        onPress={saveGroupRules}
                      >
                        <Text
                          style={{
                            color: "#FFFFFF",
                            fontWeight: "700",
                            fontSize: 13,
                          }}
                        >
                          {rulesSavedToast ? "Rules Saved ✓" : "Save Rules"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {chatMeta?.rules ? (
                    <View style={styles.rulesDisplayBox}>
                      <Text style={styles.settingGroupLabel}>RULES</Text>
                      <Text style={{ color: "#CBD5E1", fontSize: 13 }}>
                        {chatMeta.rules}
                      </Text>
                    </View>
                  ) : null}

                  <Text style={styles.settingGroupLabel}>
                    MEMBERS ({(chatMeta?.participants || []).length})
                  </Text>
                  {(chatMeta?.participants || []).map((uid) => {
                    const u = allUsersMap[uid];
                    if (!u) return null;
                    const memberIsOwner =
                      uid === (chatMeta?.adminId || adminId);
                    const memberIsAdmin = groupAdminsList.includes(uid);
                    const memberCanPostComm = specialPosters.includes(uid);

                    return (
                      <View key={uid} style={styles.memberRow}>
                        <Image
                          source={{ uri: u.photoUrl }}
                          style={styles.memberRowAvatar}
                        />
                        <View style={{ flex: 1 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <Text style={styles.memberRowName}>
                              {u.username}
                            </Text>
                            {u.isVerified && (
                              <BadgeCheck color="#0084FF" size={14} />
                            )}
                          </View>
                          <Text style={styles.memberRowSub}>
                            {memberIsOwner
                              ? "Owner"
                              : type === "GROUP" && memberIsAdmin
                              ? "Group Admin"
                              : type === "COMMUNITY" && memberCanPostComm
                              ? "Allowed Poster"
                              : u.customUid}
                          </Text>
                        </View>

                        {/* Group Owner can promote/demote Admins */}
                        {type === "GROUP" && isGroupOwner && !memberIsOwner && (
                          <TouchableOpacity
                            style={[
                              styles.roleToggleBtn,
                              {
                                backgroundColor: memberIsAdmin
                                  ? "#0B111A"
                                  : themeColor,
                                borderColor: themeColor,
                              },
                            ]}
                            onPress={() =>
                              updateDoc(doc(db, "chats", chatId), {
                                groupAdmins: memberIsAdmin
                                  ? arrayRemove(uid)
                                  : arrayUnion(uid),
                              })
                            }
                          >
                            <ShieldCheck color="#FFFFFF" size={13} />
                            <Text style={styles.roleToggleText}>
                              {memberIsAdmin ? "Remove Admin" : "Make Admin"}
                            </Text>
                          </TouchableOpacity>
                        )}

                        {/* Community Owner can grant/revoke Special Poster permission */}
                        {type === "COMMUNITY" &&
                          isGroupOwner &&
                          !memberIsOwner && (
                            <TouchableOpacity
                              style={[
                                styles.roleToggleBtn,
                                {
                                  backgroundColor: memberCanPostComm
                                    ? "#0B111A"
                                    : themeColor,
                                  borderColor: themeColor,
                                },
                              ]}
                              onPress={() =>
                                updateDoc(doc(db, "chats", chatId), {
                                  specialAdmins: memberCanPostComm
                                    ? arrayRemove(uid)
                                    : arrayUnion(uid),
                                })
                              }
                            >
                              <ShieldCheck color="#FFFFFF" size={13} />
                              <Text style={styles.roleToggleText}>
                                {memberCanPostComm ? "Revoke Post" : "Allow Post"}
                              </Text>
                            </TouchableOpacity>
                          )}
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Shared Media / Links / Books Tabs */}
              <View style={styles.sharedTabs}>
                {["MEDIA", "LINKS", "BOOKS"].map((tab) => (
                  <TouchableOpacity
                    key={tab}
                    style={[
                      styles.sharedTabBtn,
                      infoTab === tab && { backgroundColor: themeColor },
                    ]}
                    onPress={() => setInfoTab(tab)}
                  >
                    <Text
                      style={[
                        styles.sharedTabText,
                        infoTab === tab && { color: "#FFFFFF" },
                      ]}
                    >
                      {tab}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {infoTab === "MEDIA" && (
                <View style={styles.mediaGrid}>
                  {sharedMedia.map((m) => (
                    <View key={m.id} style={styles.mediaTile}>
                      <TouchableOpacity
                        style={{ flex: 1 }}
                        onPress={() => {
                          setInfoOpen(false);
                          handleOpenImageViewer(m, m.imageUrl);
                        }}
                      >
                        <Image
                          source={{ uri: m.imageUrl }}
                          style={{ width: "100%", height: "100%" }}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.tileDeleteBtn}
                        onPress={() => setMediaToDelete(m)}
                      >
                        <Trash2 color="#FFFFFF" size={13} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {infoTab === "LINKS" && (
                <View style={{ width: "100%" }}>
                  {sharedLinks.map((m) => (
                    <View key={m.id} style={styles.linkCard}>
                      <Text style={{ color: themeColor, fontSize: 13 }}>
                        {m.text}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {infoTab === "BOOKS" && (
                <View style={{ width: "100%", gap: 10 }}>
                  {sharedBooks.map((m) => (
                    <View key={m.id} style={styles.sharedBookRow}>
                      <TouchableOpacity
                        style={{ flex: 1 }}
                        onPress={() => {
                          setInfoOpen(false);
                          navigation.navigate("MainTabs", {
                            screen: "Syllabus",
                            params:
                              m.wholeBook && m.bookKey
                                ? { openBookKey: m.bookKey }
                                : { openItemId: m.bookId },
                          });
                        }}
                      >
                        <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                          {m.bookTitle}
                        </Text>
                        <Text style={{ color: themeColor, fontSize: 12 }}>
                          Tap to open book
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{ padding: 8 }}
                        onPress={() => setMediaToDelete(m)}
                      >
                        <Trash2 color="#EF4444" size={18} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!mediaToDelete}
        title="Delete Shared Item"
        message="Remove this shared item from the chat permanently?"
        confirmText="Delete"
        danger
        onConfirm={async () => {
          await deleteDoc(
            doc(db, "chats", chatId, "messages", mediaToDelete.id)
          );
          setMediaToDelete(null);
        }}
        onCancel={() => setMediaToDelete(null)}
      />

      {/* WhatsApp Camera Modal */}
      <WhatsAppCameraModal
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={(b64) => {
          setCameraOpen(false);
          setEditorBase64(b64);
        }}
        onOpenGallery={() => {
          setCameraOpen(false);
          setGalleryOpen(true);
        }}
      />

      {/* WhatsApp Multi-Select Gallery Grid Modal */}
      <WhatsAppGalleryModal
        visible={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        onSendAssets={handleSendGalleryAssets}
        onEditSingleAsset={async (asset) => {
          setGalleryOpen(false);
          try {
            const info = await MediaLibrary.getAssetInfoAsync(asset.id);
            const localUri = info.localUri || asset.uri;
            const b64 = await FileSystem.readAsStringAsync(localUri, {
              encoding: FileSystem.EncodingType.Base64,
            });
            setEditorBase64(b64);
          } catch {}
        }}
      />

      {/* WhatsApp Image & Note Editor Modal */}
      <MediaEditorModal
        visible={!!editorBase64}
        base64Image={editorBase64}
        recipientName={title}
        onClose={() => setEditorBase64(null)}
        onSend={handleEditedMediaSend}
      />

      {/* Clean Fullscreen Image Viewer */}
      <FullscreenImageViewerModal
        visible={viewerState.visible}
        images={allChatViewerImages}
        initialIndex={viewerState.index}
        currentUserId={currentUser.firebaseUid}
        onClose={() => setViewerState({ visible: false, index: 0 })}
        onSaveImage={handleViewerSaveImage}
        onDeleteForMe={handleViewerDeleteForMe}
        onUnsend={handleViewerUnsend}
      />

      <InstagramShareSheet
        visible={forwardMessages.length > 0}
        onClose={() => setForwardMessages([])}
        title={`Forward (${forwardMessages.length})`}
        chats={myChats}
        currentUserId={currentUser.firebaseUid}
        onSendToSelected={handleForwardToSelectedChats}
      />

      {/* Public Sticker Drawer */}
      <HalfBottomSheet
        visible={stickerSheetOpen}
        onClose={() => {
          setStickerSheetOpen(false);
          setCreatingPack(false);
        }}
        title={creatingPack ? "Create Public Sticker Pack" : "Public Stickers"}
      >
        {creatingPack ? (
          <View style={{ gap: 10 }}>
            <TextInput
              style={styles.packInput}
              placeholder="Sticker Pack Name"
              placeholderTextColor="#64748B"
              value={newPackName}
              onChangeText={setNewPackName}
            />
            <TouchableOpacity
              style={[styles.addStickerBtn, { borderColor: themeColor }]}
              onPress={addStickerToNewPack}
            >
              <Plus color={themeColor} size={18} />
              <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                Add Sticker Image ({newPackStickers.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.savePackBtn, { backgroundColor: themeColor }]}
              onPress={savePublicStickerPack}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                Save Pack for Everyone
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <TouchableOpacity
              style={styles.createPackTrigger}
              onPress={() => setCreatingPack(true)}
            >
              <Plus color={themeColor} size={16} />
              <Text
                style={{ color: themeColor, fontWeight: "700", fontSize: 13 }}
              >
                Create New Sticker Pack
              </Text>
            </TouchableOpacity>
            <ScrollView>
              {stickerPacks.map((pack) => (
                <View key={pack.id} style={{ marginBottom: 14 }}>
                  <Text
                    style={{
                      color: "#94A3B8",
                      fontSize: 12,
                      fontWeight: "700",
                      marginBottom: 6,
                    }}
                  >
                    {pack.name} • by {pack.createdBy}
                  </Text>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}
                  >
                    {(pack.stickers || []).map((url, idx) => (
                      <TouchableOpacity
                        key={idx}
                        onPress={() => {
                          setStickerSheetOpen(false);
                          sendTextOrSticker({ stickerUrl: url });
                        }}
                      >
                        <Image
                          source={{ uri: url }}
                          style={{ width: 68, height: 68, borderRadius: 10 }}
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        )}
      </HalfBottomSheet>

      {/* Link Syllabus Sheet */}
      <HalfBottomSheet
        visible={syllabusLinkSheet}
        onClose={() => setSyllabusLinkSheet(false)}
        title="Link Syllabus to Community"
      >
        <FlatList
          data={allSyllabus}
          keyExtractor={(s) => s.id}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.forwardItem}
              onPress={async () => {
                await updateDoc(doc(db, "chats", chatId), {
                  linkedSyllabusIds: arrayUnion(item.id),
                });
                setSyllabusLinkSheet(false);
              }}
            >
              <Text style={styles.forwardName}>{item.title}</Text>
              <Text style={[styles.forwardSend, { color: themeColor }]}>
                Link
              </Text>
            </TouchableOpacity>
          )}
        />
      </HalfBottomSheet>

      <FullPfpModal
        visible={pfpModal.visible}
        imageUrl={pfpModal.url}
        name={pfpModal.name}
        onClose={() => setPfpModal({ visible: false, url: "", name: "" })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  curvedHeader: {
    paddingTop: 42,
    paddingBottom: 14,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  headerIconBtn: { padding: 8 },
  headerProfileTap: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 10,
  },
  headerPfp: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  headerOnlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  headerTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  headerSub: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 1,
  },
  selectHeader: {
    paddingTop: 44,
    paddingBottom: 12,
    paddingHorizontal: 14,
    backgroundColor: "#07192E",
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  selectCount: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    flex: 1,
    marginLeft: 10,
  },
  quickReactBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#0B111A",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  reactChip: { padding: 6, borderRadius: 16, backgroundColor: "#000000" },
  plusReactBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
  },
  syllabusStrip: {
    maxHeight: 44,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  syllabusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginRight: 8,
  },
  syllabusPillText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  pinnedBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#0B111A",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  pinnedText: { color: "#CBD5E1", fontSize: 12, flex: 1 },
  bubbleTimeLabel: {
    color: "#64748B",
    fontSize: 10,
    marginBottom: 4,
    fontWeight: "600",
  },
  msgRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 14,
    paddingVertical: 2,
  },
  selectedRowHighlight: {
    backgroundColor: "rgba(0,132,255,0.16)",
    paddingHorizontal: 6,
  },
  rowCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#64748B",
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "center",
    marginRight: 2,
  },
  msgAvatar: { width: 32, height: 32, borderRadius: 16 },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 18,
  },
  myBubble: { borderBottomRightRadius: 4 },
  otherBubble: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderBottomLeftRadius: 4,
  },
  forwardedLabel: {
    color: "#CBD5E1",
    fontSize: 10,
    fontStyle: "italic",
    marginBottom: 3,
  },
  senderName: {
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 3,
  },
  msgText: { color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  instaMediaImg: {
    width: 230,
    height: 240,
    borderRadius: 16,
    borderWidth: 0,
  },
  multiImgGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    width: 232,
    gap: 3,
    borderRadius: 16,
    overflow: "hidden",
  },
  multiImgCell: { width: 114, height: 114 },
  borderlessImg: { width: "100%", height: "100%", borderWidth: 0 },
  stickerImg: { width: 120, height: 120, resizeMode: "contain" },
  instaViewOnceCapsule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  viewOnceDashedCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    justifyContent: "center",
    alignItems: "center",
  },
  viewOnceDigit: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  viewOnceLabel: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  bookBubbleCard: {
    width: 210,
    backgroundColor: "#000000",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 4,
  },
  bookBubbleCover: {
    width: "100%",
    height: 150,
    resizeMode: "cover",
    borderWidth: 0,
  },
  bookBubbleFooter: { flexDirection: "row", alignItems: "center", padding: 8 },
  bookBubbleTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  bookBubbleSub: { fontSize: 11, fontWeight: "600" },
  commentTriggerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
  },
  commentTriggerText: { color: "#E2E8F0", fontSize: 12, fontWeight: "700" },
  replyPreview: {
    backgroundColor: "rgba(0,0,0,0.35)",
    padding: 6,
    borderRadius: 8,
    borderLeftWidth: 2.5,
    borderLeftColor: "#FFFFFF",
    marginBottom: 6,
  },
  replyAuthor: { color: "#E2E8F0", fontSize: 11, fontWeight: "700" },
  replyBody: { color: "#CBD5E1", fontSize: 12 },
  instaReactionBubble: {
    backgroundColor: "#0B111A",
    borderWidth: 1.5,
    borderColor: "#1E293B",
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: -10,
  },
  statusReceiptLabel: {
    color: "#64748B",
    fontSize: 11,
    fontWeight: "700",
    alignSelf: "flex-end",
    marginTop: 3,
    marginRight: 4,
  },
  jumpDownBtn: {
    position: "absolute",
    right: 16,
    bottom: 82,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0B111A",
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  newDot: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  swipeIcon: { justifyContent: "center", paddingHorizontal: 14 },
  replyingBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#0B111A",
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  readOnlyBar: {
    padding: 14,
    backgroundColor: "#0B111A",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  slideUpAttachMenu: {
    position: "absolute",
    left: 12,
    bottom: 72,
    width: 190,
    backgroundColor: "#0B111A",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 14,
    zIndex: 50,
  },
  attachOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  attachOptionText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  inputRow: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 10,
    paddingBottom: 16,
    backgroundColor: "#000000",
    alignItems: "center",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "#0F172A",
  },
  plusCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  pillInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderRadius: 24,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  pillInput: {
    flex: 1,
    color: "#FFFFFF",
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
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
  catPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginRight: 7,
  },
  emojiGridCell: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  commentRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  commentAvatar: { width: 34, height: 34, borderRadius: 17 },
  commentAuthor: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  commentBody: { color: "#CBD5E1", fontSize: 13, marginTop: 2 },
  commentInputBar: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 8,
    backgroundColor: "#0B111A",
  },
  commentField: {
    flex: 1,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    color: "#FFFFFF",
  },
  commentPostBtn: {
    paddingHorizontal: 16,
    borderRadius: 20,
    justifyContent: "center",
  },
  infoContainer: { flex: 1, backgroundColor: "#000000" },
  infoCurvedHero: {
    paddingTop: 44,
    paddingBottom: 24,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  infoTopNav: { flexDirection: "row", alignItems: "center", gap: 10 },
  infoHeaderTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  bigPfp: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 2.5,
    borderColor: "#FFFFFF",
    marginBottom: 10,
  },
  infoName: { color: "#FFFFFF", fontSize: 21, fontWeight: "800" },
  infoSub: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  infoDesc: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    textAlign: "center",
    marginTop: 6,
  },
  settingGroupLabel: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 10,
  },
  themeSwatchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#0B111A",
    borderWidth: 1.5,
    borderColor: "#1E293B",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    marginRight: 10,
  },
  themeDot: { width: 16, height: 16, borderRadius: 8 },
  settingsRow: { flexDirection: "row", gap: 8, width: "100%", marginBottom: 18 },
  settingChip: {
    flex: 1,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    gap: 5,
  },
  settingChipText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  groupAdminBox: {
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 14,
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  switchLabel: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", flex: 1 },
  rulesInput: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 10,
    color: "#FFFFFF",
    fontSize: 13,
    minHeight: 62,
    textAlignVertical: "top",
    marginBottom: 8,
  },
  saveRulesBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  rulesDisplayBox: {
    backgroundColor: "#0B111A",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 14,
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
  },
  memberRowAvatar: { width: 40, height: 40, borderRadius: 20 },
  memberRowName: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  memberRowSub: { color: "#64748B", fontSize: 11, marginTop: 1 },
  roleToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  roleToggleText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  sharedTabs: {
    flexDirection: "row",
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  sharedTabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
  },
  sharedTabText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, width: "100%" },
  mediaTile: {
    width: "31.5%",
    aspectRatio: 1,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#0B111A",
  },
  tileDeleteBtn: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: "rgba(220,38,38,0.88)",
    padding: 5,
    borderRadius: 6,
  },
  linkCard: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  sharedBookRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
  },
  forwardItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  forwardName: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  forwardSend: { fontWeight: "700", fontSize: 13 },
  createPackTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  packInput: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    color: "#FFFFFF",
  },
  addStickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#000000",
    borderWidth: 1,
  },
  savePackBtn: {
    padding: 13,
    borderRadius: 10,
    alignItems: "center",
  },
});

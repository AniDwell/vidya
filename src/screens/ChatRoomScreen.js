import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Image,
  ScrollView,
  Animated,
  StyleSheet,
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import * as DocumentPicker from "expo-document-picker";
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
  BellOff,
  FolderInput,
  Bookmark,
  Trash2,
  Ban,
  Check,
  X,
  MoreHorizontal,
  MessageSquare,
  BadgeCheck,
  Film,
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
import { sendRemotePushNotification } from "../utils/pushNotifications";
import {
  uploadMediaDirectlyToTelegram,
  isPlayableStreamUrl,
  isAudioUriOrUrl,
} from "../utils/tgUploader";
import {
  HalfBottomSheet,
  FullPfpModal,
  InstagramShareSheet,
  ConfirmModal,
} from "../components/BottomSheetModal";
import ChatWallpaperSvg from "../components/ChatWallpaperSvg";
import ChatInfoModal from "../components/ChatInfoModal";
import CommunityCommentsSheet from "../components/CommunityCommentsSheet";
import CustomTgMediaPlayer from "../components/CustomTgMediaPlayer";
import MediaEditorModal, {
  WhatsAppCameraModal,
  WhatsAppGalleryModal,
  FullscreenImageViewerModal,
  convertUriToBase64,
} from "../components/MediaEditorModal";
import { EMOJI_CATEGORIES } from "../constants/emojis";

const ACCENT_BLUE = "#0084FF";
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

function WhiteDownArrowSvg() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 4V19M12 19L5.5 12.5M12 19L18.5 12.5"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// Instagram-Style Animated Typing Bubble (• • •)
function InstaTypingBubble({ avatarUrl, senderName, showSenderName }) {
  const d1 = useRef(new Animated.Value(0.35)).current;
  const d2 = useRef(new Animated.Value(0.35)).current;
  const d3 = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const pulse = (anim, delay) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0.35,
            duration: 320,
            useNativeDriver: true,
          }),
        ])
      );

    const a1 = pulse(d1, 0);
    const a2 = pulse(d2, 160);
    const a3 = pulse(d3, 320);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, []);

  return (
    <View style={styles.typingRow}>
      <Image
        source={avatarUrl ? { uri: avatarUrl } : require("../../assets/icon.png")}
        style={styles.msgAvatar}
      />
      <View style={styles.typingBubble}>
        {showSenderName && senderName ? (
          <Text style={styles.typingSenderText}>{senderName}</Text>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Animated.View style={[styles.typingDot, { opacity: d1 }]} />
          <Animated.View style={[styles.typingDot, { opacity: d2 }]} />
          <Animated.View style={[styles.typingDot, { opacity: d3 }]} />
        </View>
      </View>
    </View>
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

  const [messages, setMessages] = useState([]);
  const [pendingMessages, setPendingMessages] = useState([]);
  const [text, setText] = useState("");
  const textRef = useRef("");
  const typingTimerRef = useRef(null);
  const [replyTo, setReplyTo] = useState(null);

  const [defaultDoubleTapEmoji, setDefaultDoubleTapEmoji] = useState("❤️");
  const [emojiPickerMode, setEmojiPickerMode] = useState(null);
  const [emojiCategoryIdx, setEmojiCategoryIdx] = useState(0);

  const [selectedIds, setSelectedIds] = useState([]);
  const lastTapMap = useRef({});

  const flatListRef = useRef(null);
  const isAtBottomRef = useRef(true);
  const forceScrollBottomRef = useRef(true);
  const [showJumpDown, setShowJumpDown] = useState(false);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const prevMsgCount = useRef(0);

  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const attachAnim = useRef(new Animated.Value(0)).current;

  const [cameraOpen, setCameraOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [editorQueue, setEditorQueue] = useState([]);
  const [viewerState, setViewerState] = useState({ visible: false, index: 0 });

  const [tgUploadError, setTgUploadError] = useState("");
  const [customPlayerState, setCustomPlayerState] = useState({
    visible: false,
    url: "",
    kind: "video",
    title: "Redo Media",
  });

  const [dotsMenuOpen, setDotsMenuOpen] = useState(false);
  const [confirmDeleteChat, setConfirmDeleteChat] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [mediaToDelete, setMediaToDelete] = useState(null);
  const [commentMsg, setCommentMsg] = useState(null);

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

  useEffect(() => {
    Animated.timing(attachAnim, {
      toValue: attachMenuOpen ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [attachMenuOpen]);

  const attachSpin = attachAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "45deg"],
  });

  const attachTranslateY = attachAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });

  const ownerId = chatMeta?.adminId || adminId;
  const isGroupOwner = ownerId === currentUser.firebaseUid;
  const groupAdminsList = chatMeta?.groupAdmins || [ownerId];
  const isGroupAdmin =
    isGroupOwner || groupAdminsList.includes(currentUser.firebaseUid);
  const isGroupRestricted =
    type === "GROUP" && !!chatMeta?.onlyAdminsCanSend && !isGroupAdmin;

  const specialPosters = chatMeta?.specialAdmins || [ownerId];
  const isCommunityAdmin =
    ownerId === currentUser.firebaseUid ||
    specialPosters.includes(currentUser.firebaseUid);
  const isCommunityReadOnly = type === "COMMUNITY" && !isCommunityAdmin;

  const isBlockedUser =
    type === "DIRECT" &&
    otherUid &&
    (currentUser.blockedUsers || []).includes(otherUid);

  const isInputLocked = isCommunityReadOnly || isGroupRestricted || isBlockedUser;

  const visibleMessages = useMemo(() => {
    const confirmed = messages.filter(
      (m) => !m.deletedFor?.[currentUser.firebaseUid]
    );
    const confirmedClientIds = new Set(
      confirmed.map((m) => m.clientId).filter(Boolean)
    );
    const stillUploading = pendingMessages.filter(
      (p) => !confirmedClientIds.has(p.clientId)
    );
    return [...confirmed, ...stillUploading];
  }, [messages, pendingMessages, currentUser.firebaseUid]);

  const isMultiSelectMode = selectedIds.length > 0;
  const singleSelectedMsg =
    selectedIds.length === 1
      ? visibleMessages.find((m) => m.id === selectedIds[0])
      : null;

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
  }, [currentUser.firebaseUid]);

  useEffect(() => {
    const q = query(
      collection(db, "chats", chatId, "messages"),
      orderBy("createdAt", "asc")
    );
    return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        status: d.metadata.hasPendingWrites ? "sending" : "sent",
      }));
      setMessages(list);

      const syncedClientIds = new Set(
        list.map((m) => m.clientId).filter(Boolean)
      );
      if (syncedClientIds.size > 0) {
        setPendingMessages((prev) =>
          prev.filter((p) => !syncedClientIds.has(p.clientId))
        );
      }

      if (!snap.metadata.hasPendingWrites) {
        updateDoc(doc(db, "chats", chatId), {
          [`seenBy.${currentUser.firebaseUid}`]: Date.now(),
          [`unreadCounts.${currentUser.firebaseUid}`]: 0,
        }).catch(() => {});
      }

      if (list.length > prevMsgCount.current) {
        const last = list[list.length - 1];
        if (last?.senderId === currentUser.firebaseUid || isAtBottomRef.current) {
          forceScrollBottomRef.current = true;
          setHasNewBelow(false);
        } else {
          setHasNewBelow(true);
        }
      }
      prevMsgCount.current = list.length;
    });
  }, [chatId, currentUser.firebaseUid]);

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      setMyChats(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [currentUser.firebaseUid]);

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

  const handleTyping = (val) => {
    textRef.current = val;
    setText(val);

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      updateDoc(doc(db, "chats", chatId), {
        [`typing.${currentUser.firebaseUid}`]:
          val.trim().length > 0 ? currentUser.username : null,
      }).catch(() => {});
    }, 300);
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

    const targetTokens = [];
    (chatMeta?.participants || []).forEach((pid) => {
      if (pid !== currentUser.firebaseUid) {
        updates[`unreadCounts.${pid}`] = increment(1);
        const isMuted = !!chatMeta?.mutedBy?.[pid];
        const recipientToken = allUsersMap[pid]?.expoPushToken;
        if (!isMuted && recipientToken) {
          targetTokens.push(recipientToken);
        }
      }
    });

    await updateDoc(doc(db, "chats", chatId), updates).catch(() => {});

    if (targetTokens.length > 0) {
      await sendRemotePushNotification({
        tokens: targetTokens,
        title:
          type === "DIRECT"
            ? currentUser.username
            : `${title} • ${currentUser.username}`,
        body: previewText,
        data: { chatId },
      });
    }
  };

  const sendWithOptimisticStatus = async ({
    localPreviewPayload,
    uploadFn,
    previewText,
  }) => {
    const clientId = `cid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const currentReply = replyTo
      ? {
          id: replyTo.id,
          text: replyTo.text || "Media",
          senderName: replyTo.senderName,
        }
      : null;

    const tempMsg = {
      id: clientId,
      clientId,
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

    forceScrollBottomRef.current = true;
    setPendingMessages((prev) => [...prev, tempMsg]);
    setReplyTo(null);

    try {
      const uploadedFields = uploadFn ? await uploadFn() : {};
      await addDoc(collection(db, "chats", chatId, "messages"), {
        clientId,
        text: localPreviewPayload.text || "",
        senderId: currentUser.firebaseUid,
        senderName: currentUser.username,
        senderPhoto: currentUser.photoUrl,
        replyTo: currentReply,
        reactions: {},
        viewLimit: localPreviewPayload.viewLimit || 0,
        viewedBy: {},
        commentCount: 0,
        pinned: false,
        createdAt: Date.now(),
        ...localPreviewPayload,
        ...uploadedFields,
      });
      await bumpMeta(previewText);
    } catch {
      setPendingMessages((prev) => prev.filter((p) => p.clientId !== clientId));
    }
  };

  const sendTextOrSticker = async (extra = {}) => {
    const clean = textRef.current.trim();
    if (!clean && !extra.stickerUrl) return;

    textRef.current = "";
    setText("");
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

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

  // Handles 1 or multiple edited images from MediaEditorModal
  const handleEditedMediaSend = async (
    dataUrlsOrSingle,
    { caption, viewLimit }
  ) => {
    setEditorQueue([]);
    const list = Array.isArray(dataUrlsOrSingle)
      ? dataUrlsOrSingle
      : [dataUrlsOrSingle];
    if (list.length === 0) return;

    await sendWithOptimisticStatus({
      localPreviewPayload: {
        text: caption || "",
        imageUrl: list[0],
        imageUrls: list.length > 1 ? list : null,
        viewLimit: viewLimit || 0,
      },
      previewText:
        list.length > 1
          ? `Sent ${list.length} photos`
          : viewLimit
          ? `Sent a View-${viewLimit}x photo`
          : "Sent a photo",
      uploadFn: async () => {
        const uploadedUrls = [];
        for (const dUrl of list) {
          const remoteUrl = await uploadImageToHost(dUrl, true);
          uploadedUrls.push(remoteUrl);
        }
        return {
          imageUrl: uploadedUrls[0],
          imageUrls: uploadedUrls.length > 1 ? uploadedUrls : null,
        };
      },
    });
  };

  const handlePickAndUploadToTelegram = async () => {
    setAttachMenuOpen(false);
    setTgUploadError("");
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["audio/*", "video/*"],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;

      const asset = res.assets[0];
      const mime = asset.mimeType || "video/mp4";
      const detectedKind =
        mime.startsWith("audio/") || isAudioUriOrUrl(asset.name || asset.uri)
          ? "audio"
          : "video";

      await sendWithOptimisticStatus({
        localPreviewPayload: {
          text:
            asset.name ||
            (detectedKind === "audio" ? "Audio Track" : "Video Clip"),
          tgMediaKind: detectedKind,
          tgFileName: asset.name || "media",
        },
        previewText:
          detectedKind === "audio"
            ? "Sent an audio track"
            : "Sent a video clip",
        uploadFn: async () => {
          const uploaded = await uploadMediaDirectlyToTelegram({
            fileUri: asset.uri,
            fileName: asset.name || "media",
            mimeType: mime,
            mediaKind: detectedKind,
          });
          return {
            text: uploaded.playableUrl || asset.name || "Media",
            tgStreamUrl: uploaded.playableUrl || "",
            tgMediaKind: uploaded.kind,
            tgFileName: uploaded.fileName,
          };
        },
      });
    } catch (err) {
      setTgUploadError(err?.message || "Telegram upload failed");
    }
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
      const fileUri = FileSystem.documentDirectory + `redo_${Date.now()}.jpg`;
      const { uri } = await FileSystem.downloadAsync(item.url, fileUri);
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === "granted") {
        await MediaLibrary.createAssetAsync(uri);
      }
    } catch {}
  };

  const handleViewerDeleteForMe = async (item) => {
    if (!item?.id || item.id.startsWith("cid_")) return;
    await updateDoc(doc(db, "chats", chatId, "messages", item.id), {
      [`deletedFor.${currentUser.firebaseUid}`]: true,
    }).catch(() => {});
  };

  const handleViewerUnsend = async (item) => {
    if (!item?.id || item.id.startsWith("cid_")) return;
    await deleteDoc(doc(db, "chats", chatId, "messages", item.id)).catch(
      () => {}
    );
  };

  const toggleMessageSelection = (msgId) => {
    if (msgId.startsWith("cid_")) return;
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

    const streamUrl =
      msg.tgStreamUrl ||
      (msg.text || "").match(/https?:\/\/\S+/i)?.[0] ||
      "";
    if (streamUrl && (msg.tgStreamUrl || isPlayableStreamUrl(streamUrl))) {
      setCustomPlayerState({
        visible: true,
        url: streamUrl,
        kind:
          msg.tgMediaKind || (isAudioUriOrUrl(streamUrl) ? "audio" : "video"),
        title: msg.tgFileName || msg.senderName || "Redo Media",
      });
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
    if (!msg || msg.id.startsWith("cid_")) return;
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
          tgStreamUrl: m.tgStreamUrl || null,
          tgMediaKind: m.tgMediaKind || null,
          tgFileName: m.tgFileName || null,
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

  const handleToggleBlockUser = async () => {
    if (!otherUid) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nextBlocked = !isBlockedUser;
    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      blockedUsers: nextBlocked
        ? arrayUnion(otherUid)
        : arrayRemove(otherUid),
    }).catch(() => {});
    await updateDoc(doc(db, "chats", chatId), {
      [`blockedBy.${currentUser.firebaseUid}`]: nextBlocked,
    }).catch(() => {});
    setDotsMenuOpen(false);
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

  // Active typers (excluding current user) for Instagram typing bubble
  const typingUsers = Object.entries(chatMeta?.typing || {})
    .filter(([uid, name]) => uid !== currentUser.firebaseUid && !!name)
    .map(([uid, name]) => ({
      uid,
      name,
      photo:
        allUsersMap[uid]?.photoUrl ||
        chatMeta?.userDetails?.[uid]?.photo ||
        otherPhoto,
    }));

  const isOnlineNow =
    otherUserLive?.lastActive &&
    Date.now() - otherUserLive.lastActive < 120000;

  const statusText =
    type === "DIRECT" && otherUserLive?.lastActive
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

      {/* Thin Dark Top Header */}
      {isMultiSelectMode ? (
        <View style={styles.selectHeader}>
          <TouchableOpacity
            onPress={() => setSelectedIds([])}
            style={{ padding: 4 }}
          >
            <X color="#FFFFFF" size={20} />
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
                  <Reply color="#FFFFFF" size={19} />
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
                  <Pin color={ACCENT_BLUE} size={19} />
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
              <Forward color={ACCENT_BLUE} size={20} />
            </TouchableOpacity>
            <TouchableOpacity onPress={deleteSelectedMessages}>
              <Trash2 color="#EF4444" size={20} />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.thinDarkHeader}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.headerIconBtn}
          >
            <ArrowLeft color="#FFFFFF" size={20} />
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
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {title}
                </Text>
                {otherUserLive?.isVerified && (
                  <BadgeCheck color={ACCENT_BLUE} size={15} />
                )}
              </View>
              <Text
                style={[styles.headerSub, isOnlineNow && { color: "#22C55E" }]}
                numberOfLines={1}
              >
                {statusText}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => setDotsMenuOpen(true)}
          >
            <MoreHorizontal color="#FFFFFF" size={20} />
          </TouchableOpacity>
        </View>
      )}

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
            style={styles.plusReactBtn}
            onPress={() => setEmojiPickerMode("REACT")}
          >
            <Plus color="#FFFFFF" size={18} />
          </TouchableOpacity>
        </View>
      )}

      {type === "COMMUNITY" && linkedSyllabusItems.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.syllabusStrip}
        >
          {linkedSyllabusItems.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.syllabusPill}
              onPress={() =>
                navigation.navigate("MainTabs", {
                  screen: "Syllabus",
                  params: { openItemId: item.id },
                })
              }
            >
              <BookOpen color={ACCENT_BLUE} size={14} />
              <Text style={styles.syllabusPillText}>{item.title}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {pinnedMessages.length > 0 && (
        <View style={styles.pinnedBar}>
          <Pin color={ACCENT_BLUE} size={14} />
          <Text style={styles.pinnedText} numberOfLines={1}>
            Pinned: {pinnedMessages[pinnedMessages.length - 1].text || "Media"}
          </Text>
        </View>
      )}

      <FlatList
        ref={flatListRef}
        data={visibleMessages}
        keyExtractor={(item) => item.clientId || item.id}
        contentContainerStyle={{ padding: 14, paddingBottom: 24 }}
        ListFooterComponent={
          typingUsers.length > 0 ? (
            <InstaTypingBubble
              avatarUrl={typingUsers[0].photo}
              senderName={typingUsers.map((t) => t.name).join(", ")}
              showSenderName={type !== "DIRECT"}
            />
          ) : null
        }
        onContentSizeChange={() => {
          if (forceScrollBottomRef.current || isAtBottomRef.current) {
            flatListRef.current?.scrollToEnd({ animated: false });
            forceScrollBottomRef.current = false;
          }
        }}
        onScroll={(e) => {
          const { layoutMeasurement, contentOffset, contentSize } =
            e.nativeEvent;
          const nearBottom =
            layoutMeasurement.height + contentOffset.y >=
            contentSize.height - 90;
          isAtBottomRef.current = nearBottom;
          setShowJumpDown(!nearBottom);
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
                  <Reply color={ACCENT_BLUE} size={20} />
                </View>
              )}
              onSwipeableLeftOpen={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setReplyTo(item);
              }}
              renderRightActions={() => (
                <View style={styles.swipeIcon}>
                  <Forward color={ACCENT_BLUE} size={20} />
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
                        isSelected && styles.rowCheckActive,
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
                        isMe ? styles.myBubble : styles.otherBubble,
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
                        <Text style={styles.senderName}>{item.senderName}</Text>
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
                              <Text style={styles.bookBubbleSub}>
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
                                color={ACCENT_BLUE}
                                fill={
                                  bookmarks.includes(item.bookId)
                                    ? ACCENT_BLUE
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

                    {isMe && (isPending || isLastMessage) && (
                      <Text
                        style={[
                          styles.statusReceiptLabel,
                          isPending && { color: ACCENT_BLUE },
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

      {/* Centered Blue Back-to-Bottom Button with White Down Arrow SVG */}
      {(showJumpDown || hasNewBelow) && (
        <TouchableOpacity
          style={styles.centerJumpDownBtn}
          activeOpacity={0.85}
          onPress={() => {
            forceScrollBottomRef.current = true;
            flatListRef.current?.scrollToEnd({ animated: true });
            setHasNewBelow(false);
          }}
        >
          <WhiteDownArrowSvg />
          {hasNewBelow && <View style={styles.newDot} />}
        </TouchableOpacity>
      )}

      {tgUploadError ? (
        <View style={styles.replyingBar}>
          <Text style={{ color: "#EF4444", fontSize: 12, flex: 1 }}>
            {tgUploadError}
          </Text>
          <TouchableOpacity onPress={() => setTgUploadError("")}>
            <Text style={{ color: "#94A3B8", fontWeight: "700" }}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {replyTo && (
        <View style={styles.replyingBar}>
          <Text style={{ color: ACCENT_BLUE, fontSize: 12 }} numberOfLines={1}>
            Replying to {replyTo.senderName}: {replyTo.text || "Media"}
          </Text>
          <TouchableOpacity onPress={() => setReplyTo(null)}>
            <Text style={{ color: "#94A3B8", fontWeight: "700" }}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {attachMenuOpen && !isInputLocked && (
        <>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setAttachMenuOpen(false)}
            style={styles.attachBackdrop}
          />
          <Animated.View
            style={[
              styles.slideUpAttachMenu,
              {
                opacity: attachAnim,
                transform: [{ translateY: attachTranslateY }],
              },
            ]}
          >
            <TouchableOpacity
              style={styles.attachOptionRow}
              onPress={() => {
                setAttachMenuOpen(false);
                setCameraOpen(true);
              }}
            >
              <Camera color={ACCENT_BLUE} size={18} />
              <Text style={styles.attachOptionText}>Camera</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.attachOptionRow}
              onPress={() => {
                setAttachMenuOpen(false);
                setGalleryOpen(true);
              }}
            >
              <ImageIcon color={ACCENT_BLUE} size={18} />
              <Text style={styles.attachOptionText}>Gallery</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.attachOptionRow}
              onPress={handlePickAndUploadToTelegram}
            >
              <Film color={ACCENT_BLUE} size={18} />
              <Text style={styles.attachOptionText}>TG Audio / Video</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.attachOptionRow,
                type !== "COMMUNITY" && { borderBottomWidth: 0 },
              ]}
              onPress={() => {
                setAttachMenuOpen(false);
                setStickerSheetOpen(true);
              }}
            >
              <Smile color={ACCENT_BLUE} size={18} />
              <Text style={styles.attachOptionText}>Stickers</Text>
            </TouchableOpacity>

            {type === "COMMUNITY" && (
              <TouchableOpacity
                style={[styles.attachOptionRow, { borderBottomWidth: 0 }]}
                onPress={() => {
                  setAttachMenuOpen(false);
                  setSyllabusLinkSheet(true);
                }}
              >
                <Link2 color={ACCENT_BLUE} size={18} />
                <Text style={styles.attachOptionText}>Link Syllabus</Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        </>
      )}

      {isInputLocked ? (
        <View style={styles.readOnlyBar}>
          <Text style={{ color: "#94A3B8", fontSize: 12 }}>
            {isBlockedUser
              ? "You blocked this user. Unblock from 3-dot menu to message."
              : isGroupRestricted
              ? "Only group admins can send messages"
              : "Only selected creators can post • Tap Comments on any post to reply"}
          </Text>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <TouchableOpacity
            style={styles.plusCircleBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setAttachMenuOpen((prev) => !prev);
            }}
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
            style={styles.sendBtn}
            onPress={() => sendTextOrSticker()}
          >
            <CustomSendSvg />
          </TouchableOpacity>
        </View>
      )}

      {/* 3-Dots Quick Chat Settings Sheet (Includes Delete Chat & Block) */}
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
          <Pin color={ACCENT_BLUE} size={20} />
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
          <BellOff color={ACCENT_BLUE} size={20} />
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
          <FolderInput color={ACCENT_BLUE} size={20} />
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

        {type === "DIRECT" && otherUid && (
          <TouchableOpacity
            style={styles.sheetRow}
            onPress={handleToggleBlockUser}
          >
            <Ban color="#EF4444" size={20} />
            <Text style={[styles.sheetRowText, { color: "#EF4444" }]}>
              {isBlockedUser ? "Unblock User" : "Block User"}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            setDotsMenuOpen(false);
            setConfirmDeleteChat(true);
          }}
        >
          <Trash2 color="#EF4444" size={20} />
          <Text style={[styles.sheetRowText, { color: "#EF4444" }]}>
            Delete Chat
          </Text>
        </TouchableOpacity>
      </HalfBottomSheet>

      <ConfirmModal
        visible={confirmDeleteChat}
        title="Delete Chat"
        message={`Delete conversation with "${title}" permanently?`}
        confirmText="Delete"
        danger
        onConfirm={async () => {
          setConfirmDeleteChat(false);
          await deleteDoc(doc(db, "chats", chatId)).catch(() => {});
          navigation.goBack();
        }}
        onCancel={() => setConfirmDeleteChat(false)}
      />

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
                emojiCategoryIdx === idx && styles.catPillActive,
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

      <CommunityCommentsSheet
        visible={!!commentMsg}
        onClose={() => setCommentMsg(null)}
        chatId={chatId}
        message={commentMsg}
        currentUser={currentUser}
        isCommunityAdmin={isCommunityAdmin}
      />

      <ChatInfoModal
        visible={infoOpen}
        onClose={() => setInfoOpen(false)}
        chatId={chatId}
        title={title}
        type={type}
        adminId={adminId}
        otherPhoto={otherPhoto}
        otherUid={otherUid}
        otherUserLive={otherUserLive}
        isOnlineNow={isOnlineNow}
        statusText={statusText}
        chatMeta={chatMeta}
        currentUser={currentUser}
        allUsersMap={allUsersMap}
        sharedMedia={sharedMedia}
        sharedLinks={sharedLinks}
        sharedBooks={sharedBooks}
        navigation={navigation}
        onOpenPfp={() =>
          otherPhoto &&
          setPfpModal({ visible: true, url: otherPhoto, name: title })
        }
        onOpenImageViewer={handleOpenImageViewer}
        onDeleteSharedItem={(m) => setMediaToDelete(m)}
        onOpenBook={(m) =>
          navigation.navigate("MainTabs", {
            screen: "Syllabus",
            params:
              m.wholeBook && m.bookKey
                ? { openBookKey: m.bookKey }
                : { openItemId: m.bookId },
          })
        }
      />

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

      <WhatsAppCameraModal
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={async (b64, uri) => {
          setCameraOpen(false);
          setEditorQueue([{ id: `cam_${Date.now()}`, uri, base64: b64 }]);
        }}
        onOpenGallery={() => {
          setCameraOpen(false);
          setGalleryOpen(true);
        }}
      />

      <WhatsAppGalleryModal
        visible={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        onSendAssets={handleSendGalleryAssets}
        onOpenEditorWithItems={(items) => setEditorQueue(items)}
      />

      <MediaEditorModal
        visible={editorQueue.length > 0}
        editorItems={editorQueue}
        recipientName={title}
        onClose={() => setEditorQueue([])}
        onSend={handleEditedMediaSend}
      />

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

      <CustomTgMediaPlayer
        visible={customPlayerState.visible}
        mediaUrl={customPlayerState.url}
        kind={customPlayerState.kind}
        title={customPlayerState.title}
        onClose={() =>
          setCustomPlayerState({
            visible: false,
            url: "",
            kind: "video",
            title: "Redo Media",
          })
        }
      />

      <InstagramShareSheet
        visible={forwardMessages.length > 0}
        onClose={() => setForwardMessages([])}
        title={`Forward (${forwardMessages.length})`}
        chats={myChats}
        currentUserId={currentUser.firebaseUid}
        onSendToSelected={handleForwardToSelectedChats}
      />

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
              style={styles.addStickerBtn}
              onPress={addStickerToNewPack}
            >
              <Plus color={ACCENT_BLUE} size={18} />
              <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                Add Sticker Image ({newPackStickers.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.savePackBtn}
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
              <Plus color={ACCENT_BLUE} size={16} />
              <Text
                style={{ color: ACCENT_BLUE, fontWeight: "700", fontSize: 13 }}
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
              <Text style={styles.forwardSend}>Link</Text>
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
  thinDarkHeader: {
    paddingTop: 34,
    paddingBottom: 7,
    paddingHorizontal: 8,
    backgroundColor: "#0B111A",
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  headerIconBtn: { padding: 6 },
  headerProfileTap: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 9,
  },
  headerPfp: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  headerOnlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#22C55E",
    borderWidth: 1.5,
    borderColor: "#0B111A",
  },
  headerTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  headerSub: {
    color: "#94A3B8",
    fontSize: 10.5,
    fontWeight: "600",
  },
  selectHeader: {
    paddingTop: 36,
    paddingBottom: 8,
    paddingHorizontal: 12,
    backgroundColor: "#07192E",
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: ACCENT_BLUE,
  },
  selectCount: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    flex: 1,
    marginLeft: 8,
  },
  quickReactBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#0B111A",
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  reactChip: { padding: 5, borderRadius: 16, backgroundColor: "#000000" },
  plusReactBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ACCENT_BLUE,
    justifyContent: "center",
    alignItems: "center",
  },
  syllabusStrip: {
    maxHeight: 42,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  syllabusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: ACCENT_BLUE,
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
    paddingVertical: 6,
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
  rowCheckActive: { backgroundColor: ACCENT_BLUE, borderColor: ACCENT_BLUE },
  msgAvatar: { width: 32, height: 32, borderRadius: 16 },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 18,
  },
  myBubble: { backgroundColor: ACCENT_BLUE, borderBottomRightRadius: 4 },
  otherBubble: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderBottomLeftRadius: 4,
  },
  typingRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    marginTop: 4,
    marginBottom: 6,
  },
  typingBubble: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  typingSenderText: {
    color: ACCENT_BLUE,
    fontSize: 10.5,
    fontWeight: "700",
    marginBottom: 4,
  },
  typingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: ACCENT_BLUE,
  },
  forwardedLabel: {
    color: "#CBD5E1",
    fontSize: 10,
    fontStyle: "italic",
    marginBottom: 3,
  },
  senderName: {
    color: ACCENT_BLUE,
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
  bookBubbleSub: { color: ACCENT_BLUE, fontSize: 11, fontWeight: "600" },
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
  centerJumpDownBtn: {
    position: "absolute",
    alignSelf: "center",
    bottom: 78,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: ACCENT_BLUE,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 35,
  },
  newDot: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: "#FFFFFF",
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
  attachBackdrop: {
    ...StyleSheet.absoluteFillObject,
    bottom: 68,
    zIndex: 40,
  },
  slideUpAttachMenu: {
    position: "absolute",
    left: 12,
    bottom: 72,
    width: 205,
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
    paddingVertical: 9,
    paddingBottom: 15,
    backgroundColor: "#000000",
    alignItems: "center",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "#0F172A",
    zIndex: 60,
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
    paddingVertical: 9,
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: ACCENT_BLUE,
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
  catPillActive: {
    backgroundColor: ACCENT_BLUE,
    borderColor: ACCENT_BLUE,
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
  forwardItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  forwardName: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  forwardSend: { color: ACCENT_BLUE, fontWeight: "700", fontSize: 13 },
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
    borderColor: ACCENT_BLUE,
  },
  savePackBtn: {
    backgroundColor: ACCENT_BLUE,
    padding: 13,
    borderRadius: 10,
    alignItems: "center",
  },
});

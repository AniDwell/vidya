import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Image,
  ScrollView,
  Modal,
  StyleSheet,
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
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
  Eye,
  Bookmark,
  Trash2,
  Check,
  X,
  MoreHorizontal,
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
import MediaEditorModal from "../components/MediaEditorModal";

const DEFAULT_REACTIONS = ["❤️", "😂", "🔥", "👍", "😮"];
const EXTRA_EMOJIS = [
  "😍", "🥳", "😭", "🤯", "👏", "🙌", "💯", "🎉",
  "🤔", "🙏", "😎", "💀", "✨", "📚", "🚀", "🤝",
];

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
  if (diffMin < 60) return `Active ${diffMin}m ago`;
  return `Active ${Math.floor(diffMin / 60)}h ago`;
};

export default function ChatRoomScreen({ route, navigation, currentUser }) {
  const { chatId, title, type, adminId, otherPhoto, otherUid } = route.params;
  const [chatMeta, setChatMeta] = useState(null);
  const [otherUserLive, setOtherUserLive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState([]);
  const [customEmojiOpen, setCustomEmojiOpen] = useState(false);
  const [customEmojiInput, setCustomEmojiInput] = useState("");
  const lastTapMap = useRef({});

  // Scroll & Jump-to-Latest
  const flatListRef = useRef(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const prevMsgCount = useRef(0);

  // Attachment (+) Sheet
  const [attachOpen, setAttachOpen] = useState(false);

  // Chat Info Modal
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState("MEDIA");
  const [mediaToDelete, setMediaToDelete] = useState(null);

  // Media Editor
  const [editorBase64, setEditorBase64] = useState(null);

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

  const isCommunityReadOnly =
    type === "COMMUNITY" && adminId !== currentUser.firebaseUid;
  const isMultiSelectMode = selectedIds.length > 0;
  const singleSelectedMsg =
    selectedIds.length === 1
      ? messages.find((m) => m.id === selectedIds[0])
      : null;

  useEffect(() => {
    return onSnapshot(doc(db, "chats", chatId), (snap) => {
      if (snap.exists()) setChatMeta(snap.data());
    });
  }, [chatId]);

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
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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

  const sendMessage = async (extra = {}) => {
    if (
      !text.trim() &&
      !extra.imageUrl &&
      !extra.stickerUrl &&
      !extra.inviteChatId &&
      !extra.bookId
    )
      return;
    await addDoc(collection(db, "chats", chatId, "messages"), {
      text: extra.caption !== undefined ? extra.caption : text.trim(),
      senderId: currentUser.firebaseUid,
      senderName: currentUser.username,
      senderPhoto: currentUser.photoUrl,
      replyTo: replyTo
        ? {
            id: replyTo.id,
            text: replyTo.text || "Media",
            senderName: replyTo.senderName,
          }
        : null,
      reactions: {},
      viewLimit: extra.viewLimit || 0,
      viewedBy: {},
      pinned: false,
      createdAt: Date.now(),
      ...extra,
    });

    const preview = extra.stickerUrl
      ? "Sent a sticker"
      : extra.imageUrl
      ? extra.viewLimit
        ? `Sent a View-${extra.viewLimit}x photo`
        : "Sent a photo"
      : extra.bookId
      ? `Shared book: ${extra.bookTitle}`
      : text.trim();
    await bumpMeta(preview);
    setText("");
    setReplyTo(null);
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
  };

  const toggleMessageSelection = (msgId) => {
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
      const currentEmoji = msg.reactions?.[currentUser.firebaseUid];
      await applyReaction(msg, currentEmoji === "❤️" ? null : "❤️");
    } else {
      lastTapMap.current[msg.id] = now;
    }
  };

  const applyReaction = async (msg, emoji) => {
    if (!msg) return;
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
    setCustomEmojiOpen(false);
    setCustomEmojiInput("");
  };

  const openImageInEditor = async (msg) => {
    if (isMultiSelectMode) {
      toggleMessageSelection(msg.id);
      return;
    }
    const views = msg.viewedBy?.[currentUser.firebaseUid] || 0;
    if (msg.viewLimit > 0 && msg.senderId !== currentUser.firebaseUid) {
      if (views >= msg.viewLimit) return;
      await updateDoc(doc(db, "chats", chatId, "messages", msg.id), {
        [`viewedBy.${currentUser.firebaseUid}`]: views + 1,
      });
    }
    try {
      const localPath = FileSystem.cacheDirectory + `edit_${Date.now()}.jpg`;
      const { uri } = await FileSystem.downloadAsync(msg.imageUrl, localPath);
      const b64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      setEditorBase64(b64);
    } catch {
      setPfpModal({ visible: true, url: msg.imageUrl, name: msg.senderName });
    }
  };

  const openMediaPicker = async (useCamera) => {
    setAttachOpen(false);
    const fn = useCamera
      ? ImagePicker.launchCameraAsync
      : ImagePicker.launchImageLibraryAsync;
    const res = await fn({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.78,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      const b64 = await FileSystem.readAsStringAsync(res.assets[0].uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      setEditorBase64(b64);
    }
  };

  const handleEditedMediaSend = async (dataUrl, { caption, viewLimit }) => {
    const url = await uploadImageToHost(dataUrl, true);
    await sendMessage({ imageUrl: url, caption, viewLimit });
    setEditorBase64(null);
  };

  const handleForwardToSelectedChats = async (chosenChats) => {
    for (const targetChat of chosenChats) {
      for (const m of forwardMessages) {
        await addDoc(collection(db, "chats", targetChat.id, "messages"), {
          text: m.text || "",
          imageUrl: m.imageUrl || null,
          stickerUrl: m.stickerUrl || null,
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
      : otherUserLive?.lastActive
      ? formatLastOnline(otherUserLive.lastActive)
      : type;

  const pinnedMessages = messages.filter((m) => m.pinned);
  const linkedSyllabusItems = allSyllabus.filter((s) =>
    (chatMeta?.linkedSyllabusIds || []).includes(s.id)
  );

  const sharedMedia = messages.filter(
    (m) => m.imageUrl && !m.bookId && (!m.viewLimit || m.viewLimit === 0)
  );
  const sharedLinks = messages.filter((m) => (m.text || "").includes("http"));
  const sharedBooks = messages.filter((m) => m.bookId);

  const lastMsg = messages[messages.length - 1];
  const otherSeenTs = otherUid ? chatMeta?.seenBy?.[otherUid] : 0;
  const showSeenUnderLast =
    lastMsg &&
    lastMsg.senderId === currentUser.firebaseUid &&
    otherSeenTs &&
    otherSeenTs >= lastMsg.createdAt;

  return (
    <View style={styles.container}>
      <ChatWallpaperSvg />

      {/* Curved Electric Blue Top Header (Matching Reference Image 1 Right) */}
      {isMultiSelectMode ? (
        <View style={styles.selectHeader}>
          <TouchableOpacity onPress={() => setSelectedIds([])} style={{ padding: 6 }}>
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
                      doc(db, "chats", chatId, "messages", singleSelectedMsg.id),
                      { pinned: !singleSelectedMsg.pinned }
                    );
                    setSelectedIds([]);
                  }}
                >
                  <Pin color="#0084FF" size={20} />
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity
              onPress={() => {
                const msgs = messages.filter((m) => selectedIds.includes(m.id));
                setForwardMessages(msgs);
              }}
            >
              <Forward color="#0084FF" size={21} />
            </TouchableOpacity>
            <TouchableOpacity onPress={deleteSelectedMessages}>
              <Trash2 color="#EF4444" size={21} />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.curvedHeader}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.headerIconBtn}
          >
            <ArrowLeft color="#FFFFFF" size={22} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerCenter}
            onPress={() => setInfoOpen(true)}
          >
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
            <View style={styles.statusPillRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isOnlineNow ? "#22C55E" : "#93C5FD" },
                ]}
              />
              <Text style={styles.headerSub} numberOfLines={1}>
                {statusText}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => setInfoOpen(true)}
          >
            <MoreHorizontal color="#FFFFFF" size={22} />
          </TouchableOpacity>
        </View>
      )}

      {/* Quick Reaction Bar */}
      {singleSelectedMsg && (
        <View style={styles.quickReactBar}>
          {DEFAULT_REACTIONS.map((emoji) => (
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
            onPress={() => setCustomEmojiOpen(true)}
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
              style={styles.syllabusPill}
              onPress={() =>
                navigation.navigate("MainTabs", {
                  screen: "Syllabus",
                  params: { openItemId: item.id },
                })
              }
            >
              <BookOpen color="#0084FF" size={14} />
              <Text style={styles.syllabusPillText}>{item.title}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Pinned Banner */}
      {pinnedMessages.length > 0 && (
        <View style={styles.pinnedBar}>
          <Pin color="#0084FF" size={14} />
          <Text style={styles.pinnedText} numberOfLines={1}>
            Pinned: {pinnedMessages[pinnedMessages.length - 1].text || "Media"}
          </Text>
        </View>
      )}

      {/* Messages List */}
      <FlatList
        ref={flatListRef}
        data={messages}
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
          const reactionValues = Object.values(item.reactions || {}).filter(
            Boolean
          );
          const myViews = item.viewedBy?.[currentUser.firebaseUid] || 0;
          const isExpired =
            item.viewLimit > 0 && !isMe && myViews >= item.viewLimit;

          return (
            <Swipeable
              renderLeftActions={() => (
                <View style={styles.swipeIcon}>
                  <Reply color="#0084FF" size={20} />
                </View>
              )}
              onSwipeableLeftOpen={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setReplyTo(item);
              }}
              renderRightActions={() => (
                <View style={styles.swipeIcon}>
                  <Forward color="#0084FF" size={20} />
                </View>
              )}
              onSwipeableRightOpen={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setForwardMessages([item]);
              }}
            >
              <View style={{ marginBottom: 12 }}>
                {/* Timestamp above bubble matching Reference Image 1 */}
                <Text
                  style={[
                    styles.bubbleTimeLabel,
                    isMe ? { alignSelf: "flex-end" } : { marginLeft: 40 },
                  ]}
                >
                  {formatBubbleTime(item.createdAt)}
                </Text>

                <TouchableOpacity
                  activeOpacity={0.9}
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
                      style={{ position: "relative" }}
                    >
                      <Image
                        source={
                          item.senderPhoto
                            ? { uri: item.senderPhoto }
                            : require("../../assets/icon.png")
                        }
                        style={styles.msgAvatar}
                      />
                      <View style={styles.msgAvatarBadge}>
                        <Check color="#FFFFFF" size={7} strokeWidth={3} />
                      </View>
                    </TouchableOpacity>
                  )}

                  <View
                    style={[
                      styles.bubble,
                      isMe ? styles.myBubble : styles.otherBubble,
                      item.stickerUrl && {
                        backgroundColor: "transparent",
                        borderWidth: 0,
                        padding: 2,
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
                            params: { openItemId: item.bookId },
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
                              Tap to read book
                            </Text>
                          </View>
                          <TouchableOpacity
                            onPress={() => toggleBookmark(item.bookId)}
                            style={{ padding: 6 }}
                          >
                            <Bookmark
                              color="#0084FF"
                              fill={
                                bookmarks.includes(item.bookId)
                                  ? "#0084FF"
                                  : "none"
                              }
                              size={18}
                            />
                          </TouchableOpacity>
                        </View>
                      </TouchableOpacity>
                    )}

                    {item.imageUrl &&
                      !item.bookId &&
                      (item.viewLimit > 0 ? (
                        <TouchableOpacity
                          style={[
                            styles.ephemeralCard,
                            isExpired && { opacity: 0.45 },
                          ]}
                          onLongPress={() => toggleMessageSelection(item.id)}
                          onPress={() => openImageInEditor(item)}
                          disabled={isExpired}
                        >
                          <Eye color="#0084FF" size={18} />
                          <Text style={styles.ephemeralText}>
                            {isExpired
                              ? "Opened"
                              : `View ${
                                  item.viewLimit === 1 ? "Once" : "Twice"
                                } Photo (${Math.max(
                                  0,
                                  item.viewLimit - myViews
                                )} left)`}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onLongPress={() => toggleMessageSelection(item.id)}
                          onPress={() => openImageInEditor(item)}
                        >
                          <Image
                            source={{ uri: item.imageUrl }}
                            style={styles.instaMediaImg}
                          />
                        </TouchableOpacity>
                      ))}

                    {item.text ? (
                      <Text style={styles.msgText}>{item.text}</Text>
                    ) : null}

                    {reactionValues.length > 0 && (
                      <View style={styles.reactionPill}>
                        <Text style={{ fontSize: 12 }}>
                          {reactionValues.slice(0, 5).join(" ")}
                        </Text>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>

                {index === messages.length - 1 && showSeenUnderLast && (
                  <Text style={styles.seenLabel}>Seen</Text>
                )}
              </View>
            </Swipeable>
          );
        }}
      />

      {/* Jump-to-Latest Down Arrow */}
      {(!isAtBottom || hasNewBelow) && (
        <TouchableOpacity
          style={styles.jumpDownBtn}
          onPress={() => {
            flatListRef.current?.scrollToEnd({ animated: true });
            setHasNewBelow(false);
          }}
        >
          <ChevronDown color="#FFFFFF" size={22} />
          {hasNewBelow && <View style={styles.newDot} />}
        </TouchableOpacity>
      )}

      {/* Reply Bar */}
      {replyTo && (
        <View style={styles.replyingBar}>
          <Text style={{ color: "#0084FF", fontSize: 12 }} numberOfLines={1}>
            Replying to {replyTo.senderName}: {replyTo.text || "Media"}
          </Text>
          <TouchableOpacity onPress={() => setReplyTo(null)}>
            <Text style={{ color: "#94A3B8", fontWeight: "700" }}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Bottom Input Bar Matching Reference Image 1 (+ | Type Message + Smiley | Circular Blue Button) */}
      {isCommunityReadOnly ? (
        <View style={styles.readOnlyBar}>
          <Text style={{ color: "#64748B", fontSize: 12 }}>
            Only Community Admins can post • Swipe left to forward
          </Text>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <TouchableOpacity
            style={styles.plusCircleBtn}
            onPress={() => setAttachOpen(true)}
          >
            <Plus color="#FFFFFF" size={20} />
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
            onPress={() => sendMessage()}
          >
            <CustomSendSvg />
          </TouchableOpacity>
        </View>
      )}

      {/* Attachment (+) Half-Sheet */}
      <HalfBottomSheet
        visible={attachOpen}
        onClose={() => setAttachOpen(false)}
        title="Share Attachment"
      >
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => openMediaPicker(true)}
        >
          <Camera color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>Take Photo & Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => openMediaPicker(false)}
        >
          <ImageIcon color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>Choose Image from Gallery</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            setAttachOpen(false);
            setStickerSheetOpen(true);
          }}
        >
          <Smile color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>Public Stickers</Text>
        </TouchableOpacity>
        {type === "COMMUNITY" && adminId === currentUser.firebaseUid && (
          <TouchableOpacity
            style={styles.sheetRow}
            onPress={() => {
              setAttachOpen(false);
              setSyllabusLinkSheet(true);
            }}
          >
            <Link2 color="#0084FF" size={20} />
            <Text style={styles.sheetRowText}>Link Syllabus Book</Text>
          </TouchableOpacity>
        )}
      </HalfBottomSheet>

      {/* Custom Reaction Emoji Picker */}
      <HalfBottomSheet
        visible={customEmojiOpen}
        onClose={() => setCustomEmojiOpen(false)}
        title="Choose Reaction Emoji"
      >
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
          <TextInput
            style={[styles.packInput, { flex: 1 }]}
            placeholder="Or type any emoji..."
            placeholderTextColor="#64748B"
            value={customEmojiInput}
            onChangeText={setCustomEmojiInput}
          />
          <TouchableOpacity
            style={styles.emojiSendBtn}
            onPress={() =>
              customEmojiInput.trim() &&
              applyReaction(singleSelectedMsg, customEmojiInput.trim())
            }
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>React</Text>
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {EXTRA_EMOJIS.map((em) => (
            <TouchableOpacity
              key={em}
              style={styles.emojiGridCell}
              onPress={() => applyReaction(singleSelectedMsg, em)}
            >
              <Text style={{ fontSize: 26 }}>{em}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </HalfBottomSheet>

      {/* Chat Details Screen */}
      <Modal
        visible={infoOpen}
        animationType="slide"
        onRequestClose={() => setInfoOpen(false)}
      >
        <View style={styles.infoContainer}>
          <View style={styles.infoHeader}>
            <TouchableOpacity
              onPress={() => setInfoOpen(false)}
              style={{ padding: 6 }}
            >
              <ArrowLeft color="#FFFFFF" size={22} />
            </TouchableOpacity>
            <Text style={styles.infoHeaderTitle}>Chat Details</Text>
          </View>

          <ScrollView contentContainerStyle={{ alignItems: "center", padding: 20 }}>
            <TouchableOpacity
              onPress={() =>
                otherPhoto &&
                setPfpModal({ visible: true, url: otherPhoto, name: title })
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
            <Text style={styles.infoName}>{title}</Text>
            <Text style={styles.infoSub}>{statusText}</Text>

            <View style={styles.settingsRow}>
              <TouchableOpacity
                style={styles.settingChip}
                onPress={() => toggleChatFlag("mutedBy")}
              >
                <BellOff color="#0084FF" size={18} />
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
                <FolderInput color="#0084FF" size={18} />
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
                <Pin color="#0084FF" size={18} />
                <Text style={styles.settingChipText}>
                  {chatMeta?.pinnedBy?.[currentUser.firebaseUid]
                    ? "Unpin"
                    : "Pin"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sharedTabs}>
              {["MEDIA", "LINKS", "BOOKS"].map((tab) => (
                <TouchableOpacity
                  key={tab}
                  style={[
                    styles.sharedTabBtn,
                    infoTab === tab && styles.sharedTabActive,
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
                        openImageInEditor(m);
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
                    <Text style={{ color: "#0084FF", fontSize: 13 }}>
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
                          params: { openItemId: m.bookId },
                        });
                      }}
                    >
                      <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                        {m.bookTitle}
                      </Text>
                      <Text style={{ color: "#0084FF", fontSize: 12 }}>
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

      <MediaEditorModal
        visible={!!editorBase64}
        base64Image={editorBase64}
        onClose={() => setEditorBase64(null)}
        onSend={handleEditedMediaSend}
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
              style={styles.addStickerBtn}
              onPress={addStickerToNewPack}
            >
              <Plus color="#0084FF" size={18} />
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
              <Plus color="#0084FF" size={16} />
              <Text
                style={{ color: "#0084FF", fontWeight: "700", fontSize: 13 }}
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
                          sendMessage({ stickerUrl: url });
                          setStickerSheetOpen(false);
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
  curvedHeader: {
    paddingTop: 42,
    paddingBottom: 16,
    paddingHorizontal: 14,
    backgroundColor: "#0084FF",
    flexDirection: "row",
    alignItems: "center",
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  headerIconBtn: { padding: 8 },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  statusPillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 2,
  },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  headerSub: { color: "rgba(255,255,255,0.9)", fontSize: 11, fontWeight: "600" },
  selectHeader: {
    paddingTop: 44,
    paddingBottom: 12,
    paddingHorizontal: 14,
    backgroundColor: "#07192E",
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#0084FF",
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
    backgroundColor: "#0084FF",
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
    borderColor: "#0084FF",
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
  rowCheckActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  msgAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  msgAvatarBadge: {
    position: "absolute",
    right: -1,
    bottom: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#22C55E",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#000000",
  },
  bubble: { maxWidth: "78%", paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18 },
  myBubble: { backgroundColor: "#0084FF", borderBottomRightRadius: 4 },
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
    color: "#0084FF",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 3,
  },
  msgText: { color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  instaMediaImg: { width: 220, height: 220, borderRadius: 14, marginBottom: 6 },
  stickerImg: { width: 120, height: 120, resizeMode: "contain" },
  ephemeralCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#000000",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#0084FF",
  },
  ephemeralText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  bookBubbleCard: {
    width: 210,
    backgroundColor: "#000000",
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 4,
  },
  bookBubbleCover: { width: "100%", height: 150, resizeMode: "cover" },
  bookBubbleFooter: { flexDirection: "row", alignItems: "center", padding: 8 },
  bookBubbleTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  bookBubbleSub: { color: "#0084FF", fontSize: 11 },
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
  reactionPill: {
    alignSelf: "flex-end",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
  },
  seenLabel: {
    color: "#64748B",
    fontSize: 11,
    alignSelf: "flex-end",
    marginTop: 2,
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
    borderColor: "#0084FF",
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
    backgroundColor: "#0084FF",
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
    backgroundColor: "#0084FF",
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
  emojiSendBtn: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: "center",
  },
  emojiGridCell: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  infoContainer: { flex: 1, backgroundColor: "#000000" },
  infoHeader: {
    paddingTop: 46,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: "#0B111A",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  infoHeaderTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  bigPfp: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 2,
    borderColor: "#0084FF",
    marginBottom: 12,
  },
  infoName: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  infoSub: { color: "#0084FF", fontSize: 13, marginTop: 2, marginBottom: 18 },
  settingsRow: { flexDirection: "row", gap: 10, width: "100%", marginBottom: 20 },
  settingChip: {
    flex: 1,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    gap: 6,
  },
  settingChipText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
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
  sharedTabBtn: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 8 },
  sharedTabActive: { backgroundColor: "#0084FF" },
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
  forwardSend: { color: "#0084FF", fontWeight: "700", fontSize: 13 },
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
    borderColor: "#0084FF",
  },
  savePackBtn: {
    backgroundColor: "#0084FF",
    padding: 13,
    borderRadius: 10,
    alignItems: "center",
  },
});

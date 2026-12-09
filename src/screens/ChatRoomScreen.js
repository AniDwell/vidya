import React, { useState, useEffect } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, ScrollView, StyleSheet
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import Svg, { Path } from "react-native-svg";
import {
  Pin, Forward, RotateCcw, Reply, Image as ImageIcon, Smile, BookOpen, Link2, Plus
} from "lucide-react-native";
import {
  collection, addDoc, query, orderBy, onSnapshot, doc, updateDoc, deleteDoc, where, arrayUnion, increment
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import { HalfBottomSheet, FullPfpModal } from "../components/BottomSheetModal";

const REACTIONS = ["❤️", "😂", "🔥", "👍", "😮"];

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

export default function ChatRoomScreen({ route, navigation, currentUser }) {
  const { chatId, title, type, adminId, otherPhoto } = route.params;
  const [chatMeta, setChatMeta] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [selectedMsg, setSelectedMsg] = useState(null);

  // Half-screen Forward Sheet
  const [forwardMsg, setForwardMsg] = useState(null);
  const [myChats, setMyChats] = useState([]);

  // Sticker Drawer & Public Pack Creator
  const [stickerSheetOpen, setStickerSheetOpen] = useState(false);
  const [stickerPacks, setStickerPacks] = useState([]);
  const [creatingPack, setCreatingPack] = useState(false);
  const [newPackName, setNewPackName] = useState("");
  const [newPackStickers, setNewPackStickers] = useState([]);

  // Community Linked Syllabus Sheet
  const [syllabusLinkSheet, setSyllabusLinkSheet] = useState(false);
  const [allSyllabus, setAllSyllabus] = useState([]);

  // Full PFP Viewer
  const [pfpModal, setPfpModal] = useState({ visible: false, url: "", name: "" });

  const isCommunityReadOnly = type === "COMMUNITY" && adminId !== currentUser.firebaseUid;

  // Listen to chat metadata (typing indicator + linked syllabus)
  useEffect(() => {
    return onSnapshot(doc(db, "chats", chatId), (snap) => {
      if (snap.exists()) setChatMeta(snap.data());
    });
  }, [chatId]);

  // Listen to messages
  useEffect(() => {
    const q = query(collection(db, "chats", chatId, "messages"), orderBy("createdAt", "asc"));
    return onSnapshot(q, (snap) => {
      setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [chatId]);

  // Listen to user's chats for Forward sheet & Channel Invites
  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      setMyChats(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  // Listen to public sticker packs
  useEffect(() => {
    return onSnapshot(collection(db, "sticker_packs"), (snap) => {
      setStickerPacks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  // Listen to public syllabus for community linking
  useEffect(() => {
    return onSnapshot(collection(db, "public_syllabus"), (snap) => {
      setAllSyllabus(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  // Typing indicator updater
  const handleTyping = (val) => {
    setText(val);
    updateDoc(doc(db, "chats", chatId), {
      [`typing.${currentUser.firebaseUid}`]: val.length > 0 ? currentUser.username : null,
    }).catch(() => {});
  };

  const bumpUnreadAndMeta = async (previewText) => {
    const updates = {
      lastMessage: previewText,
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
    if (!text.trim() && !extra.imageUrl && !extra.stickerUrl && !extra.inviteChatId) return;
    await addDoc(collection(db, "chats", chatId, "messages"), {
      text: text.trim(),
      senderId: currentUser.firebaseUid,
      senderName: currentUser.username,
      senderPhoto: currentUser.photoUrl,
      replyTo: replyTo ? { id: replyTo.id, text: replyTo.text || "Attachment", senderName: replyTo.senderName } : null,
      reactions: {},
      pinned: false,
      createdAt: Date.now(),
      ...extra,
    });
    const preview =
      extra.stickerUrl ? "Sent a sticker" :
      extra.imageUrl ? "Sent a photo" :
      extra.inviteChatId ? `Channel Invite: ${extra.inviteName}` :
      text.trim();
    await bumpUnreadAndMeta(preview);
    setText("");
    setReplyTo(null);
  };

  const handleSendImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (!res.canceled) {
      const url = await uploadImageToHost(res.assets[0].uri);
      await sendMessage({ imageUrl: url });
    }
  };

  const handleForwardToChat = async (targetChat) => {
    if (!forwardMsg) return;
    await addDoc(collection(db, "chats", targetChat.id, "messages"), {
      text: forwardMsg.text || "",
      imageUrl: forwardMsg.imageUrl || null,
      stickerUrl: forwardMsg.stickerUrl || null,
      forwarded: true,
      senderId: currentUser.firebaseUid,
      senderName: currentUser.username,
      senderPhoto: currentUser.photoUrl,
      reactions: {},
      pinned: false,
      createdAt: Date.now(),
    });
    await updateDoc(doc(db, "chats", targetChat.id), {
      lastMessage: forwardMsg.text || "Forwarded media",
      updatedAt: Date.now(),
    });
    setForwardMsg(null);
  };

  const handleSendChannelInvite = async (communityChat) => {
    await sendMessage({
      inviteChatId: communityChat.id,
      inviteName: communityChat.name,
      text: `Join ${communityChat.name} on EduChat`,
    });
    setForwardMsg(null);
  };

  const handleJoinInvitedChannel = async (inviteChatId, inviteName) => {
    await updateDoc(doc(db, "chats", inviteChatId), {
      participants: arrayUnion(currentUser.firebaseUid),
    });
    navigation.navigate("ChatRoom", {
      chatId: inviteChatId,
      title: inviteName,
      type: "COMMUNITY",
    });
  };

  const addReaction = async (msg, emoji) => {
    await updateDoc(doc(db, "chats", chatId, "messages", msg.id), {
      [`reactions.${currentUser.firebaseUid}`]: emoji,
    });
    setSelectedMsg(null);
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

  const linkSyllabusToCommunity = async (syllabusId) => {
    await updateDoc(doc(db, "chats", chatId), {
      linkedSyllabusIds: arrayUnion(syllabusId),
    });
    setSyllabusLinkSheet(false);
  };

  const activeTypers = Object.entries(chatMeta?.typing || {})
    .filter(([uid, name]) => uid !== currentUser.firebaseUid && !!name)
    .map(([, name]) => name);

  const pinnedMessages = messages.filter((m) => m.pinned);
  const linkedSyllabusItems = allSyllabus.filter((s) =>
    (chatMeta?.linkedSyllabusIds || []).includes(s.id)
  );

  return (
    <View style={styles.container}>
      {/* Instagram-style Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={{ flexDirection: "row", alignItems: "center", flex: 1 }}
          onPress={() =>
            otherPhoto && setPfpModal({ visible: true, url: otherPhoto, name: title })
          }
        >
          <Image
            source={otherPhoto ? { uri: otherPhoto } : require("../../assets/icon.png")}
            style={styles.headerAvatar}
          />
          <View>
            <Text style={styles.headerTitle}>{title}</Text>
            <Text style={styles.headerSub}>
              {activeTypers.length > 0 ? `${activeTypers.join(", ")} is typing...` : type}
            </Text>
          </View>
        </TouchableOpacity>

        {type === "COMMUNITY" && adminId === currentUser.firebaseUid && (
          <TouchableOpacity style={styles.linkBtn} onPress={() => setSyllabusLinkSheet(true)}>
            <Link2 color="#0084FF" size={16} />
            <Text style={styles.linkBtnText}>Link Syllabus</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Linked Syllabus Bar for Community */}
      {type === "COMMUNITY" && linkedSyllabusItems.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.syllabusStrip}>
          {linkedSyllabusItems.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.syllabusPill}
              onPress={() => navigation.navigate("MainTabs", { screen: "Syllabus", params: { openItemId: item.id } })}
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
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 14 }}
        renderItem={({ item }) => {
          const isMe = item.senderId === currentUser.firebaseUid;
          const reactionValues = Object.values(item.reactions || {});

          return (
            <Swipeable
              renderLeftActions={() => (
                <View style={styles.swipeIcon}><Reply color="#0084FF" size={20} /></View>
              )}
              onSwipeableLeftOpen={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setReplyTo(item);
              }}
              renderRightActions={() => (
                <View style={styles.swipeIcon}><Forward color="#0084FF" size={20} /></View>
              )}
              onSwipeableRightOpen={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setForwardMsg(item);
              }}
            >
              <View style={[styles.msgRow, isMe && { justifyContent: "flex-end" }]}>
                {!isMe && (
                  <TouchableOpacity
                    onPress={() =>
                      item.senderPhoto &&
                      setPfpModal({ visible: true, url: item.senderPhoto, name: item.senderName })
                    }
                  >
                    <Image
                      source={item.senderPhoto ? { uri: item.senderPhoto } : require("../../assets/icon.png")}
                      style={styles.msgAvatar}
                    />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  activeOpacity={0.85}
                  onLongPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setSelectedMsg(item);
                  }}
                  style={[
                    styles.bubble,
                    isMe ? styles.myBubble : styles.otherBubble,
                    item.stickerUrl && { backgroundColor: "transparent", borderWidth: 0, padding: 2 },
                  ]}
                >
                  {item.forwarded && <Text style={styles.forwardedLabel}>Forwarded</Text>}
                  {!isMe && <Text style={styles.senderName}>{item.senderName}</Text>}

                  {item.replyTo && (
                    <View style={styles.replyPreview}>
                      <Text style={styles.replyAuthor}>{item.replyTo.senderName}</Text>
                      <Text style={styles.replyBody} numberOfLines={1}>{item.replyTo.text}</Text>
                    </View>
                  )}

                  {item.stickerUrl && (
                    <Image source={{ uri: item.stickerUrl }} style={styles.stickerImg} />
                  )}

                  {item.imageUrl && (
                    <Image source={{ uri: item.imageUrl }} style={styles.msgImage} />
                  )}

                  {item.inviteChatId ? (
                    <View style={styles.inviteCard}>
                      <Text style={styles.inviteTitle}>Channel Invitation</Text>
                      <Text style={styles.inviteName}>{item.inviteName}</Text>
                      <TouchableOpacity
                        style={styles.joinBtn}
                        onPress={() => handleJoinInvitedChannel(item.inviteChatId, item.inviteName)}
                      >
                        <Text style={styles.joinBtnText}>Join Channel</Text>
                      </TouchableOpacity>
                    </View>
                  ) : item.text ? (
                    <Text style={styles.msgText}>{item.text}</Text>
                  ) : null}

                  {reactionValues.length > 0 && (
                    <View style={styles.reactionPill}>
                      <Text style={{ fontSize: 12 }}>{reactionValues.slice(0, 4).join(" ")}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </Swipeable>
          );
        }}
      />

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

      {/* Input Bar */}
      {isCommunityReadOnly ? (
        <View style={styles.readOnlyBar}>
          <Text style={{ color: "#64748B", fontSize: 13 }}>
            Only Community Admins can post • Swipe left to forward
          </Text>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <TouchableOpacity style={styles.iconBtn} onPress={handleSendImage}>
            <ImageIcon color="#0084FF" size={22} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} onPress={() => setStickerSheetOpen(true)}>
            <Smile color="#0084FF" size={22} />
          </TouchableOpacity>
          <TextInput
            style={styles.input}
            placeholder="Message..."
            placeholderTextColor="#64748B"
            value={text}
            onChangeText={handleTyping}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={() => sendMessage()}>
            <CustomSendSvg />
          </TouchableOpacity>
        </View>
      )}

      {/* Long Press Action Half-Sheet (Reactions + Pin + Forward + Unsend) */}
      <HalfBottomSheet
        visible={!!selectedMsg}
        onClose={() => setSelectedMsg(null)}
        title="Message Actions"
      >
        <View style={styles.reactionRow}>
          {REACTIONS.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={styles.reactionTap}
              onPress={() => addReaction(selectedMsg, emoji)}
            >
              <Text style={{ fontSize: 24 }}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => { setReplyTo(selectedMsg); setSelectedMsg(null); }}
        >
          <Reply color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>Reply</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.sheetRow}
          onPress={() => {
            const msg = selectedMsg;
            setSelectedMsg(null);
            setForwardMsg(msg);
          }}
        >
          <Forward color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>Forward</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.sheetRow}
          onPress={async () => {
            await updateDoc(doc(db, "chats", chatId, "messages", selectedMsg.id), {
              pinned: !selectedMsg.pinned,
            });
            setSelectedMsg(null);
          }}
        >
          <Pin color="#0084FF" size={20} />
          <Text style={styles.sheetRowText}>{selectedMsg?.pinned ? "Unpin" : "Pin Message"}</Text>
        </TouchableOpacity>

        {selectedMsg?.senderId === currentUser.firebaseUid && (
          <TouchableOpacity
            style={styles.sheetRow}
            onPress={async () => {
              await deleteDoc(doc(db, "chats", chatId, "messages", selectedMsg.id));
              setSelectedMsg(null);
            }}
          >
            <RotateCcw color="#EF4444" size={20} />
            <Text style={[styles.sheetRowText, { color: "#EF4444" }]}>Unsend</Text>
          </TouchableOpacity>
        )}
      </HalfBottomSheet>

      {/* Half-Screen Forward Menu */}
      <HalfBottomSheet
        visible={!!forwardMsg}
        onClose={() => setForwardMsg(null)}
        title="Forward to Chat"
      >
        <FlatList
          data={myChats}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => {
            const label =
              item.type === "DIRECT"
                ? Object.entries(item.userDetails || {}).find(([k]) => k !== currentUser.firebaseUid)?.[1]?.name
                : item.name;
            return (
              <TouchableOpacity style={styles.forwardItem} onPress={() => handleForwardToChat(item)}>
                <Text style={styles.forwardName}>{label}</Text>
                <Text style={styles.forwardSend}>Send</Text>
              </TouchableOpacity>
            );
          }}
        />
      </HalfBottomSheet>

      {/* Half-Screen Public Sticker Drawer + Creator */}
      <HalfBottomSheet
        visible={stickerSheetOpen}
        onClose={() => { setStickerSheetOpen(false); setCreatingPack(false); }}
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
            <TouchableOpacity style={styles.addStickerBtn} onPress={addStickerToNewPack}>
              <Plus color="#0084FF" size={18} />
              <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                Add Sticker Image ({newPackStickers.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.savePackBtn} onPress={savePublicStickerPack}>
              <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Save Pack for Everyone</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <TouchableOpacity style={styles.createPackTrigger} onPress={() => setCreatingPack(true)}>
              <Plus color="#0084FF" size={16} />
              <Text style={{ color: "#0084FF", fontWeight: "700", fontSize: 13 }}>
                Create New Sticker Pack
              </Text>
            </TouchableOpacity>
            <ScrollView>
              {stickerPacks.length === 0 ? (
                <Text style={{ color: "#64748B", textAlign: "center", marginTop: 24 }}>
                  No sticker packs yet. Create the first public pack!
                </Text>
              ) : (
                stickerPacks.map((pack) => (
                  <View key={pack.id} style={{ marginBottom: 14 }}>
                    <Text style={{ color: "#94A3B8", fontSize: 12, fontWeight: "700", marginBottom: 6 }}>
                      {pack.name} • by {pack.createdBy}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                      {(pack.stickers || []).map((url, idx) => (
                        <TouchableOpacity
                          key={idx}
                          onPress={() => {
                            sendMessage({ stickerUrl: url });
                            setStickerSheetOpen(false);
                          }}
                        >
                          <Image source={{ uri: url }} style={{ width: 68, height: 68, borderRadius: 10 }} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        )}
      </HalfBottomSheet>

      {/* Link Syllabus to Community Half-Sheet */}
      <HalfBottomSheet
        visible={syllabusLinkSheet}
        onClose={() => setSyllabusLinkSheet(false)}
        title="Link Syllabus to Community"
      >
        <FlatList
          data={allSyllabus}
          keyExtractor={(s) => s.id}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.forwardItem} onPress={() => linkSyllabusToCommunity(item.id)}>
              <View>
                <Text style={styles.forwardName}>{item.title}</Text>
                <Text style={{ color: "#64748B", fontSize: 12 }}>{item.subject} • {item.chapter}</Text>
              </View>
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
  header: {
    paddingTop: 46,
    paddingBottom: 12,
    paddingHorizontal: 14,
    backgroundColor: "#0B111A",
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  headerAvatar: { width: 38, height: 38, borderRadius: 19, marginRight: 10, borderWidth: 1, borderColor: "#1E293B" },
  headerTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  headerSub: { color: "#0084FF", fontSize: 11, fontWeight: "600" },
  linkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#000000",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  linkBtnText: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
  syllabusStrip: {
    maxHeight: 46,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    paddingHorizontal: 12,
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
    paddingVertical: 5,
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
  msgRow: { flexDirection: "row", alignItems: "flex-end", marginBottom: 10, gap: 6 },
  msgAvatar: { width: 28, height: 28, borderRadius: 14 },
  bubble: { maxWidth: "78%", padding: 11, borderRadius: 16 },
  myBubble: { backgroundColor: "#0084FF", borderBottomRightRadius: 4 },
  otherBubble: { backgroundColor: "#0B111A", borderWidth: 1, borderColor: "#1E293B", borderBottomLeftRadius: 4 },
  forwardedLabel: { color: "#CBD5E1", fontSize: 10, fontStyle: "italic", marginBottom: 3 },
  senderName: { color: "#0084FF", fontSize: 11, fontWeight: "700", marginBottom: 3 },
  msgText: { color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  msgImage: { width: 210, height: 170, borderRadius: 10, marginBottom: 4 },
  stickerImg: { width: 120, height: 120, resizeMode: "contain" },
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
  inviteCard: {
    backgroundColor: "#000000",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#0084FF",
    minWidth: 190,
  },
  inviteTitle: { color: "#0084FF", fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
  inviteName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", marginVertical: 4 },
  joinBtn: { backgroundColor: "#0084FF", paddingVertical: 8, borderRadius: 8, alignItems: "center", marginTop: 6 },
  joinBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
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
  swipeIcon: { justifyContent: "center", paddingHorizontal: 14 },
  replyingBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#0B111A",
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  readOnlyBar: { padding: 14, backgroundColor: "#0B111A", alignItems: "center", borderTopWidth: 1, borderTopColor: "#1E293B" },
  inputRow: {
    flexDirection: "row",
    padding: 10,
    backgroundColor: "#0B111A",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  iconBtn: { padding: 6 },
  input: {
    flex: 1,
    backgroundColor: "#000000",
    color: "#FFFFFF",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  sendBtn: {
    backgroundColor: "#0084FF",
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  reactionRow: { flexDirection: "row", justifyContent: "space-around", marginBottom: 14 },
  reactionTap: { backgroundColor: "#000000", padding: 10, borderRadius: 24, borderWidth: 1, borderColor: "#1E293B" },
  sheetRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#1E293B" },
  sheetRowText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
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
  savePackBtn: { backgroundColor: "#0084FF", padding: 13, borderRadius: 10, alignItems: "center" },
});

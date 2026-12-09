import React, { useState, useEffect } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, Modal, StyleSheet
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { Send, Pin, Forward, Trash2, RotateCcw, Reply } from "lucide-react-native";
import {
  collection, addDoc, query, orderBy, onSnapshot, doc, updateDoc, deleteDoc
} from "firebase/firestore";
import { db } from "../config/firebase";

export default function ChatRoomScreen({ route, currentUser }) {
  const { chatId, title, type, adminId } = route.params;
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [selectedMsg, setSelectedMsg] = useState(null);

  const isCommunityReadOnly = type === "COMMUNITY" && adminId !== currentUser.firebaseUid;

  useEffect(() => {
    const q = query(collection(db, "chats", chatId, "messages"), orderBy("createdAt", "asc"));
    return onSnapshot(q, (snap) => {
      setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [chatId]);

  const sendMessage = async () => {
    if (!text.trim()) return;
    await addDoc(collection(db, "chats", chatId, "messages"), {
      text: text.trim(),
      senderId: currentUser.firebaseUid,
      senderName: currentUser.username,
      replyTo: replyTo ? { id: replyTo.id, text: replyTo.text, senderName: replyTo.senderName } : null,
      pinned: false,
      createdAt: Date.now(),
    });
    await updateDoc(doc(db, "chats", chatId), {
      lastMessage: text.trim(),
      updatedAt: Date.now(),
    });
    setText("");
    setReplyTo(null);
  };

  const togglePin = async (msg) => {
    await updateDoc(doc(db, "chats", chatId, "messages", msg.id), { pinned: !msg.pinned });
    setSelectedMsg(null);
  };

  const unsendMessage = async (msg) => {
    await deleteDoc(doc(db, "chats", chatId, "messages", msg.id));
    setSelectedMsg(null);
  };

  const pinnedMessages = messages.filter((m) => m.pinned);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerSub}>{type}</Text>
      </View>

      {/* Pinned Banner */}
      {pinnedMessages.length > 0 && (
        <View style={styles.pinnedBar}>
          <Pin color="#FF6B00" size={14} />
          <Text style={styles.pinnedText} numberOfLines={1}>
            Pinned: {pinnedMessages[pinnedMessages.length - 1].text}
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
          return (
            <Swipeable
              renderLeftActions={() => (
                <View style={styles.swipeAction}><Reply color="#0084FF" size={20} /></View>
              )}
              onSwipeableLeftOpen={() => setReplyTo(item)}
              renderRightActions={() => (
                <View style={styles.swipeAction}><Forward color="#FF6B00" size={20} /></View>
              )}
              onSwipeableRightOpen={() => setSelectedMsg(item)}
            >
              <TouchableOpacity
                onLongPress={() => setSelectedMsg(item)}
                style={[styles.bubble, isMe ? styles.myBubble : styles.otherBubble]}
              >
                {!isMe && <Text style={styles.senderName}>{item.senderName}</Text>}
                {item.replyTo && (
                  <View style={styles.replyPreview}>
                    <Text style={styles.replyAuthor}>{item.replyTo.senderName}</Text>
                    <Text style={styles.replyBody} numberOfLines={1}>{item.replyTo.text}</Text>
                  </View>
                )}
                {item.imageUrl && (
                  <Image source={{ uri: item.imageUrl }} style={styles.msgImage} />
                )}
                <Text style={styles.msgText}>{item.text}</Text>
                {type === "COMMUNITY" && (
                  <TouchableOpacity style={styles.shareChip} onPress={() => setSelectedMsg(item)}>
                    <Forward color="#FF6B00" size={14} />
                    <Text style={{ color: "#FF6B00", fontSize: 11, fontWeight: "700" }}>Share to Chat</Text>
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            </Swipeable>
          );
        }}
      />

      {/* Reply Bar */}
      {replyTo && (
        <View style={styles.replyingBar}>
          <Text style={{ color: "#0084FF", fontSize: 12 }}>Replying to {replyTo.senderName}: {replyTo.text}</Text>
          <TouchableOpacity onPress={() => setReplyTo(null)}><Text style={{ color: "#FF6B00" }}>✕</Text></TouchableOpacity>
        </View>
      )}

      {/* Input Area */}
      {isCommunityReadOnly ? (
        <View style={styles.readOnlyBar}>
          <Text style={{ color: "#94A3B8", fontSize: 13 }}>Only Community Admins can send messages</Text>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Message..."
            placeholderTextColor="#64748B"
            value={text}
            onChangeText={setText}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={sendMessage}>
            <Send color="#FFFFFF" size={20} />
          </TouchableOpacity>
        </View>
      )}

      {/* Long Press Action Modal */}
      <Modal visible={!!selectedMsg} transparent animationType="fade">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setSelectedMsg(null)}>
          <View style={styles.actionSheet}>
            <TouchableOpacity style={styles.actionRow} onPress={() => { setReplyTo(selectedMsg); setSelectedMsg(null); }}>
              <Reply color="#0084FF" size={20} />
              <Text style={styles.actionText}>Reply</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionRow} onPress={() => togglePin(selectedMsg)}>
              <Pin color="#FF6B00" size={20} />
              <Text style={styles.actionText}>{selectedMsg?.pinned ? "Unpin Message" : "Pin Message"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionRow} onPress={() => setSelectedMsg(null)}>
              <Forward color="#0084FF" size={20} />
              <Text style={styles.actionText}>Forward to Chat</Text>
            </TouchableOpacity>
            {selectedMsg?.senderId === currentUser.firebaseUid && (
              <TouchableOpacity style={styles.actionRow} onPress={() => unsendMessage(selectedMsg)}>
                <RotateCcw color="#EF4444" size={20} />
                <Text style={[styles.actionText, { color: "#EF4444" }]}>Unsend for Everyone</Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: { paddingTop: 48, paddingBottom: 12, paddingHorizontal: 16, backgroundColor: "#0B111A" },
  headerTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  headerSub: { color: "#0084FF", fontSize: 11, fontWeight: "600" },
  pinnedBar: {
    flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#0B111A",
    paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#1E293B",
  },
  pinnedText: { color: "#E2E8F0", fontSize: 12, flex: 1 },
  bubble: { maxWidth: "80%", padding: 12, borderRadius: 14, marginBottom: 10 },
  myBubble: { alignSelf: "flex-end", backgroundColor: "#0084FF" },
  otherBubble: { alignSelf: "flex-start", backgroundColor: "#0B111A", borderWidth: 1, borderColor: "#1E293B" },
  senderName: { color: "#FF6B00", fontSize: 11, fontWeight: "700", marginBottom: 4 },
  msgText: { color: "#FFFFFF", fontSize: 15 },
  msgImage: { width: 220, height: 160, borderRadius: 10, marginBottom: 6 },
  replyPreview: {
    backgroundColor: "rgba(0,0,0,0.35)", padding: 6, borderRadius: 8,
    borderLeftWidth: 3, borderLeftColor: "#FF6B00", marginBottom: 6,
  },
  replyAuthor: { color: "#FF6B00", fontSize: 11, fontWeight: "700" },
  replyBody: { color: "#CBD5E1", fontSize: 12 },
  shareChip: {
    flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8,
    backgroundColor: "#000", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, alignSelf: "flex-start",
  },
  swipeAction: { justifyContent: "center", paddingHorizontal: 16 },
  replyingBar: {
    flexDirection: "row", justifyContent: "space-between", backgroundColor: "#0B111A",
    padding: 10, borderTopWidth: 1, borderTopColor: "#1E293B",
  },
  readOnlyBar: { padding: 16, backgroundColor: "#0B111A", alignItems: "center" },
  inputRow: { flexDirection: "row", padding: 10, backgroundColor: "#0B111A", alignItems: "center", gap: 8 },
  input: {
    flex: 1, backgroundColor: "#000000", color: "#FFFFFF", borderRadius: 22,
    paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: "#1E293B",
  },
  sendBtn: { backgroundColor: "#FF6B00", width: 44, height: 44, borderRadius: 22, justifyContent: "center", alignItems: "center" },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "center", padding: 24 },
  actionSheet: { backgroundColor: "#0B111A", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: "#1E293B" },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  actionText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
});

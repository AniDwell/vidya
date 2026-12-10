import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Image,
  StyleSheet,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Heart, Reply, Trash2, X } from "lucide-react-native";
import {
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  increment,
} from "firebase/firestore";
import { db } from "../config/firebase";
import { HalfBottomSheet } from "./BottomSheetModal";

const ACCENT_BLUE = "#0084FF";

function SendArrowSvg() {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.4 20.4L20.85 12.92C21.66 12.57 21.66 11.43 20.85 11.08L3.4 3.6C2.74 3.31 2.01 3.8 2.01 4.51L2 9.12C2 9.62 2.37 10.05 2.87 10.11L15 12L2.87 13.88C2.37 13.95 2 14.38 2 14.88L2.01 19.49C2.01 20.2 2.74 20.69 3.4 20.4Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

const formatTime = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  let hrs = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, "0");
  const ampm = hrs >= 12 ? "pm" : "am";
  hrs = hrs % 12 || 12;
  return `${String(hrs).padStart(2, "0")}:${mins} ${ampm}`;
};

export default function CommunityCommentsSheet({
  visible,
  onClose,
  chatId,
  message,
  currentUser,
  isCommunityAdmin,
}) {
  const [comments, setComments] = useState([]);
  const [input, setInput] = useState("");
  const [replyingTo, setReplyingTo] = useState(null);

  useEffect(() => {
    if (!visible || !message?.id) {
      setComments([]);
      setReplyingTo(null);
      setInput("");
      return;
    }

    const q = query(
      collection(db, "chats", chatId, "messages", message.id, "comments"),
      orderBy("createdAt", "asc")
    );

    return onSnapshot(q, (snap) => {
      setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [visible, chatId, message?.id]);

  const handleSendComment = async () => {
    const clean = input.trim();
    if (!clean || !message?.id) return;

    const replyPayload = replyingTo
      ? {
          id: replyingTo.id,
          senderName: replyingTo.senderName,
          text: replyingTo.text,
        }
      : null;

    setInput("");
    setReplyingTo(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    await addDoc(
      collection(db, "chats", chatId, "messages", message.id, "comments"),
      {
        text: clean,
        senderId: currentUser.firebaseUid,
        senderName: currentUser.username,
        senderPhoto: currentUser.photoUrl,
        likes: [],
        replyTo: replyPayload,
        deletedByAdmin: false,
        createdAt: Date.now(),
      }
    );

    await updateDoc(doc(db, "chats", chatId, "messages", message.id), {
      commentCount: increment(1),
    }).catch(() => {});
  };

  const handleToggleLike = async (comment) => {
    if (comment.deletedByAdmin || !message?.id) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const likesArr = Array.isArray(comment.likes) ? comment.likes : [];
    const alreadyLiked = likesArr.includes(currentUser.firebaseUid);

    await updateDoc(
      doc(
        db,
        "chats",
        chatId,
        "messages",
        message.id,
        "comments",
        comment.id
      ),
      {
        likes: alreadyLiked
          ? arrayRemove(currentUser.firebaseUid)
          : arrayUnion(currentUser.firebaseUid),
      }
    ).catch(() => {});
  };

  const handleDeleteComment = async (comment) => {
    if (!message?.id) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const commentRef = doc(
      db,
      "chats",
      chatId,
      "messages",
      message.id,
      "comments",
      comment.id
    );

    const isOwnComment = comment.senderId === currentUser.firebaseUid;

    if (isOwnComment) {
      // User deletes their own comment completely
      await deleteDoc(commentRef).catch(() => {});
      await updateDoc(doc(db, "chats", chatId, "messages", message.id), {
        commentCount: increment(-1),
      }).catch(() => {});
    } else if (isCommunityAdmin) {
      // Community Owner / Admin deletes another user's comment -> shows English admin notice
      await updateDoc(commentRef, {
        deletedByAdmin: true,
        text: "This comment was deleted by an admin.",
        likes: [],
        replyTo: null,
      }).catch(() => {});
    }
  };

  return (
    <HalfBottomSheet
      visible={visible}
      onClose={onClose}
      title={`Comments (${comments.length})`}
    >
      <FlatList
        data={comments}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingBottom: 80 }}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            No comments yet. Be the first to comment!
          </Text>
        }
        renderItem={({ item }) => {
          const isOwn = item.senderId === currentUser.firebaseUid;
          const canDelete =
            !item.deletedByAdmin && (isOwn || isCommunityAdmin);
          const likesArr = Array.isArray(item.likes) ? item.likes : [];
          const isLiked = likesArr.includes(currentUser.firebaseUid);

          return (
            <View style={styles.commentRow}>
              <Image
                source={
                  item.senderPhoto
                    ? { uri: item.senderPhoto }
                    : require("../../assets/icon.png")
                }
                style={styles.avatar}
              />

              <View style={{ flex: 1 }}>
                <View style={styles.topLine}>
                  <Text style={styles.authorName}>{item.senderName}</Text>
                  <Text style={styles.timeText}>
                    {formatTime(item.createdAt)}
                  </Text>
                </View>

                {item.deletedByAdmin ? (
                  <Text style={styles.adminDeletedText}>
                    This comment was deleted by an admin.
                  </Text>
                ) : (
                  <>
                    {item.replyTo && (
                      <View style={styles.replyQuoteBox}>
                        <Text style={styles.replyQuoteAuthor}>
                          {item.replyTo.senderName}
                        </Text>
                        <Text style={styles.replyQuoteBody} numberOfLines={1}>
                          {item.replyTo.text}
                        </Text>
                      </View>
                    )}

                    <Text style={styles.commentBody}>{item.text}</Text>

                    {/* Actions Row: Like + Reply + Delete */}
                    <View style={styles.actionsRow}>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => handleToggleLike(item)}
                      >
                        <Heart
                          size={14}
                          color={isLiked ? "#EF4444" : "#94A3B8"}
                          fill={isLiked ? "#EF4444" : "none"}
                        />
                        {likesArr.length > 0 && (
                          <Text
                            style={[
                              styles.actionText,
                              isLiked && { color: "#EF4444" },
                            ]}
                          >
                            {likesArr.length}
                          </Text>
                        )}
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => setReplyingTo(item)}
                      >
                        <Reply size={14} color="#94A3B8" />
                        <Text style={styles.actionText}>Reply</Text>
                      </TouchableOpacity>

                      {canDelete && (
                        <TouchableOpacity
                          style={styles.actionBtn}
                          onPress={() => handleDeleteComment(item)}
                        >
                          <Trash2 size={14} color="#EF4444" />
                          <Text
                            style={[styles.actionText, { color: "#EF4444" }]}
                          >
                            Delete
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </>
                )}
              </View>
            </View>
          );
        }}
      />

      {/* Reply Preview Banner + Input Bar with Send Arrow SVG */}
      <View style={styles.bottomDock}>
        {replyingTo && (
          <View style={styles.replyBanner}>
            <Text style={styles.replyBannerText} numberOfLines={1}>
              Replying to {replyingTo.senderName}: {replyingTo.text}
            </Text>
            <TouchableOpacity onPress={() => setReplyingTo(null)}>
              <X color="#94A3B8" size={16} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.inputField}
            placeholder={
              replyingTo
                ? `Reply to ${replyingTo.senderName}...`
                : "Write a comment..."
            }
            placeholderTextColor="#64748B"
            value={input}
            onChangeText={setInput}
          />
          <TouchableOpacity
            style={styles.sendIconBtn}
            onPress={handleSendComment}
          >
            <SendArrowSvg />
          </TouchableOpacity>
        </View>
      </View>
    </HalfBottomSheet>
  );
}

const styles = StyleSheet.create({
  emptyText: {
    color: "#64748B",
    fontSize: 13,
    textAlign: "center",
    marginTop: 28,
  },
  commentRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  topLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  authorName: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  timeText: { color: "#64748B", fontSize: 10, fontWeight: "600" },
  adminDeletedText: {
    color: "#64748B",
    fontSize: 13,
    fontStyle: "italic",
    marginTop: 4,
  },
  replyQuoteBox: {
    backgroundColor: "#000000",
    borderLeftWidth: 2.5,
    borderLeftColor: ACCENT_BLUE,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    marginTop: 5,
  },
  replyQuoteAuthor: {
    color: ACCENT_BLUE,
    fontSize: 11,
    fontWeight: "700",
  },
  replyQuoteBody: {
    color: "#94A3B8",
    fontSize: 12,
  },
  commentBody: {
    color: "#E2E8F0",
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 8,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 2,
  },
  actionText: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "700",
  },
  bottomDock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#0B111A",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
    paddingTop: 8,
  },
  replyBanner: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#000000",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  replyBannerText: {
    color: ACCENT_BLUE,
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
    marginRight: 8,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  inputField: {
    flex: 1,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 9,
    color: "#FFFFFF",
    fontSize: 14,
  },
  sendIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: ACCENT_BLUE,
    justifyContent: "center",
    alignItems: "center",
  },
});

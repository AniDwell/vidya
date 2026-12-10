import React, { useState } from "react";
import {
  View, Text, Modal, TouchableOpacity, Image, ScrollView, FlatList, StyleSheet, Dimensions
} from "react-native";
import { X, ZoomIn, ZoomOut, Check, Send, Edit3 } from "lucide-react-native";

const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = Dimensions.get("window");

export function HalfBottomSheet({ visible, onClose, title, children }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheetContainer}>
          <View style={styles.handleBar} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X color="#94A3B8" size={20} />
            </TouchableOpacity>
          </View>
          <View style={{ flex: 1 }}>{children}</View>
        </View>
      </View>
    </Modal>
  );
}

// Instagram-style Forward / Share Sheet with PFP, Username, Checkmark & Send Button
export function InstagramShareSheet({
  visible,
  onClose,
  title = "Send to",
  chats = [],
  currentUserId,
  onSendToSelected,
  topExtra = null,
}) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [sending, setSending] = useState(false);

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmSend = async () => {
    if (selectedIds.length === 0 || sending) return;
    setSending(true);
    try {
      const chosenChats = chats.filter((c) => selectedIds.includes(c.id));
      await onSendToSelected(chosenChats);
      setSelectedIds([]);
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <HalfBottomSheet
      visible={visible}
      onClose={() => {
        setSelectedIds([]);
        onClose();
      }}
      title={title}
    >
      {topExtra}
      <FlatList
        data={chats}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingBottom: 70 }}
        renderItem={({ item }) => {
          const otherEntry =
            item.type === "DIRECT"
              ? Object.entries(item.userDetails || {}).find(([k]) => k !== currentUserId)
              : null;
          const displayName = item.type === "DIRECT" ? otherEntry?.[1]?.name : item.name;
          const avatarUrl = item.type === "DIRECT" ? otherEntry?.[1]?.photo : item.photoUrl;
          const isChecked = selectedIds.includes(item.id);

          return (
            <TouchableOpacity
              style={styles.instaShareRow}
              activeOpacity={0.8}
              onPress={() => toggleSelect(item.id)}
            >
              <Image
                source={avatarUrl ? { uri: avatarUrl } : require("../../assets/icon.png")}
                style={styles.instaAvatar}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.instaName} numberOfLines={1}>
                  {displayName || "Chat"}
                </Text>
                <Text style={styles.instaSub}>
                  {item.type === "DIRECT" ? "Direct Message" : item.type}
                </Text>
              </View>

              <View style={[styles.checkCircle, isChecked && styles.checkCircleActive]}>
                {isChecked && <Check color="#FFFFFF" size={14} />}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {selectedIds.length > 0 && (
        <View style={styles.sendFooter}>
          <TouchableOpacity style={styles.instaSendBtn} onPress={handleConfirmSend} disabled={sending}>
            <Send color="#FFFFFF" size={16} />
            <Text style={styles.instaSendText}>
              {sending ? "Sending..." : `Send (${selectedIds.length})`}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </HalfBottomSheet>
  );
}

export function FullPfpModal({ visible, imageUrl, name, onClose, onEditPress = null }) {
  const [scale, setScale] = useState(1);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.pfpOverlay}>
        <View style={styles.pfpTopBar}>
          <Text style={styles.pfpName} numberOfLines={1}>{name || "Photo"}</Text>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            {onEditPress && (
              <TouchableOpacity
                onPress={() => {
                  setScale(1);
                  onEditPress();
                }}
                style={styles.editPillBtn}
              >
                <Edit3 color="#FFFFFF" size={15} />
                <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>Edit</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setScale((s) => Math.max(1, s - 0.5))} style={styles.zoomBtn}>
              <ZoomOut color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setScale((s) => Math.min(3.5, s + 0.5))} style={styles.zoomBtn}>
              <ZoomIn color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setScale(1); onClose(); }} style={styles.zoomBtn}>
              <X color="#FFFFFF" size={22} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          maximumZoomScale={4}
          minimumZoomScale={1}
          pinchGestureEnabled
          contentContainerStyle={styles.pfpScroll}
          horizontal={scale > 1}
        >
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={{ width: SCREEN_WIDTH * scale, height: SCREEN_HEIGHT * 0.72 * scale }}
              resizeMode="contain"
            />
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

export function ConfirmModal({ visible, title, message, confirmText = "Confirm", onConfirm, onCancel, danger = false }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.confirmOverlay}>
        <View style={styles.confirmCard}>
          <Text style={styles.confirmTitle}>{title}</Text>
          <Text style={styles.confirmMsg}>{message}</Text>
          <View style={styles.confirmRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.okBtn, danger && { backgroundColor: "#DC2626" }]}
              onPress={onConfirm}
            >
              <Text style={styles.okText}>{confirmText}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.75)" },
  sheetBackdrop: { flex: 1 },
  sheetContainer: {
    height: SCREEN_HEIGHT * 0.56,
    backgroundColor: "#0B111A",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  handleBar: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#334155",
    alignSelf: "center",
    marginTop: 10,
    marginBottom: 10,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    marginBottom: 8,
  },
  sheetTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  closeBtn: { padding: 4 },
  instaShareRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
    gap: 12,
  },
  instaAvatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: "#1E293B" },
  instaName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  instaSub: { color: "#64748B", fontSize: 11, marginTop: 1 },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#475569",
    justifyContent: "center",
    alignItems: "center",
  },
  checkCircleActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  sendFooter: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 8,
    backgroundColor: "#0B111A",
  },
  instaSendBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0084FF",
    paddingVertical: 13,
    borderRadius: 12,
  },
  instaSendText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  pfpOverlay: { flex: 1, backgroundColor: "#000000" },
  pfpTopBar: {
    paddingTop: 46,
    paddingHorizontal: 14,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  pfpName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", flex: 1 },
  editPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  zoomBtn: { padding: 6 },
  pfpScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
  confirmOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.82)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  confirmCard: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  confirmTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", marginBottom: 8 },
  confirmMsg: { color: "#94A3B8", fontSize: 14, marginBottom: 20, lineHeight: 20 },
  confirmRow: { flexDirection: "row", gap: 10 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  cancelText: { color: "#CBD5E1", fontWeight: "600" },
  okBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#0084FF",
    alignItems: "center",
  },
  okText: { color: "#FFFFFF", fontWeight: "700" },
});

import React, { useState } from "react";
import {
  View, Text, Modal, TouchableOpacity, Image, ScrollView, StyleSheet, Dimensions
} from "react-native";
import { X, ZoomIn, ZoomOut } from "lucide-react-native";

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

export function FullPfpModal({ visible, imageUrl, name, onClose }) {
  const [scale, setScale] = useState(1);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.pfpOverlay}>
        <View style={styles.pfpTopBar}>
          <Text style={styles.pfpName} numberOfLines={1}>{name || "Photo"}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TouchableOpacity onPress={() => setScale((s) => Math.max(1, s - 0.5))} style={styles.zoomBtn}>
              <ZoomOut color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setScale((s) => Math.min(3, s + 0.5))} style={styles.zoomBtn}>
              <ZoomIn color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setScale(1); onClose(); }} style={styles.zoomBtn}>
              <X color="#FFFFFF" size={22} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          maximumZoomScale={3.5}
          minimumZoomScale={1}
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
  sheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.72)" },
  sheetBackdrop: { flex: 1 },
  sheetContainer: {
    height: SCREEN_HEIGHT * 0.52,
    backgroundColor: "#0B111A",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 16,
    paddingBottom: 16,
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
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    marginBottom: 10,
  },
  sheetTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  closeBtn: { padding: 4 },
  pfpOverlay: { flex: 1, backgroundColor: "#000000" },
  pfpTopBar: {
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  pfpName: { color: "#FFFFFF", fontSize: 16, fontWeight: "700", flex: 1 },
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

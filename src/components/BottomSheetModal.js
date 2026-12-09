import React from "react";
import {
  View, Text, Modal, TouchableOpacity, Image, StyleSheet, Dimensions
} from "react-native";
import { X } from "lucide-react-native";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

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
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.pfpOverlay}>
        <TouchableOpacity style={styles.pfpClose} onPress={onClose}>
          <X color="#FFFFFF" size={26} />
        </TouchableOpacity>
        {name ? <Text style={styles.pfpName}>{name}</Text> : null}
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.pfpFull} resizeMode="contain" />
        ) : null}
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
  pfpOverlay: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  pfpClose: { position: "absolute", top: 48, right: 20, zIndex: 10, padding: 8 },
  pfpName: { position: "absolute", top: 52, left: 20, color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  pfpFull: { width: "100%", height: "75%" },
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

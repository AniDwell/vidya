import React from "react";
import { View, Text, Image, StyleSheet } from "react-native";
import QRCode from "react-native-qrcode-svg";

export default function ProfileScreen({ currentUser }) {
  return (
    <View style={styles.container}>
      <Image source={{ uri: currentUser.photoUrl }} style={styles.avatar} />
      <Text style={styles.name}>{currentUser.username}</Text>
      <Text style={styles.bio}>{currentUser.bio}</Text>

      <View style={styles.qrCard}>
        <Text style={styles.uidLabel}>YOUR UNIQUE UID</Text>
        <Text style={styles.uidCode}>{currentUser.customUid}</Text>
        <View style={styles.qrWrapper}>
          <QRCode
            value={currentUser.customUid}
            size={180}
            color="#000000"
            backgroundColor="#FFFFFF"
          />
        </View>
        <Text style={styles.hint}>Share this QR or UID so friends can add you</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000", alignItems: "center", paddingTop: 70, paddingHorizontal: 20 },
  avatar: { width: 100, height: 100, borderRadius: 50, borderWidth: 3, borderColor: "#0084FF", marginBottom: 12 },
  name: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  bio: { color: "#94A3B8", fontSize: 14, textAlign: "center", marginTop: 4, marginBottom: 24 },
  qrCard: {
    width: "100%", backgroundColor: "#0B111A", borderRadius: 20, padding: 24,
    alignItems: "center", borderWidth: 1, borderColor: "#1E293B",
  },
  uidLabel: { color: "#0084FF", fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  uidCode: { color: "#FF6B00", fontSize: 24, fontWeight: "800", marginVertical: 6 },
  qrWrapper: { backgroundColor: "#FFFFFF", padding: 14, borderRadius: 16, marginVertical: 14 },
  hint: { color: "#64748B", fontSize: 12 },
});

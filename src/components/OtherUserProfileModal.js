import React, { useState, useRef } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  Modal,
  NativeModules,
  Share,
  StyleSheet,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import Svg, { Path } from "react-native-svg";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Haptics from "expo-haptics";
import {
  ArrowLeft,
  BadgeCheck,
  MessageCircle,
  Globe,
  Copy,
  Check,
  Share2,
} from "lucide-react-native";
import { HalfBottomSheet, FullPfpModal } from "./BottomSheetModal";

function ShareProfileSvg() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 8C19.6569 8 21 6.65685 21 5C21 3.34315 19.6569 2 18 2C16.3431 2 15 3.34315 15 5C15 5.12548 15.0077 5.24917 15.0227 5.37061L8.08259 9.19071C7.54305 8.46624 6.68203 8 5.71429 8C4.07346 8 2.71429 9.34315 2.71429 11C2.71429 12.6569 4.07346 14 5.71429 14C6.68203 14 7.54305 13.5338 8.08259 12.8093L15.0227 16.6294C15.0077 16.7508 15 16.8745 15 17C15 18.6569 16.3431 20 18 20C19.6569 20 21 18.6569 21 17C21 15.3431 19.6569 14 18 14C17.0323 14 16.1712 14.4662 15.6317 15.1907L8.69158 11.3706C8.70658 11.2492 8.71429 11.1255 8.71429 11C8.71429 10.8745 8.70658 10.7508 8.69158 10.6294L15.6317 6.80929C16.1712 7.53376 17.0323 8 18 8Z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

export default function OtherUserProfileModal({
  visible,
  user,
  onClose,
  onMessagePress,
}) {
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [pfpZoomOpen, setPfpZoomOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const qrRef = useRef(null);

  if (!user) return null;

  const isOfficial =
    user.officialTag === "OFFICIAL" || user.customUid === "EDU-AMNIN";
  const isOnline =
    user.lastActive && Date.now() - user.lastActive < 120000;

  const handleCopyId = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      if (NativeModules.Clipboard?.setString) {
        NativeModules.Clipboard.setString(user.customUid);
      } else {
        await Share.share({ message: user.customUid });
      }
    } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShareQrImage = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!qrRef.current) return;
    qrRef.current.toDataURL(async (base64Data) => {
      try {
        const fileUri =
          FileSystem.cacheDirectory + `Redo_Profile_${user.customUid}.png`;
        await FileSystem.writeAsStringAsync(fileUri, base64Data, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(fileUri, {
            dialogTitle: `Share ${user.username}'s Redo Profile`,
          });
        }
      } catch {
        await Share.share({
          message: `Connect with ${user.username} on Redo! Edu ID: ${user.customUid}`,
        });
      }
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose} style={{ padding: 6 }}>
            <ArrowLeft color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Profile
          </Text>
          <View style={{ width: 34 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {/* User PFP + Online Dot */}
          <TouchableOpacity
            onPress={() => setPfpZoomOpen(true)}
            style={styles.avatarWrap}
          >
            <Image
              source={
                user.photoUrl
                  ? { uri: user.photoUrl }
                  : require("../../assets/icon.png")
              }
              style={styles.avatar}
            />
            {isOnline && <View style={styles.onlineDot} />}
          </TouchableOpacity>

          {/* Username + Blue Tick */}
          <View style={styles.nameRow}>
            <Text style={styles.username}>{user.username}</Text>
            {(user.isVerified || isOfficial) && (
              <BadgeCheck color="#0084FF" size={21} />
            )}
          </View>

          {isOfficial && (
            <View style={styles.officialPill}>
              <Text style={styles.officialText}>OFFICIAL</Text>
            </View>
          )}

          {/* User Bio */}
          <Text style={styles.bioText}>
            {user.bio || "Learning on Redo"}
          </Text>

          {/* Action Row Below Bio: Message Button + Share Profile SVG Button */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.messageBtn}
              onPress={() => {
                onClose();
                onMessagePress && onMessagePress(user);
              }}
            >
              <MessageCircle color="#FFFFFF" size={18} />
              <Text style={styles.messageBtnText}>Message</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.shareSvgBtn}
              onPress={() => setShareSheetOpen(true)}
            >
              <ShareProfileSvg />
              <Text style={styles.shareSvgBtnText}>Share Profile</Text>
            </TouchableOpacity>
          </View>

          {/* Linked Communities in User's Bio */}
          {Array.isArray(user.bioChannels) && user.bioChannels.length > 0 && (
            <View style={styles.channelsBox}>
              <Text style={styles.sectionLabel}>COMMUNITIES IN BIO</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {user.bioChannels.map((ch, i) => (
                  <View key={i} style={styles.channelTag}>
                    <Globe color="#0084FF" size={12} />
                    <Text style={styles.channelTagText}>{ch.name}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </ScrollView>

        {/* Share Profile Half-Sheet (Shows QR Code + Edu ID + Copy + Share) */}
        <HalfBottomSheet
          visible={shareSheetOpen}
          onClose={() => setShareSheetOpen(false)}
          title={`Share ${user.username}'s Profile`}
        >
          <View style={styles.shareSheetBody}>
            <Text style={styles.uidLabel}>EDU ID</Text>
            <View style={styles.uidRow}>
              <Text style={styles.uidValue}>{user.customUid}</Text>
              <TouchableOpacity style={styles.copyChip} onPress={handleCopyId}>
                {copied ? (
                  <Check color="#22C55E" size={15} />
                ) : (
                  <Copy color="#0084FF" size={15} />
                )}
                <Text
                  style={[styles.copyChipText, copied && { color: "#22C55E" }]}
                >
                  {copied ? "Copied" : "Copy ID"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.qrFrame}>
              <QRCode
                value={user.customUid || "EDU-USER"}
                size={156}
                color="#000000"
                backgroundColor="#FFFFFF"
                getRef={(ref) => (qrRef.current = ref)}
              />
            </View>

            <TouchableOpacity
              style={styles.shareQrFullBtn}
              onPress={handleShareQrImage}
            >
              <Share2 color="#FFFFFF" size={16} />
              <Text style={styles.shareQrFullText}>Share QR & Profile ID</Text>
            </TouchableOpacity>
          </View>
        </HalfBottomSheet>

        <FullPfpModal
          visible={pfpZoomOpen}
          imageUrl={user.photoUrl}
          name={user.username}
          onClose={() => setPfpZoomOpen(false)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  topBar: {
    paddingTop: 42,
    paddingBottom: 12,
    paddingHorizontal: 14,
    backgroundColor: "#0B111A",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  headerTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  content: {
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 40,
  },
  avatarWrap: { position: "relative", marginBottom: 14 },
  avatar: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 2.5,
    borderColor: "#0084FF",
  },
  onlineDot: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#22C55E",
    borderWidth: 2.5,
    borderColor: "#000000",
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  username: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  officialPill: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 6,
  },
  officialText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  bioText: {
    color: "#CBD5E1",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginTop: 10,
    marginBottom: 20,
  },
  actionRow: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
    marginBottom: 22,
  },
  messageBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0084FF",
    paddingVertical: 13,
    borderRadius: 14,
  },
  messageBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  shareSvgBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingVertical: 13,
    borderRadius: 14,
  },
  shareSvgBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  channelsBox: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  sectionLabel: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 10,
  },
  channelTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  channelTagText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  shareSheetBody: { alignItems: "center", paddingTop: 4 },
  uidLabel: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  uidRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 6,
  },
  uidValue: { color: "#0084FF", fontSize: 20, fontWeight: "800" },
  copyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  copyChipText: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
  qrFrame: {
    backgroundColor: "#FFFFFF",
    padding: 12,
    borderRadius: 14,
    marginVertical: 12,
  },
  shareQrFullBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0084FF",
    width: "100%",
    paddingVertical: 12,
    borderRadius: 12,
  },
  shareQrFullText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});

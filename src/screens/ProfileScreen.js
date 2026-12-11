import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  Image,
  TouchableOpacity,
  ScrollView,
  FlatList,
  Modal,
  ActivityIndicator,
  NativeModules,
  Share,
  StyleSheet,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Haptics from "expo-haptics";
import { signOut } from "firebase/auth";
import {
  doc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  collection,
  query,
  where,
  onSnapshot,
} from "firebase/firestore";
import {
  LogOut,
  Plus,
  Globe,
  BadgeCheck,
  ShieldAlert,
  Copy,
  Check,
  Share2,
  BookOpen,
  Edit3,
  Terminal,
  X,
  Camera,
} from "lucide-react-native";
import { auth, db, uploadImageToHost } from "../config/firebase";
import { FullPfpModal, HalfBottomSheet } from "../components/BottomSheetModal";
import { useLiveIde } from "../components/LiveCodeTerminal";

export default function ProfileScreen({ currentUser, navigation, onLogout }) {
  const { openTerminal } = useLiveIde();

  const [pfpVisible, setPfpVisible] = useState(false);
  const [channelSheet, setChannelSheet] = useState(false);
  const [myCommunities, setMyCommunities] = useState([]);
  const [uploadedNotes, setUploadedNotes] = useState([]);
  const [bioChannels, setBioChannels] = useState(currentUser.bioChannels || []);
  const [copiedToast, setCopiedToast] = useState(false);
  const qrRef = useRef(null);

  // Edit Profile Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editName, setEditName] = useState(currentUser.username || "");
  const [editBio, setEditBio] = useState(currentUser.bio || "");
  const [editPhotoUri, setEditPhotoUri] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setBioChannels(currentUser.bioChannels || []);
  }, [currentUser.bioChannels]);

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      setMyCommunities(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((c) => c.type === "COMMUNITY")
      );
    });
  }, [currentUser.firebaseUid]);

  useEffect(() => {
    const q = query(
      collection(db, "public_syllabus"),
      where("authorId", "==", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      setUploadedNotes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [currentUser.firebaseUid]);

  const uploadedBooks = useMemo(() => {
    const map = new Map();
    uploadedNotes.forEach((item) => {
      const key = `${(item.title || "").trim().toLowerCase()}__${(
        item.subject || ""
      )
        .trim()
        .toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          bookKey: key,
          title: item.title,
          subject: item.subject,
          coverUrl: item.coverUrl || item.pageUrl,
          firstId: item.id,
          count: 0,
        });
      }
      map.get(key).count += 1;
    });
    return Array.from(map.values());
  }, [uploadedNotes]);

  const openEditProfile = () => {
    setEditName(currentUser.username || "");
    setEditBio(currentUser.bio || "");
    setEditPhotoUri(null);
    setEditModalOpen(true);
  };

  const pickNewProfilePhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.78,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setEditPhotoUri(res.assets[0].uri);
    }
  };

  const handleSaveProfile = async () => {
    if (!editName.trim() || savingProfile) return;
    setSavingProfile(true);
    try {
      let nextPhotoUrl = currentUser.photoUrl;
      if (editPhotoUri) {
        nextPhotoUrl = await uploadImageToHost(editPhotoUri);
      }

      await updateDoc(doc(db, "users", currentUser.firebaseUid), {
        username: editName.trim(),
        bio: editBio.trim(),
        photoUrl: nextPhotoUrl,
      });

      setEditModalOpen(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const removeChannelFromBio = async (channelObj) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      bioChannels: arrayRemove(channelObj),
    }).catch(() => {});
    setBioChannels((prev) =>
      prev.filter(
        (c) => !(c.name === channelObj.name && c.chatId === channelObj.chatId)
      )
    );
  };

  const addChannelToBio = async (comm) => {
    const alreadyLinked = bioChannels.some((c) => c.chatId === comm.id);
    if (alreadyLinked) {
      setChannelSheet(false);
      return;
    }
    const entry = { name: comm.name, chatId: comm.id };
    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      bioChannels: arrayUnion(entry),
    }).catch(() => {});
    setBioChannels((prev) => [...prev, entry]);
    setChannelSheet(false);
  };

  const copyEduId = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      if (NativeModules.Clipboard?.setString) {
        NativeModules.Clipboard.setString(currentUser.customUid);
      } else {
        await Share.share({ message: currentUser.customUid });
      }
    } catch {}
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 1800);
  };

  const shareQrCode = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!qrRef.current) return;
    qrRef.current.toDataURL(async (base64Data) => {
      try {
        const fileUri =
          FileSystem.cacheDirectory + `Redo_QR_${currentUser.customUid}.png`;
        await FileSystem.writeAsStringAsync(fileUri, base64Data, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(fileUri, {
            dialogTitle: `Share Redo QR (${currentUser.customUid})`,
          });
        }
      } catch {
        await Share.share({
          message: `Add me on Redo! My Edu ID: ${currentUser.customUid}`,
        });
      }
    });
  };

  const handleLogout = async () => {
    await signOut(auth);
    onLogout();
  };

  const isHeadAdmin =
    currentUser.isHeadAdmin || currentUser.customUid === "EDU-AMNIN";

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Curved Rounded-Corner Electric Blue Hero Card */}
      <View style={styles.curvedHero}>
        <TouchableOpacity onPress={() => setPfpVisible(true)}>
          <Image source={{ uri: currentUser.photoUrl }} style={styles.avatar} />
        </TouchableOpacity>

        <View style={styles.nameRow}>
          <Text style={styles.name}>{currentUser.username}</Text>
          {(currentUser.isVerified || isHeadAdmin) && (
            <BadgeCheck color="#FFFFFF" fill="#0084FF" size={22} />
          )}
        </View>

        {(currentUser.officialTag === "OFFICIAL" || isHeadAdmin) && (
          <View style={styles.officialTagPill}>
            <Text style={styles.officialTagText}>OFFICIAL</Text>
          </View>
        )}

        <Text style={styles.bio}>{currentUser.bio}</Text>

        {/* Edit Profile Button for Every User */}
        <TouchableOpacity
          style={styles.editProfilePillBtn}
          onPress={openEditProfile}
        >
          <Edit3 color="#FFFFFF" size={15} />
          <Text style={styles.editProfilePillText}>Edit Profile</Text>
        </TouchableOpacity>

        {/* Admin Panel & Code Terminal Buttons — ONLY Visible to Head Admin */}
        {isHeadAdmin && (
          <View style={styles.adminButtonsRow}>
            <TouchableOpacity
              style={styles.adminPanelBtn}
              onPress={() => navigation.navigate("AdminPanel")}
            >
              <ShieldAlert color="#0084FF" size={17} />
              <Text style={styles.adminPanelBtnText}>Admin Panel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.adminPanelBtn}
              onPress={openTerminal}
            >
              <Terminal color="#0084FF" size={17} />
              <Text style={styles.adminPanelBtnText}>Terminal</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.bodyWrap}>
        {/* Unique Edu ID + Copy + Share QR */}
        <View style={styles.qrCard}>
          <Text style={styles.uidLabel}>YOUR UNIQUE EDU ID</Text>
          <View style={styles.uidActionRow}>
            <Text style={styles.uidCode}>{currentUser.customUid}</Text>
            <TouchableOpacity style={styles.copyBtn} onPress={copyEduId}>
              {copiedToast ? (
                <Check color="#22C55E" size={16} />
              ) : (
                <Copy color="#0084FF" size={16} />
              )}
              <Text
                style={[styles.copyText, copiedToast && { color: "#22C55E" }]}
              >
                {copiedToast ? "Copied" : "Copy"}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.qrWrapper}>
            <QRCode
              value={currentUser.customUid}
              size={164}
              color="#000000"
              backgroundColor="#FFFFFF"
              getRef={(ref) => (qrRef.current = ref)}
            />
          </View>

          <TouchableOpacity style={styles.shareQrBtn} onPress={shareQrCode}>
            <Share2 color="#FFFFFF" size={16} />
            <Text style={styles.shareQrText}>Share QR Code</Text>
          </TouchableOpacity>
        </View>

        {/* Channels in Bio (Can Delete & Re-link Anytime) */}
        <View style={styles.bioChannelsBox}>
          <View style={styles.bioHeaderRow}>
            <Text style={styles.sectionLabel}>CHANNELS IN BIO</Text>
            <TouchableOpacity
              onPress={() => setChannelSheet(true)}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Plus color="#0084FF" size={14} />
              <Text
                style={{ color: "#0084FF", fontSize: 12, fontWeight: "700" }}
              >
                Link Community
              </Text>
            </TouchableOpacity>
          </View>
          {bioChannels.length === 0 ? (
            <Text style={{ color: "#64748B", fontSize: 12 }}>
              No communities linked in bio yet.
            </Text>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {bioChannels.map((ch, idx) => (
                <View key={`${ch.name}_${idx}`} style={styles.channelTag}>
                  <Globe color="#0084FF" size={12} />
                  <Text style={styles.channelTagText}>{ch.name}</Text>
                  <TouchableOpacity
                    onPress={() => removeChannelFromBio(ch)}
                    style={{ marginLeft: 4, padding: 2 }}
                  >
                    <X color="#EF4444" size={13} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Uploaded Books */}
        {uploadedBooks.length > 0 && (
          <View style={styles.booksSection}>
            <View style={styles.bioHeaderRow}>
              <Text style={styles.sectionLabel}>
                UPLOADED BOOKS ({uploadedBooks.length})
              </Text>
              <BookOpen color="#0084FF" size={15} />
            </View>
            <View style={styles.booksGrid}>
              {uploadedBooks.map((b) => (
                <TouchableOpacity
                  key={b.bookKey}
                  style={styles.bookTile}
                  onPress={() =>
                    navigation.navigate("Syllabus", { openBookKey: b.bookKey })
                  }
                >
                  <Image
                    source={{ uri: b.coverUrl }}
                    style={styles.bookCover}
                  />
                  <Text style={styles.bookTitle} numberOfLines={1}>
                    {b.title}
                  </Text>
                  <Text style={styles.bookSub} numberOfLines={1}>
                    {b.subject} • {b.count} Ch
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <LogOut color="#EF4444" size={18} />
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {/* Edit Profile Modal (PFP, Username, Bio, Community Links) */}
      <Modal
        visible={editModalOpen}
        animationType="slide"
        onRequestClose={() => setEditModalOpen(false)}
      >
        <View style={styles.editModalContainer}>
          <View style={styles.editTopBar}>
            <TouchableOpacity
              onPress={() => setEditModalOpen(false)}
              style={{ padding: 6 }}
            >
              <X color="#FFFFFF" size={22} />
            </TouchableOpacity>
            <Text style={styles.editModalTitle}>Edit Profile</Text>
            <TouchableOpacity
              onPress={handleSaveProfile}
              disabled={savingProfile}
              style={styles.saveHeaderBtn}
            >
              {savingProfile ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>
                  Save
                </Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <TouchableOpacity
              onPress={pickNewProfilePhoto}
              style={styles.editAvatarWrap}
            >
              <Image
                source={{ uri: editPhotoUri || currentUser.photoUrl }}
                style={styles.editAvatarImg}
              />
              <View style={styles.cameraBadge}>
                <Camera color="#FFFFFF" size={15} />
              </View>
            </TouchableOpacity>

            <Text style={styles.inputLabel}>USERNAME</Text>
            <TextInput
              style={styles.editInput}
              value={editName}
              onChangeText={setEditName}
              placeholder="Your Name"
              placeholderTextColor="#64748B"
            />

            <Text style={styles.inputLabel}>BIO</Text>
            <TextInput
              style={[
                styles.editInput,
                { height: 90, textAlignVertical: "top" },
              ]}
              value={editBio}
              onChangeText={setEditBio}
              placeholder="Write something about yourself..."
              placeholderTextColor="#64748B"
              multiline
            />

            <View style={styles.bioHeaderRow}>
              <Text style={styles.inputLabel}>LINKED COMMUNITIES IN BIO</Text>
              <TouchableOpacity
                onPress={() => {
                  setEditModalOpen(false);
                  setChannelSheet(true);
                }}
              >
                <Text
                  style={{ color: "#0084FF", fontSize: 12, fontWeight: "700" }}
                >
                  + Add / Re-link
                </Text>
              </TouchableOpacity>
            </View>

            {bioChannels.length === 0 ? (
              <Text style={{ color: "#64748B", fontSize: 12 }}>
                No communities linked.
              </Text>
            ) : (
              bioChannels.map((ch, idx) => (
                <View key={`${ch.name}_${idx}`} style={styles.editChannelRow}>
                  <Globe color="#0084FF" size={16} />
                  <Text
                    style={{
                      color: "#FFFFFF",
                      fontSize: 14,
                      fontWeight: "600",
                      flex: 1,
                    }}
                  >
                    {ch.name}
                  </Text>
                  <TouchableOpacity
                    onPress={() => removeChannelFromBio(ch)}
                    style={{ padding: 6 }}
                  >
                    <Text
                      style={{
                        color: "#EF4444",
                        fontSize: 12,
                        fontWeight: "700",
                      }}
                    >
                      Remove
                    </Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Link / Re-Link Community to Bio Sheet */}
      <HalfBottomSheet
        visible={channelSheet}
        onClose={() => setChannelSheet(false)}
        title="Link Community to Bio"
      >
        <FlatList
          data={myCommunities}
          keyExtractor={(c) => c.id}
          ListEmptyComponent={
            <Text style={{ color: "#64748B", fontSize: 13, marginTop: 12 }}>
              Join or create a community first to link it in your bio.
            </Text>
          }
          renderItem={({ item }) => {
            const isLinked = bioChannels.some((c) => c.chatId === item.id);
            return (
              <TouchableOpacity
                style={styles.commRow}
                onPress={() =>
                  isLinked
                    ? removeChannelFromBio({ name: item.name, chatId: item.id })
                    : addChannelToBio(item)
                }
              >
                <Text
                  style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "600" }}
                >
                  {item.name}
                </Text>
                <Text
                  style={{
                    color: isLinked ? "#EF4444" : "#0084FF",
                    fontWeight: "700",
                  }}
                >
                  {isLinked ? "Remove" : "Link"}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </HalfBottomSheet>

      <FullPfpModal
        visible={pfpVisible}
        imageUrl={currentUser.photoUrl}
        name={currentUser.username}
        onClose={() => setPfpVisible(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  content: { paddingBottom: 44 },
  curvedHero: {
    backgroundColor: "#0084FF",
    paddingTop: 50,
    paddingBottom: 24,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    alignItems: "center",
  },
  avatar: {
    width: 94,
    height: 94,
    borderRadius: 47,
    borderWidth: 2.5,
    borderColor: "#FFFFFF",
    marginBottom: 10,
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  officialTagPill: {
    backgroundColor: "#000000",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    marginTop: 6,
  },
  officialTagText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  bio: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 13,
    textAlign: "center",
    marginTop: 6,
  },
  editProfilePillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(0,0,0,0.28)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    marginTop: 12,
  },
  editProfilePillText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "700",
  },
  adminButtonsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  adminPanelBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 18,
  },
  adminPanelBtnText: { color: "#0084FF", fontSize: 12.5, fontWeight: "800" },
  bodyWrap: { paddingHorizontal: 18, paddingTop: 18 },
  qrCard: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 20,
    padding: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 16,
  },
  uidLabel: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
  },
  uidActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 6,
  },
  uidCode: { color: "#0084FF", fontSize: 22, fontWeight: "800" },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  copyText: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
  qrWrapper: {
    backgroundColor: "#FFFFFF",
    padding: 12,
    borderRadius: 14,
    marginVertical: 12,
  },
  shareQrBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0084FF",
    width: "100%",
    paddingVertical: 12,
    borderRadius: 12,
  },
  shareQrText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  bioChannelsBox: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 16,
  },
  bioHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  sectionLabel: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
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
  booksSection: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 16,
  },
  booksGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  bookTile: { width: "47.5%", marginBottom: 12 },
  bookCover: {
    width: "100%",
    aspectRatio: 0.68,
    borderRadius: 10,
    backgroundColor: "#000000",
    marginBottom: 5,
  },
  bookTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  bookSub: { color: "#94A3B8", fontSize: 11 },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  logoutText: { color: "#EF4444", fontWeight: "700", fontSize: 14 },
  commRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  editModalContainer: { flex: 1, backgroundColor: "#000000" },
  editTopBar: {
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
  editModalTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  saveHeaderBtn: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 16,
  },
  editAvatarWrap: {
    alignSelf: "center",
    marginBottom: 20,
    position: "relative",
  },
  editAvatarImg: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 2,
    borderColor: "#0084FF",
  },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#000000",
  },
  inputLabel: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 6,
  },
  editInput: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    padding: 13,
    color: "#FFFFFF",
    fontSize: 14,
    marginBottom: 16,
  },
  editChannelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
});

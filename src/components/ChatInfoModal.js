import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  ScrollView,
  Modal,
  Switch,
  StyleSheet,
} from "react-native";
import {
  ArrowLeft,
  Pin,
  BellOff,
  FolderInput,
  Trash2,
  ShieldCheck,
  BadgeCheck,
  User,
  ChevronRight,
} from "lucide-react-native";
import {
  doc,
  setDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from "firebase/firestore";
import { db } from "../config/firebase";
import OtherUserProfileModal from "./OtherUserProfileModal";

const ACCENT_BLUE = "#0084FF";

export default function ChatInfoModal({
  visible,
  onClose,
  chatId,
  title,
  type,
  adminId,
  otherPhoto,
  otherUid,
  otherUserLive,
  isOnlineNow,
  statusText,
  chatMeta,
  currentUser,
  allUsersMap,
  sharedMedia,
  sharedLinks,
  sharedBooks,
  navigation,
  onOpenPfp,
  onOpenImageViewer,
  onDeleteSharedItem,
  onOpenBook,
}) {
  const [infoTab, setInfoTab] = useState("MEDIA");
  const [rulesDraft, setRulesDraft] = useState("");
  const [rulesSavedToast, setRulesSavedToast] = useState(false);
  const [viewedUserProfile, setViewedUserProfile] = useState(null);

  useEffect(() => {
    if (chatMeta?.rules !== undefined) {
      setRulesDraft(chatMeta.rules);
    }
  }, [chatMeta?.rules]);

  const ownerId = chatMeta?.adminId || adminId;
  const isGroupOwner = ownerId === currentUser.firebaseUid;
  const groupAdminsList = chatMeta?.groupAdmins || [ownerId];
  const isGroupAdmin =
    isGroupOwner || groupAdminsList.includes(currentUser.firebaseUid);
  const specialPosters = chatMeta?.specialAdmins || [ownerId];

  const resolvedDirectUser =
    otherUserLive || (otherUid ? allUsersMap?.[otherUid] : null);

  const toggleChatFlag = async (field) => {
    const val = !!chatMeta?.[field]?.[currentUser.firebaseUid];
    await updateDoc(doc(db, "chats", chatId), {
      [`${field}.${currentUser.firebaseUid}`]: !val,
    });
  };

  const saveGroupRules = async () => {
    await updateDoc(doc(db, "chats", chatId), { rules: rulesDraft.trim() });
    setRulesSavedToast(true);
    setTimeout(() => setRulesSavedToast(false), 1800);
  };

  const handleOpenDirectUserProfile = () => {
    if (resolvedDirectUser) {
      setViewedUserProfile(resolvedDirectUser);
    } else if (otherUid) {
      setViewedUserProfile({
        firebaseUid: otherUid,
        customUid: "EDU-USER",
        username: title || "User",
        photoUrl: otherPhoto || "",
        bio: "Learning on Redo",
        lastActive: otherUserLive?.lastActive,
        isVerified: !!otherUserLive?.isVerified,
        bioChannels: otherUserLive?.bioChannels || [],
      });
    } else if (onOpenPfp) {
      onOpenPfp();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.infoContainer}>
        <View style={styles.infoTopBar}>
          <TouchableOpacity onPress={onClose} style={{ padding: 6 }}>
            <ArrowLeft color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <Text style={styles.infoHeaderTitle}>Chat Info & Media</Text>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 36 }}>
          <View style={styles.infoDarkHero}>
            <TouchableOpacity
              onPress={() => {
                if (type === "DIRECT") {
                  handleOpenDirectUserProfile();
                } else if (onOpenPfp) {
                  onOpenPfp();
                }
              }}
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

            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={styles.infoName}>{title}</Text>
              {otherUserLive?.isVerified && (
                <BadgeCheck color={ACCENT_BLUE} size={20} />
              )}
            </View>
            <Text style={[styles.infoSub, isOnlineNow && { color: "#22C55E" }]}>
              {statusText}
            </Text>
            {chatMeta?.description ? (
              <Text style={styles.infoDesc}>{chatMeta.description}</Text>
            ) : null}
          </View>

          <View style={{ paddingHorizontal: 18, paddingTop: 18 }}>
            <View style={styles.settingsRow}>
              <TouchableOpacity
                style={styles.settingChip}
                onPress={() => toggleChatFlag("mutedBy")}
              >
                <BellOff color={ACCENT_BLUE} size={18} />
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
                <FolderInput color={ACCENT_BLUE} size={18} />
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
                <Pin color={ACCENT_BLUE} size={18} />
                <Text style={styles.settingChipText}>
                  {chatMeta?.pinnedBy?.[currentUser.firebaseUid]
                    ? "Unpin"
                    : "Pin"}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Direct Chat List Row: View Profile */}
            {type === "DIRECT" && (
              <TouchableOpacity
                style={styles.viewProfileListRow}
                activeOpacity={0.8}
                onPress={handleOpenDirectUserProfile}
              >
                <View style={styles.viewProfileIconCircle}>
                  <User color={ACCENT_BLUE} size={18} />
                </View>
                <Text style={styles.viewProfileListText}>View Profile</Text>
                <ChevronRight color="#94A3B8" size={18} />
              </TouchableOpacity>
            )}

            {(type === "GROUP" || type === "COMMUNITY") && (
              <View style={{ marginBottom: 18 }}>
                {type === "GROUP" && isGroupAdmin && (
                  <View style={styles.groupAdminBox}>
                    <Text style={styles.settingGroupLabel}>
                      GROUP SETTINGS & RULES
                    </Text>

                    <View style={styles.switchRow}>
                      <Text style={styles.switchLabel}>
                        Only Admins Can Send Messages
                      </Text>
                      <Switch
                        value={!!chatMeta?.onlyAdminsCanSend}
                        onValueChange={(val) =>
                          updateDoc(doc(db, "chats", chatId), {
                            onlyAdminsCanSend: val,
                          })
                        }
                        trackColor={{ false: "#1E293B", true: ACCENT_BLUE }}
                        thumbColor="#FFFFFF"
                      />
                    </View>

                    <TextInput
                      style={styles.rulesInput}
                      placeholder="Write group rules..."
                      placeholderTextColor="#64748B"
                      value={rulesDraft}
                      onChangeText={setRulesDraft}
                      multiline
                    />
                    <TouchableOpacity
                      style={styles.saveRulesBtn}
                      onPress={saveGroupRules}
                    >
                      <Text
                        style={{
                          color: "#FFFFFF",
                          fontWeight: "700",
                          fontSize: 13,
                        }}
                      >
                        {rulesSavedToast ? "Rules Saved ✓" : "Save Rules"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {chatMeta?.rules ? (
                  <View style={styles.rulesDisplayBox}>
                    <Text style={styles.settingGroupLabel}>RULES</Text>
                    <Text style={{ color: "#CBD5E1", fontSize: 13 }}>
                      {chatMeta.rules}
                    </Text>
                  </View>
                ) : null}

                <Text style={styles.settingGroupLabel}>
                  MEMBERS ({(chatMeta?.participants || []).length})
                </Text>
                {(chatMeta?.participants || []).map((uid) => {
                  const u = allUsersMap[uid];
                  if (!u) return null;
                  const memberIsOwner = uid === ownerId;
                  const memberIsAdmin = groupAdminsList.includes(uid);
                  const memberCanPostComm = specialPosters.includes(uid);

                  return (
                    <View key={uid} style={styles.memberRow}>
                      <TouchableOpacity
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          flex: 1,
                        }}
                        activeOpacity={0.8}
                        onPress={() => setViewedUserProfile(u)}
                      >
                        <Image
                          source={
                            u.photoUrl
                              ? { uri: u.photoUrl }
                              : require("../../assets/icon.png")
                          }
                          style={styles.memberRowAvatar}
                        />
                        <View style={{ flex: 1 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <Text style={styles.memberRowName}>
                              {u.username}
                            </Text>
                            {u.isVerified && (
                              <BadgeCheck color={ACCENT_BLUE} size={14} />
                            )}
                          </View>
                          <Text style={styles.memberRowSub}>
                            {memberIsOwner
                              ? "Owner"
                              : type === "GROUP" && memberIsAdmin
                              ? "Group Admin"
                              : type === "COMMUNITY" && memberCanPostComm
                              ? "Allowed Poster"
                              : u.customUid}
                          </Text>
                        </View>
                      </TouchableOpacity>

                      {type === "GROUP" && isGroupOwner && !memberIsOwner && (
                        <TouchableOpacity
                          style={[
                            styles.roleToggleBtn,
                            {
                              backgroundColor: memberIsAdmin
                                ? "#0B111A"
                                : ACCENT_BLUE,
                            },
                          ]}
                          onPress={() =>
                            updateDoc(doc(db, "chats", chatId), {
                              groupAdmins: memberIsAdmin
                                ? arrayRemove(uid)
                                : arrayUnion(uid),
                            })
                          }
                        >
                          <ShieldCheck color="#FFFFFF" size={13} />
                          <Text style={styles.roleToggleText}>
                            {memberIsAdmin ? "Remove Admin" : "Make Admin"}
                          </Text>
                        </TouchableOpacity>
                      )}

                      {type === "COMMUNITY" &&
                        isGroupOwner &&
                        !memberIsOwner && (
                          <TouchableOpacity
                            style={[
                              styles.roleToggleBtn,
                              {
                                backgroundColor: memberCanPostComm
                                  ? "#0B111A"
                                  : ACCENT_BLUE,
                              },
                            ]}
                            onPress={() =>
                              updateDoc(doc(db, "chats", chatId), {
                                specialAdmins: memberCanPostComm
                                  ? arrayRemove(uid)
                                  : arrayUnion(uid),
                              })
                            }
                          >
                            <ShieldCheck color="#FFFFFF" size={13} />
                            <Text style={styles.roleToggleText}>
                              {memberCanPostComm ? "Revoke Post" : "Allow Post"}
                            </Text>
                          </TouchableOpacity>
                        )}
                    </View>
                  );
                })}
              </View>
            )}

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
                        onClose();
                        onOpenImageViewer(m, m.imageUrl);
                      }}
                    >
                      <Image
                        source={{ uri: m.imageUrl }}
                        style={{ width: "100%", height: "100%" }}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.tileDeleteBtn}
                      onPress={() => onDeleteSharedItem(m)}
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
                    <Text style={{ color: ACCENT_BLUE, fontSize: 13 }}>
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
                        onClose();
                        onOpenBook(m);
                      }}
                    >
                      <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                        {m.bookTitle}
                      </Text>
                      <Text style={{ color: ACCENT_BLUE, fontSize: 12 }}>
                        Tap to open book
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ padding: 8 }}
                      onPress={() => onDeleteSharedItem(m)}
                    >
                      <Trash2 color="#EF4444" size={18} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>

        <OtherUserProfileModal
          visible={!!viewedUserProfile}
          user={viewedUserProfile}
          onClose={() => setViewedUserProfile(null)}
          onMessagePress={async (targetUser) => {
            if (
              !targetUser?.firebaseUid ||
              targetUser.firebaseUid === currentUser.firebaseUid
            )
              return;
            const directChatId = [currentUser.firebaseUid, targetUser.firebaseUid]
              .sort()
              .join("_");
            await setDoc(
              doc(db, "chats", directChatId),
              {
                type: "DIRECT",
                participants: [currentUser.firebaseUid, targetUser.firebaseUid],
                userDetails: {
                  [currentUser.firebaseUid]: {
                    name: currentUser.username,
                    photo: currentUser.photoUrl,
                  },
                  [targetUser.firebaseUid]: {
                    name: targetUser.username,
                    photo: targetUser.photoUrl,
                  },
                },
                updatedAt: Date.now(),
              },
              { merge: true }
            );
            onClose();
            if (navigation) {
              navigation.navigate("ChatRoom", {
                chatId: directChatId,
                title: targetUser.username,
                type: "DIRECT",
                otherUid: targetUser.firebaseUid,
                otherPhoto: targetUser.photoUrl,
              });
            }
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  infoContainer: { flex: 1, backgroundColor: "#000000" },
  infoTopBar: {
    paddingTop: 44,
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
  infoDarkHero: {
    alignItems: "center",
    paddingVertical: 22,
    paddingHorizontal: 18,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  bigPfp: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2,
    borderColor: ACCENT_BLUE,
    marginBottom: 10,
  },
  infoName: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  infoSub: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  infoDesc: {
    color: "#CBD5E1",
    fontSize: 13,
    textAlign: "center",
    marginTop: 6,
  },
  settingGroupLabel: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 10,
  },
  settingsRow: { flexDirection: "row", gap: 8, width: "100%", marginBottom: 14 },
  settingChip: {
    flex: 1,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    gap: 5,
  },
  settingChipText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  viewProfileListRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  viewProfileIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#07192E",
    justifyContent: "center",
    alignItems: "center",
  },
  viewProfileListText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    flex: 1,
  },
  groupAdminBox: {
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 14,
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  switchLabel: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", flex: 1 },
  rulesInput: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 10,
    color: "#FFFFFF",
    fontSize: 13,
    minHeight: 62,
    textAlignVertical: "top",
    marginBottom: 8,
  },
  saveRulesBtn: {
    backgroundColor: ACCENT_BLUE,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  rulesDisplayBox: {
    backgroundColor: "#0B111A",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 14,
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
  },
  memberRowAvatar: { width: 40, height: 40, borderRadius: 20 },
  memberRowName: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  memberRowSub: { color: "#64748B", fontSize: 11, marginTop: 1 },
  roleToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ACCENT_BLUE,
  },
  roleToggleText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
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
  sharedTabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
  },
  sharedTabActive: { backgroundColor: ACCENT_BLUE },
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
});

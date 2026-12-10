import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
} from "react-native";
import {
  ArrowLeft,
  Search,
  BadgeCheck,
  ShieldBan,
  Globe,
  BookOpen,
  Trash2,
  Users,
  Activity,
} from "lucide-react-native";
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
} from "firebase/firestore";
import { db } from "../config/firebase";
import { ConfirmModal } from "../components/BottomSheetModal";

export default function AdminScreen({ navigation, currentUser }) {
  const [users, setUsers] = useState([]);
  const [books, setBooks] = useState([]);
  const [tab, setTab] = useState("USERS"); // "USERS" | "BOOKS"
  const [searchQuery, setSearchQuery] = useState("");
  const [bookToDelete, setBookToDelete] = useState(null);

  useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, "users"), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0));
      setUsers(list);
    });

    const qBooks = query(
      collection(db, "public_syllabus"),
      orderBy("createdAt", "desc")
    );
    const unsubBooks = onSnapshot(qBooks, (snap) => {
      setBooks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubUsers();
      unsubBooks();
    };
  }, []);

  const now = Date.now();
  const startOfDay = new Date().setHours(0, 0, 0, 0);

  const onlineUsersCount = users.filter(
    (u) => u.lastActive && now - u.lastActive < 120000
  ).length;
  const dailyUsersCount = users.filter(
    (u) => u.lastActive && u.lastActive >= startOfDay
  ).length;

  const toggleUserField = async (user, field, extraUpdates = {}) => {
    const nextVal = !user[field];
    await updateDoc(doc(db, "users", user.id), {
      [field]: nextVal,
      ...extraUpdates,
    }).catch(() => {});
  };

  const filteredUsers = users.filter((u) => {
    const hay = `${u.username || ""} ${u.customUid || ""} ${
      u.email || ""
    }`.toLowerCase();
    return hay.includes(searchQuery.toLowerCase());
  });

  const filteredBooks = books.filter((b) => {
    const hay = `${b.title || ""} ${b.subject || ""} ${b.chapter || ""} ${
      b.authorName || ""
    }`.toLowerCase();
    return hay.includes(searchQuery.toLowerCase());
  });

  return (
    <View style={styles.container}>
      {/* Curved Electric Blue Admin Hero Card */}
      <View style={styles.curvedHero}>
        <View style={styles.topRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={{ padding: 6 }}
          >
            <ArrowLeft color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <Text style={styles.heroTitle}>Head Admin Panel</Text>
          <View style={styles.officialChip}>
            <BadgeCheck color="#0084FF" size={14} />
            <Text style={styles.officialChipText}>OFFICIAL</Text>
          </View>
        </View>

        {/* Live Analytics Row */}
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <View style={styles.statIconRow}>
              <View style={styles.greenDot} />
              <Text style={styles.statNum}>{onlineUsersCount}</Text>
            </View>
            <Text style={styles.statLabel}>Online Now</Text>
          </View>

          <View style={styles.statBox}>
            <View style={styles.statIconRow}>
              <Activity color="#FFFFFF" size={15} />
              <Text style={styles.statNum}>{dailyUsersCount}</Text>
            </View>
            <Text style={styles.statLabel}>Daily Users</Text>
          </View>

          <View style={styles.statBox}>
            <View style={styles.statIconRow}>
              <Users color="#FFFFFF" size={15} />
              <Text style={styles.statNum}>{users.length}</Text>
            </View>
            <Text style={styles.statLabel}>Total Users</Text>
          </View>
        </View>
      </View>

      {/* Search + Section Switcher */}
      <View style={styles.controlsWrap}>
        <View style={styles.searchBar}>
          <Search color="#64748B" size={17} />
          <TextInput
            style={styles.searchInput}
            placeholder={
              tab === "USERS"
                ? "Search all users by name, Edu ID, email..."
                : "Search all syllabus books & chapters..."
            }
            placeholderTextColor="#64748B"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        <View style={styles.tabSwitchRow}>
          <TouchableOpacity
            style={[styles.tabPill, tab === "USERS" && styles.tabPillActive]}
            onPress={() => setTab("USERS")}
          >
            <Text
              style={[
                styles.tabPillText,
                tab === "USERS" && styles.tabPillTextActive,
              ]}
            >
              Manage Users ({users.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabPill, tab === "BOOKS" && styles.tabPillActive]}
            onPress={() => setTab("BOOKS")}
          >
            <Text
              style={[
                styles.tabPillText,
                tab === "BOOKS" && styles.tabPillTextActive,
              ]}
            >
              Manage Books ({books.length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {tab === "USERS" ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {filteredUsers.map((u) => {
            const isOnline = u.lastActive && now - u.lastActive < 120000;
            const isSelf = u.id === currentUser.firebaseUid;
            return (
              <View key={u.id} style={styles.userCard}>
                <View style={styles.userTopRow}>
                  <View style={{ position: "relative" }}>
                    <Image
                      source={{ uri: u.photoUrl }}
                      style={styles.userAvatar}
                    />
                    {isOnline && <View style={styles.onlineBadge} />}
                  </View>

                  <View style={{ flex: 1 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <Text style={styles.userName} numberOfLines={1}>
                        {u.username}
                      </Text>
                      {u.blueTick && <BadgeCheck color="#0084FF" size={16} />}
                      {u.isBanned && (
                        <Text style={styles.bannedTag}>BANNED</Text>
                      )}
                    </View>
                    <Text style={styles.userMeta}>
                      {u.customUid} • {u.email}
                    </Text>
                  </View>
                </View>

                {/* Permission & Moderation Controls */}
                <View style={styles.permGrid}>
                  <TouchableOpacity
                    style={[
                      styles.permBtn,
                      u.blueTick && styles.permBtnBlueActive,
                    ]}
                    onPress={() =>
                      toggleUserField(u, "blueTick", {
                        officialTag: !u.blueTick ? "Official" : "",
                      })
                    }
                  >
                    <BadgeCheck
                      color={u.blueTick ? "#FFFFFF" : "#0084FF"}
                      size={14}
                    />
                    <Text style={styles.permBtnText}>
                      {u.blueTick ? "Blue Tick ✓" : "Give Tick"}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.permBtn,
                      u.canCreateCommunity && styles.permBtnBlueActive,
                    ]}
                    onPress={() => toggleUserField(u, "canCreateCommunity")}
                  >
                    <Globe
                      color={u.canCreateCommunity ? "#FFFFFF" : "#0084FF"}
                      size={14}
                    />
                    <Text style={styles.permBtnText}>
                      {u.canCreateCommunity ? "Community ✓" : "Allow Comm"}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.permBtn,
                      u.canUploadBooks && styles.permBtnBlueActive,
                    ]}
                    onPress={() => toggleUserField(u, "canUploadBooks")}
                  >
                    <BookOpen
                      color={u.canUploadBooks ? "#FFFFFF" : "#0084FF"}
                      size={14}
                    />
                    <Text style={styles.permBtnText}>
                      {u.canUploadBooks ? "Books ✓" : "Allow Books"}
                    </Text>
                  </TouchableOpacity>

                  {!isSelf && (
                    <TouchableOpacity
                      style={[
                        styles.permBtn,
                        u.isBanned
                          ? styles.permBtnBanActive
                          : { borderColor: "#EF4444" },
                      ]}
                      onPress={() => toggleUserField(u, "isBanned")}
                    >
                      <ShieldBan
                        color={u.isBanned ? "#FFFFFF" : "#EF4444"}
                        size={14}
                      />
                      <Text
                        style={[
                          styles.permBtnText,
                          !u.isBanned && { color: "#EF4444" },
                        ]}
                      >
                        {u.isBanned ? "Unban User" : "Ban User"}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {filteredBooks.map((b) => (
            <View key={b.id} style={styles.bookRow}>
              <Image
                source={{ uri: b.coverUrl || b.pageUrl }}
                style={styles.bookThumb}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.bookTitle} numberOfLines={1}>
                  {b.title}
                </Text>
                <Text style={styles.bookSub} numberOfLines={1}>
                  {b.subject} • {b.chapter}
                </Text>
                <Text style={styles.bookAuthor}>
                  Uploaded by {b.authorName} ({(b.pages || [b.pageUrl]).length}{" "}
                  pages)
                </Text>
              </View>
              <TouchableOpacity
                style={styles.delBookBtn}
                onPress={() => setBookToDelete(b)}
              >
                <Trash2 color="#FFFFFF" size={18} />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}

      <ConfirmModal
        visible={!!bookToDelete}
        title="Delete Book / Chapter"
        message={`Permanently delete "${bookToDelete?.title} (${bookToDelete?.chapter})"?`}
        confirmText="Delete"
        danger
        onConfirm={async () => {
          await deleteDoc(doc(db, "public_syllabus", bookToDelete.id));
          setBookToDelete(null);
        }}
        onCancel={() => setBookToDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  curvedHero: {
    backgroundColor: "#0084FF",
    paddingTop: 42,
    paddingHorizontal: 16,
    paddingBottom: 20,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  heroTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  officialChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  officialChipText: { color: "#0084FF", fontSize: 10, fontWeight: "800" },
  statsRow: { flexDirection: "row", gap: 10 },
  statBox: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.24)",
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
  },
  statIconRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  greenDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: "#22C55E",
  },
  statNum: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  statLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
  },
  controlsWrap: { paddingHorizontal: 16, paddingTop: 14 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 12,
  },
  searchInput: { flex: 1, color: "#FFFFFF", paddingVertical: 10, paddingLeft: 8 },
  tabSwitchRow: { flexDirection: "row", gap: 10, marginBottom: 4 },
  tabPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  tabPillActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  tabPillText: { color: "#94A3B8", fontSize: 13, fontWeight: "700" },
  tabPillTextActive: { color: "#FFFFFF" },
  userCard: {
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 12,
  },
  userTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  userAvatar: { width: 46, height: 46, borderRadius: 23 },
  onlineBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: "#0B111A",
  },
  userName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  bannedTag: {
    backgroundColor: "#DC2626",
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  userMeta: { color: "#64748B", fontSize: 11, marginTop: 2 },
  permGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  permBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  permBtnBlueActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  permBtnBanActive: { backgroundColor: "#DC2626", borderColor: "#DC2626" },
  permBtnText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  bookRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 10,
  },
  bookThumb: { width: 54, height: 76, borderRadius: 8 },
  bookTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  bookSub: { color: "#0084FF", fontSize: 12, marginTop: 2 },
  bookAuthor: { color: "#64748B", fontSize: 11, marginTop: 3 },
  delBookBtn: {
    backgroundColor: "#DC2626",
    padding: 10,
    borderRadius: 10,
  },
});

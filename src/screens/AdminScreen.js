import React, { useState, useEffect, useMemo } from "react";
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
  ShieldAlert,
  BadgeCheck,
  Globe,
  BookOpen,
  Trash2,
  Ban,
  Users,
  Activity,
  Clock,
} from "lucide-react-native";
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "../config/firebase";
import { ConfirmModal } from "../components/BottomSheetModal";
import { sendRemotePushNotification } from "../utils/pushNotifications";

export default function AdminScreen({ navigation }) {
  const [users, setUsers] = useState([]);
  const [books, setBooks] = useState([]);
  const [communities, setCommunities] = useState([]);

  const [tab, setTab] = useState("USERS");
  const [userFilter, setUserFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, "users"), (snap) => {
      setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubBooks = onSnapshot(
      query(collection(db, "public_syllabus"), orderBy("createdAt", "desc")),
      (snap) => {
        setBooks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
    );
    const unsubChats = onSnapshot(collection(db, "chats"), (snap) => {
      setCommunities(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((c) => c.type === "COMMUNITY" || c.type === "GROUP")
      );
    });
    return () => {
      unsubUsers();
      unsubBooks();
      unsubChats();
    };
  }, []);

  const now = Date.now();
  const onlineUsers = users.filter(
    (u) => u.lastActive && now - u.lastActive < 120000
  );
  const dailyUsers = users.filter(
    (u) => u.lastActive && now - u.lastActive < 86400000
  );

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (
        userFilter === "ONLINE" &&
        !(u.lastActive && now - u.lastActive < 120000)
      )
        return false;
      if (
        userFilter === "DAILY" &&
        !(u.lastActive && now - u.lastActive < 86400000)
      )
        return false;
      if (userFilter === "VERIFIED" && !u.isVerified) return false;
      if (userFilter === "BANNED" && !u.banned) return false;

      const hay = `${u.username || ""} ${u.customUid || ""} ${
        u.email || ""
      }`.toLowerCase();
      return hay.includes(search.toLowerCase());
    });
  }, [users, userFilter, search]);

  const filteredBooks = useMemo(() => {
    return books.filter((b) =>
      `${b.title || ""} ${b.subject || ""} ${b.chapter || ""} ${
        b.authorName || ""
      }`
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  }, [books, search]);

  const toggleUserField = async (user, field) => {
    if (user.customUid === "EDU-AMNIN" && field === "banned") return;
    const nextValue = !user[field];
    await updateDoc(doc(db, "users", user.id), {
      [field]: nextValue,
    });

    if (field === "banned" && nextValue === true && user.expoPushToken) {
      await sendRemotePushNotification({
        tokens: [user.expoPushToken],
        title: "Account Blocked",
        body: "You have been blocked by Redo Administration.",
        data: { type: "BAN" },
      });
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.heroHeader}>
        <View style={styles.topNav}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={{ padding: 6 }}
          >
            <ArrowLeft color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Redo Admin Panel</Text>
            <Text style={styles.heroSub}>OFFICIAL • EDU-AMNIN</Text>
          </View>
          <ShieldAlert color="#FFFFFF" size={22} />
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Activity color="#22C55E" size={16} />
            <Text style={styles.statNum}>{onlineUsers.length}</Text>
            <Text style={styles.statLbl}>Online</Text>
          </View>
          <View style={styles.statCard}>
            <Clock color="#FFFFFF" size={16} />
            <Text style={styles.statNum}>{dailyUsers.length}</Text>
            <Text style={styles.statLbl}>Daily Active</Text>
          </View>
          <View style={styles.statCard}>
            <Users color="#FFFFFF" size={16} />
            <Text style={styles.statNum}>{users.length}</Text>
            <Text style={styles.statLbl}>Total Users</Text>
          </View>
          <View style={styles.statCard}>
            <BookOpen color="#FFFFFF" size={16} />
            <Text style={styles.statNum}>{books.length}</Text>
            <Text style={styles.statLbl}>Chapters</Text>
          </View>
        </View>

        <View style={styles.searchBar}>
          <Search color="rgba(255,255,255,0.8)" size={16} />
          <TextInput
            style={styles.searchInput}
            placeholder={
              tab === "USERS"
                ? "Search user name, Edu ID, email..."
                : "Search books, subjects, chapters..."
            }
            placeholderTextColor="rgba(255,255,255,0.7)"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      <View style={styles.mainTabs}>
        {[
          { key: "USERS", label: `Users (${users.length})` },
          { key: "BOOKS", label: `Books (${books.length})` },
          { key: "COMMUNITIES", label: `Rooms (${communities.length})` },
        ].map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[styles.mainTabBtn, tab === t.key && styles.mainTabActive]}
            onPress={() => setTab(t.key)}
          >
            <Text
              style={[
                styles.mainTabText,
                tab === t.key && { color: "#FFFFFF" },
              ]}
            >
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === "USERS" && (
        <View style={{ flex: 1 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ maxHeight: 42, paddingHorizontal: 14, marginBottom: 8 }}
            contentContainerStyle={{ gap: 8, alignItems: "center" }}
          >
            {["ALL", "ONLINE", "DAILY", "VERIFIED", "BANNED"].map((f) => (
              <TouchableOpacity
                key={f}
                style={[
                  styles.filterChip,
                  userFilter === f && styles.filterChipActive,
                ]}
                onPress={() => setUserFilter(f)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    userFilter === f && { color: "#FFFFFF" },
                  ]}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <ScrollView
            contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          >
            {filteredUsers.map((u) => {
              const isOnline = u.lastActive && now - u.lastActive < 120000;
              return (
                <View
                  key={u.id}
                  style={[
                    styles.userCard,
                    u.banned && { borderColor: "#EF4444" },
                  ]}
                >
                  <View style={styles.userTopRow}>
                    <View style={{ position: "relative" }}>
                      <Image
                        source={{ uri: u.photoUrl }}
                        style={styles.userAvatar}
                      />
                      {isOnline && <View style={styles.onlineDot} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Text style={styles.userName} numberOfLines={1}>
                          {u.username}
                        </Text>
                        {u.isVerified && (
                          <BadgeCheck color="#0084FF" size={16} />
                        )}
                        {u.officialTag === "OFFICIAL" && (
                          <View style={styles.officialMini}>
                            <Text style={styles.officialMiniText}>
                              OFFICIAL
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.userSub}>
                        {u.customUid} • {u.email}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.permRow}>
                    <TouchableOpacity
                      style={[
                        styles.permChip,
                        u.isVerified && styles.permChipBlue,
                      ]}
                      onPress={() => toggleUserField(u, "isVerified")}
                    >
                      <BadgeCheck
                        color={u.isVerified ? "#FFFFFF" : "#0084FF"}
                        size={14}
                      />
                      <Text style={styles.permText}>Blue Tick</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.permChip,
                        u.canCreateCommunity && styles.permChipBlue,
                      ]}
                      onPress={() => toggleUserField(u, "canCreateCommunity")}
                    >
                      <Globe
                        color={u.canCreateCommunity ? "#FFFFFF" : "#0084FF"}
                        size={14}
                      />
                      <Text style={styles.permText}>Community</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.permChip,
                        u.canUploadBooks && styles.permChipBlue,
                      ]}
                      onPress={() => toggleUserField(u, "canUploadBooks")}
                    >
                      <BookOpen
                        color={u.canUploadBooks ? "#FFFFFF" : "#0084FF"}
                        size={14}
                      />
                      <Text style={styles.permText}>Upload Books</Text>
                    </TouchableOpacity>

                    {u.customUid !== "EDU-AMNIN" && (
                      <TouchableOpacity
                        style={[
                          styles.permChip,
                          u.banned
                            ? styles.permChipRed
                            : styles.permChipDangerOutline,
                        ]}
                        onPress={() => toggleUserField(u, "banned")}
                      >
                        <Ban
                          color={u.banned ? "#FFFFFF" : "#EF4444"}
                          size={14}
                        />
                        <Text
                          style={[
                            styles.permText,
                            !u.banned && { color: "#EF4444" },
                          ]}
                        >
                          {u.banned ? "Unban" : "Ban"}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {tab === "BOOKS" && (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          {filteredBooks.map((b) => (
            <View key={b.id} style={styles.itemRowCard}>
              <Image
                source={{ uri: b.coverUrl || b.pageUrl }}
                style={styles.bookThumb}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.userName} numberOfLines={1}>
                  {b.title}
                </Text>
                <Text style={styles.userSub} numberOfLines={1}>
                  {b.subject} • {b.chapter}
                </Text>
                <Text style={styles.userSub}>
                  By {b.authorName} • {(b.pages || [b.pageUrl]).length} pages
                </Text>
              </View>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() =>
                  setConfirmDelete({
                    col: "public_syllabus",
                    id: b.id,
                    label: `${b.title} (${b.chapter})`,
                  })
                }
              >
                <Trash2 color="#FFFFFF" size={16} />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}

      {tab === "COMMUNITIES" && (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          {communities.map((c) => (
            <View key={c.id} style={styles.itemRowCard}>
              <Image
                source={
                  c.photoUrl
                    ? { uri: c.photoUrl }
                    : require("../../assets/icon.png")
                }
                style={styles.userAvatar}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.userName} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.userSub}>
                  {c.type} • {c.privacy || "PUBLIC"} •{" "}
                  {(c.participants || []).length} members
                </Text>
              </View>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() =>
                  setConfirmDelete({
                    col: "chats",
                    id: c.id,
                    label: c.name,
                  })
                }
              >
                <Trash2 color="#FFFFFF" size={16} />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}

      <ConfirmModal
        visible={!!confirmDelete}
        title="Admin Delete"
        message={`Permanently delete "${confirmDelete?.label}"?`}
        confirmText="Delete"
        danger
        onConfirm={async () => {
          await deleteDoc(doc(db, confirmDelete.col, confirmDelete.id));
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  heroHeader: {
    backgroundColor: "#0084FF",
    paddingTop: 42,
    paddingHorizontal: 16,
    paddingBottom: 18,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  topNav: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  heroSub: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
  },
  statsRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  statCard: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.22)",
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: "center",
    gap: 3,
  },
  statNum: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  statLbl: { color: "rgba(255,255,255,0.85)", fontSize: 10, fontWeight: "600" },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.22)",
    borderRadius: 20,
    paddingHorizontal: 14,
    marginTop: 12,
    height: 40,
  },
  searchInput: { flex: 1, color: "#FFFFFF", paddingLeft: 8, fontSize: 13 },
  mainTabs: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  mainTabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  mainTabActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  mainTabText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  filterChipActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  filterChipText: { color: "#94A3B8", fontSize: 11, fontWeight: "700" },
  userCard: {
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 12,
  },
  userTopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  userAvatar: { width: 46, height: 46, borderRadius: 23 },
  onlineDot: {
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
  userSub: { color: "#94A3B8", fontSize: 11, marginTop: 2 },
  officialMini: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  officialMiniText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  permRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 12,
  },
  permChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  permChipBlue: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  permChipRed: { backgroundColor: "#DC2626", borderColor: "#DC2626" },
  permChipDangerOutline: { borderColor: "#EF4444" },
  permText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  itemRowCard: {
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
  bookThumb: { width: 48, height: 68, borderRadius: 8 },
  deleteBtn: {
    backgroundColor: "#DC2626",
    padding: 10,
    borderRadius: 10,
  },
});

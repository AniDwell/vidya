import React, { useState, useEffect } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, Modal, ScrollView, StyleSheet
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Search, Plus, Download, FileText, X, Send, Bookmark } from "lucide-react-native";
import {
  collection, addDoc, deleteDoc, doc, updateDoc, arrayUnion, arrayRemove, query, orderBy, onSnapshot, where
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import { HalfBottomSheet } from "../components/BottomSheetModal";
import PdfScraperModal from "../components/PdfScraperModal";
import PageCurlReader from "../components/PageCurlReader";

const DEFAULT_CATEGORIES = ["Science", "Math", "Physics", "Chemistry", "English", "History", "Coding"];

export default function SyllabusScreen({ currentUser, route }) {
  const [notes, setNotes] = useState([]);
  const [bookmarks, setBookmarks] = useState(currentUser.bookmarks || []);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [selectedCatFilter, setSelectedCatFilter] = useState("All");
  const [search, setSearch] = useState("");

  const [readingItem, setReadingItem] = useState(null);
  const [shareItem, setShareItem] = useState(null);
  const [myChats, setMyChats] = useState([]);

  // Upload Form
  const [modalOpen, setModalOpen] = useState(false);
  const [pdfScraperOpen, setPdfScraperOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Science");
  const [newCategoryInput, setNewCategoryInput] = useState("");
  const [subject, setSubject] = useState("");
  const [chapter, setChapter] = useState("");
  const [workType, setWorkType] = useState("BOOKWORK");
  const [coverUri, setCoverUri] = useState(null);
  const [scrapedPageUrls, setScrapedPageUrls] = useState([]);
  const [singlePageUri, setSinglePageUri] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const q = query(collection(db, "public_syllabus"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setNotes(data);
      if (route?.params?.openItemId) {
        const target = data.find((n) => n.id === route.params.openItemId);
        if (target) setReadingItem(target);
      }
    });
  }, [route?.params?.openItemId]);

  useEffect(() => {
    return onSnapshot(doc(db, "users", currentUser.firebaseUid), (snap) => {
      if (snap.exists()) setBookmarks(snap.data().bookmarks || []);
    });
  }, []);

  useEffect(() => {
    return onSnapshot(collection(db, "syllabus_categories"), (snap) => {
      const custom = snap.docs.map((d) => d.data().name);
      setCategories([...new Set([...DEFAULT_CATEGORIES, ...custom])]);
    });
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, "chats"),
      where("participants", "array-contains", currentUser.firebaseUid)
    );
    return onSnapshot(q, (snap) => {
      setMyChats(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  const toggleBookmark = async (bookId) => {
    const exists = bookmarks.includes(bookId);
    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      bookmarks: exists ? arrayRemove(bookId) : arrayUnion(bookId),
    });
  };

  const deleteSyllabusItem = async (item) => {
    await deleteDoc(doc(db, "public_syllabus", item.id));
    setReadingItem(null);
  };

  const addNewCategory = async () => {
    const name = newCategoryInput.trim();
    if (!name) return;
    await addDoc(collection(db, "syllabus_categories"), { name });
    setCategory(name);
    setNewCategoryInput("");
  };

  const pickImage = async (setter) => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
    });
    if (!res.canceled) setter(res.assets[0].uri);
  };

  const handlePublish = async () => {
    if (!title.trim() || !subject.trim() || !chapter.trim()) return;
    if (scrapedPageUrls.length === 0 && !singlePageUri) return;

    setUploading(true);
    try {
      let pages = [...scrapedPageUrls];
      if (singlePageUri) {
        const singleUrl = await uploadImageToHost(singlePageUri);
        pages.push(singleUrl);
      }
      const coverUrl = coverUri ? await uploadImageToHost(coverUri) : pages[0];

      await addDoc(collection(db, "public_syllabus"), {
        title: title.trim(),
        category,
        subject: subject.trim(),
        chapter: chapter.trim(),
        workType,
        coverUrl,
        pages,
        pageUrl: pages[0],
        authorId: currentUser.firebaseUid,
        authorName: currentUser.username,
        createdAt: Date.now(),
      });

      setModalOpen(false);
      setTitle(""); setSubject(""); setChapter("");
      setCoverUri(null); setSinglePageUri(null); setScrapedPageUrls([]);
    } finally {
      setUploading(false);
    }
  };

  const saveAndShareExternal = async (imageUrl) => {
    const fileUri = FileSystem.documentDirectory + `educhat_${Date.now()}.jpg`;
    const { uri } = await FileSystem.downloadAsync(imageUrl, fileUri);
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status === "granted") await MediaLibrary.createAssetAsync(uri);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
    setShareItem(null);
  };

  const shareToInAppChat = async (targetChat) => {
    if (!shareItem) return;
    await addDoc(collection(db, "chats", targetChat.id, "messages"), {
      text: "",
      bookId: shareItem.id,
      bookTitle: shareItem.title,
      bookCover: shareItem.coverUrl || shareItem.pageUrl,
      imageUrl: shareItem.coverUrl || shareItem.pageUrl,
      senderId: currentUser.firebaseUid,
      senderName: currentUser.username,
      senderPhoto: currentUser.photoUrl,
      reactions: {},
      pinned: false,
      createdAt: Date.now(),
    });
    await updateDoc(doc(db, "chats", targetChat.id), {
      lastMessage: `Shared book: ${shareItem.title}`,
      updatedAt: Date.now(),
    });
    setShareItem(null);
  };

  const filtered = notes.filter((n) => {
    if (selectedCatFilter === "Bookmarks" && !bookmarks.includes(n.id)) return false;
    if (selectedCatFilter !== "All" && selectedCatFilter !== "Bookmarks" && n.category !== selectedCatFilter) {
      return false;
    }
    return `${n.title} ${n.subject} ${n.chapter}`.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Syllabus Library</Text>
        <View style={styles.searchBar}>
          <Search color="#64748B" size={18} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search books, subjects, chapters..."
            placeholderTextColor="#64748B"
            value={search}
            onChangeText={setSearch}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          {["All", "Bookmarks", ...categories].map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[styles.catChip, selectedCatFilter === cat && styles.catChipActive]}
              onPress={() => setSelectedCatFilter(cat)}
            >
              <Text style={[styles.catChipText, selectedCatFilter === cat && { color: "#FFF" }]}>
                {cat === "Bookmarks" ? `★ Bookmarks (${bookmarks.length})` : cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Movie-App 2-Column Full-Cover Poster Layout */}
      <FlatList
        data={filtered}
        numColumns={2}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 12 }}
        columnWrapperStyle={{ gap: 12 }}
        renderItem={({ item }) => {
          const isSaved = bookmarks.includes(item.id);
          return (
            <TouchableOpacity style={styles.posterCard} onPress={() => setReadingItem(item)}>
              <Image source={{ uri: item.coverUrl || item.pageUrl }} style={styles.posterImage} />
              <View style={styles.workTag}>
                <Text style={styles.workTagText}>
                  {item.workType === "BOOKWORK" ? "BOOK" : "NOTEBOOK"} • {(item.pages || [item.pageUrl]).length}p
                </Text>
              </View>
              <TouchableOpacity style={styles.bookmarkFab} onPress={() => toggleBookmark(item.id)}>
                <Bookmark color="#FFFFFF" fill={isSaved ? "#0084FF" : "none"} size={16} />
              </TouchableOpacity>
              <View style={styles.posterOverlay}>
                <Text style={styles.posterTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.posterSub} numberOfLines={1}>{item.subject} • {item.chapter}</Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={() => setModalOpen(true)}>
        <Plus color="#FFFFFF" size={26} />
      </TouchableOpacity>

      {/* Realistic 3D Page-Curl Reader */}
      <PageCurlReader
        visible={!!readingItem}
        item={readingItem}
        currentUser={currentUser}
        isBookmarked={readingItem ? bookmarks.includes(readingItem.id) : false}
        onToggleBookmark={() => readingItem && toggleBookmark(readingItem.id)}
        onShare={(it) => setShareItem(it)}
        onDelete={deleteSyllabusItem}
        onClose={() => setReadingItem(null)}
      />

      {/* Half-Screen Share Menu */}
      <HalfBottomSheet visible={!!shareItem} onClose={() => setShareItem(null)} title="Share Book">
        <TouchableOpacity
          style={styles.shareActionBtn}
          onPress={() => saveAndShareExternal(shareItem.coverUrl || shareItem.pageUrl)}
        >
          <Download color="#0084FF" size={18} />
          <Text style={styles.shareActionText}>Save Cover & Share Across Platforms</Text>
        </TouchableOpacity>

        <Text style={styles.shareSectionLabel}>SEND BOOK TO IN-APP CHAT / COMMUNITY</Text>
        <FlatList
          data={myChats}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => {
            const label =
              item.type === "DIRECT"
                ? Object.entries(item.userDetails || {}).find(([k]) => k !== currentUser.firebaseUid)?.[1]?.name
                : item.name;
            return (
              <TouchableOpacity style={styles.chatShareRow} onPress={() => shareToInAppChat(item)}>
                <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "600" }}>{label}</Text>
                <Send color="#0084FF" size={16} />
              </TouchableOpacity>
            );
          }}
        />
      </HalfBottomSheet>

      {/* Upload Syllabus Modal */}
      <Modal visible={modalOpen} animationType="slide">
        <ScrollView style={styles.modalContainer} contentContainerStyle={{ padding: 20 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 28, marginBottom: 16 }}>
            <Text style={styles.modalTitle}>Publish to Library</Text>
            <TouchableOpacity onPress={() => setModalOpen(false)}>
              <X color="#94A3B8" size={24} />
            </TouchableOpacity>
          </View>

          <TextInput style={styles.input} placeholder="Title" placeholderTextColor="#64748B" value={title} onChangeText={setTitle} />
          <TextInput style={styles.input} placeholder="Subject" placeholderTextColor="#64748B" value={subject} onChangeText={setSubject} />
          <TextInput style={styles.input} placeholder="Chapter" placeholderTextColor="#64748B" value={chapter} onChangeText={setChapter} />

          <Text style={styles.fieldLabel}>Select Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[styles.catChip, category === cat && styles.catChipActive]}
                onPress={() => setCategory(cat)}
              >
                <Text style={[styles.catChipText, category === cat && { color: "#FFF" }]}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              placeholder="Or create new category..."
              placeholderTextColor="#64748B"
              value={newCategoryInput}
              onChangeText={setNewCategoryInput}
            />
            <TouchableOpacity style={styles.addCatBtn} onPress={addNewCategory}>
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Add</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
            <TouchableOpacity
              style={[styles.toggleBtn, workType === "BOOKWORK" && styles.toggleActive]}
              onPress={() => setWorkType("BOOKWORK")}
            >
              <Text style={styles.toggleText}>Bookwork</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, workType === "NOTEBOOK_WORK" && styles.toggleActive]}
              onPress={() => setWorkType("NOTEBOOK_WORK")}
            >
              <Text style={styles.toggleText}>Notebook Work</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.pdfBtn} onPress={() => setPdfScraperOpen(true)}>
            <FileText color="#0084FF" size={18} />
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
              {scrapedPageUrls.length > 0 ? `✓ ${scrapedPageUrls.length} PDF Pages Ready` : "Upload PDF & Scrape Pages"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.uploadPicker} onPress={() => pickImage(setCoverUri)}>
            <Text style={{ color: "#0084FF" }}>{coverUri ? "✓ Cover Photo Selected" : "+ Select Cover Photo (Optional)"}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.uploadPicker} onPress={() => pickImage(setSinglePageUri)}>
            <Text style={{ color: "#94A3B8" }}>{singlePageUri ? "✓ Single Page Selected" : "+ Or Pick Single Image Page"}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.publishBtn} onPress={handlePublish} disabled={uploading}>
            <Text style={styles.publishBtnText}>{uploading ? "Publishing..." : "Publish to Public Library"}</Text>
          </TouchableOpacity>
        </ScrollView>
      </Modal>

      <PdfScraperModal
        visible={pdfScraperOpen}
        onClose={() => setPdfScraperOpen(false)}
        onPagesConfirmed={(urls) => {
          setScrapedPageUrls(urls);
          setPdfScraperOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: {
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  headerTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginBottom: 10 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#000000",
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  searchInput: { flex: 1, color: "#FFFFFF", paddingVertical: 9, paddingLeft: 8 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginRight: 8,
  },
  catChipActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  catChipText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  posterCard: {
    flex: 1,
    aspectRatio: 0.66, // Classic 2:3 Movie / OTT Poster ratio
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 12,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  posterImage: { width: "100%", height: "100%", resizeMode: "cover" },
  workTag: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.8)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#0084FF",
  },
  workTagText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  bookmarkFab: {
    position: "absolute",
    top: 8,
    right: 8,
    backgroundColor: "rgba(0,0,0,0.75)",
    padding: 6,
    borderRadius: 8,
  },
  posterOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: 10,
    backgroundColor: "rgba(0,0,0,0.82)",
  },
  posterTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  posterSub: { color: "#94A3B8", fontSize: 11, marginTop: 2 },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 24,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
  },
  shareActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#000000",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#0084FF",
    marginBottom: 14,
  },
  shareActionText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  shareSectionLabel: { color: "#64748B", fontSize: 11, fontWeight: "700", marginBottom: 8 },
  chatShareRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  modalContainer: { flex: 1, backgroundColor: "#000000" },
  modalTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  fieldLabel: { color: "#94A3B8", fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: { backgroundColor: "#0B111A", borderWidth: 1, borderColor: "#1E293B", borderRadius: 10, padding: 13, color: "#FFFFFF", marginBottom: 12 },
  addCatBtn: { backgroundColor: "#0084FF", paddingHorizontal: 16, borderRadius: 10, justifyContent: "center" },
  toggleBtn: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: "#0B111A", alignItems: "center", borderWidth: 1, borderColor: "#1E293B" },
  toggleActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  toggleText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  pdfBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#0B111A", borderWidth: 1, borderColor: "#0084FF", padding: 14, borderRadius: 10, marginBottom: 12 },
  uploadPicker: { padding: 14, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: "#334155", alignItems: "center", marginBottom: 12 },
  publishBtn: { backgroundColor: "#0084FF", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 6 },
  publishBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});

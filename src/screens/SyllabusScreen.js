import React, { useState, useEffect, useMemo } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, Modal, ScrollView, StyleSheet
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Search, Plus, Download, FileText, X, Send, Bookmark, BookOpen, Trash2 } from "lucide-react-native";
import {
  collection, addDoc, deleteDoc, doc, updateDoc, arrayUnion, arrayRemove, query, orderBy, onSnapshot, where, setDoc
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import { HalfBottomSheet, ConfirmModal } from "../components/BottomSheetModal";
import PdfScraperModal from "../components/PdfScraperModal";
import PageCurlReader from "../components/PageCurlReader";

const DEFAULT_CATEGORY_MAP = {
  Science: ["Physics", "Chemistry", "Biology", "General Science"],
  Mathematics: ["Algebra", "Geometry", "Calculus", "Arithmetic"],
  "Social Studies": ["History", "Geography", "Civics", "Economics"],
  Languages: ["English", "Hindi", "Japanese"],
  Computer: ["Coding", "Web Dev", "AI & Robotics"],
};

export default function SyllabusScreen({ currentUser, route }) {
  const [notes, setNotes] = useState([]);
  const [bookmarks, setBookmarks] = useState(currentUser.bookmarks || []);
  const [categoryMap, setCategoryMap] = useState(DEFAULT_CATEGORY_MAP);

  // Browse Filters
  const [selectedCatFilter, setSelectedCatFilter] = useState("All");
  const [selectedSubFilter, setSelectedSubFilter] = useState("All");
  const [search, setSearch] = useState("");

  // Book Chapters Modal & Page-Curl Reader
  const [selectedBook, setSelectedBook] = useState(null);
  const [readingChapter, setReadingChapter] = useState(null);
  const [chapterToDelete, setChapterToDelete] = useState(null);

  // Half-Screen Share Sheet
  const [shareItem, setShareItem] = useState(null);
  const [myChats, setMyChats] = useState([]);

  // Upload Form
  const [modalOpen, setModalOpen] = useState(false);
  const [pdfExtractorOpen, setPdfExtractorOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [uploadCategory, setUploadCategory] = useState("Science");
  const [newCategoryInput, setNewCategoryInput] = useState("");
  const [uploadSubject, setUploadSubject] = useState("Physics");
  const [newSubjectInput, setNewSubjectInput] = useState("");
  const [chapter, setChapter] = useState("");
  const [workType, setWorkType] = useState("BOOKWORK");
  const [coverUri, setCoverUri] = useState(null);
  const [extractedPageUrls, setExtractedPageUrls] = useState([]);
  const [singlePageUri, setSinglePageUri] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const q = query(collection(db, "public_syllabus"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setNotes(data);
      if (route?.params?.openItemId) {
        const target = data.find((n) => n.id === route.params.openItemId);
        if (target) setReadingChapter(target);
      }
    });
  }, [route?.params?.openItemId]);

  useEffect(() => {
    return onSnapshot(doc(db, "users", currentUser.firebaseUid), (snap) => {
      if (snap.exists()) setBookmarks(snap.data().bookmarks || []);
    });
  }, []);

  // Sync Category -> Subjects map from Firestore
  useEffect(() => {
    return onSnapshot(collection(db, "syllabus_categories"), (snap) => {
      const merged = { ...DEFAULT_CATEGORY_MAP };
      snap.docs.forEach((d) => {
        const data = d.data();
        const catName = data.name;
        if (catName) {
          const existingSubs = merged[catName] || [];
          const dbSubs = Array.isArray(data.subjects) ? data.subjects : [];
          merged[catName] = [...new Set([...existingSubs, ...dbSubs])];
        }
      });
      setCategoryMap(merged);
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

  // Group chapters into unified Books when Book Title + Subject match
  const groupedBooks = useMemo(() => {
    const map = new Map();
    notes.forEach((item) => {
      const normTitle = (item.title || "Untitled").trim().toLowerCase();
      const normSub = (item.subject || "General").trim().toLowerCase();
      const key = `${normTitle}__${normSub}`;

      if (!map.has(key)) {
        map.set(key, {
          bookKey: key,
          title: item.title,
          subject: item.subject,
          category: item.category,
          coverUrl: item.coverUrl || item.pageUrl,
          authorId: item.authorId,
          authorName: item.authorName,
          chapters: [],
        });
      }
      const group = map.get(key);
      group.chapters.push(item);
      if (item.coverUrl) group.coverUrl = item.coverUrl;
    });

    // Sort chapters naturally inside each book (Chapter 1, Chapter 2, ...)
    const list = Array.from(map.values());
    list.forEach((book) => {
      book.chapters.sort((a, b) =>
        (a.chapter || "").localeCompare(b.chapter || "", undefined, { numeric: true })
      );
    });
    return list;
  }, [notes]);

  // Keep selectedBook updated if chapters change
  const activeBook = useMemo(() => {
    if (!selectedBook) return null;
    return groupedBooks.find((b) => b.bookKey === selectedBook.bookKey) || null;
  }, [selectedBook, groupedBooks]);

  const toggleBookmark = async (id) => {
    const exists = bookmarks.includes(id);
    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      bookmarks: exists ? arrayRemove(id) : arrayUnion(id),
    });
  };

  const deleteChapterItem = async (item) => {
    await deleteDoc(doc(db, "public_syllabus", item.id));
    if (readingChapter?.id === item.id) setReadingChapter(null);
  };

  const handleAddCategory = async () => {
    const name = newCategoryInput.trim();
    if (!name) return;
    await setDoc(doc(db, "syllabus_categories", name.toLowerCase()), { name, subjects: [] }, { merge: true });
    setUploadCategory(name);
    setUploadSubject("");
    setNewCategoryInput("");
  };

  const handleAddSubjectToCategory = async () => {
    const sub = newSubjectInput.trim();
    if (!sub || !uploadCategory) return;
    await setDoc(
      doc(db, "syllabus_categories", uploadCategory.toLowerCase()),
      { name: uploadCategory, subjects: arrayUnion(sub) },
      { merge: true }
    );
    setUploadSubject(sub);
    setNewSubjectInput("");
  };

  const pickImage = async (setter) => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
    });
    if (!res.canceled) setter(res.assets[0].uri);
  };

  const handlePublish = async () => {
    if (!title.trim() || !uploadSubject.trim() || !chapter.trim()) return;
    if (extractedPageUrls.length === 0 && !singlePageUri) return;

    setUploading(true);
    try {
      let pages = [...extractedPageUrls];
      if (singlePageUri) {
        const singleUrl = await uploadImageToHost(singlePageUri);
        pages.push(singleUrl);
      }
      const coverUrl = coverUri ? await uploadImageToHost(coverUri) : pages[0];

      await addDoc(collection(db, "public_syllabus"), {
        title: title.trim(),
        category: uploadCategory,
        subject: uploadSubject.trim(),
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
      setTitle(""); setChapter("");
      setCoverUri(null); setSinglePageUri(null); setExtractedPageUrls([]);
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
      bookTitle: `${shareItem.title} (${shareItem.chapter})`,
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

  const categoryNames = Object.keys(categoryMap);
  const subjectsForSelectedFilter =
    selectedCatFilter !== "All" && selectedCatFilter !== "Bookmarks"
      ? categoryMap[selectedCatFilter] || []
      : [];

  const subjectsForUploadCategory = categoryMap[uploadCategory] || [];

  const filteredBooks = groupedBooks.filter((book) => {
    const isBookmarked = book.chapters.some((c) => bookmarks.includes(c.id));
    if (selectedCatFilter === "Bookmarks" && !isBookmarked) return false;
    if (
      selectedCatFilter !== "All" &&
      selectedCatFilter !== "Bookmarks" &&
      book.category !== selectedCatFilter
    ) {
      return false;
    }
    if (selectedSubFilter !== "All" && book.subject !== selectedSubFilter) return false;

    const hay = `${book.title} ${book.subject} ${book.chapters.map((c) => c.chapter).join(" ")}`.toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  return (
    <View style={styles.container}>
      {/* Thinner Sleek Header */}
      <View style={styles.header}>
        <View style={styles.topRow}>
          <Text style={styles.headerTitle}>Syllabus</Text>
          <View style={styles.searchBar}>
            <Search color="#64748B" size={16} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search books, chapters..."
              placeholderTextColor="#64748B"
              value={search}
              onChangeText={setSearch}
            />
          </View>
        </View>

        {/* Category Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
          {["All", "Bookmarks", ...categoryNames].map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[styles.catChip, selectedCatFilter === cat && styles.catChipActive]}
              onPress={() => {
                setSelectedCatFilter(cat);
                setSelectedSubFilter("All");
              }}
            >
              <Text style={[styles.catChipText, selectedCatFilter === cat && { color: "#FFF" }]}>
                {cat === "Bookmarks" ? `★ Saved` : cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Subject Pills inside Selected Category */}
        {subjectsForSelectedFilter.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {["All", ...subjectsForSelectedFilter].map((sub) => (
              <TouchableOpacity
                key={sub}
                style={[styles.subChip, selectedSubFilter === sub && styles.subChipActive]}
                onPress={() => setSelectedSubFilter(sub)}
              >
                <Text style={[styles.subChipText, selectedSubFilter === sub && { color: "#0084FF" }]}>
                  {sub}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      {/* 2-Column Full-Cover Movie-Poster Book Grid */}
      <FlatList
        data={filteredBooks}
        numColumns={2}
        keyExtractor={(item) => item.bookKey}
        contentContainerStyle={{ padding: 10 }}
        columnWrapperStyle={{ gap: 10 }}
        renderItem={({ item: book }) => {
          const primaryChapter = book.chapters[0];
          const isSaved = book.chapters.some((c) => bookmarks.includes(c.id));
          return (
            <TouchableOpacity style={styles.posterCard} onPress={() => setSelectedBook(book)}>
              <Image source={{ uri: book.coverUrl }} style={styles.posterImage} />
              <View style={styles.workTag}>
                <Text style={styles.workTagText}>
                  {book.chapters.length > 1
                    ? `${book.chapters.length} CHAPTERS`
                    : primaryChapter?.workType === "BOOKWORK"
                    ? "BOOK"
                    : "NOTEBOOK"}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.bookmarkFab}
                onPress={() => primaryChapter && toggleBookmark(primaryChapter.id)}
              >
                <Bookmark color="#FFFFFF" fill={isSaved ? "#0084FF" : "none"} size={15} />
              </TouchableOpacity>
              <View style={styles.posterOverlay}>
                <Text style={styles.posterTitle} numberOfLines={1}>{book.title}</Text>
                <Text style={styles.posterSub} numberOfLines={1}>
                  {book.subject} • {book.chapters.length} Ch
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={() => setModalOpen(true)}>
        <Plus color="#FFFFFF" size={26} />
      </TouchableOpacity>

      {/* Book Chapters Drawer / Modal (Shows all chapters grouped under one Book) */}
      <Modal
        visible={!!activeBook}
        animationType="slide"
        onRequestClose={() => setSelectedBook(null)}
      >
        {activeBook && (
          <View style={styles.bookDetailContainer}>
            <View style={styles.bookDetailHeader}>
              <TouchableOpacity onPress={() => setSelectedBook(null)} style={{ padding: 6 }}>
                <X color="#FFFFFF" size={22} />
              </TouchableOpacity>
              <Text style={styles.bookDetailHeaderTitle} numberOfLines={1}>
                {activeBook.title}
              </Text>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <View style={styles.bookHero}>
                <Image source={{ uri: activeBook.coverUrl }} style={styles.heroPoster} />
                <View style={{ flex: 1, justifyContent: "center" }}>
                  <Text style={styles.heroCat}>{activeBook.category} • {activeBook.subject}</Text>
                  <Text style={styles.heroTitle}>{activeBook.title}</Text>
                  <Text style={styles.heroMeta}>
                    {activeBook.chapters.length} {activeBook.chapters.length === 1 ? "Chapter" : "Chapters"}
                  </Text>
                  <TouchableOpacity
                    style={styles.readFirstBtn}
                    onPress={() => setReadingChapter(activeBook.chapters[0])}
                  >
                    <BookOpen color="#FFFFFF" size={16} />
                    <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                      Start Reading
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.chaptersHeading}>ALL CHAPTERS</Text>
              {activeBook.chapters.map((ch) => {
                const isOwner =
                  ch.authorId === currentUser.firebaseUid || ch.authorName === currentUser.username;
                const pageCount = (ch.pages || [ch.pageUrl]).length;
                return (
                  <TouchableOpacity
                    key={ch.id}
                    style={styles.chapterRow}
                    onPress={() => setReadingChapter(ch)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.chapterName}>{ch.chapter}</Text>
                      <Text style={styles.chapterMeta}>
                        {ch.workType === "BOOKWORK" ? "Bookwork" : "Notebook Work"} • {pageCount} Pages • By {ch.authorName}
                      </Text>
                    </View>
                    {isOwner && (
                      <TouchableOpacity
                        style={{ padding: 8 }}
                        onPress={() => setChapterToDelete(ch)}
                      >
                        <Trash2 color="#EF4444" size={18} />
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* Realistic 3D Page-Curl Reader */}
      <PageCurlReader
        visible={!!readingChapter}
        item={readingChapter}
        chapters={activeBook?.chapters || []}
        onSelectChapter={(ch) => setReadingChapter(ch)}
        currentUser={currentUser}
        isBookmarked={readingChapter ? bookmarks.includes(readingChapter.id) : false}
        onToggleBookmark={() => readingChapter && toggleBookmark(readingChapter.id)}
        onShare={(it) => setShareItem(it)}
        onDelete={deleteChapterItem}
        onClose={() => setReadingChapter(null)}
      />

      {/* Half-Screen Share Menu */}
      <HalfBottomSheet visible={!!shareItem} onClose={() => setShareItem(null)} title="Share Chapter">
        <TouchableOpacity
          style={styles.shareActionBtn}
          onPress={() => saveAndShareExternal(shareItem.coverUrl || shareItem.pageUrl)}
        >
          <Download color="#0084FF" size={18} />
          <Text style={styles.shareActionText}>Save Cover & Share Across Platforms</Text>
        </TouchableOpacity>

        <Text style={styles.shareSectionLabel}>SEND TO IN-APP CHAT / COMMUNITY</Text>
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

      {/* Upload Syllabus Modal (Category -> Subject Selection + PDF Extractor) */}
      <Modal visible={modalOpen} animationType="slide">
        <ScrollView style={styles.modalContainer} contentContainerStyle={{ padding: 18 }}>
          <View style={styles.modalTop}>
            <Text style={styles.modalTitle}>Add to Library</Text>
            <TouchableOpacity onPress={() => setModalOpen(false)}>
              <X color="#94A3B8" size={22} />
            </TouchableOpacity>
          </View>

          <TextInput
            style={styles.input}
            placeholder="Book Title (use same title to group chapters)"
            placeholderTextColor="#64748B"
            value={title}
            onChangeText={setTitle}
          />
          <TextInput
            style={styles.input}
            placeholder="Chapter Number & Name (e.g. Chapter 1: Force)"
            placeholderTextColor="#64748B"
            value={chapter}
            onChangeText={setChapter}
          />

          {/* Step 1: Select or Create Category */}
          <Text style={styles.fieldLabel}>1. Select Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
            {categoryNames.map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[styles.catChip, uploadCategory === cat && styles.catChipActive]}
                onPress={() => {
                  setUploadCategory(cat);
                  const subs = categoryMap[cat] || [];
                  setUploadSubject(subs[0] || "");
                }}
              >
                <Text style={[styles.catChipText, uploadCategory === cat && { color: "#FFF" }]}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              placeholder="New category..."
              placeholderTextColor="#64748B"
              value={newCategoryInput}
              onChangeText={setNewCategoryInput}
            />
            <TouchableOpacity style={styles.addCatBtn} onPress={handleAddCategory}>
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Add</Text>
            </TouchableOpacity>
          </View>

          {/* Step 2: Select Subject from Selected Category */}
          <Text style={styles.fieldLabel}>2. Select Subject in {uploadCategory}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
            {subjectsForUploadCategory.map((sub) => (
              <TouchableOpacity
                key={sub}
                style={[styles.catChip, uploadSubject === sub && styles.catChipActive]}
                onPress={() => setUploadSubject(sub)}
              >
                <Text style={[styles.catChipText, uploadSubject === sub && { color: "#FFF" }]}>{sub}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              placeholder={`New subject in ${uploadCategory}...`}
              placeholderTextColor="#64748B"
              value={newSubjectInput}
              onChangeText={setNewSubjectInput}
            />
            <TouchableOpacity style={styles.addCatBtn} onPress={handleAddSubjectToCategory}>
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Add</Text>
            </TouchableOpacity>
          </View>

          {/* Bookwork vs Notebook Work */}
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

          {/* PDF Page Extractor Button */}
          <TouchableOpacity style={styles.pdfBtn} onPress={() => setPdfExtractorOpen(true)}>
            <FileText color="#0084FF" size={18} />
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
              {extractedPageUrls.length > 0
                ? `✓ ${extractedPageUrls.length} PDF Pages Ready`
                : "Upload PDF & Extract Pages"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.uploadPicker} onPress={() => pickImage(setCoverUri)}>
            <Text style={{ color: "#0084FF" }}>{coverUri ? "✓ Cover Photo Selected" : "+ Select Cover Photo (Optional)"}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.uploadPicker} onPress={() => pickImage(setSinglePageUri)}>
            <Text style={{ color: "#94A3B8" }}>{singlePageUri ? "✓ Single Page Selected" : "+ Or Pick Single Image Page"}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.publishBtn} onPress={handlePublish} disabled={uploading}>
            <Text style={styles.publishBtnText}>{uploading ? "Publishing..." : "Publish Chapter"}</Text>
          </TouchableOpacity>
        </ScrollView>
      </Modal>

      <PdfScraperModal
        visible={pdfExtractorOpen}
        onClose={() => setPdfExtractorOpen(false)}
        onPagesConfirmed={(urls) => {
          setExtractedPageUrls(urls);
          setPdfExtractorOpen(false);
        }}
      />

      <ConfirmModal
        visible={!!chapterToDelete}
        title="Delete Chapter"
        message={`Delete "${chapterToDelete?.chapter}" from "${chapterToDelete?.title}"?`}
        confirmText="Delete"
        danger
        onConfirm={async () => {
          await deleteChapterItem(chapterToDelete);
          setChapterToDelete(null);
        }}
        onCancel={() => setChapterToDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: {
    paddingTop: 36,
    paddingHorizontal: 14,
    paddingBottom: 8,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  topRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#000000",
    borderRadius: 9,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  searchInput: { flex: 1, color: "#FFFFFF", paddingVertical: 6, paddingLeft: 6, fontSize: 13 },
  catChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginRight: 7,
  },
  catChipActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  catChipText: { color: "#94A3B8", fontSize: 11, fontWeight: "700" },
  subChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginRight: 6,
  },
  subChipActive: { borderColor: "#0084FF" },
  subChipText: { color: "#94A3B8", fontSize: 11, fontWeight: "600" },
  posterCard: {
    flex: 1,
    aspectRatio: 0.66,
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 10,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  posterImage: { width: "100%", height: "100%", resizeMode: "cover" },
  workTag: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.82)",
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
    padding: 5,
    borderRadius: 7,
  },
  posterOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: 9,
    backgroundColor: "rgba(0,0,0,0.84)",
  },
  posterTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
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
  bookDetailContainer: { flex: 1, backgroundColor: "#000000" },
  bookDetailHeader: {
    paddingTop: 38,
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  bookDetailHeaderTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700", flex: 1 },
  bookHero: { flexDirection: "row", gap: 14, marginBottom: 20 },
  heroPoster: { width: 110, height: 165, borderRadius: 12, borderWidth: 1, borderColor: "#1E293B" },
  heroCat: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
  heroTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800", marginVertical: 4 },
  heroMeta: { color: "#94A3B8", fontSize: 12, marginBottom: 12 },
  readFirstBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0084FF",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 9,
    alignSelf: "flex-start",
  },
  chaptersHeading: { color: "#94A3B8", fontSize: 11, fontWeight: "700", letterSpacing: 1, marginBottom: 10 },
  chapterRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  chapterName: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  chapterMeta: { color: "#94A3B8", fontSize: 12, marginTop: 3 },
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
  modalTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 22,
    marginBottom: 14,
  },
  modalTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  fieldLabel: { color: "#94A3B8", fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    color: "#FFFFFF",
    marginBottom: 11,
  },
  addCatBtn: { backgroundColor: "#0084FF", paddingHorizontal: 16, borderRadius: 10, justifyContent: "center" },
  toggleBtn: {
    flex: 1,
    padding: 11,
    borderRadius: 10,
    backgroundColor: "#0B111A",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  toggleActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  toggleText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  pdfBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    padding: 13,
    borderRadius: 10,
    marginBottom: 11,
  },
  uploadPicker: {
    padding: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#334155",
    alignItems: "center",
    marginBottom: 11,
  },
  publishBtn: { backgroundColor: "#0084FF", padding: 14, borderRadius: 12, alignItems: "center", marginTop: 4 },
  publishBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});

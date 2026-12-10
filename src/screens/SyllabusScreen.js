import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import {
  Search,
  Plus,
  Download,
  FileText,
  X,
  Bookmark,
  BookOpen,
  Trash2,
  Menu,
  ChevronRight,
  Star,
} from "lucide-react-native";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  query,
  orderBy,
  onSnapshot,
  where,
  setDoc,
} from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";
import {
  InstagramShareSheet,
  ConfirmModal,
  HalfBottomSheet,
} from "../components/BottomSheetModal";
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
  const [readingProgress, setReadingProgress] = useState(
    currentUser.readingProgress || {}
  );
  const [categoryMap, setCategoryMap] = useState(DEFAULT_CATEGORY_MAP);

  // Main Tabs matching Reference Image 2: "Explore" | "Recent Books" | "Saved"
  const [mainTab, setMainTab] = useState("Explore");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedCatFilter, setSelectedCatFilter] = useState("All");
  const [selectedSubFilter, setSelectedSubFilter] = useState("All");
  const [search, setSearch] = useState("");

  // Book Chapters & Page-Curl Reader
  const [selectedBook, setSelectedBook] = useState(null);
  const [readingChapter, setReadingChapter] = useState(null);
  const [chapterToDelete, setChapterToDelete] = useState(null);

  // Share Sheet
  const [shareItem, setShareItem] = useState(null);
  const [myChats, setMyChats] = useState([]);

  // Upload Modal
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
    const q = query(
      collection(db, "public_syllabus"),
      orderBy("createdAt", "desc")
    );
    return onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setNotes(data);
      if (route?.params?.openItemId) {
        const target = data.find((n) => n.id === route.params.openItemId);
        if (target) openChapterAndTrack(target);
      }
    });
  }, [route?.params?.openItemId]);

  useEffect(() => {
    return onSnapshot(doc(db, "users", currentUser.firebaseUid), (snap) => {
      if (snap.exists()) {
        setBookmarks(snap.data().bookmarks || []);
        setReadingProgress(snap.data().readingProgress || {});
      }
    });
  }, []);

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

    const list = Array.from(map.values());
    list.forEach((book) => {
      book.chapters.sort((a, b) =>
        (a.chapter || "").localeCompare(b.chapter || "", undefined, {
          numeric: true,
        })
      );
    });
    return list;
  }, [notes]);

  const activeBook = useMemo(() => {
    if (!selectedBook) return null;
    return (
      groupedBooks.find((b) => b.bookKey === selectedBook.bookKey) || null
    );
  }, [selectedBook, groupedBooks]);

  const openChapterAndTrack = async (ch) => {
    setReadingChapter(ch);
    const normTitle = (ch.title || "Untitled").trim().toLowerCase();
    const normSub = (ch.subject || "General").trim().toLowerCase();
    const bKey = `${normTitle}__${normSub}`;
    const prevPct = readingProgress[bKey]?.percent || 0;
    const nextPct = Math.min(100, Math.max(prevPct + 25, 25));

    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      [`readingProgress.${bKey}`]: {
        percent: nextPct,
        lastReadAt: Date.now(),
        lastChapter: ch.chapter,
      },
    }).catch(() => {});
  };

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
    await setDoc(
      doc(db, "syllabus_categories", name.toLowerCase()),
      { name, subjects: [] },
      { merge: true }
    );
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
      setTitle("");
      setChapter("");
      setCoverUri(null);
      setSinglePageUri(null);
      setExtractedPageUrls([]);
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

  const shareBookToSelectedChats = async (chosenChats) => {
    if (!shareItem) return;
    for (const targetChat of chosenChats) {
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
    }
    setShareItem(null);
  };

  const categoryNames = Object.keys(categoryMap);
  const subjectsForSelectedFilter =
    selectedCatFilter !== "All" ? categoryMap[selectedCatFilter] || [] : [];
  const subjectsForUploadCategory = categoryMap[uploadCategory] || [];

  const filteredBooks = groupedBooks.filter((book) => {
    const isBookmarked = book.chapters.some((c) => bookmarks.includes(c.id));
    if (mainTab === "Saved" && !isBookmarked) return false;
    if (selectedCatFilter !== "All" && book.category !== selectedCatFilter)
      return false;
    if (selectedSubFilter !== "All" && book.subject !== selectedSubFilter)
      return false;

    const hay = `${book.title} ${book.subject} ${book.chapters
      .map((c) => c.chapter)
      .join(" ")}`.toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  const recentBooksList = useMemo(() => {
    const started = filteredBooks.filter((b) => !!readingProgress[b.bookKey]);
    const list = started.length > 0 ? started : filteredBooks;
    return [...list].sort(
      (a, b) =>
        (readingProgress[b.bookKey]?.lastReadAt || 0) -
        (readingProgress[a.bookKey]?.lastReadAt || 0)
    );
  }, [filteredBooks, readingProgress]);

  const featuredBook = filteredBooks[0] || groupedBooks[0];

  return (
    <View style={styles.container}>
      {/* Top Bar Matching Reference Image 2 (≡ Bookstop + Upload Button) */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => setDrawerOpen(true)}
          style={styles.menuBtn}
        >
          <Menu color="#FFFFFF" size={22} />
        </TouchableOpacity>
        <Text style={styles.brandTitle}>Syllabus</Text>
        <TouchableOpacity
          style={styles.uploadTopBtn}
          onPress={() => setModalOpen(true)}
        >
          <Plus color="#FFFFFF" size={18} />
          <Text style={styles.uploadTopText}>Add</Text>
        </TouchableOpacity>
      </View>

      {/* Rounded "Search here" Input with Right Magnifying Glass */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search here"
            placeholderTextColor="#64748B"
            value={search}
            onChangeText={setSearch}
          />
          <Search color="#94A3B8" size={18} />
        </View>
      </View>

      {/* Pill Tabs: Explore | Recent Books | Saved */}
      <View style={styles.mainTabsRow}>
        {["Explore", "Recent Books", "Saved"].map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[
              styles.mainTabPill,
              mainTab === tab && styles.mainTabPillActive,
            ]}
            onPress={() => setMainTab(tab)}
          >
            <Text
              style={[
                styles.mainTabText,
                mainTab === tab && styles.mainTabTextActive,
              ]}
            >
              {tab}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Active Category / Subject Filter Strip (if filtered from ≡ menu) */}
      {selectedCatFilter !== "All" && (
        <View style={styles.activeFilterStrip}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, alignItems: "center" }}
          >
            <TouchableOpacity
              style={styles.filterBadgeActive}
              onPress={() => {
                setSelectedCatFilter("All");
                setSelectedSubFilter("All");
              }}
            >
              <Text style={{ color: "#FFF", fontSize: 11, fontWeight: "700" }}>
                {selectedCatFilter} ✕
              </Text>
            </TouchableOpacity>
            {subjectsForSelectedFilter.map((sub) => (
              <TouchableOpacity
                key={sub}
                style={[
                  styles.subFilterChip,
                  selectedSubFilter === sub && styles.subFilterChipActive,
                ]}
                onPress={() =>
                  setSelectedSubFilter(selectedSubFilter === sub ? "All" : sub)
                }
              >
                <Text
                  style={[
                    styles.subFilterText,
                    selectedSubFilter === sub && { color: "#FFFFFF" },
                  ]}
                >
                  {sub}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {mainTab === "Recent Books" ? (
        /* Screen 3 Layout from Reference Image 2: "Recent Books" List with Stars & Progress Bar */
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        >
          <Text style={styles.sectionHeading}>Recent Books</Text>
          {recentBooksList.map((book) => {
            const pct = readingProgress[book.bookKey]?.percent || 15;
            const starCount = Math.min(5, Math.max(3, book.chapters.length + 2));
            return (
              <TouchableOpacity
                key={book.bookKey}
                style={styles.recentRow}
                onPress={() => setSelectedBook(book)}
              >
                <Image
                  source={{ uri: book.coverUrl }}
                  style={styles.recentCover}
                />
                <View style={styles.recentInfo}>
                  <Text style={styles.recentTitle} numberOfLines={2}>
                    {book.title}
                  </Text>
                  <Text style={styles.recentAuthor} numberOfLines={1}>
                    {book.subject} • {book.authorName || "EduChat"}
                  </Text>

                  {/* Star Rating Row */}
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        size={12}
                        color={s <= starCount ? "#0084FF" : "#334155"}
                        fill={s <= starCount ? "#0084FF" : "none"}
                      />
                    ))}
                  </View>

                  {/* Reading Progress Bar + Percentage */}
                  <View style={styles.progressRow}>
                    <View style={styles.progressTrack}>
                      <View
                        style={[styles.progressFill, { width: `${pct}%` }]}
                      />
                    </View>
                    <Text style={styles.progressPct}>{pct}%</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : (
        /* Screen 2 Layout from Reference Image 2: Featured Banner + "Popular Now" 2-Column Poster Grid */
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        >
          {/* Featured Hero Banner Card */}
          {featuredBook && mainTab === "Explore" && (
            <TouchableOpacity
              style={styles.heroBanner}
              activeOpacity={0.9}
              onPress={() => setSelectedBook(featuredBook)}
            >
              <Image
                source={{ uri: featuredBook.coverUrl }}
                style={styles.heroBannerBg}
              />
              <View style={styles.heroBannerShade}>
                <View>
                  <Text style={styles.heroBannerTitle} numberOfLines={2}>
                    {featuredBook.title}
                  </Text>
                  <Text style={styles.heroBannerSub}>
                    {featuredBook.category} • {featuredBook.subject}
                  </Text>
                </View>
                <View style={styles.heroBookBtn}>
                  <Text style={styles.heroBookBtnText}>BOOK</Text>
                  <ChevronRight color="#000000" size={14} />
                </View>
              </View>
            </TouchableOpacity>
          )}

          {/* Section Header: "Popular Now" + "See All" */}
          <View style={styles.popularHeader}>
            <Text style={styles.sectionHeading}>
              {mainTab === "Saved" ? "Saved Books" : "Popular Now"}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setSelectedCatFilter("All");
                setSelectedSubFilter("All");
              }}
            >
              <Text style={styles.seeAllText}>See All</Text>
            </TouchableOpacity>
          </View>

          {/* 2-Column Full Cover Poster Grid (Matching Image 2 Bottom Cards) */}
          <View style={styles.gridWrap}>
            {filteredBooks.map((book) => {
              const primaryChapter = book.chapters[0];
              const isSaved = book.chapters.some((c) =>
                bookmarks.includes(c.id)
              );
              return (
                <TouchableOpacity
                  key={book.bookKey}
                  style={styles.gridItem}
                  onPress={() => setSelectedBook(book)}
                >
                  <View style={styles.posterBox}>
                    <Image
                      source={{ uri: book.coverUrl }}
                      style={styles.posterImage}
                    />
                    <TouchableOpacity
                      style={styles.bookmarkFab}
                      onPress={() =>
                        primaryChapter && toggleBookmark(primaryChapter.id)
                      }
                    >
                      <Bookmark
                        color="#FFFFFF"
                        fill={isSaved ? "#0084FF" : "none"}
                        size={14}
                      />
                    </TouchableOpacity>
                    {book.chapters.length > 1 && (
                      <View style={styles.chCountPill}>
                        <Text style={styles.chCountText}>
                          {book.chapters.length} Ch
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.gridBookTitle} numberOfLines={1}>
                    {book.title}
                  </Text>
                  <Text style={styles.gridBookSub} numberOfLines={1}>
                    {book.subject} • {book.authorName || "EduChat"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      {/* Category & Subject Filter Drawer (Opened via ≡ Menu Icon) */}
      <HalfBottomSheet
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Browse Categories & Subjects"
      >
        <ScrollView>
          <TouchableOpacity
            style={styles.drawerCatRow}
            onPress={() => {
              setSelectedCatFilter("All");
              setSelectedSubFilter("All");
              setDrawerOpen(false);
            }}
          >
            <Text style={{ color: "#0084FF", fontWeight: "700", fontSize: 15 }}>
              All Categories & Books
            </Text>
          </TouchableOpacity>

          {categoryNames.map((cat) => (
            <View key={cat} style={styles.drawerCatBlock}>
              <TouchableOpacity
                onPress={() => {
                  setSelectedCatFilter(cat);
                  setSelectedSubFilter("All");
                  setDrawerOpen(false);
                }}
              >
                <Text style={styles.drawerCatTitle}>{cat}</Text>
              </TouchableOpacity>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 6,
                  marginTop: 8,
                }}
              >
                {(categoryMap[cat] || []).map((sub) => (
                  <TouchableOpacity
                    key={sub}
                    style={styles.drawerSubChip}
                    onPress={() => {
                      setSelectedCatFilter(cat);
                      setSelectedSubFilter(sub);
                      setDrawerOpen(false);
                    }}
                  >
                    <Text style={{ color: "#CBD5E1", fontSize: 12 }}>
                      {sub}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </HalfBottomSheet>

      {/* Book Chapters Drawer */}
      <Modal
        visible={!!activeBook}
        animationType="slide"
        onRequestClose={() => setSelectedBook(null)}
      >
        {activeBook && (
          <View style={styles.bookDetailContainer}>
            <View style={styles.bookDetailHeader}>
              <TouchableOpacity
                onPress={() => setSelectedBook(null)}
                style={{ padding: 6 }}
              >
                <X color="#FFFFFF" size={22} />
              </TouchableOpacity>
              <Text style={styles.bookDetailHeaderTitle} numberOfLines={1}>
                {activeBook.title}
              </Text>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <View style={styles.bookHero}>
                <Image
                  source={{ uri: activeBook.coverUrl }}
                  style={styles.heroPoster}
                />
                <View style={{ flex: 1, justifyContent: "center" }}>
                  <Text style={styles.heroCat}>
                    {activeBook.category} • {activeBook.subject}
                  </Text>
                  <Text style={styles.heroTitle}>{activeBook.title}</Text>
                  <Text style={styles.heroMeta}>
                    {activeBook.chapters.length}{" "}
                    {activeBook.chapters.length === 1 ? "Chapter" : "Chapters"}
                  </Text>
                  <TouchableOpacity
                    style={styles.readFirstBtn}
                    onPress={() => openChapterAndTrack(activeBook.chapters[0])}
                  >
                    <BookOpen color="#FFFFFF" size={16} />
                    <Text
                      style={{
                        color: "#FFFFFF",
                        fontWeight: "700",
                        fontSize: 13,
                      }}
                    >
                      Start Reading
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.chaptersHeading}>ALL CHAPTERS</Text>
              {activeBook.chapters.map((ch) => {
                const isOwner =
                  ch.authorId === currentUser.firebaseUid ||
                  ch.authorName === currentUser.username;
                const pageCount = (ch.pages || [ch.pageUrl]).length;
                return (
                  <TouchableOpacity
                    key={ch.id}
                    style={styles.chapterRow}
                    onPress={() => openChapterAndTrack(ch)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.chapterName}>{ch.chapter}</Text>
                      <Text style={styles.chapterMeta}>
                        {ch.workType === "BOOKWORK"
                          ? "Bookwork"
                          : "Notebook Work"}{" "}
                        • {pageCount} Pages • By {ch.authorName}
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

      {/* St.PageFlip 3D Reader */}
      <PageCurlReader
        visible={!!readingChapter}
        item={readingChapter}
        chapters={activeBook?.chapters || []}
        onSelectChapter={(ch) => openChapterAndTrack(ch)}
        currentUser={currentUser}
        isBookmarked={
          readingChapter ? bookmarks.includes(readingChapter.id) : false
        }
        onToggleBookmark={() =>
          readingChapter && toggleBookmark(readingChapter.id)
        }
        onShare={(it) => setShareItem(it)}
        onDelete={deleteChapterItem}
        onClose={() => setReadingChapter(null)}
      />

      {/* Instagram-Style Share Sheet */}
      <InstagramShareSheet
        visible={!!shareItem}
        onClose={() => setShareItem(null)}
        title="Share Chapter"
        chats={myChats}
        currentUserId={currentUser.firebaseUid}
        onSendToSelected={shareBookToSelectedChats}
        topExtra={
          shareItem ? (
            <TouchableOpacity
              style={styles.shareActionBtn}
              onPress={() =>
                saveAndShareExternal(shareItem.coverUrl || shareItem.pageUrl)
              }
            >
              <Download color="#0084FF" size={18} />
              <Text style={styles.shareActionText}>
                Save Cover & Share Across Platforms
              </Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Upload Syllabus Modal */}
      <Modal visible={modalOpen} animationType="slide">
        <ScrollView
          style={styles.modalContainer}
          contentContainerStyle={{ padding: 18 }}
        >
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

          <Text style={styles.fieldLabel}>1. Select Category</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 8 }}
          >
            {categoryNames.map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[
                  styles.catChip,
                  uploadCategory === cat && styles.catChipActive,
                ]}
                onPress={() => {
                  setUploadCategory(cat);
                  const subs = categoryMap[cat] || [];
                  setUploadSubject(subs[0] || "");
                }}
              >
                <Text
                  style={[
                    styles.catChipText,
                    uploadCategory === cat && { color: "#FFF" },
                  ]}
                >
                  {cat}
                </Text>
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
            <TouchableOpacity
              style={styles.addCatBtn}
              onPress={handleAddCategory}
            >
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Add</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.fieldLabel}>
            2. Select Subject in {uploadCategory}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 8 }}
          >
            {subjectsForUploadCategory.map((sub) => (
              <TouchableOpacity
                key={sub}
                style={[
                  styles.catChip,
                  uploadSubject === sub && styles.catChipActive,
                ]}
                onPress={() => setUploadSubject(sub)}
              >
                <Text
                  style={[
                    styles.catChipText,
                    uploadSubject === sub && { color: "#FFF" },
                  ]}
                >
                  {sub}
                </Text>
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
            <TouchableOpacity
              style={styles.addCatBtn}
              onPress={handleAddSubjectToCategory}
            >
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Add</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
            <TouchableOpacity
              style={[
                styles.toggleBtn,
                workType === "BOOKWORK" && styles.toggleActive,
              ]}
              onPress={() => setWorkType("BOOKWORK")}
            >
              <Text style={styles.toggleText}>Bookwork</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.toggleBtn,
                workType === "NOTEBOOK_WORK" && styles.toggleActive,
              ]}
              onPress={() => setWorkType("NOTEBOOK_WORK")}
            >
              <Text style={styles.toggleText}>Notebook Work</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.pdfBtn}
            onPress={() => setPdfExtractorOpen(true)}
          >
            <FileText color="#0084FF" size={18} />
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
              {extractedPageUrls.length > 0
                ? `✓ ${extractedPageUrls.length} PDF Pages Ready`
                : "Upload PDF & Extract Pages"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.uploadPicker}
            onPress={() => pickImage(setCoverUri)}
          >
            <Text style={{ color: "#0084FF" }}>
              {coverUri
                ? "✓ Cover Photo Selected"
                : "+ Select Cover Photo (Optional)"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.uploadPicker}
            onPress={() => pickImage(setSinglePageUri)}
          >
            <Text style={{ color: "#94A3B8" }}>
              {singlePageUri
                ? "✓ Single Page Selected"
                : "+ Or Pick Single Image Page"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.publishBtn}
            onPress={handlePublish}
            disabled={uploading}
          >
            <Text style={styles.publishBtnText}>
              {uploading ? "Publishing..." : "Publish Chapter"}
            </Text>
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
  topBar: {
    paddingTop: 42,
    paddingHorizontal: 18,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#000000",
  },
  menuBtn: { padding: 4, marginRight: 10 },
  brandTitle: { color: "#FFFFFF", fontSize: 21, fontWeight: "800", flex: 1 },
  uploadTopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0084FF",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
  },
  uploadTopText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  searchWrap: { paddingHorizontal: 18, marginBottom: 12 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderRadius: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  searchInput: {
    flex: 1,
    color: "#FFFFFF",
    paddingVertical: 11,
    fontSize: 14,
  },
  mainTabsRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    gap: 12,
    marginBottom: 14,
  },
  mainTabPill: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "transparent",
  },
  mainTabPillActive: { backgroundColor: "#0084FF" },
  mainTabText: { color: "#94A3B8", fontSize: 14, fontWeight: "700" },
  mainTabTextActive: { color: "#FFFFFF" },
  activeFilterStrip: { paddingHorizontal: 18, marginBottom: 10 },
  filterBadgeActive: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  subFilterChip: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  subFilterChipActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  subFilterText: { color: "#94A3B8", fontSize: 11, fontWeight: "600" },
  heroBanner: {
    height: 158,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 18,
  },
  heroBannerBg: {
    width: "100%",
    height: "100%",
    resizeMode: "cover",
    opacity: 0.45,
  },
  heroBannerShade: {
    ...StyleSheet.absoluteFillObject,
    padding: 18,
    justifyContent: "space-between",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  heroBannerTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  heroBannerSub: {
    color: "#93C5FD",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  heroBookBtn: {
    alignSelf: "flex-end",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  heroBookBtnText: { color: "#000000", fontSize: 11, fontWeight: "800" },
  popularHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionHeading: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 10,
  },
  seeAllText: { color: "#94A3B8", fontSize: 12, fontWeight: "600" },
  gridWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  gridItem: { width: "47.5%", marginBottom: 18 },
  posterBox: {
    width: "100%",
    aspectRatio: 0.68,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 8,
  },
  posterImage: { width: "100%", height: "100%", resizeMode: "cover" },
  bookmarkFab: {
    position: "absolute",
    top: 8,
    right: 8,
    backgroundColor: "rgba(0,0,0,0.75)",
    padding: 6,
    borderRadius: 8,
  },
  chCountPill: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.8)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#0084FF",
  },
  chCountText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  gridBookTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  gridBookSub: { color: "#64748B", fontSize: 11, marginTop: 2 },
  recentRow: {
    flexDirection: "row",
    gap: 14,
    marginBottom: 18,
    alignItems: "center",
  },
  recentCover: {
    width: 78,
    height: 112,
    borderRadius: 10,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  recentInfo: { flex: 1 },
  recentTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  recentAuthor: { color: "#64748B", fontSize: 12, marginTop: 3 },
  starsRow: { flexDirection: "row", gap: 3, marginTop: 6 },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
  },
  progressTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#1E293B",
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: "#0084FF", borderRadius: 3 },
  progressPct: { color: "#94A3B8", fontSize: 11, fontWeight: "700" },
  drawerCatRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  drawerCatBlock: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#0F172A",
  },
  drawerCatTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  drawerSubChip: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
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
  bookDetailHeaderTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
  },
  bookHero: { flexDirection: "row", gap: 14, marginBottom: 20 },
  heroPoster: {
    width: 110,
    height: 165,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  heroCat: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "800",
    marginVertical: 4,
  },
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
  chaptersHeading: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
    marginBottom: 10,
  },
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
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#0084FF",
    marginBottom: 10,
  },
  shareActionText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  modalContainer: { flex: 1, backgroundColor: "#000000" },
  modalTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 22,
    marginBottom: 14,
  },
  modalTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  fieldLabel: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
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
  input: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    color: "#FFFFFF",
    marginBottom: 11,
  },
  addCatBtn: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: "center",
  },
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
  publishBtn: {
    backgroundColor: "#0084FF",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 4,
  },
  publishBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});

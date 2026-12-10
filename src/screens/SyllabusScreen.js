import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  Modal,
  ScrollView,
  Animated,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import * as Haptics from "expo-haptics";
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
  Share2,
  Check,
  WifiOff,
} from "lucide-react-native";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
  deleteField,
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
} from "../components/BottomSheetModal";
import PdfScraperModal from "../components/PdfScraperModal";
import PageCurlReader from "../components/PageCurlReader";

const OFFLINE_BOOKS_KEY = "@educhat_offline_books_v1";

const DEFAULT_CATEGORY_MAP = {
  Science: ["Physics", "Chemistry", "Biology", "General Science"],
  Mathematics: ["Algebra", "Geometry", "Calculus", "Arithmetic"],
  "Social Studies": ["History", "Geography", "Civics", "Economics"],
  Languages: ["English", "Hindi", "Japanese"],
  Computer: ["Coding", "Web Dev", "AI & Robotics"],
};

export default function SyllabusScreen({ currentUser, route }) {
  const [notes, setNotes] = useState([]);
  const [offlineBooks, setOfflineBooks] = useState({});
  const [bookmarks, setBookmarks] = useState(currentUser.bookmarks || []);
  const [readingProgress, setReadingProgress] = useState(
    currentUser.readingProgress || {}
  );
  const [categoryMap, setCategoryMap] = useState(DEFAULT_CATEGORY_MAP);

  const [mainTab, setMainTab] = useState("Explore");
  const [filterCardOpen, setFilterCardOpen] = useState(false);
  const [selectedCatFilter, setSelectedCatFilter] = useState("All");
  const [selectedSubFilter, setSelectedSubFilter] = useState("All");
  const [search, setSearch] = useState("");

  const fadeAnim = useRef(new Animated.Value(0)).current;

  const [recentSelectMode, setRecentSelectMode] = useState(false);
  const [selectedRecentKeys, setSelectedRecentKeys] = useState([]);

  const [downloadingBookKey, setDownloadingBookKey] = useState(null);
  const [downloadProgressText, setDownloadProgressText] = useState("");

  const [selectedBook, setSelectedBook] = useState(null);
  const [readingChapter, setReadingChapter] = useState(null);
  const [resumePageIdx, setResumePageIdx] = useState(0);
  const [chapterToDelete, setChapterToDelete] = useState(null);
  const [bookToDelete, setBookToDelete] = useState(null);

  const [sharePayload, setSharePayload] = useState(null);
  const [myChats, setMyChats] = useState([]);

  // Upload Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [pdfExtractorOpen, setPdfExtractorOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [bookDescription, setBookDescription] = useState("");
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

  const isHeadAdmin =
    currentUser?.isHeadAdmin || currentUser?.customUid === "EDU-AMNIN";
  const canUploadBooks = isHeadAdmin || !!currentUser?.canUploadBooks;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 280,
      useNativeDriver: true,
    }).start();

    AsyncStorage.getItem(OFFLINE_BOOKS_KEY).then((raw) => {
      if (raw) {
        try {
          setOfflineBooks(JSON.parse(raw));
        } catch {}
      }
    });
  }, []);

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
        if (target) openChapterAtPage(target, 0);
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
  }, [currentUser.firebaseUid]);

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
  }, [currentUser.firebaseUid]);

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
          description: item.description || "",
          subject: item.subject,
          category: item.category || "General",
          coverUrl: item.coverUrl || item.pageUrl,
          authorId: item.authorId,
          authorName: item.authorName,
          chapters: [],
        });
      }
      const group = map.get(key);
      group.chapters.push(item);
      if (item.coverUrl) group.coverUrl = item.coverUrl;
      if (item.description && !group.description) {
        group.description = item.description;
      }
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

  useEffect(() => {
    if (route?.params?.openBookKey && groupedBooks.length > 0) {
      const target = groupedBooks.find(
        (b) => b.bookKey === route.params.openBookKey
      );
      if (target) setSelectedBook(target);
    }
  }, [route?.params?.openBookKey, groupedBooks]);

  const activeBook = useMemo(() => {
    if (!selectedBook) return null;
    if (selectedBook.isOffline) return offlineBooks[selectedBook.bookKey] || null;
    return (
      groupedBooks.find((b) => b.bookKey === selectedBook.bookKey) || null
    );
  }, [selectedBook, groupedBooks, offlineBooks]);

  const savePageProgress = async (ch, pageIdx, totalPages) => {
    const normTitle = (ch.title || "Untitled").trim().toLowerCase();
    const normSub = (ch.subject || "General").trim().toLowerCase();
    const bKey = `${normTitle}__${normSub}`;
    const pct = Math.round(((pageIdx + 1) / Math.max(1, totalPages)) * 100);

    await updateDoc(doc(db, "users", currentUser.firebaseUid), {
      [`readingProgress.${bKey}`]: {
        chapterId: ch.id,
        chapterName: ch.chapter,
        pageIndex: pageIdx,
        totalPages,
        percent: pct,
        lastReadAt: Date.now(),
      },
    }).catch(() => {});
  };

  const openChapterAtPage = (ch, pageIndex = 0) => {
    const total = (ch.pages || [ch.pageUrl]).length;
    setResumePageIdx(pageIndex);
    setReadingChapter(ch);
    savePageProgress(ch, pageIndex, total);
  };

  const continueReadingBook = (book) => {
    const prog = readingProgress[book.bookKey];
    if (prog?.chapterId) {
      const ch =
        book.chapters.find((c) => c.id === prog.chapterId) || book.chapters[0];
      if (ch) {
        setSelectedBook(book);
        openChapterAtPage(ch, prog.pageIndex || 0);
        return;
      }
    }
    if (book.chapters[0]) {
      setSelectedBook(book);
      openChapterAtPage(book.chapters[0], 0);
    }
  };

  const downloadWholeBookOffline = async (book) => {
    if (downloadingBookKey) return;
    setDownloadingBookKey(book.bookKey);
    try {
      const safeDir =
        FileSystem.documentDirectory +
        `offline_books/${book.bookKey.replace(/[^a-z0-9]/gi, "_")}/`;
      await FileSystem.makeDirectoryAsync(safeDir, { intermediates: true });

      let localCover = book.coverUrl;
      if (book.coverUrl && !book.coverUrl.startsWith("file://")) {
        const dl = await FileSystem.downloadAsync(
          book.coverUrl,
          `${safeDir}cover.jpg`
        );
        localCover = dl.uri;
      }

      const offlineChapters = [];
      let totalDone = 0;
      const grandTotal = book.chapters.reduce(
        (sum, c) => sum + (c.pages || [c.pageUrl]).length,
        0
      );

      for (let ci = 0; ci < book.chapters.length; ci++) {
        const ch = book.chapters[ci];
        const pages = ch.pages && ch.pages.length > 0 ? ch.pages : [ch.pageUrl];
        const localPages = [];
        for (let pi = 0; pi < pages.length; pi++) {
          totalDone++;
          setDownloadProgressText(`Downloading ${totalDone}/${grandTotal}...`);
          const targetFile = `${safeDir}ch${ci}_p${pi}.jpg`;
          const dl = await FileSystem.downloadAsync(pages[pi], targetFile);
          localPages.push(dl.uri);
        }
        offlineChapters.push({
          ...ch,
          coverUrl: localCover,
          pages: localPages,
          pageUrl: localPages[0],
        });
      }

      const nextOffline = {
        ...offlineBooks,
        [book.bookKey]: {
          ...book,
          isOffline: true,
          coverUrl: localCover,
          chapters: offlineChapters,
          downloadedAt: Date.now(),
        },
      };
      setOfflineBooks(nextOffline);
      await AsyncStorage.setItem(OFFLINE_BOOKS_KEY, JSON.stringify(nextOffline));
    } finally {
      setDownloadingBookKey(null);
      setDownloadProgressText("");
    }
  };

  const removeOfflineBook = async (bookKey) => {
    const next = { ...offlineBooks };
    delete next[bookKey];
    setOfflineBooks(next);
    await AsyncStorage.setItem(OFFLINE_BOOKS_KEY, JSON.stringify(next));
  };

  const deleteSelectedRecentBooks = async () => {
    const updates = {};
    selectedRecentKeys.forEach((k) => {
      updates[`readingProgress.${k}`] = deleteField();
    });
    await updateDoc(doc(db, "users", currentUser.firebaseUid), updates).catch(
      () => {}
    );
    setSelectedRecentKeys([]);
    setRecentSelectMode(false);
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

  const deleteWholeBookFromCloud = async (book) => {
    for (const ch of book.chapters) {
      await deleteDoc(doc(db, "public_syllabus", ch.id)).catch(() => {});
    }
    setBookToDelete(null);
    setSelectedBook(null);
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
    if (!canUploadBooks) return;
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
        description: bookDescription.trim(),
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
      setBookDescription("");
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
    setSharePayload(null);
  };

  const sharePayloadToSelectedChats = async (chosenChats) => {
    if (!sharePayload) return;
    const isWhole = sharePayload.isWholeBook;
    const book = sharePayload.book;
    const ch = sharePayload.chapter;

    for (const targetChat of chosenChats) {
      await addDoc(collection(db, "chats", targetChat.id, "messages"), {
        text: "",
        wholeBook: !!isWhole,
        bookKey: isWhole ? book.bookKey : null,
        bookId: isWhole ? book.chapters[0]?.id : ch.id,
        bookTitle: isWhole
          ? `${book.title} (${book.chapters.length} Chapters)`
          : `${ch.title} (${ch.chapter})`,
        bookCover: isWhole ? book.coverUrl : ch.coverUrl || ch.pageUrl,
        imageUrl: isWhole ? book.coverUrl : ch.coverUrl || ch.pageUrl,
        senderId: currentUser.firebaseUid,
        senderName: currentUser.username,
        senderPhoto: currentUser.photoUrl,
        reactions: {},
        pinned: false,
        createdAt: Date.now(),
      });
      await updateDoc(doc(db, "chats", targetChat.id), {
        lastMessage: isWhole
          ? `Shared full book: ${book.title}`
          : `Shared chapter: ${ch.title}`,
        updatedAt: Date.now(),
      });
    }
    setSharePayload(null);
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

    const hay = `${book.title} ${book.category} ${book.subject} ${
      book.description || ""
    } ${book.chapters.map((c) => c.chapter).join(" ")}`.toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  const recentBooksList = useMemo(() => {
    return groupedBooks
      .filter((b) => !!readingProgress[b.bookKey])
      .sort(
        (a, b) =>
          (readingProgress[b.bookKey]?.lastReadAt || 0) -
          (readingProgress[a.bookKey]?.lastReadAt || 0)
      );
  }, [groupedBooks, readingProgress]);

  const offlineList = Object.values(offlineBooks);
  const featuredBook = filteredBooks[0] || groupedBooks[0];

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      {/* Curved Electric Blue Hero Card */}
      <View style={styles.blueHeroHeader}>
        <View style={styles.heroTopRow}>
          <TouchableOpacity
            onPress={() => setFilterCardOpen(true)}
            style={styles.heroIconBtn}
          >
            <Menu color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <Text style={styles.heroBrand}>Syllabus</Text>

          {canUploadBooks && (
            <TouchableOpacity
              style={styles.heroAddBtn}
              onPress={() => setModalOpen(true)}
            >
              <Plus color="#0084FF" size={17} />
              <Text style={styles.heroAddText}>Upload</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.heroSearchBar}>
          <TextInput
            style={styles.heroSearchInput}
            placeholder="Search books, categories, chapters..."
            placeholderTextColor="rgba(255,255,255,0.75)"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 ? (
            <TouchableOpacity onPress={() => setSearch("")}>
              <X color="#FFFFFF" size={16} />
            </TouchableOpacity>
          ) : (
            <Search color="#FFFFFF" size={17} />
          )}
        </View>
      </View>

      {/* Main Pill Tabs: Explore | Recent | Offline | Saved */}
      <View style={styles.mainTabsRow}>
        {[
          { key: "Explore", label: "Explore" },
          { key: "Recent", label: "Recent" },
          { key: "Offline", label: `Offline (${offlineList.length})` },
          { key: "Saved", label: "Saved" },
        ].map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[
              styles.mainTabPill,
              mainTab === tab.key && styles.mainTabPillActive,
            ]}
            onPress={() => {
              setMainTab(tab.key);
              setRecentSelectMode(false);
              setSelectedRecentKeys([]);
            }}
          >
            <Text
              style={[
                styles.mainTabText,
                mainTab === tab.key && styles.mainTabTextActive,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Active Category / Subject Filter Strip */}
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

      {/* RECENT BOOKS TAB */}
      {mainTab === "Recent" && (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        >
          <View style={styles.popularHeader}>
            <Text style={styles.sectionHeading}>Continue Reading</Text>
            {recentBooksList.length > 0 && (
              <View style={{ flexDirection: "row", gap: 12 }}>
                {recentSelectMode && selectedRecentKeys.length > 0 && (
                  <TouchableOpacity onPress={deleteSelectedRecentBooks}>
                    <Text
                      style={{
                        color: "#EF4444",
                        fontSize: 13,
                        fontWeight: "800",
                      }}
                    >
                      Delete ({selectedRecentKeys.length})
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => {
                    setRecentSelectMode((v) => !v);
                    setSelectedRecentKeys([]);
                  }}
                >
                  <Text
                    style={{
                      color: "#0084FF",
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                  >
                    {recentSelectMode ? "Cancel" : "Select"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {recentBooksList.length === 0 ? (
            <Text style={{ color: "#64748B", fontSize: 13 }}>
              Open any book to automatically track your exact page here.
            </Text>
          ) : (
            recentBooksList.map((book) => {
              const prog = readingProgress[book.bookKey] || {};
              const pageNum = (prog.pageIndex || 0) + 1;
              const totalP = prog.totalPages || 1;
              const pct = prog.percent || Math.round((pageNum / totalP) * 100);
              const isSelected = selectedRecentKeys.includes(book.bookKey);

              return (
                <TouchableOpacity
                  key={book.bookKey}
                  style={[
                    styles.recentRow,
                    isSelected && { borderColor: "#0084FF" },
                  ]}
                  onLongPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setRecentSelectMode(true);
                    setSelectedRecentKeys([book.bookKey]);
                  }}
                  onPress={() => {
                    if (recentSelectMode) {
                      setSelectedRecentKeys((prev) =>
                        prev.includes(book.bookKey)
                          ? prev.filter((k) => k !== book.bookKey)
                          : [...prev, book.bookKey]
                      );
                    } else {
                      continueReadingBook(book);
                    }
                  }}
                >
                  {recentSelectMode && (
                    <View
                      style={[
                        styles.selectCircle,
                        isSelected && styles.selectCircleActive,
                      ]}
                    >
                      {isSelected && <Check color="#FFFFFF" size={13} />}
                    </View>
                  )}

                  <Image
                    source={{ uri: book.coverUrl }}
                    style={styles.recentCover}
                  />
                  <View style={styles.recentInfo}>
                    <Text style={styles.recentTitle} numberOfLines={1}>
                      {book.title}
                    </Text>
                    <Text style={styles.recentAuthor} numberOfLines={1}>
                      {book.category} • {book.subject} •{" "}
                      {prog.chapterName || "Chapter 1"}
                    </Text>
                    <Text style={styles.pageTrackLabel}>
                      On Page {pageNum} of {totalP} • Tap to continue
                    </Text>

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
            })
          )}
        </ScrollView>
      )}

      {/* OFFLINE BOOKS TAB */}
      {mainTab === "Offline" && (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        >
          <Text style={styles.sectionHeading}>Downloaded Offline Books</Text>
          {offlineList.length === 0 ? (
            <Text style={{ color: "#64748B", fontSize: 13 }}>
              Open any book and tap "Download Book Offline" to read without internet.
            </Text>
          ) : (
            offlineList.map((book) => (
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
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <WifiOff color="#22C55E" size={14} />
                    <Text
                      style={{
                        color: "#22C55E",
                        fontSize: 11,
                        fontWeight: "700",
                      }}
                    >
                      Available Offline
                    </Text>
                  </View>
                  <Text style={styles.recentTitle} numberOfLines={1}>
                    {book.title}
                  </Text>
                  <Text style={styles.recentAuthor}>
                    {book.category} • {book.subject} • {book.chapters.length} Chapters
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => removeOfflineBook(book.bookKey)}
                  style={{ padding: 8 }}
                >
                  <Trash2 color="#EF4444" size={18} />
                </TouchableOpacity>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}

      {/* EXPLORE & SAVED TABS */}
      {(mainTab === "Explore" || mainTab === "Saved") && (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
        >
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

          {filteredBooks.length === 0 ? (
            <Text style={{ color: "#64748B", fontSize: 13 }}>
              No books found in this section yet.
            </Text>
          ) : (
            <View style={styles.gridWrap}>
              {filteredBooks.map((book) => {
                const primaryChapter = book.chapters[0];
                const isSaved = book.chapters.some((c) =>
                  bookmarks.includes(c.id)
                );
                const isOffline = !!offlineBooks[book.bookKey];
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
                      <View style={styles.chCountPill}>
                        <Text style={styles.chCountText}>
                          {isOffline ? "OFFLINE • " : ""}
                          {book.category} • {book.chapters.length} Ch
                        </Text>
                      </View>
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
          )}
        </ScrollView>
      )}

      {/* FILTER MENU WITH CURVED ELECTRIC BLUE CARD HEADER */}
      <Modal
        visible={filterCardOpen}
        animationType="slide"
        onRequestClose={() => setFilterCardOpen(false)}
      >
        <View style={styles.fullBlackModal}>
          <View style={styles.blueCardHeader}>
            <View style={styles.blueCardTopRow}>
              <TouchableOpacity
                onPress={() => setFilterCardOpen(false)}
                style={{ padding: 6 }}
              >
                <X color="#FFFFFF" size={22} />
              </TouchableOpacity>
              <Text style={styles.blueCardTitle}>Filter Categories & Subjects</Text>
              <TouchableOpacity
                onPress={() => {
                  setSelectedCatFilter("All");
                  setSelectedSubFilter("All");
                  setFilterCardOpen(false);
                }}
              >
                <Text style={styles.resetLink}>Reset</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.blueCardSubtitle}>
              Choose a category or subject to filter the syllabus library
            </Text>
          </View>

          <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
            <TouchableOpacity
              style={[
                styles.filterAllCard,
                selectedCatFilter === "All" && { borderColor: "#0084FF" },
              ]}
              onPress={() => {
                setSelectedCatFilter("All");
                setSelectedSubFilter("All");
                setFilterCardOpen(false);
              }}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>
                All Categories & Books ({groupedBooks.length})
              </Text>
            </TouchableOpacity>

            {categoryNames.map((cat) => (
              <View key={cat} style={styles.filterCategoryCard}>
                <TouchableOpacity
                  onPress={() => {
                    setSelectedCatFilter(cat);
                    setSelectedSubFilter("All");
                    setFilterCardOpen(false);
                  }}
                >
                  <Text style={styles.drawerCatTitle}>{cat}</Text>
                </TouchableOpacity>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: 10,
                  }}
                >
                  {(categoryMap[cat] || []).map((sub) => (
                    <TouchableOpacity
                      key={sub}
                      style={[
                        styles.drawerSubChip,
                        selectedCatFilter === cat &&
                          selectedSubFilter === sub && {
                            backgroundColor: "#0084FF",
                            borderColor: "#0084FF",
                          },
                      ]}
                      onPress={() => {
                        setSelectedCatFilter(cat);
                        setSelectedSubFilter(sub);
                        setFilterCardOpen(false);
                      }}
                    >
                      <Text
                        style={{
                          color: "#FFFFFF",
                          fontSize: 12,
                          fontWeight: "600",
                        }}
                      >
                        {sub}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>

      {/* BOOKS PAGE (BOOK DETAILS MODAL) WITH CURVED ELECTRIC BLUE CARD + CATEGORY + DESCRIPTION */}
      <Modal
        visible={!!activeBook}
        animationType="slide"
        onRequestClose={() => setSelectedBook(null)}
      >
        {activeBook && (
          <View style={styles.fullBlackModal}>
            <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
              {/* Curved Electric Blue Card matching Syllabus Filter & Home */}
              <View style={styles.bookBlueHeroCard}>
                <View style={styles.blueCardTopRow}>
                  <TouchableOpacity
                    onPress={() => setSelectedBook(null)}
                    style={{ padding: 6 }}
                  >
                    <X color="#FFFFFF" size={22} />
                  </TouchableOpacity>
                  <Text style={styles.blueCardTitle} numberOfLines={1}>
                    Book Overview
                  </Text>
                  {(isHeadAdmin ||
                    activeBook.authorId === currentUser.firebaseUid) &&
                  !activeBook.isOffline ? (
                    <TouchableOpacity
                      onPress={() => setBookToDelete(activeBook)}
                      style={{ padding: 6 }}
                    >
                      <Trash2 color="#FFFFFF" size={20} />
                    </TouchableOpacity>
                  ) : (
                    <View style={{ width: 30 }} />
                  )}
                </View>

                <View style={styles.bookHeroRow}>
                  <Image
                    source={{ uri: activeBook.coverUrl }}
                    style={styles.heroPoster}
                  />
                  <View style={{ flex: 1, justifyContent: "center" }}>
                    <View style={styles.categoryTagOnBlue}>
                      <Text style={styles.categoryTagText}>
                        {activeBook.category} • {activeBook.subject}
                      </Text>
                    </View>
                    <Text style={styles.heroTitle}>{activeBook.title}</Text>
                    <Text style={styles.heroMeta}>
                      {activeBook.chapters.length}{" "}
                      {activeBook.chapters.length === 1
                        ? "Chapter"
                        : "Chapters"}{" "}
                      • By {activeBook.authorName || "EduChat"}
                    </Text>
                    <TouchableOpacity
                      style={styles.readFirstBtn}
                      onPress={() => continueReadingBook(activeBook)}
                    >
                      <BookOpen color="#0084FF" size={16} />
                      <Text
                        style={{
                          color: "#0084FF",
                          fontWeight: "800",
                          fontSize: 13,
                        }}
                      >
                        {readingProgress[activeBook.bookKey]
                          ? "Continue Reading"
                          : "Start Reading"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {activeBook.description ? (
                  <View style={styles.bookDescBoxOnBlue}>
                    <Text style={styles.bookDescText}>
                      {activeBook.description}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
                <View style={styles.wholeBookActionsRow}>
                  {!activeBook.isOffline && (
                    <TouchableOpacity
                      style={styles.wholeBookBtn}
                      onPress={() => downloadWholeBookOffline(activeBook)}
                      disabled={!!downloadingBookKey}
                    >
                      {downloadingBookKey === activeBook.bookKey ? (
                        <ActivityIndicator color="#0084FF" size="small" />
                      ) : (
                        <Download color="#0084FF" size={17} />
                      )}
                      <Text style={styles.wholeBookBtnText}>
                        {downloadingBookKey === activeBook.bookKey
                          ? downloadProgressText
                          : offlineBooks[activeBook.bookKey]
                          ? "Saved Offline ✓"
                          : "Download Book Offline"}
                      </Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.wholeBookBtn}
                    onPress={() =>
                      setSharePayload({ isWholeBook: true, book: activeBook })
                    }
                  >
                    <Share2 color="#0084FF" size={17} />
                    <Text style={styles.wholeBookBtnText}>Share Whole Book</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.chaptersHeading}>ALL CHAPTERS</Text>
                {activeBook.chapters.map((ch) => {
                  const canDeleteCh =
                    isHeadAdmin ||
                    ch.authorId === currentUser.firebaseUid ||
                    ch.authorName === currentUser.username;
                  const pageCount = (ch.pages || [ch.pageUrl]).length;
                  return (
                    <TouchableOpacity
                      key={ch.id}
                      style={styles.chapterRow}
                      onPress={() => openChapterAtPage(ch, 0)}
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
                      {canDeleteCh && !activeBook.isOffline && (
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
              </View>
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* St.PageFlip 3D Reader */}
      <PageCurlReader
        visible={!!readingChapter}
        item={readingChapter}
        chapters={activeBook?.chapters || []}
        initialPage={resumePageIdx}
        onPageProgress={(ch, idx, total) => savePageProgress(ch, idx, total)}
        onSelectChapter={(ch) => openChapterAtPage(ch, 0)}
        currentUser={currentUser}
        isBookmarked={
          readingChapter ? bookmarks.includes(readingChapter.id) : false
        }
        onToggleBookmark={() =>
          readingChapter && toggleBookmark(readingChapter.id)
        }
        onShare={(ch) => setSharePayload({ isWholeBook: false, chapter: ch })}
        onDelete={activeBook?.isOffline ? null : deleteChapterItem}
        onClose={() => setReadingChapter(null)}
      />

      {/* Instagram-Style Share Sheet */}
      <InstagramShareSheet
        visible={!!sharePayload}
        onClose={() => setSharePayload(null)}
        title={
          sharePayload?.isWholeBook ? "Share Whole Book" : "Share Chapter"
        }
        chats={myChats}
        currentUserId={currentUser.firebaseUid}
        onSendToSelected={sharePayloadToSelectedChats}
        topExtra={
          sharePayload ? (
            <TouchableOpacity
              style={styles.shareActionBtn}
              onPress={() =>
                saveAndShareExternal(
                  sharePayload.isWholeBook
                    ? sharePayload.book.coverUrl
                    : sharePayload.chapter.coverUrl ||
                        sharePayload.chapter.pageUrl
                )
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

      {/* Upload Syllabus Modal (Includes Book Description + Category + Subject) */}
      {canUploadBooks && (
        <Modal
          visible={modalOpen}
          animationType="slide"
          onRequestClose={() => setModalOpen(false)}
        >
          <ScrollView
            style={styles.modalContainer}
            contentContainerStyle={{ padding: 18 }}
          >
            <View style={styles.modalTop}>
              <Text style={styles.modalTitle}>Add Book to Library</Text>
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
              style={[styles.input, { height: 76, textAlignVertical: "top" }]}
              placeholder="Book Description (what this book/notes covers)..."
              placeholderTextColor="#64748B"
              value={bookDescription}
              onChangeText={setBookDescription}
              multiline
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
      )}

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

      <ConfirmModal
        visible={!!bookToDelete}
        title="Delete Entire Book"
        message={`Permanently delete "${bookToDelete?.title}" and all ${bookToDelete?.chapters?.length} chapter(s)?`}
        confirmText="Delete Book"
        danger
        onConfirm={() => deleteWholeBookFromCloud(bookToDelete)}
        onCancel={() => setBookToDelete(null)}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  blueHeroHeader: {
    backgroundColor: "#0084FF",
    paddingTop: 42,
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    marginBottom: 14,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  heroIconBtn: { padding: 4, marginRight: 10 },
  heroBrand: { color: "#FFFFFF", fontSize: 21, fontWeight: "800", flex: 1 },
  heroAddBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
  },
  heroAddText: { color: "#0084FF", fontSize: 12, fontWeight: "800" },
  heroSearchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.22)",
    borderRadius: 20,
    paddingHorizontal: 14,
    height: 42,
  },
  heroSearchInput: { flex: 1, color: "#FFFFFF", fontSize: 14 },
  mainTabsRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 6,
    marginBottom: 12,
  },
  mainTabPill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  mainTabPillActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  mainTabText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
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
    height: 156,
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
  heroBannerTitle: { color: "#FFFFFF", fontSize: 21, fontWeight: "800" },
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
    marginBottom: 8,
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
    backgroundColor: "rgba(0,0,0,0.82)",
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
    gap: 12,
    marginBottom: 14,
    alignItems: "center",
    backgroundColor: "#0B111A",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  selectCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "#64748B",
    justifyContent: "center",
    alignItems: "center",
  },
  selectCircleActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  recentCover: {
    width: 70,
    height: 100,
    borderRadius: 10,
    backgroundColor: "#000000",
  },
  recentInfo: { flex: 1 },
  recentTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  recentAuthor: { color: "#94A3B8", fontSize: 12, marginTop: 2 },
  pageTrackLabel: {
    color: "#0084FF",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 6,
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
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

  // Shared Blue Card Header for Filter Menu & Books Page
  fullBlackModal: { flex: 1, backgroundColor: "#000000" },
  blueCardHeader: {
    backgroundColor: "#0084FF",
    paddingTop: 42,
    paddingHorizontal: 16,
    paddingBottom: 20,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  blueCardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  blueCardTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
    flex: 1,
  },
  blueCardSubtitle: {
    color: "rgba(255,255,255,0.88)",
    fontSize: 12,
    marginTop: 6,
    paddingLeft: 6,
  },
  resetLink: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", padding: 6 },
  filterAllCard: {
    backgroundColor: "#0B111A",
    borderRadius: 14,
    padding: 15,
    borderWidth: 1.5,
    borderColor: "#1E293B",
    marginBottom: 12,
  },
  filterCategoryCard: {
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 12,
  },
  drawerCatTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  drawerSubChip: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },

  // Books Page Blue Card Hero
  bookBlueHeroCard: {
    backgroundColor: "#0084FF",
    paddingTop: 42,
    paddingHorizontal: 16,
    paddingBottom: 22,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  bookHeroRow: { flexDirection: "row", gap: 14, marginTop: 12 },
  heroPoster: {
    width: 108,
    height: 160,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  categoryTagOnBlue: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(0,0,0,0.28)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 6,
  },
  categoryTagText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 4,
  },
  heroMeta: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 12,
    marginBottom: 12,
  },
  readFirstBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignSelf: "flex-start",
  },
  bookDescBoxOnBlue: {
    marginTop: 14,
    backgroundColor: "rgba(0,0,0,0.22)",
    borderRadius: 12,
    padding: 12,
  },
  bookDescText: {
    color: "#FFFFFF",
    fontSize: 13,
    lineHeight: 19,
  },
  wholeBookActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 18,
  },
  wholeBookBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  wholeBookBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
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

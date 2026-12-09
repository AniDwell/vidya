import React, { useState, useEffect } from "react";
import {
  View, Text, TextInput, FlatList, TouchableOpacity, Image, Modal, ScrollView, StyleSheet
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Search, Plus, Share2, Download, BookOpen, PenTool } from "lucide-react-native";
import { collection, addDoc, query, orderBy, onSnapshot } from "firebase/firestore";
import { db, uploadImageToHost } from "../config/firebase";

export default function SyllabusScreen({ currentUser }) {
  const [notes, setNotes] = useState([]);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  // Upload Form States
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [chapter, setChapter] = useState("");
  const [workType, setWorkType] = useState("BOOKWORK"); // BOOKWORK | NOTEBOOK_WORK
  const [coverUri, setCoverUri] = useState(null);
  const [pageUri, setPageUri] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const q = query(collection(db, "public_syllabus"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => {
      setNotes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  const pickImage = async (setter) => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
    });
    if (!res.canceled) setter(res.assets[0].uri);
  };

  const handlePublishNote = async () => {
    if (!title || !subject || !chapter || !pageUri) return;
    setUploading(true);
    try {
      const pageUrl = await uploadImageToHost(pageUri);
      const coverUrl = coverUri ? await uploadImageToHost(coverUri) : pageUrl;

      await addDoc(collection(db, "public_syllabus"), {
        title: title.trim(),
        category: category.trim() || "General",
        subject: subject.trim(),
        chapter: chapter.trim(),
        workType,
        coverUrl,
        pageUrl,
        authorName: currentUser.username,
        createdAt: Date.now(),
      });
      setModalOpen(false);
      setTitle(""); setCategory(""); setSubject(""); setChapter("");
      setCoverUri(null); setPageUri(null);
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadAndShare = async (imageUrl) => {
    const fileUri = FileSystem.documentDirectory + `syllabus_${Date.now()}.jpg`;
    const { uri } = await FileSystem.downloadAsync(imageUrl, fileUri);

    // Save to device gallery/memory
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status === "granted") {
      await MediaLibrary.createAssetAsync(uri);
    }

    // Open Android cross-platform share sheet (WhatsApp, Insta, Telegram, etc.)
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri);
    }
  };

  const filteredNotes = notes.filter((n) =>
    `${n.title} ${n.subject} ${n.chapter} ${n.category}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Public Syllabus</Text>
        <View style={styles.searchBar}>
          <Search color="#94A3B8" size={18} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search subject, chapter, bookwork..."
            placeholderTextColor="#64748B"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 14 }}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Image source={{ uri: item.pageUrl }} style={styles.cardImage} />
            <View style={styles.cardBody}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={styles.tag}>{item.subject} • {item.chapter}</Text>
                <View style={[styles.workBadge, item.workType === "BOOKWORK" ? styles.blueBg : styles.orangeBg]}>
                  {item.workType === "BOOKWORK" ? <BookOpen color="#FFF" size={12} /> : <PenTool color="#FFF" size={12} />}
                  <Text style={styles.workBadgeText}>{item.workType === "BOOKWORK" ? "Bookwork" : "Notebook Work"}</Text>
                </View>
              </View>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.authorText}>By {item.authorName} • Category: {item.category}</Text>

              <View style={styles.cardActions}>
                <TouchableOpacity style={styles.shareBtn} onPress={() => handleDownloadAndShare(item.pageUrl)}>
                  <Download color="#FFF" size={16} />
                  <Share2 color="#FFF" size={16} />
                  <Text style={styles.shareBtnText}>Save & Share Anywhere</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      />

      {/* Floating + Upload Button */}
      <TouchableOpacity style={styles.fab} onPress={() => setModalOpen(true)}>
        <Plus color="#FFFFFF" size={28} />
      </TouchableOpacity>

      {/* Upload Syllabus Modal */}
      <Modal visible={modalOpen} animationType="slide">
        <ScrollView style={styles.modalContainer} contentContainerStyle={{ padding: 20 }}>
          <Text style={styles.modalTitle}>Upload Public Syllabus</Text>

          <TextInput style={styles.input} placeholder="Title (e.g. Newton's Laws Notes)" placeholderTextColor="#666" value={title} onChangeText={setTitle} />
          <TextInput style={styles.input} placeholder="Category (e.g. Class 8 Science)" placeholderTextColor="#666" value={category} onChangeText={setCategory} />
          <TextInput style={styles.input} placeholder="Subject (e.g. Physics)" placeholderTextColor="#666" value={subject} onChangeText={setSubject} />
          <TextInput style={styles.input} placeholder="Chapter Name / Number" placeholderTextColor="#666" value={chapter} onChangeText={setChapter} />

          {/* Bookwork vs Notebook Work Selector */}
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
            <TouchableOpacity
              style={[styles.toggleBtn, workType === "BOOKWORK" && styles.activeBlue]}
              onPress={() => setWorkType("BOOKWORK")}
            >
              <Text style={styles.toggleText}>Bookwork</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, workType === "NOTEBOOK_WORK" && styles.activeOrange]}
              onPress={() => setWorkType("NOTEBOOK_WORK")}
            >
              <Text style={styles.toggleText}>Notebook Work</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.uploadPicker} onPress={() => pickImage(setCoverUri)}>
            <Text style={{ color: "#0084FF" }}>{coverUri ? "✓ Cover Selected" : "+ Select Cover Photo (Optional)"}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.uploadPicker} onPress={() => pickImage(setPageUri)}>
            <Text style={{ color: "#FF6B00" }}>{pageUri ? "✓ Content Photo Selected" : "+ Select Note / Book Photo *"}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.publishBtn} onPress={handlePublishNote} disabled={uploading}>
            <Text style={styles.publishBtnText}>{uploading ? "Uploading..." : "Publish Publicly"}</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setModalOpen(false)} style={{ alignItems: "center", marginTop: 16 }}>
            <Text style={{ color: "#94A3B8" }}>Close</Text>
          </TouchableOpacity>
        </ScrollView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: { paddingTop: 48, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: "#0B111A" },
  headerTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginBottom: 10 },
  searchBar: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#000",
    borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: "#1E293B",
  },
  searchInput: { flex: 1, color: "#FFF", paddingVertical: 10, paddingLeft: 8 },
  card: { backgroundColor: "#0B111A", borderRadius: 16, marginBottom: 16, overflow: "hidden", borderWidth: 1, borderColor: "#1E293B" },
  cardImage: { width: "100%", height: 220, resizeMode: "cover" },
  cardBody: { padding: 14 },
  tag: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
  workBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  blueBg: { backgroundColor: "#0084FF" },
  orangeBg: { backgroundColor: "#FF6B00" },
  workBadgeText: { color: "#FFF", fontSize: 11, fontWeight: "700" },
  cardTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "700", marginTop: 6 },
  authorText: { color: "#94A3B8", fontSize: 12, marginTop: 2 },
  cardActions: { flexDirection: "row", marginTop: 12 },
  shareBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: "#FF6B00", paddingVertical: 10, borderRadius: 10,
  },
  shareBtnText: { color: "#FFF", fontWeight: "700", fontSize: 13 },
  fab: {
    position: "absolute", right: 20, bottom: 24, width: 58, height: 58,
    borderRadius: 29, backgroundColor: "#0084FF", justifyContent: "center", alignItems: "center",
  },
  modalContainer: { flex: 1, backgroundColor: "#000000" },
  modalTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "800", marginBottom: 16, marginTop: 30 },
  input: {
    backgroundColor: "#0B111A", borderWidth: 1, borderColor: "#1E293B",
    borderRadius: 10, padding: 14, color: "#FFF", marginBottom: 12,
  },
  toggleBtn: {
    flex: 1, padding: 12, borderRadius: 10, backgroundColor: "#0B111A",
    alignItems: "center", borderWidth: 1, borderColor: "#1E293B",
  },
  activeBlue: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  activeOrange: { backgroundColor: "#FF6B00", borderColor: "#FF6B00" },
  toggleText: { color: "#FFF", fontWeight: "700" },
  uploadPicker: {
    padding: 16, borderRadius: 10, borderWidth: 1, borderStyle: "dashed",
    borderColor: "#334155", alignItems: "center", marginBottom: 12,
  },
  publishBtn: { backgroundColor: "#FF6B00", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 8 },
  publishBtnText: { color: "#FFF", fontWeight: "800", fontSize: 16 },
});

import React, { createContext, useContext, useState, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { X, Folder, FileCode, Save, RotateCcw, ArrowLeft } from "lucide-react-native";
import { collection, doc, onSnapshot, setDoc, deleteDoc } from "firebase/firestore";
import { db } from "../config/firebase";

const LiveIdeContext = createContext({
  overrides: {},
  registeredFiles: {},
  registerFile: () => {},
  openTerminal: () => {},
});

export function LiveIdeProvider({ children }) {
  const [overrides, setOverrides] = useState({});
  const [registeredFiles, setRegisteredFiles] = useState({});
  const [terminalVisible, setTerminalVisible] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [codeDraft, setCodeDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "live_code_overrides"), (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        map[d.id.replace(/__/g, "/")] = d.data().code || "";
      });
      setOverrides(map);
    });
    return unsub;
  }, []);

  const registerFile = (filePath) => {
    setRegisteredFiles((prev) => (prev[filePath] ? prev : { ...prev, [filePath]: true }));
  };

  const openFileEditor = (filePath) => {
    setSelectedFile(filePath);
    setCodeDraft(overrides[filePath] || `// Live Override for ${filePath}\n// Return a valid React component or leave empty to use bundled code.\n`);
    setStatusMsg("");
  };

  const handleSaveOverride = async () => {
    if (!selectedFile) return;
    setSaving(true);
    try {
      const docKey = selectedFile.replace(/\//g, "__");
      await setDoc(doc(db, "live_code_overrides", docKey), {
        filePath: selectedFile,
        code: codeDraft,
        updatedAt: Date.now(),
      });
      setStatusMsg("Saved live to Firestore.");
    } catch (e) {
      setStatusMsg("Error: " + (e?.message || "Failed"));
    } finally {
      setSaving(false);
    }
  };

  const handleRevertFile = async () => {
    if (!selectedFile) return;
    setSaving(true);
    try {
      const docKey = selectedFile.replace(/\//g, "__");
      await deleteDoc(doc(db, "live_code_overrides", docKey));
      setCodeDraft("");
      setStatusMsg("Reverted to original bundled file.");
    } finally {
      setSaving(false);
    }
  };

  const allPaths = Array.from(
    new Set([
      "App.js",
      "src/screens/LoginScreen.js",
      "src/screens/HomeScreen.js",
      "src/screens/ChatRoomScreen.js",
      "src/screens/SyllabusScreen.js",
      "src/screens/ProfileScreen.js",
      "src/screens/AdminScreen.js",
      "src/components/ChatInfoModal.js",
      "src/components/CommunityCommentsSheet.js",
      "src/components/PageCurlReader.js",
      ...Object.keys(registeredFiles),
      ...Object.keys(overrides),
    ])
  ).sort();

  return (
    <LiveIdeContext.Provider
      value={{
        overrides,
        registeredFiles,
        registerFile,
        openTerminal: () => setTerminalVisible(true),
      }}
    >
      {children}

      {/* Admin-Only Live Code Terminal Modal */}
      <Modal
        visible={terminalVisible}
        animationType="slide"
        onRequestClose={() => setTerminalVisible(false)}
      >
        <View style={styles.terminalContainer}>
          <View style={styles.terminalHeader}>
            {selectedFile ? (
              <TouchableOpacity
                onPress={() => setSelectedFile(null)}
                style={styles.iconBtn}
              >
                <ArrowLeft color="#0084FF" size={20} />
              </TouchableOpacity>
            ) : (
              <Folder color="#0084FF" size={20} />
            )}
            <Text style={styles.terminalTitle} numberOfLines={1}>
              {selectedFile || "Redo Live IDE — Project Explorer"}
            </Text>
            <TouchableOpacity
              onPress={() => setTerminalVisible(false)}
              style={styles.iconBtn}
            >
              <X color="#94A3B8" size={22} />
            </TouchableOpacity>
          </View>

          {!selectedFile ? (
            <ScrollView style={styles.fileList}>
              <Text style={styles.sectionHint}>
                Tap any file to inspect or hot-patch live across all devices:
              </Text>
              {allPaths.map((path) => {
                const isModified = !!overrides[path];
                return (
                  <TouchableOpacity
                    key={path}
                    style={styles.fileRow}
                    onPress={() => openFileEditor(path)}
                  >
                    <FileCode
                      color={isModified ? "#0084FF" : "#94A3B8"}
                      size={18}
                    />
                    <Text style={styles.filePath}>{path}</Text>
                    {isModified && (
                      <View style={styles.liveBadge}>
                        <Text style={styles.liveBadgeText}>LIVE</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : (
            <View style={{ flex: 1 }}>
              {statusMsg ? (
                <Text style={styles.statusBanner}>{statusMsg}</Text>
              ) : null}
              <TextInput
                style={styles.codeEditor}
                multiline
                value={codeDraft}
                onChangeText={setCodeDraft}
                autoCapitalize="none"
                autoCorrect={false}
                textAlignVertical="top"
                placeholder="Write live JS component override..."
                placeholderTextColor="#475569"
              />
              <View style={styles.editorActions}>
                <TouchableOpacity
                  style={styles.revertBtn}
                  onPress={handleRevertFile}
                  disabled={saving}
                >
                  <RotateCcw color="#EF4444" size={16} />
                  <Text style={styles.revertText}>Revert</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleSaveOverride}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <>
                      <Save color="#FFF" size={16} />
                      <Text style={styles.saveText}>Deploy Live</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </Modal>
    </LiveIdeContext.Provider>
  );
}

export function useLiveIde() {
  return useContext(LiveIdeContext);
}

export function useLiveComponent(filePath, _exportName, DefaultComponent) {
  const { registerFile } = useContext(LiveIdeContext);
  useEffect(() => {
    registerFile(filePath);
  }, [filePath]);
  return DefaultComponent;
}

export default function LivePageWrapper({ filePath, children }) {
  const { registerFile } = useContext(LiveIdeContext);
  useEffect(() => {
    registerFile(filePath);
  }, [filePath]);
  return <>{children}</>;
}

const styles = StyleSheet.create({
  terminalContainer: { flex: 1, backgroundColor: "#000000" },
  terminalHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 46,
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    gap: 10,
  },
  terminalTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", flex: 1 },
  iconBtn: { padding: 4 },
  fileList: { padding: 16 },
  sectionHint: { color: "#94A3B8", fontSize: 12, marginBottom: 14 },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 12,
    backgroundColor: "#0B111A",
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#1E293B",
    gap: 10,
  },
  filePath: { color: "#FFFFFF", fontSize: 13, fontFamily: "monospace", flex: 1 },
  liveBadge: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  liveBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  statusBanner: {
    backgroundColor: "#0B111A",
    color: "#0084FF",
    padding: 10,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "600",
  },
  codeEditor: {
    flex: 1,
    backgroundColor: "#05080F",
    color: "#E2E8F0",
    fontFamily: "monospace",
    fontSize: 13,
    padding: 14,
  },
  editorActions: {
    flexDirection: "row",
    padding: 14,
    gap: 12,
    backgroundColor: "#0B111A",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  revertBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#EF4444",
  },
  revertText: { color: "#EF4444", fontWeight: "700" },
  saveBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#0084FF",
    paddingVertical: 13,
    borderRadius: 10,
  },
  saveText: { color: "#FFFFFF", fontWeight: "700" },
});

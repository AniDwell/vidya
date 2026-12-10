import React, { useState, useEffect, useContext, createContext, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  ScrollView,
  FlatList,
  Image,
  StyleSheet,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { WebView } from "react-native-webview";
import { Swipeable } from "react-native-gesture-handler";
import QRCode from "react-native-qrcode-svg";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import * as LucideIcons from "lucide-react-native";
import Svg, { Path, Circle, Ellipse, Rect, Line, G } from "react-native-svg";
import {
  Terminal,
  X,
  RotateCcw,
  Play,
  Folder,
  FolderOpen,
  FileCode,
  Plus,
  ChevronRight,
  ChevronDown,
  Layers,
} from "lucide-react-native";
import { auth, db, uploadImageToHost } from "../config/firebase";

const VFS_STORAGE_KEY = "@educhat_live_vfs_v2";

// All app folders & starter templates so every file is immediately inspectable & editable
const DEFAULT_APP_FILES = {
  "App.js": `// Root App Entry Override
// Return a React element or export default function AppOverride(props)
function AppOverride({ children }) {
  return children;
}
export default AppOverride;`,

  "src/config/firebase.js": `// Firebase & Image Host Helper Overrides
// Export custom helpers if needed
export const APP_THEME = {
  bg: "#000000",
  card: "#0B111A",
  accent: "#0084FF",
  border: "#1E293B",
};`,

  "src/screens/LoginScreen.js": `// Custom LoginScreen (JSX or HTML supported)
function CustomLogin({ onLoginSuccess }) {
  const [eduId, setEduId] = React.useState("");
  return (
    <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", padding: 24 }}>
      <Text style={{ color: "#0084FF", fontSize: 24, fontWeight: "800", marginBottom: 12 }}>
        EDUCHAT LIVE LOGIN
      </Text>
      <TextInput
        value={eduId}
        onChangeText={setEduId}
        placeholder="Enter Edu ID"
        placeholderTextColor="#64748B"
        style={{ backgroundColor: "#0B111A", color: "#FFF", padding: 14, borderRadius: 10, borderWidth: 1, borderColor: "#1E293B", marginBottom: 12 }}
      />
    </View>
  );
}
export default CustomLogin;`,

  "src/screens/HomeScreen.js": `// Custom HomeScreen Override
function CustomHome({ currentUser }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center", padding: 20 }}>
      <Text style={{ color: "#FFF", fontSize: 20, fontWeight: "800" }}>
        Welcome, {currentUser?.username || "Student"}
      </Text>
      <Text style={{ color: "#0084FF", marginTop: 6 }}>Live Home Screen Active</Text>
    </View>
  );
}
export default CustomHome;`,

  "src/screens/ChatRoomScreen.js": `// Custom ChatRoomScreen Override
function CustomChatRoom({ route }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}>
      <Text style={{ color: "#FFF", fontSize: 18, fontWeight: "700" }}>
        {route?.params?.title || "Chat Room"}
      </Text>
    </View>
  );
}
export default CustomChatRoom;`,

  "src/screens/SyllabusScreen.js": `// Custom SyllabusScreen Override
function CustomSyllabus() {
  return (
    <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}>
      <Text style={{ color: "#0084FF", fontSize: 18, fontWeight: "800" }}>
        Live Syllabus Library
      </Text>
    </View>
  );
}
export default CustomSyllabus;`,

  "src/screens/ProfileScreen.js": `// Custom ProfileScreen Override
function CustomProfile({ currentUser }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}>
      <Text style={{ color: "#FFF", fontSize: 20, fontWeight: "800" }}>{currentUser?.username}</Text>
      <Text style={{ color: "#0084FF", marginTop: 4 }}>{currentUser?.customUid}</Text>
    </View>
  );
}
export default CustomProfile;`,

  "src/components/ChatWallpaperSvg.js": `// Live Chat Background Wallpaper Component
function ChatWallpaperSvg() {
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
      <Svg width="100%" height="100%" viewBox="0 0 360 720">
        <G stroke="#0084FF" strokeWidth="1.5" fill="none" opacity="0.22">
          <Circle cx="80" cy="140" r="26" />
          <Circle cx="270" cy="320" r="34" />
          <Rect x="60" y="480" width="44" height="44" rx="10" />
        </G>
      </Svg>
    </View>
  );
}
export default ChatWallpaperSvg;`,

  "src/components/BottomSheetModal.js": `// Shared HalfBottomSheet, FullPfpModal, ConfirmModal
export function HalfBottomSheet({ visible, onClose, title, children }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.75)" }}>
        <TouchableOpacity style={{ flex: 1 }} onPress={onClose} />
        <View style={{ height: "52%", backgroundColor: "#0B111A", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, borderTopWidth: 1, borderColor: "#0084FF" }}>
          <Text style={{ color: "#FFF", fontSize: 16, fontWeight: "700", marginBottom: 12 }}>{title}</Text>
          {children}
        </View>
      </View>
    </Modal>
  );
}`,

  "src/components/PageCurlReader.js": `// Custom PageCurlReader Component
function PageCurlReader({ visible, item, onClose }) {
  if (!visible || !item) return null;
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#FFF", fontSize: 18, fontWeight: "700" }}>{item.title}</Text>
        <TouchableOpacity onPress={onClose} style={{ marginTop: 16, backgroundColor: "#0084FF", padding: 12, borderRadius: 10 }}>
          <Text style={{ color: "#FFF", fontWeight: "700" }}>Close Reader</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}
export default PageCurlReader;`,

  "src/components/PdfScraperModal.js": `// Custom PDF Extractor Modal
function PdfScraperModal({ visible, onClose }) {
  if (!visible) return null;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#FFF" }}>Custom PDF Extractor</Text>
        <TouchableOpacity onPress={onClose} style={{ marginTop: 12, padding: 10, backgroundColor: "#0084FF", borderRadius: 8 }}>
          <Text style={{ color: "#FFF" }}>Close</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}
export default PdfScraperModal;`,

  "src/components/MediaEditorModal.js": `// Custom Media Editor Modal
function MediaEditorModal({ visible, onClose }) {
  if (!visible) return null;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#FFF" }}>Custom Media Editor</Text>
        <TouchableOpacity onPress={onClose} style={{ marginTop: 12, padding: 10, backgroundColor: "#0084FF", borderRadius: 8 }}>
          <Text style={{ color: "#FFF" }}>Close</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}
export default MediaEditorModal;`,
};

// Lightweight recursive JSX -> React.createElement transpiler so real JSX works live
function transpileJsxToJs(source) {
  let code = source
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, "")
    .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, "");

  // Normalize export statements into module.exports assignments
  code = code.replace(/export\s+default\s+function\s+([A-Za-z0-9_]+)/g, "module.exports.default = function $1");
  code = code.replace(/export\s+default\s+/g, "module.exports.default = ");
  code = code.replace(/export\s+function\s+([A-Za-z0-9_]+)/g, "module.exports.$1 = function $1");
  code = code.replace(/export\s+const\s+([A-Za-z0-9_]+)\s*=/g, "const $1 = module.exports.$1 =");

  let i = 0;
  const len = code.length;

  function isJsxStart(pos) {
    if (code[pos] !== "<") return false;
    const next = code[pos + 1];
    if (!next || !/[A-Za-z_>]/.test(next)) return false;
    let k = pos - 1;
    while (k >= 0 && /\s/.test(code[k])) k--;
    if (k < 0) return true;
    const prev = code[k];
    if ("(=,:?[&|{};!+-*%^~<>".includes(prev)) return true;
    const wordMatch = code.slice(Math.max(0, k - 10), k + 1).match(/[A-Za-z0-9_$]+$/);
    if (wordMatch && ["return", "yield", "await", "case", "default", "else"].includes(wordMatch[0])) {
      return true;
    }
    return false;
  }

  function skipString(quote) {
    let out = quote;
    i++;
    while (i < len) {
      const ch = code[i];
      out += ch;
      if (ch === "\\") {
        i++;
        if (i < len) out += code[i];
      } else if (ch === quote) {
        i++;
        break;
      }
      i++;
    }
    return out;
  }

  function parseBalancedBraces() {
    i++; // skip '{'
    let depth = 1;
    let inner = "";
    while (i < len && depth > 0) {
      const ch = code[i];
      if (ch === "'" || ch === '"' || ch === "`") {
        inner += skipString(ch);
        continue;
      }
      if (ch === "{") {
        depth++;
        inner += ch;
        i++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          i++;
          break;
        }
        inner += ch;
        i++;
      } else if (isJsxStart(i)) {
        inner += parseJsxElement();
      } else {
        inner += ch;
        i++;
      }
    }
    return inner;
  }

  function parseJsxElement() {
    i++; // skip '<'
    if (code[i] === ">") {
      // Fragment <>...</>
      i++;
      const children = parseJsxChildren("");
      return `React.createElement(React.Fragment, null${children.length ? ", " + children.join(", ") : ""})`;
    }

    let tagName = "";
    while (i < len && /[A-Za-z0-9_.$]/.test(code[i])) {
      tagName += code[i++];
    }
    const tagExpr = /^[a-z]/.test(tagName) ? JSON.stringify(tagName) : tagName;

    const props = [];
    while (i < len) {
      while (i < len && /\s/.test(code[i])) i++;
      if (code[i] === "/" && code[i + 1] === ">") {
        i += 2;
        const propsObj = props.length ? `{ ${props.join(", ")} }` : "null";
        return `React.createElement(${tagExpr}, ${propsObj})`;
      }
      if (code[i] === ">") {
        i++;
        break;
      }
      if (code[i] === "{") {
        const spread = parseBalancedBraces().trim();
        if (spread.startsWith("...")) props.push(spread);
        continue;
      }
      let attrName = "";
      while (i < len && /[A-Za-z0-9_$-]/.test(code[i])) {
        attrName += code[i++];
      }
      if (!attrName) {
        i++;
        continue;
      }
      while (i < len && /\s/.test(code[i])) i++;
      if (code[i] === "=") {
        i++;
        while (i < len && /\s/.test(code[i])) i++;
        if (code[i] === '"' || code[i] === "'") {
          const strVal = skipString(code[i]);
          props.push(`${JSON.stringify(attrName)}: ${strVal}`);
        } else if (code[i] === "{") {
          const exprVal = parseBalancedBraces();
          props.push(`${JSON.stringify(attrName)}: (${exprVal})`);
        }
      } else {
        props.push(`${JSON.stringify(attrName)}: true`);
      }
    }

    const children = parseJsxChildren(tagName);
    const propsObj = props.length ? `{ ${props.join(", ")} }` : "null";
    return `React.createElement(${tagExpr}, ${propsObj}${children.length ? ", " + children.join(", ") : ""})`;
  }

  function parseJsxChildren(closingTag) {
    const children = [];
    let textBuf = "";

    const flushText = () => {
      const cleaned = textBuf.replace(/\s*\n\s*/g, " ");
      if (cleaned.trim().length > 0) {
        children.push(JSON.stringify(cleaned));
      }
      textBuf = "";
    };

    while (i < len) {
      if (code[i] === "<" && code[i + 1] === "/") {
        flushText();
        i += 2;
        while (i < len && code[i] !== ">") i++;
        if (code[i] === ">") i++;
        break;
      } else if (code[i] === "{") {
        flushText();
        const expr = parseBalancedBraces().trim();
        if (expr) children.push(`(${expr})`);
      } else if (isJsxStart(i)) {
        flushText();
        children.push(parseJsxElement());
      } else {
        textBuf += code[i++];
      }
    }
    return children;
  }

  let result = "";
  while (i < len) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      result += skipString(ch);
    } else if (isJsxStart(i)) {
      result += parseJsxElement();
    } else {
      result += ch;
      i++;
    }
  }
  return result;
}

function compileUserModule(rawCode, extraProps = {}) {
  const trimmed = (rawCode || "").trim();
  if (!trimmed) return { type: "EMPTY" };

  // Pure HTML/CSS/JS screen override
  if (trimmed.toLowerCase().startsWith("<!doctype html") || trimmed.startsWith("<html")) {
    return { type: "HTML", html: trimmed };
  }

  const transpiled = transpileJsxToJs(trimmed);
  const moduleObj = { exports: {} };

  const scopeKeys = [
    "React",
    "useState",
    "useEffect",
    "useRef",
    "useMemo",
    "View",
    "Text",
    "TextInput",
    "TouchableOpacity",
    "ScrollView",
    "FlatList",
    "Modal",
    "Image",
    "StyleSheet",
    "Svg",
    "Path",
    "Circle",
    "Ellipse",
    "Rect",
    "Line",
    "G",
    "WebView",
    "Swipeable",
    "QRCode",
    "AsyncStorage",
    "Haptics",
    "ImagePicker",
    "FileSystem",
    "MediaLibrary",
    "Sharing",
    "Lucide",
    "auth",
    "db",
    "uploadImageToHost",
    "props",
    "module",
    "exports",
  ];

  const scopeValues = [
    React,
    React.useState,
    React.useEffect,
    React.useRef,
    React.useMemo,
    View,
    Text,
    TextInput,
    TouchableOpacity,
    ScrollView,
    FlatList,
    Modal,
    Image,
    StyleSheet,
    Svg,
    Path,
    Circle,
    Ellipse,
    Rect,
    Line,
    G,
    WebView,
    Swipeable,
    QRCode,
    AsyncStorage,
    Haptics,
    ImagePicker,
    FileSystem,
    MediaLibrary,
    Sharing,
    LucideIcons,
    auth,
    db,
    uploadImageToHost,
    extraProps,
    moduleObj,
    moduleObj.exports,
  ];

  const runner = new Function(...scopeKeys, transpiled);
  const retVal = runner(...scopeValues);

  if (retVal && !moduleObj.exports.default) {
    moduleObj.exports.default = retVal;
  }

  return { type: "MODULE", exports: moduleObj.exports, rawReturn: retVal };
}

const LiveIdeContext = createContext({
  overrides: {},
  version: 0,
  openIdeForFile: () => {},
  getLiveExport: () => null,
});

export function useLiveComponent(filePath, exportName = "default", fallbackComponent = null) {
  const { overrides, version } = useContext(LiveIdeContext);
  return useMemo(() => {
    const code = overrides[filePath];
    if (!code) return fallbackComponent;
    try {
      const compiled = compileUserModule(code);
      if (compiled.type === "MODULE") {
        const picked = compiled.exports[exportName] || compiled.exports.default;
        if (typeof picked === "function") return picked;
      }
    } catch (e) {
      console.log(`Live compile warning (${filePath}):`, e.message);
    }
    return fallbackComponent;
  }, [overrides, version, filePath, exportName, fallbackComponent]);
}

export function LiveIdeProvider({ children }) {
  const [overrides, setOverrides] = useState({});
  const [customFiles, setCustomFiles] = useState([]);
  const [version, setVersion] = useState(0);

  // IDE Modal State (NO PASSWORD)
  const [ideOpen, setIdeOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("FOLDERS"); // "FOLDERS" | "EDITOR"
  const [selectedFile, setSelectedFile] = useState("src/screens/HomeScreen.js");
  const [editorCode, setEditorCode] = useState("");
  const [expandedFolders, setExpandedFolders] = useState({
    root: true,
    "src/config": true,
    "src/screens": true,
    "src/components": true,
  });

  // Create New File Modal
  const [newFileModal, setNewFileModal] = useState(false);
  const [newFilePath, setNewFilePath] = useState("src/components/NewWidget.js");
  const [statusBanner, setStatusBanner] = useState("");

  useEffect(() => {
    AsyncStorage.getItem(VFS_STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          setOverrides(parsed.overrides || {});
          setCustomFiles(parsed.customFiles || []);
        } catch {}
      }
    });
  }, []);

  const persistVfs = async (nextOverrides, nextCustomFiles) => {
    await AsyncStorage.setItem(
      VFS_STORAGE_KEY,
      JSON.stringify({ overrides: nextOverrides, customFiles: nextCustomFiles })
    );
  };

  const allFilePaths = useMemo(() => {
    const base = Object.keys(DEFAULT_APP_FILES);
    return [...new Set([...base, ...customFiles])];
  }, [customFiles]);

  // Group all file paths into folders
  const folderTree = useMemo(() => {
    const tree = {};
    allFilePaths.forEach((fp) => {
      const parts = fp.split("/");
      const folder = parts.length > 1 ? parts.slice(0, -1).join("/") : "root";
      if (!tree[folder]) tree[folder] = [];
      tree[folder].push(fp);
    });
    return tree;
  }, [allFilePaths]);

  const selectFileForEditing = (filePath) => {
    setSelectedFile(filePath);
    const existing = overrides[filePath] ?? DEFAULT_APP_FILES[filePath] ?? "";
    setEditorCode(existing);
    setStatusBanner("");
    setActiveTab("EDITOR");
  };

  const openIdeForFile = (filePath) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (filePath) {
      setSelectedFile(filePath);
      setEditorCode(overrides[filePath] ?? DEFAULT_APP_FILES[filePath] ?? "");
      setActiveTab("FOLDERS");
    }
    setStatusBanner("");
    setIdeOpen(true);
  };

  const handleApplyLive = async () => {
    const trimmed = editorCode.trim();
    if (!trimmed) {
      await handleResetCurrentFile();
      return;
    }
    try {
      // Dry-run compile check before applying
      compileUserModule(trimmed);
      const nextOverrides = { ...overrides, [selectedFile]: trimmed };
      setOverrides(nextOverrides);
      setVersion((v) => v + 1);
      await persistVfs(nextOverrides, customFiles);
      setIdeOpen(false);
    } catch (err) {
      setStatusBanner("Compile Error: " + err.message);
    }
  };

  const handleResetCurrentFile = async () => {
    const nextOverrides = { ...overrides };
    delete nextOverrides[selectedFile];
    setOverrides(nextOverrides);
    setEditorCode(DEFAULT_APP_FILES[selectedFile] || "");
    setVersion((v) => v + 1);
    await persistVfs(nextOverrides, customFiles);
    setStatusBanner(`Reverted ${selectedFile} to original`);
  };

  const handleResetAllFiles = async () => {
    setOverrides({});
    setEditorCode(DEFAULT_APP_FILES[selectedFile] || "");
    setVersion((v) => v + 1);
    await persistVfs({}, customFiles);
    setStatusBanner("All files reset to original");
  };

  const handleCreateNewFile = async () => {
    const clean = newFilePath.trim();
    if (!clean) return;
    const nextCustom = [...new Set([...customFiles, clean])];
    setCustomFiles(nextCustom);
    await persistVfs(overrides, nextCustom);
    setNewFileModal(false);
    selectFileForEditing(clean);
  };

  const contextValue = useMemo(
    () => ({
      overrides,
      version,
      openIdeForFile,
    }),
    [overrides, version]
  );

  return (
    <LiveIdeContext.Provider value={contextValue}>
      {children}

      {/* Fullscreen Password-Free Folder Explorer + Live Code IDE */}
      <Modal visible={ideOpen} animationType="slide" onRequestClose={() => setIdeOpen(false)}>
        <View style={styles.ideContainer}>
          {/* Top Header */}
          <View style={styles.ideHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Terminal color="#0084FF" size={20} />
              <Text style={styles.ideTitle}>EDUCHAT LIVE IDE</Text>
            </View>
            <TouchableOpacity onPress={() => setIdeOpen(false)} style={{ padding: 4 }}>
              <X color="#94A3B8" size={22} />
            </TouchableOpacity>
          </View>

          {/* Switcher: Folders Explorer vs Code Editor */}
          <View style={styles.modeTabs}>
            <TouchableOpacity
              style={[styles.modeTab, activeTab === "FOLDERS" && styles.modeTabActive]}
              onPress={() => setActiveTab("FOLDERS")}
            >
              <Layers color={activeTab === "FOLDERS" ? "#FFF" : "#94A3B8"} size={15} />
              <Text style={[styles.modeTabText, activeTab === "FOLDERS" && { color: "#FFF" }]}>
                All Folders ({allFilePaths.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeTab, activeTab === "EDITOR" && styles.modeTabActive]}
              onPress={() => setActiveTab("EDITOR")}
            >
              <FileCode color={activeTab === "EDITOR" ? "#FFF" : "#94A3B8"} size={15} />
              <Text style={[styles.modeTabText, activeTab === "EDITOR" && { color: "#FFF" }]} numberOfLines={1}>
                {selectedFile.split("/").pop()}
              </Text>
            </TouchableOpacity>
          </View>

          {statusBanner ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>{statusBanner}</Text>
            </View>
          ) : null}

          {activeTab === "FOLDERS" ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14 }}>
              <View style={styles.explorerTopRow}>
                <Text style={styles.explorerHeading}>PROJECT DIRECTORY</Text>
                <TouchableOpacity style={styles.newFileBtn} onPress={() => setNewFileModal(true)}>
                  <Plus color="#0084FF" size={15} />
                  <Text style={styles.newFileText}>New File</Text>
                </TouchableOpacity>
              </View>

              {Object.entries(folderTree).map(([folderName, files]) => {
                const isOpen = !!expandedFolders[folderName];
                return (
                  <View key={folderName} style={styles.folderBlock}>
                    <TouchableOpacity
                      style={styles.folderRow}
                      onPress={() =>
                        setExpandedFolders((prev) => ({ ...prev, [folderName]: !isOpen }))
                      }
                    >
                      {isOpen ? (
                        <ChevronDown color="#64748B" size={16} />
                      ) : (
                        <ChevronRight color="#64748B" size={16} />
                      )}
                      {isOpen ? (
                        <FolderOpen color="#0084FF" size={18} />
                      ) : (
                        <Folder color="#0084FF" size={18} />
                      )}
                      <Text style={styles.folderTitle}>{folderName}/</Text>
                      <Text style={styles.fileCount}>{files.length}</Text>
                    </TouchableOpacity>

                    {isOpen &&
                      files.map((fp) => {
                        const isModified = !!overrides[fp];
                        const isCurrent = fp === selectedFile;
                        return (
                          <TouchableOpacity
                            key={fp}
                            style={[styles.fileRow, isCurrent && styles.fileRowSelected]}
                            onPress={() => selectFileForEditing(fp)}
                          >
                            <FileCode color={isModified ? "#0084FF" : "#94A3B8"} size={16} />
                            <Text style={styles.fileName}>{fp.split("/").pop()}</Text>
                            {isModified && (
                              <View style={styles.modBadge}>
                                <Text style={styles.modBadgeText}>LIVE</Text>
                              </View>
                            )}
                          </TouchableOpacity>
                        );
                      })}
                  </View>
                );
              })}

              <TouchableOpacity style={styles.resetAllBtn} onPress={handleResetAllFiles}>
                <RotateCcw color="#EF4444" size={16} />
                <Text style={{ color: "#EF4444", fontWeight: "700", fontSize: 13 }}>
                  Reset All App Files to Original
                </Text>
              </TouchableOpacity>
            </ScrollView>
          ) : (
            <View style={{ flex: 1 }}>
              <View style={styles.filePathBar}>
                <Text style={styles.filePathLabel} numberOfLines={1}>
                  {selectedFile}
                </Text>
                <TouchableOpacity onPress={() => setEditorCode("")}>
                  <Text style={{ color: "#94A3B8", fontSize: 12, fontWeight: "700" }}>Clear</Text>
                </TouchableOpacity>
              </View>

              <TextInput
                style={styles.codeEditor}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                textAlignVertical="top"
                placeholder="// Paste JSX, JS component, or HTML code here..."
                placeholderTextColor="#475569"
                value={editorCode}
                onChangeText={setEditorCode}
              />

              <View style={styles.editorFooter}>
                <TouchableOpacity style={styles.resetBtn} onPress={handleResetCurrentFile}>
                  <RotateCcw color="#FFFFFF" size={16} />
                  <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>Reset File</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.applyBtn} onPress={handleApplyLive}>
                  <Play color="#FFFFFF" size={16} />
                  <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>Apply Live</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* Create New File Modal */}
        <Modal visible={newFileModal} transparent animationType="fade" onRequestClose={() => setNewFileModal(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.newFileCard}>
              <Text style={styles.newFileTitle}>Create New File</Text>
              <TextInput
                style={styles.newFileInput}
                value={newFilePath}
                onChangeText={setNewFilePath}
                placeholder="src/components/MyComponent.js"
                placeholderTextColor="#64748B"
                autoCapitalize="none"
              />
              <View style={{ flexDirection: "row", gap: 10, width: "100%" }}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setNewFileModal(false)}>
                  <Text style={{ color: "#94A3B8", fontWeight: "600" }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.createBtn} onPress={handleCreateNewFile}>
                  <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Create</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </Modal>
    </LiveIdeContext.Provider>
  );
}

class LiveErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMsg: "" };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMsg: error?.message || "Runtime error" };
  }
  componentDidUpdate(prevProps) {
    if (prevProps.version !== this.props.version && this.state.hasError) {
      this.setState({ hasError: false, errorMsg: "" });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorScreen}>
          <Text style={styles.errorTitle}>Live Code Error ({this.props.filePath})</Text>
          <Text style={styles.errorDetail}>{this.state.errorMsg}</Text>
          <TouchableOpacity style={styles.fixBtn} onPress={this.props.onOpenIde}>
            <Terminal color="#FFF" size={16} />
            <Text style={{ color: "#FFF", fontWeight: "700" }}>Open IDE to Fix</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function LivePageWrapper({ filePath, pageKey, children, screenProps = {} }) {
  const resolvedPath = filePath || `src/screens/${pageKey}.js`;
  const { overrides, version, openIdeForFile } = useContext(LiveIdeContext);
  const customCode = overrides[resolvedPath];

  const renderContent = () => {
    if (!customCode) return children;
    try {
      const compiled = compileUserModule(customCode, screenProps);
      if (compiled.type === "HTML") {
        return (
          <WebView
            originWhitelist={["*"]}
            source={{ html: compiled.html }}
            javaScriptEnabled
            domStorageEnabled
            style={{ flex: 1, backgroundColor: "#000000" }}
          />
        );
      }
      if (compiled.type === "MODULE") {
        const Comp = compiled.exports.default;
        if (typeof Comp === "function") {
          return <Comp {...screenProps}>{children}</Comp>;
        }
        if (React.isValidElement(Comp)) return Comp;
        if (React.isValidElement(compiled.rawReturn)) return compiled.rawReturn;
      }
      return children;
    } catch (err) {
      return (
        <View style={styles.errorScreen}>
          <Text style={styles.errorTitle}>Error in {resolvedPath}</Text>
          <Text style={styles.errorDetail}>{err.message}</Text>
          <TouchableOpacity style={styles.fixBtn} onPress={() => openIdeForFile(resolvedPath)}>
            <Terminal color="#FFF" size={16} />
            <Text style={{ color: "#FFF", fontWeight: "700" }}>Open Terminal to Fix</Text>
          </TouchableOpacity>
        </View>
      );
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <LiveErrorBoundary
        version={version}
        filePath={resolvedPath}
        onOpenIde={() => openIdeForFile(resolvedPath)}
      >
        {renderContent()}
      </LiveErrorBoundary>

      {/* Password-Free Floating Terminal Bubble */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => openIdeForFile(resolvedPath)}
        style={styles.floatingBubble}
      >
        <Terminal color="#0084FF" size={20} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  floatingBubble: {
    position: "absolute",
    bottom: 90,
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#0B111A",
    borderWidth: 1.5,
    borderColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999,
    elevation: 10,
  },
  ideContainer: { flex: 1, backgroundColor: "#000000" },
  ideHeader: {
    paddingTop: 42,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  ideTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", fontFamily: "monospace" },
  modeTabs: {
    flexDirection: "row",
    backgroundColor: "#0B111A",
    padding: 6,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  modeTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  modeTabActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  modeTabText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  banner: {
    backgroundColor: "#0B111A",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#0084FF",
  },
  bannerText: { color: "#38BDF8", fontSize: 12, fontFamily: "monospace" },
  explorerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  explorerHeading: { color: "#94A3B8", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  newFileBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  newFileText: { color: "#0084FF", fontSize: 12, fontWeight: "700" },
  folderBlock: {
    backgroundColor: "#0B111A",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1E293B",
    marginBottom: 10,
    overflow: "hidden",
  },
  folderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    backgroundColor: "#0B111A",
  },
  folderTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", flex: 1, fontFamily: "monospace" },
  fileCount: { color: "#64748B", fontSize: 12, fontWeight: "700" },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 11,
    paddingLeft: 32,
    paddingRight: 14,
    backgroundColor: "#000000",
    borderTopWidth: 1,
    borderTopColor: "#0F172A",
  },
  fileRowSelected: { backgroundColor: "#07192E" },
  fileName: { color: "#E2E8F0", fontSize: 13, fontFamily: "monospace", flex: 1 },
  modBadge: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  modBadgeText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  resetAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  filePathBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  filePathLabel: { color: "#0084FF", fontSize: 12, fontFamily: "monospace", fontWeight: "700", flex: 1 },
  codeEditor: {
    flex: 1,
    backgroundColor: "#000000",
    color: "#38BDF8",
    fontFamily: "monospace",
    fontSize: 13,
    padding: 14,
  },
  editorFooter: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    paddingBottom: 22,
    backgroundColor: "#0B111A",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  resetBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
    backgroundColor: "#DC2626",
    padding: 13,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  applyBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
    backgroundColor: "#0084FF",
    padding: 13,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.82)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  newFileCard: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  newFileTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700", marginBottom: 12 },
  newFileInput: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    color: "#FFFFFF",
    fontFamily: "monospace",
    marginBottom: 14,
  },
  cancelBtn: {
    flex: 1,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  createBtn: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: "#0084FF", alignItems: "center" },
  errorScreen: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  errorTitle: { color: "#EF4444", fontSize: 17, fontWeight: "800" },
  errorDetail: { color: "#CBD5E1", fontSize: 13, textAlign: "center", fontFamily: "monospace" },
  fixBtn: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#0084FF",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
});

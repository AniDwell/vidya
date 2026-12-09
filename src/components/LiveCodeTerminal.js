import React, { useState, useEffect, useRef } from "react";
import {
  View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, Image
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { WebView } from "react-native-webview";
import * as Haptics from "expo-haptics";
import { Terminal, X, RotateCcw, Play } from "lucide-react-native";
import { auth, db } from "../config/firebase";

const SECRET_CODE = "qwerty";

class LiveErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMsg: "" };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMsg: error?.message || "Runtime error" };
  }
  componentDidUpdate(prevProps) {
    if (prevProps.codeVersion !== this.props.codeVersion && this.state.hasError) {
      this.setState({ hasError: false, errorMsg: "" });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorScreen}>
          <Text style={styles.errorTitle}>Live Code Error</Text>
          <Text style={styles.errorDetail}>{this.state.errorMsg}</Text>
          <TouchableOpacity style={styles.resetBtn} onPress={this.props.onReset}>
            <RotateCcw color="#FFF" size={16} />
            <Text style={{ color: "#FFF", fontWeight: "700" }}>Reset to Original Page</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function LivePageWrapper({ pageKey, children, screenProps = {} }) {
  const [customCode, setCustomCode] = useState(null);
  const [codeVersion, setCodeVersion] = useState(0);

  // 5-Tap Detector
  const tapCount = useRef(0);
  const lastTapTime = useRef(0);

  // Modals
  const [passModal, setPassModal] = useState(false);
  const [passInput, setPassInput] = useState("");
  const [passError, setPassError] = useState("");
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [editorText, setEditorText] = useState("");

  const storageKey = `@educhat_live_override_${pageKey}`;

  useEffect(() => {
    AsyncStorage.getItem(storageKey).then((saved) => {
      if (saved) {
        setCustomCode(saved);
        setEditorText(saved);
      }
    });
  }, [pageKey]);

  const handleSecretTap = () => {
    const now = Date.now();
    if (now - lastTapTime.current < 800) {
      tapCount.current += 1;
    } else {
      tapCount.current = 1;
    }
    lastTapTime.current = now;

    if (tapCount.current >= 5) {
      tapCount.current = 0;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setPassInput("");
      setPassError("");
      setPassModal(true);
    }
  };

  const verifyPasscode = () => {
    if (passInput.trim().toLowerCase() === SECRET_CODE) {
      setPassModal(false);
      setEditorText(customCode || "");
      setTerminalOpen(true);
    } else {
      setPassError("Wrong code.");
    }
  };

  const applyLiveCode = async () => {
    const trimmed = editorText.trim();
    if (!trimmed) {
      await resetToOriginal();
      return;
    }
    await AsyncStorage.setItem(storageKey, trimmed);
    setCustomCode(trimmed);
    setCodeVersion((v) => v + 1);
    setTerminalOpen(false);
  };

  const resetToOriginal = async () => {
    await AsyncStorage.removeItem(storageKey);
    setCustomCode(null);
    setEditorText("");
    setCodeVersion((v) => v + 1);
    setTerminalOpen(false);
  };

  const renderCustomContent = () => {
    if (!customCode) return children;

    // Mode 1: HTML/CSS/JS override (renders live inside fullscreen WebView)
    if (customCode.startsWith("<") || customCode.toLowerCase().includes("<!doctype html")) {
      return (
        <WebView
          originWhitelist={["*"]}
          source={{ html: customCode }}
          javaScriptEnabled
          domStorageEnabled
          style={{ flex: 1, backgroundColor: "#000000" }}
        />
      );
    }

    // Mode 2: React Native JS function body override
    // Example: return React.createElement(View, {style:{flex:1,backgroundColor:'#000',justifyContent:'center',alignItems:'center'}}, React.createElement(Text, {style:{color:'#0084FF',fontSize:20}}, 'Live Updated!'));
    try {
      const fn = new Function(
        "React", "View", "Text", "TextInput", "TouchableOpacity", "ScrollView", "Image", "StyleSheet", "auth", "db", "props",
        customCode
      );
      const element = fn(
        React, View, Text, TextInput, TouchableOpacity, ScrollView, Image, StyleSheet, auth, db, screenProps
      );
      return element || children;
    } catch (err) {
      return (
        <View style={styles.errorScreen}>
          <Text style={styles.errorTitle}>Syntax Error in Pasted Code</Text>
          <Text style={styles.errorDetail}>{err.message}</Text>
          <TouchableOpacity style={styles.resetBtn} onPress={resetToOriginal}>
            <RotateCcw color="#FFF" size={16} />
            <Text style={{ color: "#FFF", fontWeight: "700" }}>Reset to Original</Text>
          </TouchableOpacity>
        </View>
      );
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <LiveErrorBoundary codeVersion={codeVersion} onReset={resetToOriginal}>
        {renderCustomContent()}
      </LiveErrorBoundary>

      {/* Invisible 5-Tap Trigger Zone (Top-Center of every page) */}
      <TouchableOpacity
        activeOpacity={1}
        onPress={handleSecretTap}
        style={styles.secretZone}
      />

      {/* Passcode Modal */}
      <Modal visible={passModal} transparent animationType="fade" onRequestClose={() => setPassModal(false)}>
        <View style={styles.overlay}>
          <View style={styles.passCard}>
            <Terminal color="#0084FF" size={24} />
            <Text style={styles.passTitle}>Dev Terminal ({pageKey})</Text>
            <TextInput
              style={styles.passInput}
              placeholder="Enter access code..."
              placeholderTextColor="#64748B"
              value={passInput}
              onChangeText={setPassInput}
              autoCapitalize="none"
              secureTextEntry
            />
            {passError ? <Text style={{ color: "#EF4444", fontSize: 12, marginBottom: 8 }}>{passError}</Text> : null}
            <View style={{ flexDirection: "row", gap: 10, width: "100%" }}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setPassModal(false)}>
                <Text style={{ color: "#94A3B8", fontWeight: "600" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.unlockBtn} onPress={verifyPasscode}>
                <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Unlock</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Live Code Terminal Modal */}
      <Modal visible={terminalOpen} animationType="slide" onRequestClose={() => setTerminalOpen(false)}>
        <View style={styles.termContainer}>
          <View style={styles.termHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Terminal color="#0084FF" size={20} />
              <Text style={styles.termTitle}>LIVE TERMINAL • {pageKey}</Text>
            </View>
            <TouchableOpacity onPress={() => setTerminalOpen(false)}>
              <X color="#94A3B8" size={22} />
            </TouchableOpacity>
          </View>

          <Text style={styles.termHint}>
            Paste full HTML/CSS/JS OR React Native JS (`return React.createElement(...)`) to replace this page live:
          </Text>

          <TextInput
            style={styles.codeEditor}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            textAlignVertical="top"
            placeholder="// Paste your replacement page code here..."
            placeholderTextColor="#475569"
            value={editorText}
            onChangeText={setEditorText}
          />

          <View style={styles.termFooter}>
            <TouchableOpacity style={styles.resetBtn} onPress={resetToOriginal}>
              <RotateCcw color="#FFFFFF" size={16} />
              <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Reset Original</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.applyBtn} onPress={applyLiveCode}>
              <Play color="#FFFFFF" size={16} />
              <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Apply Live</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  secretZone: {
    position: "absolute",
    top: 32,
    alignSelf: "center",
    width: 120,
    height: 44,
    zIndex: 999,
  },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.82)", justifyContent: "center", alignItems: "center", padding: 24 },
  passCard: {
    width: "100%",
    backgroundColor: "#0B111A",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  passTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700", marginVertical: 10 },
  passInput: {
    width: "100%",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    color: "#FFFFFF",
    marginBottom: 12,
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
  unlockBtn: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: "#0084FF", alignItems: "center" },
  termContainer: { flex: 1, backgroundColor: "#000000" },
  termHeader: {
    paddingTop: 46,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  termTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", fontFamily: "monospace" },
  termHint: { color: "#94A3B8", fontSize: 12, padding: 12, backgroundColor: "#0B111A" },
  codeEditor: {
    flex: 1,
    backgroundColor: "#000000",
    color: "#38BDF8",
    fontFamily: "monospace",
    fontSize: 13,
    padding: 14,
  },
  termFooter: {
    flexDirection: "row",
    gap: 10,
    padding: 14,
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
  errorScreen: { flex: 1, backgroundColor: "#000000", justifyContent: "center", alignItems: "center", padding: 24, gap: 12 },
  errorTitle: { color: "#EF4444", fontSize: 18, fontWeight: "800" },
  errorDetail: { color: "#CBD5E1", fontSize: 13, textAlign: "center", fontFamily: "monospace" },
});

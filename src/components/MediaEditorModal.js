import React, { useState, useRef } from "react";
import {
  View, Text, Modal, TouchableOpacity, TextInput, ActivityIndicator, StyleSheet
} from "react-native";
import { WebView } from "react-native-webview";
import { X, FlipHorizontal, RotateCcw, Crop, Type, PenTool, Send, Eye } from "lucide-react-native";

const buildEditorHtml = (base64Img) => `
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { width:100%; height:100%; background:#000; display:flex; align-items:center; justify-content:center; overflow:hidden; touch-action:none; }
  canvas { max-width:100vw; max-height:70vh; background:#000; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
  const c = document.getElementById('c');
  const ctx = c.getContext('2d');
  const img = new Image();
  img.src = "data:image/jpeg;base64,${base64Img}";

  let flipH = false;
  let cropMode = 0; // 0=full, 1=square, 2=4:5
  let drawMode = false;
  let drawColor = '#0084FF';
  let strokes = [];
  let currentStroke = null;
  let texts = [];

  img.onload = () => render();

  function render() {
    if (!img.naturalWidth) return;
    let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
    if (cropMode === 1) {
      const m = Math.min(sw, sh);
      sx = (sw - m) / 2; sy = (sh - m) / 2; sw = m; sh = m;
    } else if (cropMode === 2) {
      const targetW = Math.min(sw, sh * 0.8);
      const targetH = targetW / 0.8;
      sx = (sw - targetW) / 2; sy = (sh - targetH) / 2; sw = targetW; sh = targetH;
    }
    const maxDim = 900;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    c.width = Math.round(sw * scale);
    c.height = Math.round(sh * scale);

    ctx.save();
    if (flipH) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    ctx.restore();

    // Draw doodles
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach((s) => {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      s.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x * c.width, p.y * c.height) : ctx.lineTo(p.x * c.width, p.y * c.height));
      ctx.stroke();
    });

    // Draw text overlays
    texts.forEach((t) => {
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      const w = ctx.measureText(t.text).width + 26;
      ctx.fillRect(c.width / 2 - w / 2, t.y * c.height - 32, w, 46);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(t.text, c.width / 2, t.y * c.height);
    });
  }

  function getPos(touch) {
    const rect = c.getBoundingClientRect();
    return {
      x: (touch.clientX - rect.left) / rect.width,
      y: (touch.clientY - rect.top) / rect.height,
    };
  }

  c.addEventListener('touchstart', (e) => {
    if (!drawMode) return;
    currentStroke = { color: drawColor, pts: [getPos(e.touches[0])] };
    strokes.push(currentStroke);
    render();
  });

  c.addEventListener('touchmove', (e) => {
    if (!drawMode || !currentStroke) return;
    currentStroke.pts.push(getPos(e.touches[0]));
    render();
  });

  c.addEventListener('touchend', () => { currentStroke = null; });

  window.toggleFlip = () => { flipH = !flipH; render(); };
  window.cycleCrop = () => { cropMode = (cropMode + 1) % 3; render(); };
  window.setDrawMode = (v, col) => { drawMode = v; if (col) drawColor = col; };
  window.addTextOverlay = (txt) => {
    if (!txt) return;
    texts.push({ text: txt, y: 0.25 + (texts.length % 4) * 0.16 });
    render();
  };
  window.revertAll = () => {
    flipH = false; cropMode = 0; strokes = []; texts = []; drawMode = false;
    render();
  };
  window.exportFinal = () => {
    render();
    const out = c.toDataURL('image/jpeg', 0.85);
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'EXPORT', data: out }));
  };
</script>
</body>
</html>
`;

const VIEW_MODES = [
  { key: "UNLIMITED", label: "Unlimited", limit: 0 },
  { key: "ONCE", label: "View Once", limit: 1 },
  { key: "TWICE", label: "View Twice", limit: 2 },
];

export default function MediaEditorModal({ visible, base64Image, onClose, onSend }) {
  const [drawActive, setDrawActive] = useState(false);
  const [textModal, setTextModal] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [viewModeIdx, setViewModeIdx] = useState(0);
  const [caption, setCaption] = useState("");
  const [sending, setSending] = useState(false);
  const webRef = useRef(null);

  if (!base64Image) return null;
  const currentMode = VIEW_MODES[viewModeIdx];

  const handleSend = () => {
    setSending(true);
    webRef.current?.injectJavaScript("window.exportFinal(); true;");
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {/* Top Toolbar */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose} style={styles.toolBtn}>
            <X color="#FFFFFF" size={22} />
          </TouchableOpacity>

          <View style={styles.toolsRow}>
            <TouchableOpacity
              style={styles.toolBtn}
              onPress={() => webRef.current?.injectJavaScript("window.cycleCrop(); true;")}
            >
              <Crop color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              onPress={() => webRef.current?.injectJavaScript("window.toggleFlip(); true;")}
            >
              <FlipHorizontal color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toolBtn, drawActive && styles.toolBtnActive]}
              onPress={() => {
                const next = !drawActive;
                setDrawActive(next);
                webRef.current?.injectJavaScript(`window.setDrawMode(${next}, '#0084FF'); true;`);
              }}
            >
              <PenTool color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolBtn} onPress={() => setTextModal(true)}>
              <Type color="#FFFFFF" size={20} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              onPress={() => {
                setDrawActive(false);
                webRef.current?.injectJavaScript("window.revertAll(); true;");
              }}
            >
              <RotateCcw color="#EF4444" size={20} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Canvas Workspace */}
        <View style={{ flex: 1 }}>
          <WebView
            ref={webRef}
            originWhitelist={["*"]}
            source={{ html: buildEditorHtml(base64Image) }}
            javaScriptEnabled
            onMessage={async (e) => {
              try {
                const msg = JSON.parse(e.nativeEvent.data);
                if (msg.type === "EXPORT") {
                  await onSend(msg.data, {
                    caption: caption.trim(),
                    viewLimit: currentMode.limit,
                  });
                  setSending(false);
                  setCaption("");
                }
              } catch {
                setSending(false);
              }
            }}
            style={{ flex: 1, backgroundColor: "#000000" }}
          />
        </View>

        {/* Inline Add Text Box */}
        {textModal && (
          <View style={styles.textPrompt}>
            <TextInput
              style={styles.textField}
              placeholder="Type text to place on image..."
              placeholderTextColor="#64748B"
              value={textInput}
              onChangeText={setTextInput}
            />
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => {
                const safe = JSON.stringify(textInput.trim());
                webRef.current?.injectJavaScript(`window.addTextOverlay(${safe}); true;`);
                setTextInput("");
                setTextModal(false);
              }}
            >
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Add</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Bottom Caption + View Limit + Send */}
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={styles.viewModeChip}
            onPress={() => setViewModeIdx((i) => (i + 1) % VIEW_MODES.length)}
          >
            <Eye color="#0084FF" size={16} />
            <Text style={styles.viewModeText}>{currentMode.label}</Text>
          </TouchableOpacity>

          <TextInput
            style={styles.captionInput}
            placeholder="Add caption..."
            placeholderTextColor="#64748B"
            value={caption}
            onChangeText={setCaption}
          />

          <TouchableOpacity style={styles.sendBtn} onPress={handleSend} disabled={sending}>
            {sending ? <ActivityIndicator color="#FFF" size="small" /> : <Send color="#FFF" size={18} />}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  topBar: {
    paddingTop: 46,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  toolsRow: { flexDirection: "row", gap: 8 },
  toolBtn: {
    padding: 9,
    borderRadius: 10,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  toolBtnActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  textPrompt: {
    flexDirection: "row",
    padding: 10,
    backgroundColor: "#0B111A",
    borderTopWidth: 1,
    borderColor: "#1E293B",
    gap: 8,
  },
  textField: {
    flex: 1,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 8,
    paddingHorizontal: 12,
    color: "#FFFFFF",
  },
  addBtn: { backgroundColor: "#0084FF", paddingHorizontal: 16, borderRadius: 8, justifyContent: "center" },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    paddingBottom: 24,
    backgroundColor: "#0B111A",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  viewModeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
  },
  viewModeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  captionInput: {
    flex: 1,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    color: "#FFFFFF",
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
  },
});

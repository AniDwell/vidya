import React, { useState, useRef, useEffect } from "react";
import {
  View, Text, Modal, TouchableOpacity, TextInput, ActivityIndicator, ScrollView, Image, StyleSheet
} from "react-native";
import { WebView } from "react-native-webview";
import {
  X, FlipHorizontal, RotateCcw, Crop, Type, PenTool, Send, Eye, Pipette, Smile, Palette, Trash2
} from "lucide-react-native";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../config/firebase";
import { HalfBottomSheet } from "./BottomSheetModal";

const FONT_OPTIONS = [
  { label: "Modern", css: "sans-serif" },
  { label: "Serif", css: "Georgia, serif" },
  { label: "Mono", css: "monospace" },
  { label: "Script", css: "cursive" },
  { label: "Impact", css: "Impact, sans-serif" },
];

const QUICK_STICKERS = ["🔥", "❤️", "💯", "📚", "✨", "🎯", "🧠", "⚡", "✅", "🚀", "💡", "👑"];

const buildEditorHtml = (base64Img) => `
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  * { margin:0; padding:0; box-sizing:border-box; user-select:none; -webkit-user-select:none; }
  html, body { width:100%; height:100%; background:#000; display:flex; align-items:center; justify-content:center; overflow:hidden; touch-action:none; }
  #wrap { width:100%; height:100%; display:flex; align-items:center; justify-content:center; overflow:hidden; }
  canvas { max-width:100vw; max-height:66vh; background:#000; transform-origin: center center; }
</style>
</head>
<body>
<div id="wrap"><canvas id="c"></canvas></div>
<script>
  const c = document.getElementById('c');
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = new Image();
  img.src = "data:image/jpeg;base64,${base64Img}";

  let flipH = false;
  let cropMode = 0; // 0=full, 1=square, 2=4:5
  let mode = 'MOVE'; // 'MOVE' | 'DRAW' | 'DROPPER'
  let brushColor = '#0084FF';
  let brushSize = 6;
  let strokes = [];
  let currentStroke = null;

  // Items: { id, kind:'text'|'sticker', text, color, bgColor, font, x, y, angle, scale, imgObj }
  let items = [];
  let selectedId = null;
  let draggingItem = false;
  let dragOffset = { x: 0, y: 0 };
  let tapStartTime = 0;
  let tapMoved = false;

  // Pinch zoom & pan on canvas
  let viewZoom = 1, viewPanX = 0, viewPanY = 0;
  let pinchStartDist = 0, pinchStartZoom = 1;

  img.onload = () => render();

  function applyViewTransform() {
    c.style.transform = 'translate(' + viewPanX + 'px,' + viewPanY + 'px) scale(' + viewZoom + ')';
  }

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
    const maxDim = 960;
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
      ctx.lineWidth = s.size;
      ctx.beginPath();
      s.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x * c.width, p.y * c.height) : ctx.lineTo(p.x * c.width, p.y * c.height));
      ctx.stroke();
    });

    // Draw texts & stickers
    items.forEach((it) => {
      ctx.save();
      const px = it.x * c.width;
      const py = it.y * c.height;
      ctx.translate(px, py);
      ctx.rotate((it.angle || 0) * Math.PI / 180);
      const sc = it.scale || 1;
      ctx.scale(sc, sc);

      if (it.kind === 'text') {
        const fontSize = 34;
        ctx.font = 'bold ' + fontSize + 'px ' + (it.font || 'sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = (it.text || '').split('\\n');
        let maxW = 0;
        lines.forEach((l) => { maxW = Math.max(maxW, ctx.measureText(l).width); });
        const lineH = fontSize * 1.25;
        const boxW = maxW + 28;
        const boxH = lines.length * lineH + 16;

        if (it.bgColor && it.bgColor !== 'transparent') {
          ctx.fillStyle = it.bgColor;
          ctx.beginPath();
          ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10);
          ctx.fill();
        }
        ctx.fillStyle = it.color || '#FFFFFF';
        lines.forEach((line, idx) => {
          const ly = (idx - (lines.length - 1) / 2) * lineH;
          ctx.fillText(line, 0, ly);
        });
        it._hitW = boxW * sc;
        it._hitH = boxH * sc;
      } else if (it.kind === 'sticker') {
        if (it.emoji) {
          ctx.font = '76px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(it.emoji, 0, 0);
          it._hitW = 84 * sc;
          it._hitH = 84 * sc;
        } else if (it.imgObj && it.imgObj.complete) {
          const sz = 130;
          ctx.drawImage(it.imgObj, -sz / 2, -sz / 2, sz, sz);
          it._hitW = sz * sc;
          it._hitH = sz * sc;
        }
      }

      if (it.id === selectedId && !window._exporting) {
        ctx.strokeStyle = '#0084FF';
        ctx.lineWidth = 2.5;
        const hw = (it._hitW || 100) / sc + 12;
        const hh = (it._hitH || 50) / sc + 12;
        ctx.strokeRect(-hw / 2, -hh / 2, hw, hh);
      }
      ctx.restore();
    });
  }

  function getCanvasPos(touch) {
    const rect = c.getBoundingClientRect();
    return {
      nx: (touch.clientX - rect.left) / rect.width,
      ny: (touch.clientY - rect.top) / rect.height,
      cx: ((touch.clientX - rect.left) / rect.width) * c.width,
      cy: ((touch.clientY - rect.top) / rect.height) * c.height,
    };
  }

  function hitTestItem(cx, cy) {
    for (let idx = items.length - 1; idx >= 0; idx--) {
      const it = items[idx];
      const ix = it.x * c.width;
      const iy = it.y * c.height;
      const hw = (it._hitW || 110) * 0.65;
      const hh = (it._hitH || 60) * 0.65;
      if (Math.abs(cx - ix) <= hw && Math.abs(cy - iy) <= hh) {
        return it;
      }
    }
    return null;
  }

  function notifySelection() {
    const it = items.find((x) => x.id === selectedId);
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'SELECTED_ITEM',
      item: it ? {
        id: it.id,
        kind: it.kind,
        text: it.text || '',
        color: it.color || '#FFFFFF',
        bgColor: it.bgColor || 'transparent',
        font: it.font || 'sans-serif',
        angle: it.angle || 0,
        scale: it.scale || 1,
      } : null
    }));
  }

  document.getElementById('wrap').addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      draggingItem = false;
      currentStroke = null;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartZoom = viewZoom;
      return;
    }

    const pos = getCanvasPos(e.touches[0]);
    tapStartTime = Date.now();
    tapMoved = false;

    if (mode === 'DROPPER') {
      const px = Math.max(0, Math.min(c.width - 1, Math.round(pos.cx)));
      const py = Math.max(0, Math.min(c.height - 1, Math.round(pos.cy)));
      const d = ctx.getImageData(px, py, 1, 1).data;
      const hex = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'PICKED_COLOR', hex }));
      mode = 'MOVE';
      return;
    }

    if (mode === 'DRAW') {
      currentStroke = { color: brushColor, size: brushSize, pts: [{ x: pos.nx, y: pos.ny }] };
      strokes.push(currentStroke);
      render();
      return;
    }

    const hit = hitTestItem(pos.cx, pos.cy);
    if (hit) {
      selectedId = hit.id;
      draggingItem = true;
      dragOffset = { x: pos.nx - hit.x, y: pos.ny - hit.y };
      notifySelection();
      render();
    } else {
      selectedId = null;
      notifySelection();
      render();
    }
  });

  document.getElementById('wrap').addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      viewZoom = Math.max(1, Math.min(4, pinchStartZoom * (dist / (pinchStartDist || 1))));
      if (viewZoom === 1) { viewPanX = 0; viewPanY = 0; }
      applyViewTransform();
      return;
    }

    const pos = getCanvasPos(e.touches[0]);
    tapMoved = true;

    if (mode === 'DRAW' && currentStroke) {
      currentStroke.pts.push({ x: pos.nx, y: pos.ny });
      render();
      return;
    }

    if (draggingItem && selectedId) {
      const it = items.find((x) => x.id === selectedId);
      if (it) {
        it.x = Math.max(0.05, Math.min(0.95, pos.nx - dragOffset.x));
        it.y = Math.max(0.05, Math.min(0.95, pos.ny - dragOffset.y));
        render();
      }
    }
  });

  document.getElementById('wrap').addEventListener('touchend', () => {
    const dt = Date.now() - tapStartTime;
    if (!tapMoved && dt < 260 && selectedId) {
      const it = items.find((x) => x.id === selectedId);
      if (it && it.kind === 'text') {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'EDIT_TEXT_ITEM', item: it }));
      }
    }
    draggingItem = false;
    currentStroke = null;
  });

  window.setMode = (m, col) => {
    mode = m;
    if (col) brushColor = col;
  };
  window.setBrushColor = (col) => { brushColor = col; };
  window.toggleFlip = () => { flipH = !flipH; render(); };
  window.cycleCrop = () => { cropMode = (cropMode + 1) % 3; render(); };
  window.resetZoom = () => { viewZoom = 1; viewPanX = 0; viewPanY = 0; applyViewTransform(); };

  window.upsertText = (payload) => {
    if (payload.id) {
      const it = items.find((x) => x.id === payload.id);
      if (it) {
        it.text = payload.text;
        it.color = payload.color;
        it.bgColor = payload.bgColor;
        it.font = payload.font;
        selectedId = it.id;
      }
    } else {
      const id = 'txt_' + Date.now();
      items.push({
        id,
        kind: 'text',
        text: payload.text,
        color: payload.color || '#FFFFFF',
        bgColor: payload.bgColor || 'rgba(0,0,0,0.65)',
        font: payload.font || 'sans-serif',
        x: 0.5,
        y: 0.45,
        angle: 0,
        scale: 1,
      });
      selectedId = id;
    }
    notifySelection();
    render();
  };

  window.addSticker = (payload) => {
    const id = 'stk_' + Date.now();
    const obj = {
      id,
      kind: 'sticker',
      emoji: payload.emoji || null,
      x: 0.5,
      y: 0.5,
      angle: 0,
      scale: 1,
      imgObj: null,
    };
    if (payload.url) {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => render();
      im.src = payload.url;
      obj.imgObj = im;
    }
    items.push(obj);
    selectedId = id;
    notifySelection();
    render();
  };

  window.updateSelectedTransform = (deltaAngle, deltaScale) => {
    const it = items.find((x) => x.id === selectedId);
    if (!it) return;
    if (deltaAngle !== null) it.angle = ((it.angle || 0) + deltaAngle) % 360;
    if (deltaScale !== null) it.scale = Math.max(0.4, Math.min(3, (it.scale || 1) + deltaScale));
    notifySelection();
    render();
  };

  window.deleteSelected = () => {
    if (!selectedId) return;
    items = items.filter((x) => x.id !== selectedId);
    selectedId = null;
    notifySelection();
    render();
  };

  window.revertAll = () => {
    flipH = false; cropMode = 0; strokes = []; items = []; selectedId = null; mode = 'MOVE';
    viewZoom = 1; viewPanX = 0; viewPanY = 0; applyViewTransform();
    notifySelection();
    render();
  };

  window.exportFinal = () => {
    window._exporting = true;
    render();
    const out = c.toDataURL('image/jpeg', 0.86);
    window._exporting = false;
    render();
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'EXPORT', data: out }));
  };
</script>
</body>
</html>
`;

// Interactive HSL Color Wheel + Hex Output
function ColorWheelPicker({ activeColor, onSelectColor, onStartDropper }) {
  const [hue, setHue] = useState(210);
  const [light, setLight] = useState(50);

  const hslToHex = (h, s, l) => {
    l /= 100;
    const a = (s * Math.min(l, 1 - l)) / 100;
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * color).toString(16).padStart(2, "0");
    };
    return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
  };

  const HUES = [0, 30, 60, 120, 175, 210, 245, 280, 320];
  const LIGHTS = [20, 35, 50, 65, 85, 100];

  return (
    <View style={styles.wheelBox}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={[styles.colorPreviewDot, { backgroundColor: activeColor }]} />
          <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700", fontFamily: "monospace" }}>
            {activeColor}
          </Text>
        </View>
        {onStartDropper && (
          <TouchableOpacity style={styles.dropperChip} onPress={onStartDropper}>
            <Pipette color="#0084FF" size={14} />
            <Text style={{ color: "#0084FF", fontSize: 11, fontWeight: "700" }}>Eyedropper</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Color Wheel Hue Ring Bar */}
      <View style={styles.hueRow}>
        {HUES.map((h) => {
          const swatch = hslToHex(h, 95, 52);
          return (
            <TouchableOpacity
              key={h}
              style={[styles.hueSegment, { backgroundColor: swatch }, hue === h && styles.swatchSelected]}
              onPress={() => {
                setHue(h);
                onSelectColor(hslToHex(h, 95, light));
              }}
            />
          );
        })}
      </View>

      {/* Shade / Lightness Strip + Pure Black/White */}
      <View style={styles.hueRow}>
        <TouchableOpacity
          style={[styles.hueSegment, { backgroundColor: "#000000", borderWidth: 1, borderColor: "#334155" }]}
          onPress={() => onSelectColor("#000000")}
        />
        {LIGHTS.map((l) => {
          const swatch = hslToHex(hue, 95, l);
          return (
            <TouchableOpacity
              key={l}
              style={[styles.hueSegment, { backgroundColor: swatch }]}
              onPress={() => {
                setLight(l);
                onSelectColor(swatch);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

const VIEW_MODES = [
  { key: "UNLIMITED", label: "Unlimited", limit: 0 },
  { key: "ONCE", label: "View Once", limit: 1 },
  { key: "TWICE", label: "View Twice", limit: 2 },
];

export default function MediaEditorModal({ visible, base64Image, onClose, onSend }) {
  const [drawActive, setDrawActive] = useState(false);
  const [dropperActive, setDropperActive] = useState(false);
  const [brushColor, setBrushColor] = useState("#0084FF");
  const [wheelOpen, setWheelOpen] = useState(false);

  // Text / Notes Editor State
  const [textModal, setTextModal] = useState(false);
  const [editingTextId, setEditingTextId] = useState(null);
  const [textInput, setTextInput] = useState("");
  const [textColor, setTextColor] = useState("#FFFFFF");
  const [textBg, setTextBg] = useState("rgba(0,0,0,0.7)");
  const [textFont, setTextFont] = useState("sans-serif");
  const [textColorTarget, setTextColorTarget] = useState("TEXT"); // "TEXT" | "BG"

  // Selected Canvas Item (for rotation, scale, delete)
  const [selectedItem, setSelectedItem] = useState(null);

  // Stickers Sheet
  const [stickerOpen, setStickerOpen] = useState(false);
  const [publicPacks, setPublicPacks] = useState([]);

  const [viewModeIdx, setViewModeIdx] = useState(0);
  const [caption, setCaption] = useState("");
  const [sending, setSending] = useState(false);
  const webRef = useRef(null);

  useEffect(() => {
    return onSnapshot(collection(db, "sticker_packs"), (snap) => {
      setPublicPacks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  if (!base64Image) return null;
  const currentMode = VIEW_MODES[viewModeIdx];

  const handleSend = () => {
    setSending(true);
    webRef.current?.injectJavaScript("window.exportFinal(); true;");
  };

  const openNewTextModal = () => {
    setEditingTextId(null);
    setTextInput("");
    setTextColor("#FFFFFF");
    setTextBg("rgba(0,0,0,0.7)");
    setTextFont("sans-serif");
    setTextModal(true);
  };

  const saveTextOverlay = () => {
    if (!textInput.trim()) {
      setTextModal(false);
      return;
    }
    const payload = JSON.stringify({
      id: editingTextId,
      text: textInput.trim(),
      color: textColor,
      bgColor: textBg,
      font: textFont,
    });
    webRef.current?.injectJavaScript(`window.upsertText(${payload}); true;`);
    setTextModal(false);
    setEditingTextId(null);
    setTextInput("");
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {/* Top Toolbar */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose} style={styles.toolBtn}>
            <X color="#FFFFFF" size={20} />
          </TouchableOpacity>

          <View style={styles.toolsRow}>
            <TouchableOpacity
              style={styles.toolBtn}
              onPress={() => webRef.current?.injectJavaScript("window.cycleCrop(); true;")}
            >
              <Crop color="#FFFFFF" size={18} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              onPress={() => webRef.current?.injectJavaScript("window.toggleFlip(); true;")}
            >
              <FlipHorizontal color="#FFFFFF" size={18} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toolBtn, drawActive && styles.toolBtnActive]}
              onPress={() => {
                const next = !drawActive;
                setDrawActive(next);
                setDropperActive(false);
                webRef.current?.injectJavaScript(
                  `window.setMode('${next ? "DRAW" : "MOVE"}', '${brushColor}'); true;`
                );
              }}
            >
              <PenTool color="#FFFFFF" size={18} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toolBtn, wheelOpen && styles.toolBtnActive]}
              onPress={() => setWheelOpen((v) => !v)}
            >
              <Palette color="#FFFFFF" size={18} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolBtn} onPress={openNewTextModal}>
              <Type color="#FFFFFF" size={18} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolBtn} onPress={() => setStickerOpen(true)}>
              <Smile color="#FFFFFF" size={18} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              onPress={() => {
                setDrawActive(false);
                setDropperActive(false);
                webRef.current?.injectJavaScript("window.revertAll(); true;");
              }}
            >
              <RotateCcw color="#EF4444" size={18} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Dropper Active Banner */}
        {dropperActive && (
          <View style={styles.dropperBanner}>
            <Pipette color="#0084FF" size={15} />
            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>
              Tap anywhere on the image to pick color
            </Text>
          </View>
        )}

        {/* Color Wheel + Eyedropper Bar */}
        {wheelOpen && (
          <ColorWheelPicker
            activeColor={brushColor}
            onSelectColor={(hex) => {
              setBrushColor(hex);
              webRef.current?.injectJavaScript(`window.setBrushColor('${hex}'); true;`);
            }}
            onStartDropper={() => {
              setDropperActive(true);
              setDrawActive(false);
              webRef.current?.injectJavaScript("window.setMode('DROPPER'); true;");
            }}
          />
        )}

        {/* Canvas Workspace (Supports 2-Finger Pinch Zoom + Drag + Doodle + Dropper) */}
        <View style={{ flex: 1 }}>
          <WebView
            ref={webRef}
            originWhitelist={["*"]}
            source={{ html: buildEditorHtml(base64Image) }}
            javaScriptEnabled
            onMessage={async (e) => {
              try {
                const msg = JSON.parse(e.nativeEvent.data);
                if (msg.type === "PICKED_COLOR") {
                  setDropperActive(false);
                  setBrushColor(msg.hex);
                  if (textModal) {
                    if (textColorTarget === "TEXT") setTextColor(msg.hex);
                    else setTextBg(msg.hex);
                  }
                } else if (msg.type === "SELECTED_ITEM") {
                  setSelectedItem(msg.item);
                } else if (msg.type === "EDIT_TEXT_ITEM") {
                  setEditingTextId(msg.item.id);
                  setTextInput(msg.item.text);
                  setTextColor(msg.item.color || "#FFFFFF");
                  setTextBg(msg.item.bgColor || "transparent");
                  setTextFont(msg.item.font || "sans-serif");
                  setTextModal(true);
                } else if (msg.type === "EXPORT") {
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

        {/* Selected Text / Sticker Transform Bar (Rotate Freely, Resize, Edit, Delete) */}
        {selectedItem && (
          <View style={styles.transformBar}>
            <TouchableOpacity
              style={styles.trBtn}
              onPress={() => webRef.current?.injectJavaScript("window.updateSelectedTransform(-15, null); true;")}
            >
              <Text style={styles.trText}>↺ -15°</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.trBtn}
              onPress={() => webRef.current?.injectJavaScript("window.updateSelectedTransform(15, null); true;")}
            >
              <Text style={styles.trText}>↻ +15°</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.trBtn}
              onPress={() => webRef.current?.injectJavaScript("window.updateSelectedTransform(null, -0.15); true;")}
            >
              <Text style={styles.trText}>A-</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.trBtn}
              onPress={() => webRef.current?.injectJavaScript("window.updateSelectedTransform(null, 0.15); true;")}
            >
              <Text style={styles.trText}>A+</Text>
            </TouchableOpacity>
            {selectedItem.kind === "text" && (
              <TouchableOpacity
                style={styles.trBtn}
                onPress={() => {
                  setEditingTextId(selectedItem.id);
                  setTextInput(selectedItem.text);
                  setTextColor(selectedItem.color);
                  setTextBg(selectedItem.bgColor);
                  setTextFont(selectedItem.font);
                  setTextModal(true);
                }}
              >
                <Text style={[styles.trText, { color: "#0084FF" }]}>Edit</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.trBtn}
              onPress={() => webRef.current?.injectJavaScript("window.deleteSelected(); true;")}
            >
              <Trash2 color="#EF4444" size={16} />
            </TouchableOpacity>
          </View>
        )}

        {/* Bottom Caption + View Limit + Share to Chat */}
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={styles.viewModeChip}
            onPress={() => setViewModeIdx((i) => (i + 1) % VIEW_MODES.length)}
          >
            <Eye color="#0084FF" size={15} />
            <Text style={styles.viewModeText}>{currentMode.label}</Text>
          </TouchableOpacity>

          <TextInput
            style={styles.captionInput}
            placeholder="Write note / caption..."
            placeholderTextColor="#64748B"
            value={caption}
            onChangeText={setCaption}
          />

          <TouchableOpacity style={styles.sendBtn} onPress={handleSend} disabled={sending}>
            {sending ? <ActivityIndicator color="#FFF" size="small" /> : <Send color="#FFF" size={18} />}
          </TouchableOpacity>
        </View>

        {/* Rich Text / Note Composer Modal (Fonts + Text Color + Text Background + Color Wheel) */}
        <Modal visible={textModal} transparent animationType="slide" onRequestClose={() => setTextModal(false)}>
          <View style={styles.textModalOverlay}>
            <View style={styles.textCard}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 10 }}>
                <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700" }}>
                  {editingTextId ? "Edit Note / Text" : "Add Note / Text"}
                </Text>
                <TouchableOpacity onPress={() => setTextModal(false)}>
                  <X color="#94A3B8" size={20} />
                </TouchableOpacity>
              </View>

              <TextInput
                style={[
                  styles.noteInput,
                  { color: textColor, backgroundColor: textBg === "transparent" ? "#000000" : textBg },
                ]}
                placeholder="Write your note or text..."
                placeholderTextColor="#64748B"
                value={textInput}
                onChangeText={setTextInput}
                multiline
              />

              {/* Font Selector */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {FONT_OPTIONS.map((f) => (
                  <TouchableOpacity
                    key={f.css}
                    style={[styles.fontChip, textFont === f.css && styles.fontChipActive]}
                    onPress={() => setTextFont(f.css)}
                  >
                    <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>{f.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Toggle Text Color vs Background Color */}
              <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
                <TouchableOpacity
                  style={[styles.targetBtn, textColorTarget === "TEXT" && styles.targetBtnActive]}
                  onPress={() => setTextColorTarget("TEXT")}
                >
                  <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>Text Color</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.targetBtn, textColorTarget === "BG" && styles.targetBtnActive]}
                  onPress={() => setTextColorTarget("BG")}
                >
                  <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "700" }}>Background Color</Text>
                </TouchableOpacity>
                {textColorTarget === "BG" && (
                  <TouchableOpacity
                    style={styles.targetBtn}
                    onPress={() => setTextBg("transparent")}
                  >
                    <Text style={{ color: "#94A3B8", fontSize: 12, fontWeight: "700" }}>No Bg</Text>
                  </TouchableOpacity>
                )}
              </View>

              <ColorWheelPicker
                activeColor={textColorTarget === "TEXT" ? textColor : textBg}
                onSelectColor={(hex) => {
                  if (textColorTarget === "TEXT") setTextColor(hex);
                  else setTextBg(hex);
                }}
              />

              <TouchableOpacity style={styles.applyTextBtn} onPress={saveTextOverlay}>
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Stickers Drawer Inside Editor */}
        <HalfBottomSheet visible={stickerOpen} onClose={() => setStickerOpen(false)} title="Add Sticker">
          <ScrollView>
            <Text style={{ color: "#94A3B8", fontSize: 11, fontWeight: "700", marginBottom: 8 }}>
              QUICK STICKERS
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
              {QUICK_STICKERS.map((em) => (
                <TouchableOpacity
                  key={em}
                  style={styles.emojiStickerTile}
                  onPress={() => {
                    webRef.current?.injectJavaScript(`window.addSticker({ emoji: '${em}' }); true;`);
                    setStickerOpen(false);
                  }}
                >
                  <Text style={{ fontSize: 28 }}>{em}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {publicPacks.map((pack) => (
              <View key={pack.id} style={{ marginBottom: 14 }}>
                <Text style={{ color: "#94A3B8", fontSize: 11, fontWeight: "700", marginBottom: 6 }}>
                  {pack.name}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {(pack.stickers || []).map((url, idx) => (
                    <TouchableOpacity
                      key={idx}
                      onPress={() => {
                        webRef.current?.injectJavaScript(`window.addSticker({ url: ${JSON.stringify(url)} }); true;`);
                        setStickerOpen(false);
                      }}
                    >
                      <Image source={{ uri: url }} style={{ width: 64, height: 64, borderRadius: 10 }} />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        </HalfBottomSheet>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  topBar: {
    paddingTop: 42,
    paddingHorizontal: 10,
    paddingBottom: 10,
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  toolsRow: { flexDirection: "row", gap: 6 },
  toolBtn: {
    padding: 8,
    borderRadius: 9,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  toolBtnActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  dropperBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#0B111A",
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#0084FF",
  },
  wheelBox: {
    backgroundColor: "#0B111A",
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  colorPreviewDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#FFFFFF" },
  dropperChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  hueRow: { flexDirection: "row", gap: 6, marginBottom: 6 },
  hueSegment: { flex: 1, height: 24, borderRadius: 6 },
  swatchSelected: { borderWidth: 2, borderColor: "#FFFFFF" },
  transformBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    backgroundColor: "#0B111A",
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  trBtn: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  trText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    paddingBottom: 22,
    backgroundColor: "#0B111A",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  viewModeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 9,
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
  textModalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", justifyContent: "flex-end" },
  textCard: {
    backgroundColor: "#0B111A",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    borderTopWidth: 1,
    borderColor: "#1E293B",
  },
  noteInput: {
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    fontWeight: "700",
    minHeight: 68,
    marginBottom: 10,
  },
  fontChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginRight: 8,
  },
  fontChipActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  targetBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  targetBtnActive: { borderColor: "#0084FF", backgroundColor: "#07192E" },
  applyTextBtn: {
    backgroundColor: "#0084FF",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 8,
  },
  emojiStickerTile: {
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
});

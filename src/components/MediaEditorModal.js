import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  ScrollView,
  FlatList,
  Image,
  Animated,
  PanResponder,
  Dimensions,
  StyleSheet,
} from "react-native";
import { WebView } from "react-native-webview";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as MediaLibrary from "expo-media-library";
import * as FileSystem from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import {
  X,
  Download,
  Crop,
  PenTool,
  Send,
  Smile,
  Trash2,
  Zap,
  ZapOff,
  RefreshCw,
  Image as ImageIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Undo2,
  MoreVertical,
  Edit3,
} from "lucide-react-native";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../config/firebase";
import { HalfBottomSheet } from "./BottomSheetModal";
import { EMOJI_CATEGORIES } from "../constants/emojis";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// Safe helper that converts content://, file://, https://, or data: URIs into clean Base64 on Android & iOS
export async function uriToBase64Safe(uri) {
  if (!uri) return null;
  if (uri.startsWith("data:image")) {
    return uri.split(",")[1] || null;
  }
  const cacheDest = `${FileSystem.cacheDirectory}educhat_edit_${Date.now()}.jpg`;
  if (uri.startsWith("http://") || uri.startsWith("https://")) {
    const dl = await FileSystem.downloadAsync(uri, cacheDest);
    return await FileSystem.readAsStringAsync(dl.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  }
  // Copy content:// or local file:// to cacheDirectory first to avoid Android Scoped Storage EACCES errors
  await FileSystem.copyAsync({ from: uri, to: cacheDest });
  return await FileSystem.readAsStringAsync(cacheDest, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

const FONT_OPTIONS = [
  { label: "Aa", css: "sans-serif", weight: "700", style: "normal" },
  { label: "Aa", css: "Georgia, serif", weight: "700", style: "normal" },
  { label: "Aa", css: "Georgia, serif", weight: "400", style: "italic" },
  { label: "Aa", css: "monospace", weight: "700", style: "normal" },
  { label: "Aa", css: "cursive", weight: "700", style: "normal" },
  { label: "Aa", css: "Impact, sans-serif", weight: "900", style: "normal" },
];

const BRUSH_SIZES = [3, 7, 13, 22];

const RAINBOW_STOPS = [
  "#FFFFFF",
  "#94A3B8",
  "#000000",
  "#EF4444",
  "#F97316",
  "#EAB308",
  "#22C55E",
  "#06B6D4",
  "#0084FF",
  "#8B5CF6",
  "#EC4899",
];

function VerticalRainbowSlider({ activeColor, onSelectColor }) {
  const barHeight = 230;
  const pickByY = (y) => {
    const ratio = Math.max(0, Math.min(0.999, y / barHeight));
    const idx = Math.floor(ratio * RAINBOW_STOPS.length);
    onSelectColor(RAINBOW_STOPS[idx]);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => pickByY(e.nativeEvent.locationY),
      onPanResponderMove: (e) => pickByY(e.nativeEvent.locationY),
    })
  ).current;

  return (
    <View style={styles.rainbowRailWrap} {...panResponder.panHandlers}>
      <View style={[styles.rainbowActiveDot, { backgroundColor: activeColor }]} />
      <View style={styles.rainbowBar}>
        {RAINBOW_STOPS.map((hex) => (
          <TouchableOpacity
            key={hex}
            activeOpacity={0.9}
            onPress={() => onSelectColor(hex)}
            style={{ flex: 1, width: "100%", backgroundColor: hex }}
          />
        ))}
      </View>
    </View>
  );
}

const buildEditorHtml = (base64Img) => `
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  * { margin:0; padding:0; box-sizing:border-box; user-select:none; -webkit-user-select:none; }
  html, body { width:100%; height:100%; background:#000; display:flex; align-items:center; justify-content:center; overflow:hidden; touch-action:none; }
  #wrap { width:100%; height:100%; display:flex; align-items:center; justify-content:center; overflow:hidden; }
  canvas { max-width:100vw; max-height:68vh; background:#000; transform-origin: center center; }
</style>
</head>
<body>
<div id="wrap"><canvas id="c"></canvas></div>
<script>
  const c = document.getElementById('c');
  const ctx = c.getContext('2d');
  const img = new Image();
  img.src = "data:image/jpeg;base64,${base64Img}";

  let rotateDeg = 0;
  let cropMode = 0;
  let mode = 'MOVE';
  let brushColor = '#0084FF';
  let brushSize = 7;
  let strokes = [];
  let currentStroke = null;

  let items = [];
  let selectedId = null;
  let draggingItem = false;
  let dragOffset = { x: 0, y: 0 };
  let tapStartTime = 0;
  let tapMoved = false;

  let viewZoom = 1, viewPanX = 0, viewPanY = 0;
  let twoFingerStartDist = 0;
  let twoFingerStartAngle = 0;
  let itemStartScale = 1;
  let itemStartAngle = 0;
  let pinchStartViewZoom = 1;

  img.onload = () => render();

  function applyViewTransform() {
    c.style.transform = 'translate(' + viewPanX + 'px,' + viewPanY + 'px) scale(' + viewZoom + ')';
  }

  function render() {
    if (!img.naturalWidth) return;
    const swapped = (rotateDeg % 180) !== 0;
    let baseW = swapped ? img.naturalHeight : img.naturalWidth;
    let baseH = swapped ? img.naturalWidth : img.naturalHeight;

    let sw = baseW, sh = baseH;
    if (cropMode === 1) {
      const m = Math.min(baseW, baseH);
      sw = m; sh = m;
    } else if (cropMode === 2) {
      sw = Math.min(baseW, baseH * 0.8);
      sh = sw / 0.8;
    }

    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    c.width = Math.round(sw * scale);
    c.height = Math.round(sh * scale);

    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(rotateDeg * Math.PI / 180);
    const drawScale = Math.max(c.width / baseW, c.height / baseH);
    const dw = img.naturalWidth * drawScale;
    const dh = img.naturalHeight * drawScale;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach((s) => {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.beginPath();
      s.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x * c.width, p.y * c.height) : ctx.lineTo(p.x * c.width, p.y * c.height));
      ctx.stroke();
    });

    items.forEach((it) => {
      ctx.save();
      const px = it.x * c.width;
      const py = it.y * c.height;
      ctx.translate(px, py);
      ctx.rotate((it.angle || 0) * Math.PI / 180);
      const sc = it.scale || 1;
      ctx.scale(sc, sc);

      if (it.kind === 'text') {
        const fontSize = 36;
        ctx.font = (it.fontStyle || 'normal') + ' ' + (it.fontWeight || '700') + ' ' + fontSize + 'px ' + (it.font || 'sans-serif');
        ctx.textAlign = it.align || 'center';
        ctx.textBaseline = 'middle';
        const lines = (it.text || '').split('\\n');
        let maxW = 0;
        lines.forEach((l) => { maxW = Math.max(maxW, ctx.measureText(l).width); });
        const lineH = fontSize * 1.28;
        const boxW = maxW + 30;
        const boxH = lines.length * lineH + 16;

        if (it.bgStyle === 1) {
          ctx.fillStyle = it.color === '#000000' ? '#FFFFFF' : '#000000';
          ctx.beginPath();
          ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10);
          ctx.fill();
        } else if (it.bgStyle === 2) {
          ctx.fillStyle = it.color || '#0084FF';
          ctx.beginPath();
          ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10);
          ctx.fill();
        }

        ctx.fillStyle = it.bgStyle === 2 ? (it.color === '#FFFFFF' ? '#000000' : '#FFFFFF') : (it.color || '#FFFFFF');
        const alignX = it.align === 'left' ? -maxW / 2 : it.align === 'right' ? maxW / 2 : 0;
        lines.forEach((line, idx) => {
          const ly = (idx - (lines.length - 1) / 2) * lineH;
          ctx.fillText(line, alignX, ly);
        });
        it._hitW = boxW * sc;
        it._hitH = boxH * sc;
      } else if (it.kind === 'sticker') {
        if (it.emoji) {
          ctx.font = '82px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(it.emoji, 0, 0);
          it._hitW = 90 * sc;
          it._hitH = 90 * sc;
        } else if (it.imgObj && it.imgObj.complete) {
          const sz = 135;
          ctx.drawImage(it.imgObj, -sz / 2, -sz / 2, sz, sz);
          it._hitW = sz * sc;
          it._hitH = sz * sc;
        }
      }

      if (it.id === selectedId && !window._exporting) {
        ctx.strokeStyle = '#0084FF';
        ctx.lineWidth = 2;
        const hw = (it._hitW || 100) / sc + 14;
        const hh = (it._hitH || 50) / sc + 14;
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
      const hw = Math.max(70, (it._hitW || 120) * 0.75);
      const hh = Math.max(50, (it._hitH || 70) * 0.75);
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
      item: it ? { id: it.id, kind: it.kind, text: it.text || '' } : null
    }));
  }

  document.getElementById('wrap').addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      draggingItem = false;
      currentStroke = null;
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      twoFingerStartDist = Math.hypot(dx, dy) || 1;
      twoFingerStartAngle = Math.atan2(dy, dx) * 180 / Math.PI;

      const activeItem = items.find((x) => x.id === selectedId);
      if (activeItem) {
        itemStartScale = activeItem.scale || 1;
        itemStartAngle = activeItem.angle || 0;
      } else {
        pinchStartViewZoom = viewZoom;
      }
      return;
    }

    const pos = getCanvasPos(e.touches[0]);
    tapStartTime = Date.now();
    tapMoved = false;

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
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const dist = Math.hypot(dx, dy) || 1;
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;

      const activeItem = items.find((x) => x.id === selectedId);
      if (activeItem) {
        activeItem.scale = Math.max(0.35, Math.min(4.0, itemStartScale * (dist / twoFingerStartDist)));
        activeItem.angle = (itemStartAngle + (angle - twoFingerStartAngle)) % 360;
        render();
      } else {
        viewZoom = Math.max(1, Math.min(4, pinchStartViewZoom * (dist / twoFingerStartDist)));
        if (viewZoom <= 1.02) { viewZoom = 1; viewPanX = 0; viewPanY = 0; }
        applyViewTransform();
      }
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

  window.setDrawMode = (active, col, sz) => {
    mode = active ? 'DRAW' : 'MOVE';
    if (col) brushColor = col;
    if (sz) brushSize = sz;
  };
  window.setBrushColor = (col) => { brushColor = col; };
  window.setBrushSize = (sz) => { brushSize = sz; };
  window.undoStroke = () => { strokes.pop(); render(); };
  window.rotateCropStep = () => {
    rotateDeg = (rotateDeg + 90) % 360;
    if (rotateDeg === 0) cropMode = (cropMode + 1) % 3;
    render();
  };

  window.upsertText = (payload) => {
    if (payload.id) {
      const it = items.find((x) => x.id === payload.id);
      if (it) {
        it.text = payload.text;
        it.color = payload.color;
        it.bgStyle = payload.bgStyle;
        it.font = payload.font;
        it.fontWeight = payload.fontWeight;
        it.fontStyle = payload.fontStyle;
        it.align = payload.align;
        selectedId = it.id;
      }
    } else {
      const id = 'txt_' + Date.now();
      items.push({
        id,
        kind: 'text',
        text: payload.text,
        color: payload.color || '#FFFFFF',
        bgStyle: payload.bgStyle || 0,
        font: payload.font || 'sans-serif',
        fontWeight: payload.fontWeight || '700',
        fontStyle: payload.fontStyle || 'normal',
        align: payload.align || 'center',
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

  window.deleteSelected = () => {
    if (!selectedId) return;
    items = items.filter((x) => x.id !== selectedId);
    selectedId = null;
    notifySelection();
    render();
  };

  window.exportFinal = () => {
    window._exporting = true;
    render();
    const out = c.toDataURL('image/jpeg', 0.88);
    window._exporting = false;
    render();
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'EXPORT', data: out }));
  };
</script>
</body>
</html>
`;

const VIEW_MODES = [
  { key: "UNLIMITED", label: "Unlimited", limit: 0 },
  { key: "ONCE", label: "1", limit: 1 },
  { key: "TWICE", label: "2", limit: 2 },
];

// 1. WhatsApp Camera Screen
export function WhatsAppCameraModal({
  visible,
  onClose,
  onCaptured,
  onOpenGallery,
}) {
  const [facing, setFacing] = useState("back");
  const [flash, setFlash] = useState("off");
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef(null);

  useEffect(() => {
    if (visible && !permission?.granted) {
      requestPermission();
    }
  }, [visible]);

  const takePicture = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.82,
      });
      if (photo?.base64) {
        onCaptured(photo.base64, photo.uri);
      } else if (photo?.uri) {
        const b64 = await uriToBase64Safe(photo.uri);
        if (b64) onCaptured(b64, photo.uri);
      }
    } catch {}
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.camContainer}>
        {permission?.granted ? (
          <CameraView
            ref={cameraRef}
            style={{ flex: 1 }}
            facing={facing}
            flash={flash}
          />
        ) : (
          <View style={styles.camFallback}>
            <Text style={{ color: "#FFFFFF", marginBottom: 12 }}>
              Camera permission required
            </Text>
            <TouchableOpacity
              style={styles.primaryPill}
              onPress={requestPermission}
            >
              <Text style={{ color: "#FFF", fontWeight: "700" }}>
                Grant Camera
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.camTopBar}>
          <TouchableOpacity onPress={onClose} style={styles.camCircleIcon}>
            <X color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFlash((f) => (f === "off" ? "on" : "off"))}
            style={styles.camCircleIcon}
          >
            {flash === "on" ? (
              <Zap color="#0084FF" size={20} />
            ) : (
              <ZapOff color="#FFFFFF" size={20} />
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.camBottomBar}>
          <TouchableOpacity onPress={onOpenGallery} style={styles.camSideBtn}>
            <ImageIcon color="#FFFFFF" size={22} />
          </TouchableOpacity>

          <TouchableOpacity onPress={takePicture} style={styles.shutterOuter}>
            <View style={styles.shutterInner} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))}
            style={styles.camSideBtn}
          >
            <RefreshCw color="#FFFFFF" size={22} />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// 2. WhatsApp Multi-Select Gallery Screen
export function WhatsAppGalleryModal({
  visible,
  onClose,
  onSendAssets,
  onEditSingleAsset,
}) {
  const [assets, setAssets] = useState([]);
  const [selected, setSelected] = useState([]);
  const [caption, setCaption] = useState("");
  const [viewModeIdx, setViewModeIdx] = useState(0);
  const [hdEnabled, setHdEnabled] = useState(false);

  useEffect(() => {
    if (!visible) {
      setSelected([]);
      setCaption("");
      setViewModeIdx(0);
      return;
    }
    (async () => {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === "granted") {
        const res = await MediaLibrary.getAssetsAsync({
          first: 80,
          mediaType: ["photo"],
          sortBy: [[MediaLibrary.SortBy.creationTime, false]],
        });
        setAssets(res.assets || []);
      } else {
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsMultipleSelection: true,
          quality: 0.85,
        });
        if (!res.canceled && res.assets?.length) {
          if (res.assets.length === 1) {
            onEditSingleAsset(res.assets[0]);
          } else {
            onSendAssets(res.assets, { caption: "", viewLimit: 0 });
          }
        }
        onClose();
      }
    })();
  }, [visible]);

  const toggleAsset = (asset) => {
    setSelected((prev) => {
      const exists = prev.find((x) => x.id === asset.id);
      if (exists) return prev.filter((x) => x.id !== asset.id);
      return [...prev, asset];
    });
  };

  const currentMode = VIEW_MODES[viewModeIdx];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.galContainer}>
        <View style={styles.galTopBar}>
          <TouchableOpacity onPress={onClose} style={{ padding: 6 }}>
            <X color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <Text style={styles.galTitle}>Recents</Text>
          <TouchableOpacity
            onPress={() => setHdEnabled((v) => !v)}
            style={[styles.hdBadge, hdEnabled && { borderColor: "#0084FF" }]}
          >
            <Text
              style={{
                color: hdEnabled ? "#0084FF" : "#94A3B8",
                fontSize: 11,
                fontWeight: "800",
              }}
            >
              HD
            </Text>
          </TouchableOpacity>
        </View>

        <FlatList
          data={assets}
          numColumns={4}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => {
            const selIndex = selected.findIndex((x) => x.id === item.id);
            const isSel = selIndex !== -1;
            return (
              <TouchableOpacity
                style={styles.galCell}
                activeOpacity={0.85}
                onPress={() => toggleAsset(item)}
              >
                <Image source={{ uri: item.uri }} style={styles.galThumb} />
                <View
                  style={[
                    styles.galCheckBadge,
                    isSel && styles.galCheckBadgeActive,
                  ]}
                >
                  {isSel && (
                    <Text style={styles.galCheckNum}>{selIndex + 1}</Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />

        {selected.length > 0 && (
          <View style={styles.galBottomBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 8 }}
              contentContainerStyle={{ gap: 6 }}
            >
              {selected.map((s) => (
                <Image
                  key={s.id}
                  source={{ uri: s.uri }}
                  style={styles.galMiniThumb}
                />
              ))}
            </ScrollView>

            <View style={styles.galInputRow}>
              <TouchableOpacity
                style={styles.galEditBtn}
                onPress={() => onEditSingleAsset(selected[0])}
              >
                <Edit3 color="#FFFFFF" size={18} />
              </TouchableOpacity>

              <View style={styles.galCaptionBox}>
                <TextInput
                  style={styles.galCaptionInput}
                  placeholder="Add a caption..."
                  placeholderTextColor="#64748B"
                  value={caption}
                  onChangeText={setCaption}
                />
                <TouchableOpacity
                  onPress={() =>
                    setViewModeIdx((i) => (i + 1) % VIEW_MODES.length)
                  }
                  style={styles.viewCircleBtn}
                >
                  <Text style={styles.viewCircleText}>
                    {currentMode.limit > 0 ? currentMode.limit : "∞"}
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.galSendBtn}
                onPress={() => {
                  const chosen = [...selected];
                  const cap = caption.trim();
                  const lim = currentMode.limit;
                  setSelected([]);
                  setCaption("");
                  onSendAssets(chosen, { caption: cap, viewLimit: lim });
                }}
              >
                <Send color="#FFFFFF" size={18} />
                <View style={styles.galSendCountBadge}>
                  <Text style={styles.galSendCountText}>{selected.length}</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

// 3. WhatsApp Image Editor Modal
export default function MediaEditorModal({
  visible,
  base64Image,
  recipientName = "EduChat",
  onClose,
  onSend,
}) {
  const [editorMode, setEditorMode] = useState("PREVIEW");
  const [hdActive, setHdActive] = useState(false);

  const [brushColor, setBrushColor] = useState("#0084FF");
  const [brushSizeIdx, setBrushSizeIdx] = useState(1);

  const [editingTextId, setEditingTextId] = useState(null);
  const [textInput, setTextInput] = useState("");
  const [textColor, setTextColor] = useState("#FFFFFF");
  const [textBgStyle, setTextBgStyle] = useState(0);
  const [textFontIdx, setTextFontIdx] = useState(0);
  const [textAlign, setTextAlign] = useState("center");

  const [stickerOpen, setStickerOpen] = useState(false);
  const [emojiCatIdx, setEmojiCatIdx] = useState(0);
  const [publicPacks, setPublicPacks] = useState([]);

  const [selectedItem, setSelectedItem] = useState(null);
  const [viewModeIdx, setViewModeIdx] = useState(0);
  const [caption, setCaption] = useState("");
  const [sending, setSending] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const webRef = useRef(null);

  useEffect(() => {
    setEditorMode("PREVIEW");
    setSelectedItem(null);
  }, [base64Image]);

  useEffect(() => {
    return onSnapshot(collection(db, "sticker_packs"), (snap) => {
      setPublicPacks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  if (!base64Image) return null;
  const currentMode = VIEW_MODES[viewModeIdx];
  const currentFont = FONT_OPTIONS[textFontIdx];

  const handleSend = () => {
    setSending(true);
    webRef.current?.injectJavaScript("window.exportFinal(); true;");
  };

  const enterDoodleMode = () => {
    setEditorMode("DOODLE");
    webRef.current?.injectJavaScript(
      `window.setDrawMode(true, '${brushColor}', ${BRUSH_SIZES[brushSizeIdx]}); true;`
    );
  };

  const exitDoodleMode = () => {
    setEditorMode("PREVIEW");
    webRef.current?.injectJavaScript("window.setDrawMode(false); true;");
  };

  const enterTextMode = (existingItem = null) => {
    setEditorMode("TEXT");
    if (existingItem) {
      setEditingTextId(existingItem.id);
      setTextInput(existingItem.text || "");
      setTextColor(existingItem.color || "#FFFFFF");
      setTextBgStyle(existingItem.bgStyle || 0);
      setTextAlign(existingItem.align || "center");
    } else {
      setEditingTextId(null);
      setTextInput("");
      setTextColor("#FFFFFF");
      setTextBgStyle(0);
      setTextAlign("center");
    }
  };

  const commitTextAndExit = () => {
    if (textInput.trim()) {
      const payload = JSON.stringify({
        id: editingTextId,
        text: textInput.trim(),
        color: textColor,
        bgStyle: textBgStyle,
        font: currentFont.css,
        fontWeight: currentFont.weight,
        fontStyle: currentFont.style,
        align: textAlign,
      });
      webRef.current?.injectJavaScript(`window.upsertText(${payload}); true;`);
    }
    setEditorMode("PREVIEW");
    setEditingTextId(null);
    setTextInput("");
  };

  const cycleAlignment = () => {
    setTextAlign((prev) =>
      prev === "center" ? "left" : prev === "left" ? "right" : "center"
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {editorMode === "PREVIEW" && (
          <View style={styles.topBar}>
            <TouchableOpacity onPress={onClose} style={styles.circleToolBtn}>
              <X color="#FFFFFF" size={20} />
            </TouchableOpacity>

            <View style={styles.toolsRow}>
              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={async () => {
                  const fileUri =
                    FileSystem.documentDirectory + `edited_${Date.now()}.jpg`;
                  await FileSystem.writeAsStringAsync(fileUri, base64Image, {
                    encoding: FileSystem.EncodingType.Base64,
                  });
                  const { status } =
                    await MediaLibrary.requestPermissionsAsync();
                  if (status === "granted") {
                    await MediaLibrary.createAssetAsync(fileUri);
                    setSavedBanner(true);
                    setTimeout(() => setSavedBanner(false), 1800);
                  }
                }}
              >
                <Download color="#FFFFFF" size={18} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.circleToolBtn,
                  hdActive && { borderColor: "#0084FF" },
                ]}
                onPress={() => setHdActive((v) => !v)}
              >
                <Text
                  style={{
                    color: hdActive ? "#0084FF" : "#FFFFFF",
                    fontSize: 11,
                    fontWeight: "800",
                  }}
                >
                  HD
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={() =>
                  webRef.current?.injectJavaScript(
                    "window.rotateCropStep(); true;"
                  )
                }
              >
                <Crop color="#FFFFFF" size={18} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={() => setStickerOpen(true)}
              >
                <Smile color="#FFFFFF" size={18} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={() => enterTextMode(null)}
              >
                <Text
                  style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }}
                >
                  Aa
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={enterDoodleMode}
              >
                <PenTool color="#FFFFFF" size={18} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {editorMode === "DOODLE" && (
          <View style={styles.topBar}>
            <TouchableOpacity style={styles.donePillBtn} onPress={exitDoodleMode}>
              <Text style={styles.donePillText}>Done</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={() =>
                  webRef.current?.injectJavaScript("window.undoStroke(); true;")
                }
              >
                <Undo2 color="#FFFFFF" size={18} />
              </TouchableOpacity>
              <View
                style={[
                  styles.circleToolBtn,
                  { backgroundColor: "#0084FF", borderColor: "#0084FF" },
                ]}
              >
                <PenTool color="#FFFFFF" size={18} />
              </View>
            </View>
          </View>
        )}

        {editorMode === "TEXT" && (
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.donePillBtn}
              onPress={commitTextAndExit}
            >
              <Text style={styles.donePillText}>Done</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={cycleAlignment}
              >
                {textAlign === "left" ? (
                  <AlignLeft color="#FFFFFF" size={18} />
                ) : textAlign === "right" ? (
                  <AlignRight color="#FFFFFF" size={18} />
                ) : (
                  <AlignCenter color="#FFFFFF" size={18} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.circleToolBtn,
                  textBgStyle > 0 && {
                    backgroundColor: "#FFFFFF",
                    borderColor: "#FFFFFF",
                  },
                ]}
                onPress={() => setTextBgStyle((s) => (s + 1) % 3)}
              >
                <Text
                  style={{
                    color: textBgStyle > 0 ? "#000000" : "#FFFFFF",
                    fontSize: 13,
                    fontWeight: "800",
                  }}
                >
                  A+
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ width: 48 }} />
          </View>
        )}

        {savedBanner && (
          <View style={styles.savedToast}>
            <Text style={{ color: "#FFF", fontSize: 12, fontWeight: "700" }}>
              Saved to gallery
            </Text>
          </View>
        )}

        {selectedItem && editorMode === "PREVIEW" && (
          <View style={styles.selectedBar}>
            <Text style={{ color: "#94A3B8", fontSize: 11 }}>
              Drag with 1 finger • Pinch & twist with 2 fingers
            </Text>
            <TouchableOpacity
              onPress={() =>
                webRef.current?.injectJavaScript("window.deleteSelected(); true;")
              }
            >
              <Trash2 color="#EF4444" size={16} />
            </TouchableOpacity>
          </View>
        )}

        <View style={{ flex: 1 }}>
          <WebView
            ref={webRef}
            originWhitelist={["*"]}
            source={{ html: buildEditorHtml(base64Image) }}
            javaScriptEnabled
            onMessage={async (e) => {
              try {
                const msg = JSON.parse(e.nativeEvent.data);
                if (msg.type === "SELECTED_ITEM") {
                  setSelectedItem(msg.item);
                } else if (msg.type === "EDIT_TEXT_ITEM") {
                  enterTextMode(msg.item);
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

          {(editorMode === "DOODLE" || editorMode === "TEXT") && (
            <VerticalRainbowSlider
              activeColor={editorMode === "DOODLE" ? brushColor : textColor}
              onSelectColor={(hex) => {
                if (editorMode === "DOODLE") {
                  setBrushColor(hex);
                  webRef.current?.injectJavaScript(
                    `window.setBrushColor('${hex}'); true;`
                  );
                } else {
                  setTextColor(hex);
                }
              }}
            />
          )}

          {editorMode === "TEXT" && (
            <View style={styles.liveTextOverlay}>
              <TextInput
                style={[
                  styles.liveOverlayInput,
                  {
                    color:
                      textBgStyle === 2
                        ? textColor === "#FFFFFF"
                          ? "#000000"
                          : "#FFFFFF"
                        : textColor,
                    backgroundColor:
                      textBgStyle === 1
                        ? textColor === "#000000"
                          ? "#FFFFFF"
                          : "#000000"
                        : textBgStyle === 2
                        ? textColor
                        : "transparent",
                    textAlign: textAlign,
                    fontStyle: currentFont.style,
                  },
                ]}
                placeholder="Add text"
                placeholderTextColor="rgba(255,255,255,0.5)"
                value={textInput}
                onChangeText={setTextInput}
                multiline
                autoFocus
              />
            </View>
          )}
        </View>

        {editorMode === "PREVIEW" && (
          <View style={styles.previewBottomWrap}>
            <View style={styles.captionPillRow}>
              <ImageIcon color="#94A3B8" size={18} />
              <TextInput
                style={styles.captionInput}
                placeholder="Add a caption..."
                placeholderTextColor="#64748B"
                value={caption}
                onChangeText={setCaption}
              />
              <TouchableOpacity
                style={styles.viewCircleBtn}
                onPress={() =>
                  setViewModeIdx((i) => (i + 1) % VIEW_MODES.length)
                }
              >
                <Text style={styles.viewCircleText}>
                  {currentMode.limit > 0 ? currentMode.limit : "∞"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sendTargetRow}>
              <View style={styles.recipientChip}>
                <Text style={styles.recipientChipText} numberOfLines={1}>
                  {recipientName}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.sendBtn}
                onPress={handleSend}
                disabled={sending}
              >
                {sending ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <Send color="#FFF" size={19} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}

        {editorMode === "DOODLE" && (
          <View style={styles.brushThicknessBar}>
            {BRUSH_SIZES.map((sz, idx) => (
              <TouchableOpacity
                key={sz}
                style={[
                  styles.brushTipBtn,
                  brushSizeIdx === idx && styles.brushTipBtnActive,
                ]}
                onPress={() => {
                  setBrushSizeIdx(idx);
                  webRef.current?.injectJavaScript(
                    `window.setBrushSize(${sz}); true;`
                  );
                }}
              >
                <View
                  style={{
                    width: 18,
                    height: Math.max(2, idx * 3 + 2),
                    borderRadius: 4,
                    backgroundColor: "#FFFFFF",
                  }}
                />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {editorMode === "TEXT" && (
          <View style={styles.fontCirclesBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingHorizontal: 14 }}
            >
              {FONT_OPTIONS.map((f, idx) => {
                const active = textFontIdx === idx;
                return (
                  <TouchableOpacity
                    key={idx}
                    style={[styles.aaCircle, active && styles.aaCircleActive]}
                    onPress={() => setTextFontIdx(idx)}
                  >
                    <Text
                      style={{
                        color: active ? "#000000" : "#FFFFFF",
                        fontSize: 15,
                        fontWeight: f.weight,
                        fontStyle: f.style,
                      }}
                    >
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        <HalfBottomSheet
          visible={stickerOpen}
          onClose={() => setStickerOpen(false)}
          title="Add Sticker / Emoji"
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ maxHeight: 38, marginBottom: 10 }}
          >
            {EMOJI_CATEGORIES.map((cat, idx) => (
              <TouchableOpacity
                key={cat.title}
                style={[
                  styles.catChip,
                  emojiCatIdx === idx && styles.catChipActive,
                ]}
                onPress={() => setEmojiCatIdx(idx)}
              >
                <Text
                  style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "700" }}
                >
                  {cat.title}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <ScrollView>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 16,
              }}
            >
              {(EMOJI_CATEGORIES[emojiCatIdx]?.emojis || []).map((em, i) => (
                <TouchableOpacity
                  key={`${em}_${i}`}
                  style={styles.emojiTile}
                  onPress={() => {
                    webRef.current?.injectJavaScript(
                      `window.addSticker({ emoji: '${em}' }); true;`
                    );
                    setStickerOpen(false);
                  }}
                >
                  <Text style={{ fontSize: 26 }}>{em}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {publicPacks.map((pack) => (
              <View key={pack.id} style={{ marginBottom: 14 }}>
                <Text
                  style={{
                    color: "#94A3B8",
                    fontSize: 11,
                    fontWeight: "700",
                    marginBottom: 6,
                  }}
                >
                  {pack.name}
                </Text>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}
                >
                  {(pack.stickers || []).map((url, idx) => (
                    <TouchableOpacity
                      key={idx}
                      onPress={() => {
                        webRef.current?.injectJavaScript(
                          `window.addSticker({ url: ${JSON.stringify(
                            url
                          )} }); true;`
                        );
                        setStickerOpen(false);
                      }}
                    >
                      <Image
                        source={{ uri: url }}
                        style={{ width: 64, height: 64, borderRadius: 10 }}
                      />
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

// 4. Fullscreen Image Viewer (ONLY Image + Edit Button + 3 Dots [Save, Delete for me, Unsend] + 2-Finger Pinch Zoom + Swipe)
export function FullscreenImageViewerModal({
  visible,
  images = [],
  initialIndex = 0,
  currentUserId,
  onClose,
  onEditImage,
  onSaveImage,
  onDeleteForMe,
  onUnsend,
}) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [hudVisible, setHudVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const panAnim = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const currentScale = useRef(1);
  const currentPan = useRef({ x: 0, y: 0 });
  const initialPinchDist = useRef(0);
  const initialPinchScale = useRef(1);
  const lastPanTouch = useRef({ x: 0, y: 0 });
  const lastTapRef = useRef(0);
  const listRef = useRef(null);

  const resetZoom = () => {
    currentScale.current = 1;
    currentPan.current = { x: 0, y: 0 };
    setIsZoomed(false);
    scaleAnim.setValue(1);
    panAnim.setValue({ x: 0, y: 0 });
  };

  useEffect(() => {
    setCurrentIndex(initialIndex);
    resetZoom();
    setHudVisible(true);
    if (visible && listRef.current && initialIndex > 0) {
      setTimeout(() => {
        listRef.current?.scrollToIndex({ index: initialIndex, animated: false });
      }, 40);
    }
  }, [visible, initialIndex]);

  const pinchResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => evt.nativeEvent.touches.length === 2,
      onMoveShouldSetPanResponder: (evt) =>
        evt.nativeEvent.touches.length === 2 || currentScale.current > 1.03,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 2) {
          const dx = touches[0].pageX - touches[1].pageX;
          const dy = touches[0].pageY - touches[1].pageY;
          initialPinchDist.current = Math.hypot(dx, dy) || 1;
          initialPinchScale.current = currentScale.current;
          setIsZoomed(true);
        } else if (touches.length === 1) {
          lastPanTouch.current = { x: touches[0].pageX, y: touches[0].pageY };
        }
      },
      onPanResponderMove: (evt) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length === 2) {
          const dx = touches[0].pageX - touches[1].pageX;
          const dy = touches[0].pageY - touches[1].pageY;
          const dist = Math.hypot(dx, dy) || 1;
          const next = Math.max(
            1,
            Math.min(4.5, initialPinchScale.current * (dist / initialPinchDist.current))
          );
          currentScale.current = next;
          setIsZoomed(next > 1.03);
          scaleAnim.setValue(next);
        } else if (touches.length === 1 && currentScale.current > 1.03) {
          const dx = touches[0].pageX - lastPanTouch.current.x;
          const dy = touches[0].pageY - lastPanTouch.current.y;
          lastPanTouch.current = { x: touches[0].pageX, y: touches[0].pageY };
          currentPan.current = {
            x: currentPan.current.x + dx,
            y: currentPan.current.y + dy,
          };
          panAnim.setValue(currentPan.current);
        }
      },
      onPanResponderRelease: () => {
        if (currentScale.current <= 1.03) {
          resetZoom();
        }
      },
    })
  ).current;

  if (!visible || images.length === 0) return null;
  const activeItem = images[currentIndex] || images[0];
  const isSender = activeItem?.senderId === currentUserId;

  const handleImageTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      if (currentScale.current > 1.1) {
        resetZoom();
      } else {
        currentScale.current = 2.4;
        setIsZoomed(true);
        Animated.spring(scaleAnim, {
          toValue: 2.4,
          useNativeDriver: true,
        }).start();
      }
    } else {
      setHudVisible((v) => !v);
    }
    lastTapRef.current = now;
  };

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.viewerContainer}>
        <FlatList
          ref={listRef}
          data={images}
          horizontal
          pagingEnabled
          scrollEnabled={!isZoomed}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item, idx) => `${item.id}_${idx}`}
          getItemLayout={(_, index) => ({
            length: SCREEN_WIDTH,
            offset: SCREEN_WIDTH * index,
            index,
          })}
          onMomentumScrollEnd={(e) => {
            const idx = Math.round(
              e.nativeEvent.contentOffset.x / SCREEN_WIDTH
            );
            setCurrentIndex(idx);
            resetZoom();
          }}
          renderItem={({ item, index }) => {
            const isActiveSlide = index === currentIndex;
            return (
              <View
                style={styles.viewerSlide}
                {...(isActiveSlide ? pinchResponder.panHandlers : {})}
              >
                <TouchableOpacity activeOpacity={1} onPress={handleImageTap}>
                  <Animated.Image
                    source={{ uri: item.url }}
                    style={[
                      {
                        width: SCREEN_WIDTH,
                        height: SCREEN_HEIGHT * 0.86,
                      },
                      isActiveSlide && {
                        transform: [
                          { translateX: panAnim.x },
                          { translateY: panAnim.y },
                          { scale: scaleAnim },
                        ],
                      },
                    ]}
                    resizeMode="contain"
                  />
                </TouchableOpacity>
              </View>
            );
          }}
        />

        {/* Top Overlay: X, Edit Pencil (WhatsApp Editor), and Three Dots (•••) */}
        {hudVisible && (
          <View style={styles.viewerTopBar}>
            <TouchableOpacity onPress={onClose} style={styles.viewerIconBtn}>
              <X color="#FFFFFF" size={24} />
            </TouchableOpacity>

            <View style={{ flexDirection: "row", gap: 10 }}>
              {onEditImage && (
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onEditImage(activeItem);
                  }}
                  style={styles.viewerIconBtn}
                >
                  <PenTool color="#FFFFFF" size={20} />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => setMenuOpen(true)}
                style={styles.viewerIconBtn}
              >
                <MoreVertical color="#FFFFFF" size={24} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Three Dots Menu: ONLY Save, Delete for me, and Unsend */}
        <HalfBottomSheet
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          title="Image Options"
        >
          <TouchableOpacity
            style={styles.viewerMenuRow}
            onPress={async () => {
              setMenuOpen(false);
              await onSaveImage(activeItem);
            }}
          >
            <Download color="#0084FF" size={20} />
            <Text style={styles.viewerMenuText}>Save</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.viewerMenuRow}
            onPress={async () => {
              setMenuOpen(false);
              onClose();
              await onDeleteForMe(activeItem);
            }}
          >
            <Trash2 color="#FFFFFF" size={20} />
            <Text style={styles.viewerMenuText}>Delete for me</Text>
          </TouchableOpacity>

          {isSender && (
            <TouchableOpacity
              style={styles.viewerMenuRow}
              onPress={async () => {
                setMenuOpen(false);
                onClose();
                await onUnsend(activeItem);
              }}
            >
              <Trash2 color="#EF4444" size={20} />
              <Text style={[styles.viewerMenuText, { color: "#EF4444" }]}>
                Unsend
              </Text>
            </TouchableOpacity>
          )}
        </HalfBottomSheet>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  camContainer: { flex: 1, backgroundColor: "#000000" },
  camFallback: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#000000",
  },
  primaryPill: {
    backgroundColor: "#0084FF",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
  },
  camTopBar: {
    position: "absolute",
    top: 44,
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  camCircleIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
  },
  camBottomBar: {
    position: "absolute",
    bottom: 36,
    left: 28,
    right: 28,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  camSideBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#FFFFFF",
  },
  galContainer: { flex: 1, backgroundColor: "#000000" },
  galTopBar: {
    paddingTop: 42,
    paddingHorizontal: 14,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0B111A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  galTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  hdBadge: {
    borderWidth: 1.5,
    borderColor: "#64748B",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  galCell: {
    width: SCREEN_WIDTH / 4,
    height: SCREEN_WIDTH / 4,
    padding: 1,
    position: "relative",
  },
  galThumb: { width: "100%", height: "100%", backgroundColor: "#0B111A" },
  galCheckBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  galCheckBadgeActive: {
    backgroundColor: "#0084FF",
    borderColor: "#0084FF",
  },
  galCheckNum: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  galBottomBar: {
    backgroundColor: "#0B111A",
    padding: 10,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
  },
  galMiniThumb: { width: 44, height: 44, borderRadius: 8 },
  galInputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  galEditBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  galCaptionBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#000000",
    borderRadius: 22,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  galCaptionInput: { flex: 1, color: "#FFFFFF", paddingVertical: 9, fontSize: 14 },
  galSendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  galSendCountBadge: {
    position: "absolute",
    top: -4,
    right: -2,
    backgroundColor: "#FFFFFF",
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  galSendCountText: { color: "#000000", fontSize: 10, fontWeight: "800" },
  container: { flex: 1, backgroundColor: "#000000" },
  topBar: {
    paddingTop: 42,
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: "#000000",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  toolsRow: { flexDirection: "row", gap: 8 },
  circleToolBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  donePillBtn: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
  },
  donePillText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  savedToast: {
    position: "absolute",
    top: 94,
    alignSelf: "center",
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
    zIndex: 40,
  },
  selectedBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0B111A",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  rainbowRailWrap: {
    position: "absolute",
    right: 12,
    top: 24,
    alignItems: "center",
    zIndex: 30,
  },
  rainbowActiveDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    marginBottom: 8,
  },
  rainbowBar: {
    width: 14,
    height: 230,
    borderRadius: 7,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  liveTextOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 36,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  liveOverlayInput: {
    fontSize: 28,
    fontWeight: "800",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    minWidth: 180,
  },
  previewBottomWrap: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 18,
    backgroundColor: "#000000",
    gap: 10,
  },
  captionPillRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0B111A",
    borderRadius: 24,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    gap: 8,
  },
  captionInput: {
    flex: 1,
    color: "#FFFFFF",
    paddingVertical: 10,
    fontSize: 14,
  },
  viewCircleBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
  },
  viewCircleText: { color: "#0084FF", fontSize: 11, fontWeight: "800" },
  sendTargetRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  recipientChip: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    maxWidth: "70%",
  },
  recipientChipText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#0084FF",
    justifyContent: "center",
    alignItems: "center",
  },
  brushThicknessBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingVertical: 14,
    paddingBottom: 24,
    backgroundColor: "#000000",
  },
  brushTipBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  brushTipBtnActive: { backgroundColor: "#1E293B" },
  fontCirclesBar: {
    paddingVertical: 12,
    paddingBottom: 20,
    backgroundColor: "#000000",
  },
  aaCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  aaCircleActive: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    marginRight: 8,
  },
  catChipActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  emojiTile: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    justifyContent: "center",
    alignItems: "center",
  },
  viewerContainer: { flex: 1, backgroundColor: "#000000" },
  viewerSlide: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#000000",
  },
  viewerTopBar: {
    position: "absolute",
    top: 42,
    left: 14,
    right: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  viewerIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
  },
  viewerMenuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  viewerMenuText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
});

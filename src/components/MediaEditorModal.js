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
  Grid,
  RotateCw,
  FlipHorizontal,
  Check,
} from "lucide-react-native";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../config/firebase";
import { HalfBottomSheet } from "./BottomSheetModal";
import { EMOJI_CATEGORIES } from "../constants/emojis";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

const FONT_OPTIONS = [
  { label: "Aa", css: "sans-serif", weight: "700", style: "normal" },
  { label: "Aa", css: "Georgia, serif", weight: "700", style: "normal" },
  { label: "Aa", css: "Georgia, serif", weight: "400", style: "italic" },
  { label: "Aa", css: "monospace", weight: "700", style: "normal" },
  { label: "Aa", css: "cursive", weight: "700", style: "normal" },
  { label: "Aa", css: "Impact, sans-serif", weight: "900", style: "normal" },
];

const BRUSH_PRESETS = [
  { size: 3, mosaic: false },
  { size: 8, mosaic: false },
  { size: 16, mosaic: false },
  { size: 22, mosaic: true },
];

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

export async function convertUriToBase64(uri, assetId = null) {
  let sourceUri = uri;
  if (assetId) {
    try {
      const info = await MediaLibrary.getAssetInfoAsync(assetId);
      if (info?.localUri) sourceUri = info.localUri;
    } catch {}
  }
  const cacheTarget =
    FileSystem.cacheDirectory + `redo_edit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
  try {
    await FileSystem.copyAsync({ from: sourceUri, to: cacheTarget });
    return await FileSystem.readAsStringAsync(cacheTarget, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    return await FileSystem.readAsStringAsync(sourceUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  }
}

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
      <View
        style={[styles.rainbowActiveDot, { backgroundColor: activeColor }]}
      />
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
  canvas { max-width:100vw; max-height:60vh; background:#000; transform-origin: center center; }
</style>
</head>
<body>
<div id="wrap"><canvas id="c"></canvas></div>
<script>
  const c = document.getElementById('c');
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = new Image();
  img.src = "data:image/jpeg;base64,${base64Img}";

  let rotateDeg = 0;
  let flipH = false;
  let mode = 'MOVE'; // 'MOVE' | 'DRAW' | 'FREE_CROP'
  let brushColor = '#0084FF';
  let brushSize = 8;
  let isMosaicBrush = false;
  let strokes = [];
  let currentStroke = null;

  // Free-hand crop rectangle in normalized canvas coords (0..1)
  let cropRect = null; // { x1, y1, x2, y2 }
  let croppingDrag = false;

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
    const baseW = swapped ? img.naturalHeight : img.naturalWidth;
    const baseH = swapped ? img.naturalWidth : img.naturalHeight;

    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(baseW, baseH));
    c.width = Math.max(120, Math.round(baseW * scale));
    c.height = Math.max(120, Math.round(baseH * scale));

    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(rotateDeg * Math.PI / 180);
    ctx.scale(flipH ? -1 : 1, 1);
    const drawScale = Math.max(c.width / baseW, c.height / baseH);
    const dw = img.naturalWidth * drawScale;
    const dh = img.naturalHeight * drawScale;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach((s) => {
      if (s.mosaic) {
        s.pts.forEach((p) => {
          const px = Math.max(0, Math.min(c.width - 16, Math.floor(p.x * c.width / 14) * 14));
          const py = Math.max(0, Math.min(c.height - 16, Math.floor(p.y * c.height / 14) * 14));
          const pixel = ctx.getImageData(px, py, 1, 1).data;
          ctx.fillStyle = 'rgb(' + pixel[0] + ',' + pixel[1] + ',' + pixel[2] + ')';
          ctx.fillRect(px - 7, py - 7, 16, 16);
        });
      } else {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
        ctx.beginPath();
        s.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x * c.width, p.y * c.height) : ctx.lineTo(p.x * c.width, p.y * c.height));
        ctx.stroke();
      }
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

    // Draw Free-Hand Crop Selection Box
    if (cropRect && !window._exporting) {
      const rx = Math.min(cropRect.x1, cropRect.x2) * c.width;
      const ry = Math.min(cropRect.y1, cropRect.y2) * c.height;
      const rw = Math.abs(cropRect.x2 - cropRect.x1) * c.width;
      const rh = Math.abs(cropRect.y2 - cropRect.y1) * c.height;

      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.fillRect(0, 0, c.width, ry);
      ctx.fillRect(0, ry + rh, c.width, c.height - (ry + rh));
      ctx.fillRect(0, ry, rx, rh);
      ctx.fillRect(rx + rw, ry, c.width - (rx + rw), rh);

      ctx.strokeStyle = '#0084FF';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 5]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
  }

  function getCanvasPos(touch) {
    const rect = c.getBoundingClientRect();
    return {
      nx: Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width)),
      ny: Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height)),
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
      croppingDrag = false;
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

    if (mode === 'FREE_CROP') {
      croppingDrag = true;
      cropRect = { x1: pos.nx, y1: pos.ny, x2: pos.nx, y2: pos.ny };
      render();
      return;
    }

    if (mode === 'DRAW') {
      currentStroke = { color: brushColor, size: brushSize, mosaic: isMosaicBrush, pts: [{ x: pos.nx, y: pos.ny }] };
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

    if (mode === 'FREE_CROP' && croppingDrag && cropRect) {
      cropRect.x2 = pos.nx;
      cropRect.y2 = pos.ny;
      render();
      return;
    }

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
    if (!tapMoved && dt < 260 && selectedId && mode === 'MOVE') {
      const it = items.find((x) => x.id === selectedId);
      if (it && it.kind === 'text') {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'EDIT_TEXT_ITEM', item: it }));
      }
    }
    draggingItem = false;
    currentStroke = null;
    croppingDrag = false;
  });

  window.setDrawMode = (active, col, sz, mosaic) => {
    cropRect = null;
    mode = active ? 'DRAW' : 'MOVE';
    if (col) brushColor = col;
    if (sz) brushSize = sz;
    isMosaicBrush = !!mosaic;
    render();
  };
  window.setBrushColor = (col) => { brushColor = col; };
  window.setBrushPreset = (sz, mosaic) => { brushSize = sz; isMosaicBrush = !!mosaic; };
  window.undoStroke = () => { strokes.pop(); render(); };

  window.startFreeCrop = () => {
    mode = 'FREE_CROP';
    cropRect = { x1: 0.15, y1: 0.15, x2: 0.85, y2: 0.85 };
    render();
  };

  window.rotateImage90 = () => {
    rotateDeg = (rotateDeg + 90) % 360;
    cropRect = null;
    render();
  };

  window.flipImageH = () => {
    flipH = !flipH;
    cropRect = null;
    render();
  };

  window.applyFreeCrop = () => {
    if (!cropRect) { mode = 'MOVE'; render(); return; }
    const xMin = Math.min(cropRect.x1, cropRect.x2);
    const yMin = Math.min(cropRect.y1, cropRect.y2);
    const wNorm = Math.abs(cropRect.x2 - cropRect.x1);
    const hNorm = Math.abs(cropRect.y2 - cropRect.y1);

    cropRect = null;
    mode = 'MOVE';

    if (wNorm > 0.05 && hNorm > 0.05) {
      const sx = Math.round(xMin * c.width);
      const sy = Math.round(yMin * c.height);
      const sw = Math.max(40, Math.round(wNorm * c.width));
      const sh = Math.max(40, Math.round(hNorm * c.height));

      const tempC = document.createElement('canvas');
      tempC.width = sw;
      tempC.height = sh;
      tempC.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);

      img.onload = () => {
        rotateDeg = 0;
        flipH = false;
        strokes = [];
        items = [];
        render();
      };
      img.src = tempC.toDataURL('image/jpeg', 0.9);
    } else {
      render();
    }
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
    cropRect = null;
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
            <TouchableOpacity style={styles.primaryPill} onPress={requestPermission}>
              <Text style={{ color: "#FFF", fontWeight: "700" }}>Grant Camera</Text>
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

export function WhatsAppGalleryModal({
  visible,
  onClose,
  onSendAssets,
  onOpenEditorWithItems,
}) {
  const [assets, setAssets] = useState([]);
  const [selected, setSelected] = useState([]);
  const [caption, setCaption] = useState("");
  const [viewModeIdx, setViewModeIdx] = useState(0);
  const [hdEnabled, setHdEnabled] = useState(false);
  const [preparingEdit, setPreparingEdit] = useState(false);

  useEffect(() => {
    if (!visible) {
      setSelected([]);
      setCaption("");
      setViewModeIdx(0);
      setPreparingEdit(false);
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
          onSendAssets(res.assets, { caption: "", viewLimit: 0 });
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

  // Converts all selected images into base64 items so user can edit any of them at the bottom
  const handlePressEditPencil = async () => {
    if (selected.length === 0 || preparingEdit) return;
    setPreparingEdit(true);
    try {
      const items = [];
      for (const s of selected) {
        const b64 = await convertUriToBase64(s.uri, s.id);
        if (b64) {
          items.push({
            id: s.id,
            uri: s.uri,
            base64: b64,
          });
        }
      }
      if (items.length > 0 && onOpenEditorWithItems) {
        const cap = caption.trim();
        const lim = VIEW_MODES[viewModeIdx].limit;
        setSelected([]);
        setCaption("");
        onClose();
        onOpenEditorWithItems(items, { caption: cap, viewLimit: lim });
      }
    } finally {
      setPreparingEdit(false);
    }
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
                onPress={handlePressEditPencil}
                disabled={preparingEdit}
              >
                {preparingEdit ? (
                  <ActivityIndicator color="#0084FF" size="small" />
                ) : (
                  <Edit3 color="#FFFFFF" size={18} />
                )}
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

export default function MediaEditorModal({
  visible,
  editorItems = [],
  initialIndex = 0,
  recipientName = "Redo",
  onClose,
  onSend,
}) {
  const [itemsQueue, setItemsQueue] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);

  // "PREVIEW" | "CROP_MENU" | "DOODLE" | "TEXT"
  const [editorMode, setEditorMode] = useState("PREVIEW");
  const [hdActive, setHdActive] = useState(false);

  const [brushColor, setBrushColor] = useState("#0084FF");
  const [brushIdx, setBrushIdx] = useState(1);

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
  const exportingAllRef = useRef(false);
  const collectedExportsRef = useRef([]);

  useEffect(() => {
    if (visible && editorItems.length > 0) {
      setItemsQueue(editorItems.map((it, i) => ({ ...it, key: `${it.id || i}_${Date.now()}` })));
      setActiveIdx(Math.min(initialIndex, editorItems.length - 1));
      setEditorMode("PREVIEW");
      setSelectedItem(null);
    }
  }, [visible, editorItems, initialIndex]);

  useEffect(() => {
    return onSnapshot(collection(db, "sticker_packs"), (snap) => {
      setPublicPacks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, []);

  const currentItem = itemsQueue[activeIdx] || itemsQueue[0];
  if (!visible || !currentItem?.base64) return null;

  const currentMode = VIEW_MODES[viewModeIdx];
  const currentFont = FONT_OPTIONS[textFontIdx];

  const handleSend = () => {
    if (sending) return;
    setSending(true);
    exportingAllRef.current = true;
    collectedExportsRef.current = [];
    webRef.current?.injectJavaScript("window.exportFinal(); true;");
  };

  const enterDoodleMode = () => {
    setEditorMode("DOODLE");
    const preset = BRUSH_PRESETS[brushIdx];
    webRef.current?.injectJavaScript(
      `window.setDrawMode(true, '${brushColor}', ${preset.size}, ${preset.mosaic}); true;`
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

  const switchToImageAtIndex = (nextIdx) => {
    if (nextIdx === activeIdx) return;
    setEditorMode("PREVIEW");
    setSelectedItem(null);
    setActiveIdx(nextIdx);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {/* TOP BAR */}
        {editorMode === "PREVIEW" || editorMode === "CROP_MENU" ? (
          <View style={styles.topBar}>
            <TouchableOpacity onPress={onClose} style={styles.circleToolBtn}>
              <X color="#FFFFFF" size={20} />
            </TouchableOpacity>

            <View style={styles.toolsRow}>
              <TouchableOpacity
                style={styles.circleToolBtn}
                onPress={async () => {
                  const fileUri =
                    FileSystem.documentDirectory + `redo_img_${Date.now()}.jpg`;
                  await FileSystem.writeAsStringAsync(
                    fileUri,
                    currentItem.base64,
                    { encoding: FileSystem.EncodingType.Base64 }
                  );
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

              {/* Crop Button Opens Flip, Rotate & Free-Hand Crop Menu */}
              <TouchableOpacity
                style={[
                  styles.circleToolBtn,
                  editorMode === "CROP_MENU" && styles.circleToolActive,
                ]}
                onPress={() => {
                  if (editorMode === "CROP_MENU") {
                    setEditorMode("PREVIEW");
                    webRef.current?.injectJavaScript("window.setDrawMode(false); true;");
                  } else {
                    setEditorMode("CROP_MENU");
                    webRef.current?.injectJavaScript("window.startFreeCrop(); true;");
                  }
                }}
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
        ) : editorMode === "DOODLE" ? (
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
              <View style={[styles.circleToolBtn, styles.circleToolActive]}>
                <PenTool color="#FFFFFF" size={18} />
              </View>
            </View>
          </View>
        ) : (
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

        {/* CANVAS WORKSPACE */}
        <View style={{ flex: 1 }}>
          <WebView
            key={currentItem.key}
            ref={webRef}
            originWhitelist={["*"]}
            source={{ html: buildEditorHtml(currentItem.base64) }}
            javaScriptEnabled
            onMessage={async (e) => {
              try {
                const msg = JSON.parse(e.nativeEvent.data);
                if (msg.type === "SELECTED_ITEM") {
                  setSelectedItem(msg.item);
                } else if (msg.type === "EDIT_TEXT_ITEM") {
                  enterTextMode(msg.item);
                } else if (msg.type === "EXPORT") {
                  // Save edited dataUrl into current item & send
                  const updatedQueue = itemsQueue.map((it, idx) =>
                    idx === activeIdx ? { ...it, exportedDataUrl: msg.data } : it
                  );
                  const allDataUrls = updatedQueue.map(
                    (it, idx) =>
                      it.exportedDataUrl ||
                      `data:image/jpeg;base64,${it.base64}`
                  );
                  await onSend(allDataUrls, {
                    caption: caption.trim(),
                    viewLimit: currentMode.limit,
                  });
                  setSending(false);
                  exportingAllRef.current = false;
                  setCaption("");
                }
              } catch {
                setSending(false);
                exportingAllRef.current = false;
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

        {/* CROP SUB-MENU (Free-Hand Crop, Rotate 90°, Flip, Apply) */}
        {editorMode === "CROP_MENU" && (
          <View style={styles.cropMenuBar}>
            <TouchableOpacity
              style={styles.cropOptionBtn}
              onPress={() =>
                webRef.current?.injectJavaScript("window.startFreeCrop(); true;")
              }
            >
              <Crop color="#0084FF" size={16} />
              <Text style={styles.cropOptionText}>Free-Hand</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cropOptionBtn}
              onPress={() =>
                webRef.current?.injectJavaScript("window.rotateImage90(); true;")
              }
            >
              <RotateCw color="#FFFFFF" size={16} />
              <Text style={styles.cropOptionText}>Rotate</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cropOptionBtn}
              onPress={() =>
                webRef.current?.injectJavaScript("window.flipImageH(); true;")
              }
            >
              <FlipHorizontal color="#FFFFFF" size={16} />
              <Text style={styles.cropOptionText}>Flip</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.applyCropBtn}
              onPress={() => {
                webRef.current?.injectJavaScript("window.applyFreeCrop(); true;");
                setEditorMode("PREVIEW");
              }}
            >
              <Check color="#FFFFFF" size={16} />
              <Text style={styles.applyCropText}>Crop</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* BOTTOM BAR */}
        {editorMode === "PREVIEW" || editorMode === "CROP_MENU" ? (
          <View style={styles.previewBottomWrap}>
            {/* Selected Images Strip at Bottom (Tap Any Image to Edit It) */}
            {itemsQueue.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
              >
                {itemsQueue.map((it, idx) => {
                  const isCurrent = idx === activeIdx;
                  const thumbUri = it.uri
                    ? it.uri
                    : `data:image/jpeg;base64,${it.base64}`;
                  return (
                    <TouchableOpacity
                      key={it.key}
                      activeOpacity={0.85}
                      onPress={() => switchToImageAtIndex(idx)}
                      style={[
                        styles.queueThumbWrap,
                        isCurrent && styles.queueThumbActive,
                      ]}
                    >
                      <Image
                        source={{ uri: thumbUri }}
                        style={styles.queueThumbImg}
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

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
        ) : editorMode === "DOODLE" ? (
          <View style={styles.brushThicknessBar}>
            {BRUSH_PRESETS.map((preset, idx) => (
              <TouchableOpacity
                key={idx}
                style={[
                  styles.brushTipBtn,
                  brushIdx === idx && styles.brushTipBtnActive,
                ]}
                onPress={() => {
                  setBrushIdx(idx);
                  webRef.current?.injectJavaScript(
                    `window.setBrushPreset(${preset.size}, ${preset.mosaic}); true;`
                  );
                }}
              >
                {preset.mosaic ? (
                  <Grid color="#FFFFFF" size={18} />
                ) : (
                  <View
                    style={{
                      width: 18,
                      height: Math.max(2, idx * 3 + 2),
                      borderRadius: 4,
                      backgroundColor: "#FFFFFF",
                    }}
                  />
                )}
              </TouchableOpacity>
            ))}
          </View>
        ) : (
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

export function FullscreenImageViewerModal({
  visible,
  images = [],
  initialIndex = 0,
  currentUserId,
  onClose,
  onSaveImage,
  onDeleteForMe,
  onUnsend,
}) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [hudVisible, setHudVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    setCurrentIndex(initialIndex);
    setZoomed(false);
    setHudVisible(true);
    if (visible && listRef.current && initialIndex > 0) {
      setTimeout(() => {
        listRef.current?.scrollToIndex({ index: initialIndex, animated: false });
      }, 40);
    }
  }, [visible, initialIndex]);

  if (!visible || images.length === 0) return null;
  const activeItem = images[currentIndex] || images[0];
  const isSender = activeItem?.senderId === currentUserId;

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
          scrollEnabled={!zoomed}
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
          }}
          renderItem={({ item }) => (
            <View style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT }}>
              <ScrollView
                maximumZoomScale={4}
                minimumZoomScale={1}
                pinchGestureEnabled
                bouncesZoom
                onScrollEndDrag={(e) => {
                  const z = e.nativeEvent.zoomScale || 1;
                  setZoomed(z > 1.05);
                }}
                contentContainerStyle={styles.viewerSlide}
              >
                <TouchableOpacity
                  activeOpacity={1}
                  onPress={() => setHudVisible((v) => !v)}
                >
                  <Image
                    source={{ uri: item.url }}
                    style={{
                      width: SCREEN_WIDTH,
                      height: SCREEN_HEIGHT * 0.85,
                    }}
                    resizeMode="contain"
                  />
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        />

        {hudVisible && (
          <View style={styles.viewerTopBar}>
            <TouchableOpacity onPress={onClose} style={styles.viewerIconBtn}>
              <X color="#FFFFFF" size={24} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMenuOpen(true)}
              style={styles.viewerIconBtn}
            >
              <MoreVertical color="#FFFFFF" size={24} />
            </TouchableOpacity>
          </View>
        )}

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
  galCheckBadgeActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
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
  circleToolActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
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
  cropMenuBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0B111A",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  cropOptionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingVertical: 8,
    borderRadius: 10,
  },
  cropOptionText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  applyCropBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0084FF",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  applyCropText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  previewBottomWrap: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 18,
    backgroundColor: "#000000",
    gap: 10,
  },
  queueThumbWrap: {
    width: 48,
    height: 48,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "#1E293B",
  },
  queueThumbActive: {
    borderColor: "#0084FF",
  },
  queueThumbImg: { width: "100%", height: "100%" },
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
    flex: 1,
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

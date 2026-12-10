import React, { useState, useRef, useEffect } from "react";
import {
  View, Text, Modal, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView
} from "react-native";
import { WebView } from "react-native-webview";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import { X, Download, Bookmark, Share2, Trash2, ZoomIn, ZoomOut } from "lucide-react-native";
import { ConfirmModal } from "./BottomSheetModal";

const buildReaderHtml = (pages) => `
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; -webkit-user-select: none; }
  html, body { width: 100%; height: 100%; background: #000000; overflow: hidden; touch-action: none; }
  #stage { position: relative; width: 100vw; height: 100vh; overflow: hidden; background: #000000; }
  canvas { display: block; width: 100vw; height: 100vh; }
</style>
</head>
<body>
<div id="stage"><canvas id="book"></canvas></div>
<script>
  const pageUrls = ${JSON.stringify(pages)};
  const canvas = document.getElementById('book');
  const ctx = canvas.getContext('2d');
  let W = window.innerWidth, H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }
  window.addEventListener('resize', resize);

  const imgStatus = pageUrls.map(() => 'loading');
  const images = pageUrls.map((u, idx) => {
    const img = new Image();
    img.onload = () => {
      imgStatus[idx] = 'loaded';
      render();
    };
    img.onerror = () => {
      imgStatus[idx] = 'error';
      render();
    };
    img.src = u;
    return img;
  });

  let current = 0;
  let zoom = 1;
  let panX = 0, panY = 0;

  let dragging = false;
  let dragDir = 0;
  let curlX = W, curlY = H * 0.5;
  let startX = 0, startY = 0, startTime = 0;
  let moved = false;

  let pinchDist = 0, startZoom = 1, lastTap = 0;

  function drawImageFit(idx, z = 1, px = 0, py = 0) {
    const img = images[idx];
    const st = imgStatus[idx];
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    if (st === 'error') {
      ctx.fillStyle = '#EF4444';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Failed to load page ' + (idx + 1), W / 2, H / 2);
      return;
    }

    if (!img || !img.complete || img.naturalWidth === 0) {
      ctx.fillStyle = '#0084FF';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Loading page ' + (idx + 1) + '...', W / 2, H / 2);
      return;
    }

    const scale = Math.min(W / img.naturalWidth, H / img.naturalHeight) * z;
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const dx = (W - dw) / 2 + px;
    const dy = (H - dh) / 2 + py;
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    if (!dragging || zoom > 1.02) {
      drawImageFit(current, zoom, panX, panY);
      return;
    }

    const nextIdx = dragDir === 1 ? current + 1 : current - 1;
    if (nextIdx >= 0 && nextIdx < pageUrls.length) {
      drawImageFit(nextIdx, 1, 0, 0);
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, H);
    }

    const foldX = Math.max(0, Math.min(W, curlX));
    const progress = dragDir === 1 ? (W - foldX) / W : foldX / W;

    ctx.save();
    ctx.beginPath();
    if (dragDir === 1) {
      ctx.rect(0, 0, foldX, H);
    } else {
      ctx.rect(foldX, 0, W - foldX, H);
    }
    ctx.clip();
    drawImageFit(current, 1, 0, 0);
    ctx.restore();

    const shadowW = Math.min(48, 12 + progress * 44);
    const shGrad = dragDir === 1
      ? ctx.createLinearGradient(foldX, 0, foldX + shadowW, 0)
      : ctx.createLinearGradient(foldX - shadowW, 0, foldX, 0);
    shGrad.addColorStop(0, dragDir === 1 ? 'rgba(0,0,0,0.65)' : 'rgba(0,0,0,0)');
    shGrad.addColorStop(1, dragDir === 1 ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,0.65)');
    ctx.fillStyle = shGrad;
    ctx.fillRect(dragDir === 1 ? foldX : foldX - shadowW, 0, shadowW, H);

    const flapW = Math.min(W * 0.45, (dragDir === 1 ? (W - foldX) : foldX) * 0.55);
    const tilt = ((curlY - H / 2) / H) * 28;
    ctx.save();
    ctx.beginPath();
    if (dragDir === 1) {
      ctx.moveTo(foldX, 0);
      ctx.lineTo(foldX - flapW, Math.max(0, tilt));
      ctx.lineTo(foldX - flapW, Math.min(H, H + tilt));
      ctx.lineTo(foldX, H);
    } else {
      ctx.moveTo(foldX, 0);
      ctx.lineTo(foldX + flapW, Math.max(0, tilt));
      ctx.lineTo(foldX + flapW, Math.min(H, H + tilt));
      ctx.lineTo(foldX, H);
    }
    ctx.closePath();

    const backGrad = dragDir === 1
      ? ctx.createLinearGradient(foldX - flapW, 0, foldX, 0)
      : ctx.createLinearGradient(foldX, 0, foldX + flapW, 0);
    backGrad.addColorStop(0, '#1E293B');
    backGrad.addColorStop(0.55, '#E2E8F0');
    backGrad.addColorStop(0.88, '#94A3B8');
    backGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = backGrad;
    ctx.fill();
    ctx.restore();
  }

  function animateCurlTo(targetX, onDone) {
    const step = () => {
      curlX += (targetX - curlX) * 0.28;
      if (Math.abs(targetX - curlX) < 3) {
        curlX = targetX;
        dragging = false;
        if (onDone) onDone();
        render();
        return;
      }
      render();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function notifyPage() {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'PAGE_CHANGE', index: current }));
  }

  window.setZoomLevel = function(delta) {
    zoom = Math.max(1, Math.min(3.5, zoom + delta));
    if (zoom === 1) { panX = 0; panY = 0; }
    render();
  };

  window.jumpToPage = function(idx) {
    current = Math.max(0, Math.min(pageUrls.length - 1, idx));
    zoom = 1; panX = 0; panY = 0;
    notifyPage();
    render();
  };

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      dragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDist = Math.hypot(dx, dy);
      startZoom = zoom;
      return;
    }
    const t = e.touches[0];
    startX = t.clientX; startY = t.clientY;
    startTime = Date.now();
    moved = false;

    if (zoom <= 1.02) {
      if (startX > W * 0.45 && current < pageUrls.length - 1) {
        dragDir = 1; dragging = true; curlX = startX; curlY = startY;
      } else if (startX <= W * 0.45 && current > 0) {
        dragDir = -1; dragging = true; curlX = startX; curlY = startY;
      }
    }
  });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      zoom = Math.max(1, Math.min(3.5, startZoom * (dist / (pinchDist || 1))));
      if (zoom === 1) { panX = 0; panY = 0; }
      render();
      return;
    }
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if (Math.hypot(dx, dy) > 8) moved = true;

    if (zoom > 1.02) {
      panX += t.clientX - startX;
      panY += t.clientY - startY;
      startX = t.clientX; startY = t.clientY;
      render();
      return;
    }

    if (dragging) {
      curlX = t.clientX;
      curlY = t.clientY;
      render();
    }
  });

  canvas.addEventListener('touchend', () => {
    const dt = Date.now() - startTime;
    if (!moved && dt < 260) {
      dragging = false;
      const now = Date.now();
      if (now - lastTap < 280) {
        zoom = zoom > 1.2 ? 1 : 2.2;
        panX = 0; panY = 0;
        render();
      } else {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'TOGGLE_UI' }));
      }
      lastTap = now;
      render();
      return;
    }

    if (dragging) {
      if (dragDir === 1 && curlX < W * 0.65) {
        animateCurlTo(0, () => { current = Math.min(pageUrls.length - 1, current + 1); notifyPage(); });
      } else if (dragDir === -1 && curlX > W * 0.35) {
        animateCurlTo(W, () => { current = Math.max(0, current - 1); notifyPage(); });
      } else {
        animateCurlTo(dragDir === 1 ? W : 0);
      }
    }
  });

  resize();
</script>
</body>
</html>
`;

export default function PageCurlReader({
  visible,
  item,
  chapters = [],
  onSelectChapter,
  currentUser,
  isBookmarked,
  onToggleBookmark,
  onShare,
  onDelete,
  onClose,
}) {
  const [uiVisible, setUiVisible] = useState(true);
  const [pageIdx, setPageIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const webRef = useRef(null);

  useEffect(() => {
    setPageIdx(0);
  }, [item?.id]);

  if (!item) return null;
  const pages = item.pages && item.pages.length > 0 ? item.pages : [item.pageUrl || item.coverUrl];
  const isOwner = item.authorId === currentUser.firebaseUid || item.authorName === currentUser.username;

  const saveCurrentPage = async () => {
    const url = pages[pageIdx];
    if (!url) return;
    setSaving(true);
    try {
      const fileUri = FileSystem.documentDirectory + `page_${pageIdx + 1}_${Date.now()}.jpg`;
      const { uri } = await FileSystem.downloadAsync(url, fileUri);
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === "granted") {
        await MediaLibrary.createAssetAsync(uri);
        setSavedToast(`Page ${pageIdx + 1} saved to gallery`);
        setTimeout(() => setSavedToast(""), 2000);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={styles.container}>
        <WebView
          key={item.id}
          ref={webRef}
          originWhitelist={["*"]}
          source={{ html: buildReaderHtml(pages) }}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="always"
          onMessage={(e) => {
            try {
              const msg = JSON.parse(e.nativeEvent.data);
              if (msg.type === "TOGGLE_UI") setUiVisible((v) => !v);
              if (msg.type === "PAGE_CHANGE") setPageIdx(msg.index);
            } catch {}
          }}
          style={{ flex: 1, backgroundColor: "#000000" }}
        />

        {/* Thin Top Bar (Tap screen to hide/show) */}
        {uiVisible && (
          <View style={styles.topWrapper}>
            <View style={styles.topBar}>
              <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
                <X color="#FFFFFF" size={20} />
              </TouchableOpacity>
              <View style={{ flex: 1, marginHorizontal: 6 }}>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.sub} numberOfLines={1}>{item.subject} • {item.chapter}</Text>
              </View>
              <TouchableOpacity onPress={onToggleBookmark} style={styles.iconBtn}>
                <Bookmark
                  color={isBookmarked ? "#0084FF" : "#FFFFFF"}
                  fill={isBookmarked ? "#0084FF" : "none"}
                  size={19}
                />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onShare(item)} style={styles.iconBtn}>
                <Share2 color="#FFFFFF" size={19} />
              </TouchableOpacity>
              {isOwner && (
                <TouchableOpacity onPress={() => setConfirmDel(true)} style={styles.iconBtn}>
                  <Trash2 color="#EF4444" size={19} />
                </TouchableOpacity>
              )}
            </View>

            {/* Quick Chapter Switcher if book has multiple chapters */}
            {chapters.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chapterStrip}
                contentContainerStyle={{ paddingHorizontal: 10, gap: 6 }}
              >
                {chapters.map((ch) => (
                  <TouchableOpacity
                    key={ch.id}
                    style={[styles.chPill, ch.id === item.id && styles.chPillActive]}
                    onPress={() => onSelectChapter && onSelectChapter(ch)}
                  >
                    <Text style={[styles.chPillText, ch.id === item.id && { color: "#FFFFFF" }]}>
                      {ch.chapter}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>
        )}

        {savedToast ? (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{savedToast}</Text>
          </View>
        ) : null}

        {/* Bottom Controls */}
        {uiVisible && (
          <View style={styles.bottomBar}>
            <View style={styles.zoomGroup}>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => webRef.current?.injectJavaScript("window.setZoomLevel(-0.5); true;")}
              >
                <ZoomOut color="#FFFFFF" size={17} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => webRef.current?.injectJavaScript("window.setZoomLevel(0.5); true;")}
              >
                <ZoomIn color="#FFFFFF" size={17} />
              </TouchableOpacity>
            </View>

            <Text style={styles.pageCounter}>
              Page {pageIdx + 1} / {pages.length}
            </Text>

            <TouchableOpacity style={styles.savePageBtn} onPress={saveCurrentPage} disabled={saving}>
              {saving ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Download color="#FFFFFF" size={14} />
                  <Text style={styles.savePageText}>Save Page</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        <ConfirmModal
          visible={confirmDel}
          title="Delete Chapter"
          message={`Permanently delete "${item.chapter}" of "${item.title}"?`}
          confirmText="Delete"
          danger
          onConfirm={() => {
            setConfirmDel(false);
            onDelete(item);
          }}
          onCancel={() => setConfirmDel(false)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  topWrapper: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(11,17,26,0.94)",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  topBar: {
    paddingTop: 36,
    paddingBottom: 8,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  iconBtn: { padding: 7 },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  sub: { color: "#0084FF", fontSize: 11, fontWeight: "600" },
  chapterStrip: { paddingBottom: 8 },
  chPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  chPillActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  chPillText: { color: "#94A3B8", fontSize: 11, fontWeight: "700" },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 10,
    paddingHorizontal: 14,
    paddingBottom: 20,
    backgroundColor: "rgba(11,17,26,0.94)",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  zoomGroup: { flexDirection: "row", gap: 8 },
  smallBtn: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    padding: 7,
    borderRadius: 8,
  },
  pageCounter: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  savePageBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#0084FF",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  savePageText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  toast: {
    position: "absolute",
    bottom: 84,
    alignSelf: "center",
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  toastText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
});

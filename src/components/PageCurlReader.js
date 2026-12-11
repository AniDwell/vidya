import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { WebView } from "react-native-webview";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import {
  X,
  Download,
  Bookmark,
  Share2,
  Trash2,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Layers,
} from "lucide-react-native";
import { ConfirmModal } from "./BottomSheetModal";

const buildStPageFlipHtml = (pages, startPage = 0) => `
<!DOCTYPE html>
<html style="background:#000000;">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; -webkit-user-select: none; }
  html, body {
    width: 100%; height: 100%; margin: 0;
    background: #000000 !important; overflow: hidden; touch-action: none;
    font-family: system-ui, -apple-system, sans-serif;
  }
  .wrap {
    width: 100vw; height: 100vh;
    display: flex; align-items: center; justify-content: center;
    background: #000000; overflow: hidden;
  }
  #zoom-layer {
    display: flex; align-items: center; justify-content: center;
    transform-origin: center center;
    transition: transform 0.06s linear;
  }
  #book {
    background: #000000;
    overflow: hidden;
    touch-action: none;
    opacity: 0;
    transition: opacity 0.14s ease-in;
  }
  #book.ready {
    opacity: 1;
  }
  .page {
    width: 100%; height: 100%;
    background: #000000; overflow: hidden;
  }
  .page-content {
    position: relative; width: 100%; height: 100%;
    background: #000000;
  }
  .page-content img {
    width: 100%; height: 100%;
    object-fit: fill;
    display: block; pointer-events: none;
    background: #000000;
  }
  .spine-crease {
    position: absolute; top: 0; bottom: 0; left: 0; width: 14px;
    background: linear-gradient(to right, rgba(0,0,0,0.55), rgba(255,255,255,0.03), transparent);
    pointer-events: none;
  }
</style>
<script src="https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.min.js"
  onerror="this.onerror=null;this.src='https://unpkg.com/page-flip@2.0.7/dist/js/page-flip.browser.min.js';"></script>
</head>
<body style="background:#000000;">
<div class="wrap" id="wrap">
  <div id="zoom-layer">
    <div id="book">
      ${pages
        .map(
          (url) => `
        <div class="page" data-density="soft">
          <div class="page-content">
            <img src="${url}" />
            <div class="spine-crease"></div>
          </div>
        </div>`
        )
        .join("")}
    </div>
  </div>
</div>

<script>
  const pageUrls = ${JSON.stringify(pages)};
  const initialStart = ${Math.max(0, startPage)};
  let pageFlip = null;
  let zoom = 1, panX = 0, panY = 0;

  let pinchStartDist = 0, pinchStartZoom = 1;
  let panStartX = 0, panStartY = 0;
  let tapStartX = 0, tapStartY = 0, tapStartTime = 0, tapMoved = false, lastTapTime = 0;

  const zoomLayer = document.getElementById('zoom-layer');
  const bookEl = document.getElementById('book');
  const wrapEl = document.getElementById('wrap');

  function applyZoomTransform() {
    zoomLayer.style.transform = 'translate(' + panX + 'px, ' + panY + 'px) scale(' + zoom + ')';
    bookEl.style.pointerEvents = zoom > 1.03 ? 'none' : 'auto';
  }

  function mountBookWithAspect(aspect) {
    if (!window.St || !window.St.PageFlip) {
      setTimeout(() => mountBookWithAspect(aspect), 100);
      return;
    }

    const maxW = window.innerWidth;
    const maxH = window.innerHeight;
    let fitW = maxW;
    let fitH = Math.round(fitW / aspect);
    if (fitH > maxH) {
      fitH = maxH;
      fitW = Math.round(fitH * aspect);
    }

    bookEl.style.width = fitW + 'px';
    bookEl.style.height = fitH + 'px';

    pageFlip = new St.PageFlip(bookEl, {
      width: fitW,
      height: fitH,
      size: 'fixed',
      maxShadowOpacity: 0.6,
      showCover: false,
      mobileScrollSupport: false,
      usePortrait: true,
      drawShadow: true,
      flippingTime: 560,
      useMouseEvents: true,
      swipeDistance: 25,
      clickEventForward: false,
      showPageCorners: true,
      startPage: Math.min(initialStart, Math.max(0, pageUrls.length - 1))
    });

    pageFlip.loadFromHTML(document.querySelectorAll('.page'));
    bookEl.classList.add('ready');

    pageFlip.on('flip', (e) => {
      window.ReactNativeWebView.postMessage(
        JSON.stringify({ type: 'PAGE_CHANGE', index: e.data })
      );
    });
  }

  function detectAndMount() {
    const probe = new Image();
    probe.onload = () => {
      const ratio = (probe.naturalWidth && probe.naturalHeight)
        ? (probe.naturalWidth / probe.naturalHeight)
        : 0.707;
      mountBookWithAspect(ratio);
    };
    probe.onerror = () => mountBookWithAspect(0.707);
    probe.src = pageUrls[0] || '';
  }

  window.setZoomLevel = function(delta) {
    zoom = Math.max(1, Math.min(3.5, zoom + delta));
    if (zoom <= 1.03) { zoom = 1; panX = 0; panY = 0; }
    applyZoomTransform();
  };

  window.flipNextPage = function() {
    if (pageFlip && zoom <= 1.03) pageFlip.flipNext('bottom');
  };

  window.flipPrevPage = function() {
    if (pageFlip && zoom <= 1.03) pageFlip.flipPrev('bottom');
  };

  wrapEl.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartZoom = zoom;
      return;
    }
    const t = e.touches[0];
    tapStartX = t.clientX; tapStartY = t.clientY;
    panStartX = t.clientX - panX; panStartY = t.clientY - panY;
    tapStartTime = Date.now(); tapMoved = false;
  }, { passive: true });

  wrapEl.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      zoom = Math.max(1, Math.min(3.5, pinchStartZoom * (dist / (pinchStartDist || 1))));
      if (zoom <= 1.03) { zoom = 1; panX = 0; panY = 0; }
      applyZoomTransform();
      return;
    }
    const t = e.touches[0];
    if (Math.hypot(t.clientX - tapStartX, t.clientY - tapStartY) > 8) tapMoved = true;
    if (zoom > 1.03) {
      panX = t.clientX - panStartX; panY = t.clientY - panStartY;
      applyZoomTransform();
    }
  }, { passive: true });

  wrapEl.addEventListener('touchend', () => {
    const dt = Date.now() - tapStartTime;
    const W = window.innerWidth;
    if (!tapMoved && dt < 240) {
      const now = Date.now();
      if (now - lastTapTime < 280) {
        zoom = zoom > 1.2 ? 1 : 2.1;
        panX = 0; panY = 0;
        applyZoomTransform();
      } else if (tapStartX > W * 0.22 && tapStartX < W * 0.78) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'TOGGLE_UI' }));
      }
      lastTapTime = now;
    }
  });

  window.addEventListener('load', detectAndMount);
</script>
</body>
</html>
`;

export default function PageCurlReader({
  visible,
  item,
  chapters = [],
  initialPage = 0,
  onPageProgress,
  onSelectChapter,
  currentUser,
  isBookmarked,
  onToggleBookmark,
  onShare,
  onDelete,
  onClose,
}) {
  const [uiVisible, setUiVisible] = useState(true);
  const [pageIdx, setPageIdx] = useState(initialPage || 0);
  const [resolvedPages, setResolvedPages] = useState([]);
  const [loadingOffline, setLoadingOffline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const webRef = useRef(null);

  useEffect(() => {
    if (!item) return;
    const rawPages =
      item.pages && item.pages.length > 0
        ? item.pages
        : [item.pageUrl || item.coverUrl];

    setPageIdx(initialPage || 0);

    const hasLocal = rawPages.some((p) => p && p.startsWith("file://"));
    if (!hasLocal) {
      setResolvedPages(rawPages);
      return;
    }

    setLoadingOffline(true);
    Promise.all(
      rawPages.map(async (p) => {
        if (p && p.startsWith("file://")) {
          try {
            const b64 = await FileSystem.readAsStringAsync(p, {
              encoding: FileSystem.EncodingType.Base64,
            });
            return `data:image/jpeg;base64,${b64}`;
          } catch {
            return p;
          }
        }
        return p;
      })
    ).then((converted) => {
      setResolvedPages(converted);
      setLoadingOffline(false);
    });
  }, [item?.id, initialPage]);

  if (!item) return null;
  const rawPages =
    item.pages && item.pages.length > 0
      ? item.pages
      : [item.pageUrl || item.coverUrl];

  const canDelete =
    currentUser?.isHeadAdmin ||
    currentUser?.customUid === "EDU-AMNIN" ||
    item.authorId === currentUser?.firebaseUid ||
    item.authorName === currentUser?.username;

  const saveCurrentPage = async () => {
    const url = rawPages[pageIdx];
    if (!url) return;
    setSaving(true);
    try {
      let localUri = url;
      if (!url.startsWith("file://")) {
        const dest =
          FileSystem.documentDirectory + `page_${pageIdx + 1}_${Date.now()}.jpg`;
        const dl = await FileSystem.downloadAsync(url, dest);
        localUri = dl.uri;
      }
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === "granted") {
        await MediaLibrary.createAssetAsync(localUri);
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
        {loadingOffline || resolvedPages.length === 0 ? (
          <View style={styles.loaderCenter}>
            <ActivityIndicator size="large" color="#0084FF" />
          </View>
        ) : (
          <WebView
            key={`${item.id}_${initialPage}`}
            ref={webRef}
            originWhitelist={["*"]}
            source={{ html: buildStPageFlipHtml(resolvedPages, initialPage) }}
            javaScriptEnabled
            domStorageEnabled
            allowFileAccess
            mixedContentMode="always"
            androidLayerType="hardware"
            overScrollMode="never"
            onMessage={(e) => {
              try {
                const msg = JSON.parse(e.nativeEvent.data);
                if (msg.type === "TOGGLE_UI") setUiVisible((v) => !v);
                if (msg.type === "PAGE_CHANGE") {
                  setPageIdx(msg.index);
                  onPageProgress &&
                    onPageProgress(item, msg.index, rawPages.length);
                }
              } catch {}
            }}
            containerStyle={{ flex: 1, backgroundColor: "#000000" }}
            style={{ flex: 1, backgroundColor: "#000000" }}
          />
        )}

        {uiVisible && (
          <View style={styles.topWrapper}>
            <View style={styles.topBar}>
              <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
                <X color="#FFFFFF" size={20} />
              </TouchableOpacity>
              <View style={{ flex: 1, marginHorizontal: 6 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {item.subject} • {item.chapter}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onToggleBookmark}
                style={styles.iconBtn}
              >
                <Bookmark
                  color={isBookmarked ? "#0084FF" : "#FFFFFF"}
                  fill={isBookmarked ? "#0084FF" : "none"}
                  size={19}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onShare(item)}
                style={styles.iconBtn}
              >
                <Share2 color="#FFFFFF" size={19} />
              </TouchableOpacity>
              {canDelete && onDelete && (
                <TouchableOpacity
                  onPress={() => setConfirmDel(true)}
                  style={styles.iconBtn}
                >
                  <Trash2 color="#EF4444" size={19} />
                </TouchableOpacity>
              )}
            </View>

            {/* Improved Chapter Pills Strip */}
            {chapters.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chapterStrip}
                contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}
              >
                {chapters.map((ch, idx) => {
                  const isActive = ch.id === item.id;
                  const chPages = (ch.pages || [ch.pageUrl]).length;
                  return (
                    <TouchableOpacity
                      key={ch.id}
                      activeOpacity={0.85}
                      style={[
                        styles.chPill,
                        isActive && styles.chPillActive,
                      ]}
                      onPress={() => onSelectChapter && onSelectChapter(ch)}
                    >
                      <View
                        style={[
                          styles.chIndexDot,
                          isActive && styles.chIndexDotActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chIndexText,
                            isActive && { color: "#0084FF" },
                          ]}
                        >
                          {idx + 1}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.chPillText,
                          isActive && { color: "#FFFFFF" },
                        ]}
                        numberOfLines={1}
                      >
                        {ch.chapter}
                      </Text>
                      <View
                        style={[
                          styles.chPagesBadge,
                          isActive && { backgroundColor: "rgba(0,0,0,0.28)" },
                        ]}
                      >
                        <Layers
                          color={isActive ? "#FFFFFF" : "#64748B"}
                          size={10}
                        />
                        <Text
                          style={[
                            styles.chPagesText,
                            isActive && { color: "#FFFFFF" },
                          ]}
                        >
                          {chPages}p
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {savedToast ? (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{savedToast}</Text>
          </View>
        ) : null}

        {uiVisible && (
          <View style={styles.bottomBar}>
            <View style={styles.zoomGroup}>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() =>
                  webRef.current?.injectJavaScript(
                    "window.setZoomLevel(-0.5); true;"
                  )
                }
              >
                <ZoomOut color="#FFFFFF" size={16} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() =>
                  webRef.current?.injectJavaScript(
                    "window.setZoomLevel(0.5); true;"
                  )
                }
              >
                <ZoomIn color="#FFFFFF" size={16} />
              </TouchableOpacity>
            </View>

            <View style={styles.navGroup}>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() =>
                  webRef.current?.injectJavaScript(
                    "window.flipPrevPage(); true;"
                  )
                }
              >
                <ChevronLeft color="#FFFFFF" size={16} />
              </TouchableOpacity>
              <Text style={styles.pageCounter}>
                {pageIdx + 1} / {rawPages.length}
              </Text>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() =>
                  webRef.current?.injectJavaScript(
                    "window.flipNextPage(); true;"
                  )
                }
              >
                <ChevronRight color="#FFFFFF" size={16} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.savePageBtn}
              onPress={saveCurrentPage}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Download color="#FFFFFF" size={14} />
                  <Text style={styles.savePageText}>Save</Text>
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
  loaderCenter: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
  },
  topWrapper: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(11,17,26,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  topBar: {
    paddingTop: 34,
    paddingBottom: 8,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  iconBtn: { padding: 7 },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  sub: { color: "#0084FF", fontSize: 11, fontWeight: "600" },
  chapterStrip: { paddingBottom: 10 },
  chPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    maxWidth: 210,
  },
  chPillActive: {
    backgroundColor: "#0084FF",
    borderColor: "#0084FF",
  },
  chIndexDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#0B111A",
    justifyContent: "center",
    alignItems: "center",
  },
  chIndexDotActive: {
    backgroundColor: "#FFFFFF",
  },
  chIndexText: {
    color: "#94A3B8",
    fontSize: 10,
    fontWeight: "800",
  },
  chPillText: {
    color: "#CBD5E1",
    fontSize: 12,
    fontWeight: "700",
    flexShrink: 1,
  },
  chPagesBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#0B111A",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  chPagesText: {
    color: "#64748B",
    fontSize: 10,
    fontWeight: "700",
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 10,
    paddingHorizontal: 12,
    paddingBottom: 20,
    backgroundColor: "rgba(11,17,26,0.96)",
    borderTopWidth: 1,
    borderTopColor: "#1E293B",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  zoomGroup: { flexDirection: "row", gap: 6 },
  navGroup: { flexDirection: "row", alignItems: "center", gap: 8 },
  smallBtn: {
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#1E293B",
    padding: 7,
    borderRadius: 8,
  },
  pageCounter: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    minWidth: 44,
    textAlign: "center",
  },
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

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
} from "lucide-react-native";
import { ConfirmModal } from "./BottomSheetModal";

const buildStPageFlipHtml = (pages) => `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=no" />
<style>
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    user-select: none;
    -webkit-user-select: none;
  }
  html, body {
    width: 100%;
    height: 100%;
    margin: 0;
    background: #000000;
    overflow: hidden;
    touch-action: none;
    font-family: system-ui, -apple-system, "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif;
  }
  .wrap {
    width: 100vw;
    height: 100vh;
    display: grid;
    place-items: center;
    background: #000000;
    overflow: hidden;
  }
  #zoom-layer {
    width: 100vw;
    height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    transform-origin: center center;
    transition: transform 0.06s linear;
  }
  .book-shell {
    width: 100vw;
    height: 100vh;
    max-width: 100%;
    max-height: 100%;
  }
  #book {
    width: 100%;
    height: 100%;
    background: #000000;
    overflow: hidden;
    touch-action: none;
  }
  .page {
    width: 100%;
    height: 100%;
    background: #05080F;
    overflow: hidden;
  }
  .page-content {
    position: relative;
    width: 100%;
    height: 100%;
    background: #000000;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .page-content img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    pointer-events: none;
  }
  .page-loader {
    position: absolute;
    color: #0084FF;
    font-size: 13px;
    font-weight: 600;
  }
  .spine-crease {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 18px;
    background: linear-gradient(to right, rgba(0,0,0,0.65), rgba(255,255,255,0.04), transparent);
    pointer-events: none;
  }
</style>
<script src="https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.min.js"
  onerror="this.onerror=null;this.src='https://unpkg.com/page-flip@2.0.7/dist/js/page-flip.browser.min.js';"></script>
</head>
<body>
<div class="wrap" id="wrap">
  <div id="zoom-layer">
    <div class="book-shell">
      <div id="book">
        ${pages
          .map(
            (url, idx) => `
          <div class="page" data-density="soft">
            <div class="page-content">
              <span class="page-loader" id="ldr-${idx}">Loading page ${idx + 1}...</span>
              <img
                src="${url}"
                onload="var el=document.getElementById('ldr-${idx}'); if(el) el.style.display='none';"
                onerror="var el=document.getElementById('ldr-${idx}'); if(el){ el.innerText='Failed to load page ${idx + 1}'; el.style.color='#EF4444'; }"
              />
              <div class="spine-crease"></div>
            </div>
          </div>`
          )
          .join("")}
      </div>
    </div>
  </div>
</div>

<script>
  let pageFlip = null;
  let zoom = 1;
  let panX = 0;
  let panY = 0;

  // Touch tracking for pinch zoom, pan, and center tap UI toggle
  let pinchStartDist = 0;
  let pinchStartZoom = 1;
  let panStartX = 0;
  let panStartY = 0;
  let tapStartX = 0;
  let tapStartY = 0;
  let tapStartTime = 0;
  let tapMoved = false;
  let lastTapTime = 0;

  const zoomLayer = document.getElementById('zoom-layer');
  const bookEl = document.getElementById('book');
  const wrapEl = document.getElementById('wrap');

  function applyZoomTransform() {
    zoomLayer.style.transform = 'translate(' + panX + 'px, ' + panY + 'px) scale(' + zoom + ')';
    // Disable StPageFlip pointer capture while zoomed in so dragging pans smoothly
    bookEl.style.pointerEvents = zoom > 1.03 ? 'none' : 'auto';
  }

  function initFlipBook() {
    if (!window.St || !window.St.PageFlip) {
      setTimeout(initFlipBook, 120);
      return;
    }

    pageFlip = new St.PageFlip(bookEl, {
      width: window.innerWidth,
      height: window.innerHeight,
      size: 'stretch',
      minWidth: 260,
      maxWidth: 2400,
      minHeight: 360,
      maxHeight: 3000,
      maxShadowOpacity: 0.65,
      showCover: false,
      mobileScrollSupport: false,
      usePortrait: true,
      drawShadow: true,
      flippingTime: 620,
      useMouseEvents: true,
      swipeDistance: 25,
      clickEventForward: false,
      showPageCorners: true
    });

    pageFlip.loadFromHTML(document.querySelectorAll('.page'));

    pageFlip.on('flip', (e) => {
      window.ReactNativeWebView.postMessage(
        JSON.stringify({ type: 'PAGE_CHANGE', index: e.data })
      );
    });
  }

  window.setZoomLevel = function(delta) {
    zoom = Math.max(1, Math.min(3.5, zoom + delta));
    if (zoom <= 1.03) {
      zoom = 1;
      panX = 0;
      panY = 0;
    }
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
    tapStartX = t.clientX;
    tapStartY = t.clientY;
    panStartX = t.clientX - panX;
    panStartY = t.clientY - panY;
    tapStartTime = Date.now();
    tapMoved = false;
  }, { passive: true });

  wrapEl.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      zoom = Math.max(1, Math.min(3.5, pinchStartZoom * (dist / (pinchStartDist || 1))));
      if (zoom <= 1.03) {
        zoom = 1;
        panX = 0;
        panY = 0;
      }
      applyZoomTransform();
      return;
    }

    const t = e.touches[0];
    if (Math.hypot(t.clientX - tapStartX, t.clientY - tapStartY) > 8) {
      tapMoved = true;
    }

    if (zoom > 1.03) {
      panX = t.clientX - panStartX;
      panY = t.clientY - panStartY;
      applyZoomTransform();
    }
  }, { passive: true });

  wrapEl.addEventListener('touchend', () => {
    const dt = Date.now() - tapStartTime;
    const W = window.innerWidth;
    if (!tapMoved && dt < 240) {
      const now = Date.now();
      if (now - lastTapTime < 280) {
        // Double tap toggles 2x zoom
        zoom = zoom > 1.2 ? 1 : 2.1;
        panX = 0;
        panY = 0;
        applyZoomTransform();
      } else if (tapStartX > W * 0.22 && tapStartX < W * 0.78) {
        // Center tap hides/shows reader HUD without interfering with corner flips
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'TOGGLE_UI' }));
      }
      lastTapTime = now;
    }
  });

  window.addEventListener('load', initFlipBook);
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
  const pages =
    item.pages && item.pages.length > 0
      ? item.pages
      : [item.pageUrl || item.coverUrl];
  const isOwner =
    item.authorId === currentUser.firebaseUid ||
    item.authorName === currentUser.username;

  const saveCurrentPage = async () => {
    const url = pages[pageIdx];
    if (!url) return;
    setSaving(true);
    try {
      const fileUri =
        FileSystem.documentDirectory + `page_${pageIdx + 1}_${Date.now()}.jpg`;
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
          source={{ html: buildStPageFlipHtml(pages) }}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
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

        {/* Thin Top HUD (Single-tap center screen to hide/show) */}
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
              <TouchableOpacity onPress={onToggleBookmark} style={styles.iconBtn}>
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
              {isOwner && (
                <TouchableOpacity
                  onPress={() => setConfirmDel(true)}
                  style={styles.iconBtn}
                >
                  <Trash2 color="#EF4444" size={19} />
                </TouchableOpacity>
              )}
            </View>

            {/* Chapter Switcher Strip */}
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
                    style={[
                      styles.chPill,
                      ch.id === item.id && styles.chPillActive,
                    ]}
                    onPress={() => onSelectChapter && onSelectChapter(ch)}
                  >
                    <Text
                      style={[
                        styles.chPillText,
                        ch.id === item.id && { color: "#FFFFFF" },
                      ]}
                    >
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

        {/* Bottom Controls (Zoom + Flip Buttons + Page Counter + Save Page) */}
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
                  webRef.current?.injectJavaScript("window.flipPrevPage(); true;")
                }
              >
                <ChevronLeft color="#FFFFFF" size={16} />
              </TouchableOpacity>
              <Text style={styles.pageCounter}>
                {pageIdx + 1} / {pages.length}
              </Text>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() =>
                  webRef.current?.injectJavaScript("window.flipNextPage(); true;")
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
    paddingHorizontal: 12,
    paddingBottom: 20,
    backgroundColor: "rgba(11,17,26,0.94)",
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

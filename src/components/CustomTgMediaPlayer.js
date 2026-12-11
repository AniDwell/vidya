import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { WebView } from "react-native-webview";
import { X, Volume2, Film } from "lucide-react-native";

const buildCustomPlayerHtml = ({ mediaUrl, kind, title }) => {
  const isAudio = kind === "audio";
  const safeTitle = (title || "Redo Media").replace(/</g, "&lt;");
  const safeUrl = (mediaUrl || "").replace(/"/g, "&quot;");

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
  html, body {
    width: 100%; height: 100%;
    background: #000000;
    color: #FFFFFF;
    font-family: system-ui, -apple-system, sans-serif;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    overflow: hidden;
  }
  .player-stage {
    width: 100%; max-width: 520px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 16px; gap: 18px;
  }
  video {
    width: 100%; max-height: 54vh;
    border-radius: 16px;
    background: #0B111A;
    border: 1px solid #1E293B;
  }
  .audio-card {
    width: 100%;
    background: #0B111A;
    border: 1px solid #1E293B;
    border-radius: 22px;
    padding: 28px 20px;
    display: flex; flex-direction: column; align-items: center; gap: 14px;
  }
  .disc {
    width: 92px; height: 92px; border-radius: 46px;
    background: #07192E; border: 2px solid #0084FF;
    display: flex; align-items: center; justify-content: center;
    font-size: 34px;
  }
  .track-title {
    font-size: 16px; font-weight: 800; color: #FFFFFF;
    text-align: center; max-width: 100%;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .controls-box {
    width: 100%;
    background: #0B111A;
    border: 1px solid #1E293B;
    border-radius: 18px;
    padding: 14px 16px;
    display: flex; flex-direction: column; gap: 12px;
  }
  .seek-row {
    display: flex; align-items: center; gap: 10px;
  }
  .time-lbl {
    font-size: 11px; color: #94A3B8; font-weight: 700; min-width: 38px; text-align: center;
  }
  input[type="range"] {
    flex: 1; accent-color: #0084FF; height: 5px; cursor: pointer;
  }
  .btn-row {
    display: flex; align-items: center; justify-content: space-between;
  }
  .play-btn {
    background: #0084FF; color: #FFFFFF; border: none;
    padding: 10px 22px; border-radius: 20px;
    font-size: 14px; font-weight: 800; cursor: pointer;
  }
  .speed-row { display: flex; gap: 6px; }
  .spd-btn {
    background: #000000; color: #94A3B8; border: 1px solid #1E293B;
    padding: 6px 9px; border-radius: 8px; font-size: 11px; font-weight: 700; cursor: pointer;
  }
  .spd-btn.active { background: #0084FF; color: #FFFFFF; border-color: #0084FF; }
  .err-box {
    color: #EF4444; font-size: 12px; text-align: center; padding: 6px;
  }
</style>
</head>
<body>
<div class="player-stage">
  ${
    isAudio
      ? `<div class="audio-card">
           <div class="disc">🎧</div>
           <div class="track-title">${safeTitle}</div>
           <audio id="mediaEl" src="${safeUrl}" preload="metadata"></audio>
         </div>`
      : `<video id="mediaEl" src="${safeUrl}" playsinline webkit-playsinline preload="metadata"></video>`
  }

  <div class="controls-box">
    <div class="seek-row">
      <span class="time-lbl" id="curTime">0:00</span>
      <input type="range" id="seekBar" min="0" max="100" value="0" step="0.1" />
      <span class="time-lbl" id="durTime">0:00</span>
    </div>

    <div class="btn-row">
      <button class="play-btn" id="playBtn" onclick="togglePlay()">Play</button>
      <div class="speed-row">
        <button class="spd-btn active" onclick="setSpeed(1, this)">1x</button>
        <button class="spd-btn" onclick="setSpeed(1.25, this)">1.25x</button>
        <button class="spd-btn" onclick="setSpeed(1.5, this)">1.5x</button>
        <button class="spd-btn" onclick="setSpeed(2, this)">2x</button>
      </div>
    </div>
  </div>
  <div class="err-box" id="errBox"></div>
</div>

<script>
  const media = document.getElementById('mediaEl');
  const playBtn = document.getElementById('playBtn');
  const seekBar = document.getElementById('seekBar');
  const curTimeEl = document.getElementById('curTime');
  const durTimeEl = document.getElementById('durTime');
  const errBox = document.getElementById('errBox');

  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  function togglePlay() {
    if (!media) return;
    if (media.paused) {
      media.play().catch((e) => { errBox.textContent = 'Playback error: ' + e.message; });
    } else {
      media.pause();
    }
  }

  function setSpeed(rate, btn) {
    if (!media) return;
    media.playbackRate = rate;
    document.querySelectorAll('.spd-btn').forEach((b) => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
  }

  media.addEventListener('play', () => { playBtn.textContent = 'Pause'; });
  media.addEventListener('pause', () => { playBtn.textContent = 'Play'; });
  media.addEventListener('loadedmetadata', () => {
    durTimeEl.textContent = fmt(media.duration);
    seekBar.max = media.duration || 100;
  });
  media.addEventListener('timeupdate', () => {
    curTimeEl.textContent = fmt(media.currentTime);
    if (media.duration) {
      seekBar.value = media.currentTime;
    }
  });
  seekBar.addEventListener('input', () => {
    media.currentTime = Number(seekBar.value);
  });
  media.addEventListener('error', () => {
    errBox.textContent = 'Unable to load stream. Check URL or Telegram/HF stream.';
  });
</script>
</body>
</html>
`;
};

export default function CustomTgMediaPlayer({
  visible,
  mediaUrl,
  kind = "video",
  title = "Redo Media",
  onClose,
}) {
  const [modeOverride, setModeOverride] = useState(null);
  const webRef = useRef(null);

  useEffect(() => {
    setModeOverride(null);
  }, [mediaUrl, kind]);

  if (!visible) return null;
  const activeKind = modeOverride || kind;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
            <X color="#FFFFFF" size={22} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          <TouchableOpacity
            style={styles.switchBtn}
            onPress={() =>
              setModeOverride((prev) =>
                (prev || kind) === "audio" ? "video" : "audio"
              )
            }
          >
            {activeKind === "audio" ? (
              <>
                <Film color="#0084FF" size={15} />
                <Text style={styles.switchText}>Video</Text>
              </>
            ) : (
              <>
                <Volume2 color="#0084FF" size={15} />
                <Text style={styles.switchText}>Audio</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <WebView
          ref={webRef}
          originWhitelist={["*"]}
          source={{
            html: buildCustomPlayerHtml({
              mediaUrl,
              kind: activeKind,
              title,
            }),
          }}
          javaScriptEnabled
          domStorageEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          style={{ flex: 1, backgroundColor: "#000000" }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  topBar: {
    paddingTop: 42,
    paddingBottom: 12,
    paddingHorizontal: 14,
    backgroundColor: "#0B111A",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  iconBtn: { padding: 6 },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    flex: 1,
    marginHorizontal: 8,
  },
  switchBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "#0084FF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  switchText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
});

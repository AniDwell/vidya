import * as FileSystem from "expo-file-system";
import { TELEGRAM_CONFIG } from "../config/telegramConfig";

export function isVideoUriOrUrl(val = "") {
  const clean = (val || "").split("?")[0].toLowerCase();
  return (
    clean.endsWith(".mp4") ||
    clean.endsWith(".webm") ||
    clean.endsWith(".mov") ||
    clean.endsWith(".mkv") ||
    clean.endsWith(".m3u8") ||
    clean.includes("video") ||
    clean.includes("/stream/") ||
    clean.endsWith("/stream") ||
    clean.includes("/watch")
  );
}

export function isAudioUriOrUrl(val = "") {
  const clean = (val || "").split("?")[0].toLowerCase();
  return (
    clean.endsWith(".mp3") ||
    clean.endsWith(".m4a") ||
    clean.endsWith(".aac") ||
    clean.endsWith(".wav") ||
    clean.endsWith(".ogg") ||
    clean.endsWith(".opus") ||
    clean.includes("audio")
  );
}

export function isPlayableStreamUrl(url = "") {
  if (!url || typeof url !== "string") return false;
  return isVideoUriOrUrl(url) || isAudioUriOrUrl(url);
}

function extractStreamUrlFromResponse(rawText = "", baseUrl = "", fallbackMsgId = "") {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return "";

  try {
    const parsed = JSON.parse(trimmed);
    const candidate =
      parsed.url ||
      parsed.stream_url ||
      parsed.streamUrl ||
      parsed.download_url ||
      parsed.downloadUrl ||
      parsed.link ||
      parsed.watch_url ||
      parsed.watchUrl ||
      "";

    if (candidate) {
      return candidate.startsWith("http")
        ? candidate
        : `${baseUrl}/${candidate.replace(/^\/+/, "")}`;
    }

    if (parsed.hash && (parsed.message_id || parsed.id || fallbackMsgId)) {
      const mid = parsed.message_id || parsed.id || fallbackMsgId;
      return `${baseUrl}/stream/${mid}?hash=${encodeURIComponent(parsed.hash)}`;
    }
    return "";
  } catch {
    const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
    if (match) return match[0];

    const relMatch = trimmed.match(/\/stream\/\d+(?:\?[^\s"'<>]+)?/i);
    if (relMatch) return `${baseUrl}${relMatch[0]}`;

    return "";
  }
}

export async function resolveUrlViaHfSpace(payload) {
  const baseUrl = (TELEGRAM_CONFIG.hfSpaceUrl || "").trim().replace(/\/+$/, "");
  if (!baseUrl) return "";

  const endpoints = ["/resolve", "/stream", "/upload", "/api/resolve"];

  for (const path of endpoints) {
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          api_id: TELEGRAM_CONFIG.apiId,
          api_hash: TELEGRAM_CONFIG.apiHash,
          chat_id: TELEGRAM_CONFIG.channelId,
        }),
      });
      if (!res.ok) continue;

      const textBody = await res.text();
      const resolved = extractStreamUrlFromResponse(
        textBody,
        baseUrl,
        payload.messageId
      );
      if (resolved) return resolved;
    } catch {
      // Try next endpoint candidate
    }
  }

  return "";
}

export async function uploadMediaDirectlyToTelegram({
  fileUri,
  fileName = "media_file",
  mimeType = "video/mp4",
  mediaKind = "video",
  caption = "",
}) {
  const token = (TELEGRAM_CONFIG.botToken || "").trim();
  const chatId = (TELEGRAM_CONFIG.channelId || "").trim();

  if (!token) {
    throw new Error("Missing botToken in src/config/telegramConfig.js");
  }
  if (!chatId) {
    throw new Error("Missing channelId in src/config/telegramConfig.js");
  }

  const isAudio = mediaKind === "audio" || isAudioUriOrUrl(fileUri || fileName);
  const endpoint = isAudio ? "sendAudio" : "sendVideo";
  const fieldName = isAudio ? "audio" : "video";
  const apiUrl = `https://api.telegram.org/bot${token}/${endpoint}`;

  const uploadRes = await FileSystem.uploadAsync(apiUrl, fileUri, {
    httpMethod: "POST",
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName,
    mimeType,
    parameters: {
      chat_id: chatId,
      ...(caption ? { caption } : {}),
    },
  });

  if (uploadRes.status < 200 || uploadRes.status >= 300) {
    throw new Error(`Telegram upload failed (HTTP ${uploadRes.status})`);
  }

  const json = JSON.parse(uploadRes.body || "{}");
  if (!json.ok || !json.result) {
    throw new Error(json.description || "Telegram API returned an error");
  }

  const msgResult = json.result;
  const mediaObj = isAudio
    ? msgResult.audio || msgResult.document
    : msgResult.video || msgResult.document;
  const fileId = mediaObj?.file_id || "";

  let directFileUrl = "";
  if (fileId) {
    try {
      const infoRes = await fetch(
        `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(
          fileId
        )}`
      );
      const infoJson = await infoRes.json();
      if (infoJson.ok && infoJson.result?.file_path) {
        directFileUrl = `https://api.telegram.org/file/bot${token}/${infoJson.result.file_path}`;
      }
    } catch {}
  }

  const hfResolvedUrl = await resolveUrlViaHfSpace({
    fileId,
    messageId: msgResult.message_id,
    chatId,
    telegramFileUrl: directFileUrl,
    kind: isAudio ? "audio" : "video",
    fileName: mediaObj?.file_name || fileName,
  });

  const playableUrl = hfResolvedUrl || directFileUrl;

  return {
    playableUrl,
    fileId,
    messageId: msgResult.message_id,
    kind: isAudio ? "audio" : "video",
    fileName: mediaObj?.file_name || fileName,
  };
}

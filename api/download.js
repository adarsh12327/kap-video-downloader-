const { waitUntil } = require("@vercel/functions");

const API_BASE = "https://downloader.froxtdevil.workers.dev";
const API_VERSIONS = ["teraboxv3", "teraboxv4", "teraboxv5", "teraboxv6"];
const MAX_URL_LENGTH = 2048;
const ALLOWED_HOSTS = ["terabox.com", "1024terabox.com", "teraboxapp.com", "terabox.in", "4funbox.com", "mirrobox.com", "nephobox.com", "teraboxlink.com"];

function isTeraBoxUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_HOSTS.some((d) => host === d || host.endsWith("." + d));
  } catch (_) { return false; }
}

function validHttps(value) {
  try { const u = new URL(value); return u.protocol === "https:"; } catch (_) { return false; }
}

async function resolveTeraBox(url) {
  const failures = [];
  for (const version of API_VERSIONS) {
    try {
      const endpoint = API_BASE + "/" + version + "?url=" + encodeURIComponent(url);
      const response = await fetch(endpoint, {
        method: "GET",
        headers: { "Accept": "application/json" },
        signal: AbortSignal.timeout(45000)
      });
      if (!response.ok) {
        failures.push(version + ":HTTP_" + response.status);
        continue;
      }
      const data = await response.json();
      if (!data || String(data.status || "").toLowerCase() !== "success") {
        failures.push(version + ":NOT_SUCCESS");
        continue;
      }
      const items = Array.isArray(data.files) && data.files.length ? data.files : [data];
      const usable = items.map((file) => ({
        title: String(file.title || data.title || "TeraBox video").slice(0, 180),
        size: String(file.size || data.size || "Unknown").slice(0, 40),
        size_bytes: Number(file.size_bytes || data.size_bytes || 0),
        download_url: file.download_url || data.download_url,
        download_urls: [...new Set([
          file.download_url, data.download_url,
          file.fast_stream_url, data.fast_stream_url,
          file.direct_link, data.direct_link,
          file.stream_url, data.stream_url
        ].filter((candidate) => validHttps(candidate) && !/\\.m3u8(?:$|[?#])/i.test(candidate)))],
        thumbnail: file.thumbnail || data.thumbnail
      })).filter((file) => file.download_urls.length);
      if (!usable.length) {
        failures.push(version + ":NO_DOWNLOAD_URL");
        continue;
      }
      return { version, items: usable };
    } catch (error) {
      failures.push(version + ":" + (error && error.name === "TimeoutError" ? "TIMEOUT" : "FETCH_ERROR"));
    }
  }
  const error = new Error("ALL_PROVIDERS_FAILED");
  error.details = failures.join(",");
  throw error;
}

function telegramApiUrl(method) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("BOT_TOKEN_NOT_CONFIGURED");
  return "https://api.telegram.org/bot" + token + "/" + method;
}

async function readTelegramResult(response) {
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.ok !== true) {
    const error = new Error("TELEGRAM_SEND_FAILED");
    error.telegramDescription = String(data && data.description || "Telegram HTTP " + response.status).slice(0, 300);
    error.telegramCode = data && data.error_code || response.status;
    throw error;
  }
  return data;
}

async function telegramCall(method, payload) {
  const response = await fetch(telegramApiUrl(method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60000)
  });
  return readTelegramResult(response);
}

function safeFilename(title) {
  let name = String(title || "terabox-video").replace(/[\\/:*?"<>|\x00-\x1F]/g, "_").trim();
  if (!/\.(mp4|mov|mkv|webm)$/i.test(name)) name += ".mp4";
  return name.slice(0, 120);
}

async function downloadForTelegram(item) {
  const declaredSize = Number(item.size_bytes || 0);
  const maxBytes = 50 * 1024 * 1024;
  if (declaredSize > maxBytes) throw new Error("FILE_TOO_LARGE");

  const candidates = item.download_urls && item.download_urls.length
    ? item.download_urls
    : [item.download_url].filter(Boolean);
  const failures = [];

  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate, {
        method: "GET",
        headers: {
          "Accept": "video/*,application/octet-stream,*/*",
          "Referer": "https://www.terabox.com/"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(180000)
      });
      if (!response.ok) {
        failures.push("HTTP_" + response.status);
        continue;
      }

      const contentType = String(response.headers.get("content-type") || "").toLowerCase();
      const finalUrl = response.url || candidate;
      const contentLength = Number(response.headers.get("content-length") || 0);
      if (contentLength > maxBytes) throw new Error("FILE_TOO_LARGE");
      if (/text\/html|application\/json|mpegurl|vnd\.apple\.mpegurl/.test(contentType) ||
          /\.m3u8(?:$|[?#])/i.test(finalUrl)) {
        failures.push("NON_VIDEO_RESPONSE");
        continue;
      }

      const bytes = await response.arrayBuffer();
      if (!bytes.byteLength) {
        failures.push("EMPTY_RESPONSE");
        continue;
      }
      if (bytes.byteLength > maxBytes) throw new Error("FILE_TOO_LARGE");

      // Accept common video containers; do not upload an HTML/error page as an MP4.
      const view = new DataView(bytes);
      const isMp4 = bytes.byteLength >= 12 &&
        String.fromCharCode(view.getUint8(4), view.getUint8(5), view.getUint8(6), view.getUint8(7)) === "ftyp";
      const isWebm = bytes.byteLength >= 4 &&
        view.getUint32(0) === 0x1A45DFA3;
      const isAvi = bytes.byteLength >= 12 &&
        String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)) === "RIFF" &&
        String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11)) === "AVI ";
      const isVideoMime = contentType.startsWith("video/");
      if (!isMp4 && !isWebm && !isAvi && !isVideoMime) {
        failures.push("UNKNOWN_FILE_CONTENT");
        continue;
      }

      return new Blob([bytes], {
        type: isVideoMime ? contentType : (isWebm ? "video/webm" : isAvi ? "video/x-msvideo" : "video/mp4")
      });
    } catch (error) {
      if (error.message === "FILE_TOO_LARGE") throw error;
      failures.push(error.name === "TimeoutError" ? "TIMEOUT" : "FETCH_ERROR");
    }
  }

  const error = new Error(failures.includes("NON_VIDEO_RESPONSE") || failures.includes("UNKNOWN_FILE_CONTENT")
    ? "PROVIDER_RETURNED_NON_VIDEO"
    : failures.includes("EMPTY_RESPONSE") ? "EMPTY_DOWNLOAD" : "PROVIDER_DOWNLOAD_FAILED");
  error.details = failures.join(",");
  throw error;
}

async function uploadVideoToTelegram(chatId, item, caption) {
  const blob = await downloadForTelegram(item);
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("video", blob, safeFilename(item.title));
  form.append("caption", caption.slice(0, 1024));
  form.append("supports_streaming", "true");
  const response = await fetch(telegramApiUrl("sendVideo"), {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(180000)
  });
  return readTelegramResult(response);
}

async function sendFiles(chatId, items) {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const caption = "🎬 " + item.title + "\n📦 Size: " + item.size +
      "\n\nDownloaded via KAP TeraBox Downloader.";
    try {
      // Telegram can fetch remote URLs only up to its URL-fetch limit. If it rejects the URL,
      // download the actual file on Vercel and upload it as multipart instead.
      await telegramCall("sendVideo", {
        chat_id: chatId,
        video: item.download_url,
        caption: caption.slice(0, 1024),
        supports_streaming: true
      });
    } catch (urlError) {
      console.error("[KAP] Telegram URL send failed; trying multipart fallback", {
        error: urlError.message,
        telegramDescription: urlError.telegramDescription || null,
        telegramCode: urlError.telegramCode || null,
        declaredSize: item.size_bytes || null
      });
      try {
        await uploadVideoToTelegram(chatId, item, caption);
      } catch (uploadError) {
        uploadError.message = uploadError.message || "MULTIPART_UPLOAD_FAILED";
        uploadError.urlSendError = urlError.telegramDescription || urlError.message;
        throw uploadError;
      }
    }
  }
}

async function sendMessage(chatId, text) {
  try { await telegramCall("sendMessage", { chat_id: chatId, text }); } catch (_) {}
}

async function processDownload(chatId, url) {
  try {
    const result = await resolveTeraBox(url);
    await sendFiles(chatId, result.items);
  } catch (error) {
    const code = error && error.message ? error.message : "UNKNOWN";
    const messages = {
      ALL_PROVIDERS_FAILED: "❌ TeraBox link process nahi ho paya. Link expired, private, invalid ya API temporarily unavailable ho sakti hai. Thodi der baad try karein.",
      BOT_TOKEN_NOT_CONFIGURED: "⚙️ Bot service setup incomplete hai. Admin ko contact karein.",
      TELEGRAM_SEND_FAILED: "❌ Telegram video send fail hua. Admin ko error details bhej di gayi hain.",
      FILE_TOO_LARGE: "❌ Video 50 MB se bada hai. Telegram Bot API ki upload limit ke karan ise send nahi kar sakte.",
      PROVIDER_RETURNED_NON_VIDEO: "❌ TeraBox provider ne video file ke badle webpage/stream response diya. Dusra public link try karein.",
      EMPTY_DOWNLOAD: "❌ TeraBox se empty file mili. Link dobara check karke try karein."
    };
    console.error("[KAP] Download delivery failed", {
      code,
      details: error.details || null,
      telegramDescription: error.telegramDescription || null,
      telegramCode: error.telegramCode || null,
      urlSendError: error.urlSendError || null
    });
    await sendMessage(chatId, messages[code] || "❌ Download failed (" + String(code).slice(0, 80) + "). Please try again later.");
    const admin = process.env.ADMIN_CHAT_ID;
    if (admin) await sendMessage(admin, "⚠️ KAP TeraBox backend error: " + code + (error.details ? "\n" + error.details : "") + (error.telegramDescription ? "\nTelegram: " + error.telegramDescription : "") + (error.urlSendError ? "\nURL send: " + error.urlSendError : ""));
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  const expected = process.env.BOT_SHARED_SECRET;
  const supplied = req.headers["x-bot-secret"];
  if (!expected || !supplied || supplied !== expected) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const url = typeof body.url === "string" ? body.url.trim() : "";
  const chatId = body.chat_id;
  if (!url || url.length > MAX_URL_LENGTH || !isTeraBoxUrl(url)) return res.status(400).json({ ok: false, error: "INVALID_OR_UNSUPPORTED_TERABOX_URL" });
  if (chatId === undefined || chatId === null || !/^-?\d+$/.test(String(chatId))) return res.status(400).json({ ok: false, error: "INVALID_CHAT_ID" });
  if (!process.env.TELEGRAM_BOT_TOKEN) return res.status(503).json({ ok: false, error: "BOT_TOKEN_NOT_CONFIGURED" });
  waitUntil(processDownload(String(chatId), url));
  return res.status(202).json({ ok: true, accepted: true, provider: "TeraBox", message: "Download queued" });
};

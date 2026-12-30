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
        thumbnail: file.thumbnail || data.thumbnail
      })).filter((file) => validHttps(file.download_url));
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

async function telegramCall(method, payload) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("BOT_TOKEN_NOT_CONFIGURED");
  const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.ok !== true) {
    const description = data && data.description ? String(data.description) : "";
    const error = new Error("TELEGRAM_SEND_FAILED");
    error.telegramDescription = description.slice(0, 300);
    throw error;
  }
  return data;
}

async function sendFiles(chatId, items) {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const caption = "🎬 " + item.title + "\n📦 Size: " + item.size +
      "\n\nDownloaded via KAP TeraBox Downloader.";
    try {
      await telegramCall("sendVideo", {
        chat_id: chatId,
        video: item.download_url,
        caption: caption.slice(0, 1024),
        supports_streaming: true
      });
    } catch (error) {
      // Telegram remote URL fetch can fail for some providers. Do not send HLS stream_url as a video.
      throw error;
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
      TELEGRAM_SEND_FAILED: "❌ Video Telegram par send nahi ho paya. File size ya provider download URL ki wajah se issue ho sakta hai."
    };
    await sendMessage(chatId, messages[code] || "❌ Download failed. Please try a valid public TeraBox share link.");
    const admin = process.env.ADMIN_CHAT_ID;
    if (admin) await sendMessage(admin, "⚠️ KAP TeraBox backend error: " + code + (error.details ? "\n" + error.details : "") + (error.telegramDescription ? "\n" + error.telegramDescription : ""));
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
  if (chatId === undefined || chatId === null || !/^-?\\d+$/.test(String(chatId))) return res.status(400).json({ ok: false, error: "INVALID_CHAT_ID" });
  if (!process.env.TELEGRAM_BOT_TOKEN) return res.status(503).json({ ok: false, error: "BOT_TOKEN_NOT_CONFIGURED" });
  waitUntil(processDownload(String(chatId), url));
  return res.status(202).json({ ok: true, accepted: true, provider: "TeraBox", message: "Download queued" });
};

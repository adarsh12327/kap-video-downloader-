/*CMD
  command: *
  help: Download a public TeraBox share link
  need_reply: false
  auto_retry_time:
  answer:
  keyboard:
CMD*/

var rawText = String(message || params || "").trim();
if (!rawText) return;
var match = rawText.match(/https?:\\/\\/[^\\s]+/i);
if (!match) return;
var videoUrl = match[0].replace(/[),.!?]+$/, "");
var hostMatch = videoUrl.match(/^https:\\/\\/([^\\/?#]+)/i);
if (!hostMatch || hostMatch[1].indexOf("@") !== -1) {
  Bot.sendMessage("❌ Please send a valid public TeraBox share link.");
  return;
}
var hostname = hostMatch[1].toLowerCase().replace(/:[0-9]+$/, "");
var domains = ["terabox.com", "1024terabox.com", "teraboxapp.com", "terabox.in", "4funbox.com", "mirrobox.com", "nephobox.com", "teraboxlink.com"];
var allowed = false;
for (var i = 0; i < domains.length; i++) {
  if (hostname === domains[i] || hostname.slice(-(domains[i].length + 1)) === "." + domains[i]) { allowed = true; break; }
}
if (!allowed) {
  Bot.sendMessage("❌ Only TeraBox share links are supported. Use /help for instructions.");
  return;
}
if (!chat || !user) return;
var backendUrl = String(Bot.getProperty("BACKEND_URL") || "").trim().replace(/\\/+$/, "");
var sharedSecret = String(Bot.getProperty("BACKEND_SHARED_SECRET") || "").trim();
if (!backendUrl || !sharedSecret) {
  Bot.sendMessage("⚙️ Downloader setup incomplete hai. Please contact admin.");
  return;
}
HTTP.post({
  url: backendUrl + "/api/download",
  headers: { "Content-Type": "application/json", "X-Bot-Secret": sharedSecret },
  body: { url: videoUrl, chat_id: String(chat.chatid) },
  success: "/backend-accepted",
  error: "/backend-request-failed"
});
Bot.sendMessage("⏳ TeraBox link received! Video process ho raha hai. Please wait…");

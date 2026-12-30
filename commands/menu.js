/*CMD
  command: /menu
  help: Main menu
  need_reply: false
  auto_retry_time:
  answer:
  keyboard:
  aliases: /home
CMD*/

Bot.sendInlineKeyboard([
  { title: "📖 How to Use", command: "/help" },
  { title: "ℹ️ About", command: "/about" },
  { title: "🔐 Privacy", command: "/privacy" }
], "🎬 *KAP TERABOX DOWNLOADER*\n\nSend a public TeraBox share link directly in this chat. The bot will process it and send the video here.");

/*CMD
  command: /start
  help: Start KAP TeraBox Downloader
  need_reply: false
  auto_retry_time:
  answer:
  keyboard:
CMD*/

var firstName = user && user.first_name ? user.first_name : "there";
Bot.sendInlineKeyboard([
  { title: "📖 How to Use", command: "/help" },
  { title: "ℹ️ About", command: "/about" },
  { title: "🔐 Privacy", command: "/privacy" }
], "👋 *Welcome to KAP TeraBox Downloader, " + firstName + "!*\n\n📎 Send a public TeraBox share link directly here.\n\n⏳ The bot will process the link and send the video in this chat.\n\n⚠️ Use only videos you own or are authorized to download.");

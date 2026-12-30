/*CMD
  command: /help
  help: Usage instructions
  need_reply: false
  auto_retry_time:
  answer:
  keyboard:
  aliases: /how
CMD*/

Bot.sendInlineKeyboard([
  { title: "🏠 Main Menu", command: "/menu" },
  { title: "ℹ️ About", command: "/about" }
], "📖 *How to use KAP TeraBox Downloader*\n\n1. Open TeraBox and copy a public share link.\n2. Paste the link directly into this bot chat.\n3. Wait while the bot checks the available TeraBox API versions (v3, v4, v5, v6).\n4. The bot sends the returned downloadable video to this chat.\n\n*Examples of accepted links*\n• https://www.terabox.com/s/...\n• https://terabox.com/s/...\n\nPrivate, expired or inaccessible links may fail. Never send passwords, OTPs or account cookies. Only download content you own or have permission to use.");

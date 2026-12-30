/*CMD
  command: /status
  help: Service status information
  need_reply: false
  auto_retry_time:
  answer:
  keyboard:
  aliases: /health
CMD*/

Bot.sendMessage("📊 *KAP TeraBox Downloader*\n\n🟢 TeraBox-only backend deployed on Vercel.\n🟢 API fallback chain configured: v3 → v4 → v5 → v6.\n🟡 End-to-end Telegram video delivery test is pending.\n\nA successful deployment does not guarantee that every TeraBox link can be delivered.");

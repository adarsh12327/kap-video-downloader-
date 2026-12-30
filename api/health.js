module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    ok: true,
    service: "KAP TeraBox Downloader API",
    provider: "TeraBox API fallback",
    versions: ["teraboxv3", "teraboxv4", "teraboxv5", "teraboxv6"],
    mode: "telegram-background"
  });
};

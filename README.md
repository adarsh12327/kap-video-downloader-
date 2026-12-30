# KAP TeraBox Downloader

A TeraBox-only Telegram bot source for Bots.Business (BB), with a Vercel serverless backend. The bot accepts public TeraBox share links and sends the resulting downloadable file to the user's Telegram chat.

## Architecture

1. Bots.Business catches a message containing a link and validates that it belongs to an accepted TeraBox domain.
2. BB sends the link and Telegram chat ID to `POST /api/download`, authenticated with `X-Bot-Secret`.
3. Vercel tries the supplied TeraBox API endpoints in order: `teraboxv3`, `teraboxv4`, `teraboxv5`, then `teraboxv6`.
4. The backend reads the API's `files[]` array (or top-level result), selects valid HTTPS `download_url` values, and asks Telegram to send each file as a video.
5. If all providers fail, the user receives a readable error message.

## TeraBox API response

The parser expects a JSON object with `status: "success"` and either a top-level `download_url` or a `files[]` array containing `download_url`. It uses `title` and `size` for the Telegram caption. `stream_url` and HLS quality URLs are deliberately not sent as MP4 videos.

API base URL: `https://downloader.froxtdevil.workers.dev`

## Vercel environment variables

Set these in Vercel Project Settings → Environment Variables:

- `TELEGRAM_BOT_TOKEN` — BotFather token for this Telegram bot.
- `BOT_SHARED_SECRET` — long random secret used to authenticate BB requests.
- `ADMIN_CHAT_ID` — optional Telegram chat ID for backend error alerts.

No FastSaver API key is required. Never commit bot tokens or shared secrets to GitHub.

## Bots.Business bot properties

Set these properties in BB after the GitHub project is complete and ready to sync:

- `BACKEND_URL` — deployed Vercel project URL, without a trailing slash.
- `BACKEND_SHARED_SECRET` — exactly the same value as Vercel's `BOT_SHARED_SECRET`.

## API routes

- `GET /api/health` — returns service identity and configured API fallback versions.
- `POST /api/download` — authenticated download request. JSON body: `{ "url": "https://www.terabox.com/s/...", "chat_id": "123456789" }`. Responds HTTP 202 after scheduling background work.

## Important limitations

- The API endpoints are third-party services. Their uptime, response schema, download-link expiry and file access are outside this repository's control.
- Telegram must be able to fetch the returned `download_url`. The backend intentionally uses `download_url`, not `stream_url` or `.m3u8` quality links.
- Very large files or temporary URLs may be rejected by Telegram. The supplied API sample showed a 33.01 MB file, but actual Telegram delivery must be tested after deployment.
- API v3→v4→v5→v6 fallback is sequential and continues when an endpoint errors, returns non-success, or has no valid HTTPS download URL.
- No private-account, login, cookie, DRM, paywall or access-control bypass is implemented.

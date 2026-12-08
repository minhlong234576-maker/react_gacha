import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import {
  ApiError,
  DB_PATH,
  addItemToCaseTx,
  addMusicTrack,
  addTrackToMusicRoom,
  addTrackToPlaylist,
  applyToBuildJob,
  assertChatRoomAccess,
  cancelBuildJob,
  claimBonusTx,
  claimInventoryForWithdrawTx,
  clearCaseItemsTx,
  completeBuildJobTx,
  controlMusicRoomPlayback,
  createBuildJob,
  createCaseTx,
  createChatEmote,
  createChatMessage,
  createMemoryEntry,
  createMusicPlaylist,
  createMusicRoom,
  createPrivateChatRoom,
  decideBuildApplication,
  deleteCaseTx,
  deleteChatEmote,
  deleteChatMessage,
  deleteMemoryEntry,
  deleteMusicPlaylist,
  deleteMusicRoom,
  deleteMusicTrack,
  getAdminAuditLogs,
  getCases,
  getDrops,
  getMusicRoomDetail,
  getOrCreateDmRoom,
  getPlayerBrief,
  getPlayerState,
  getPublicProfile,
  hasLocalPlayer,
  isLocalPlayerAdmin,
  inviteUserToMusicRoom,
  inviteUserToPrivateRoom,
  joinMusicRoom,
  joinPrivateRoomByCode,
  leaveMusicRoom,
  listAllPlayers,
  listBuildJobs,
  listChatEmotes,
  listChatMessages,
  listChatRoomsForUser,
  listChatUsers,
  listCommunityProfiles,
  listMemories,
  listMusicPlaylistsForUser,
  listMusicRoomsForUser,
  listMusicTracksForUser,
  logAdminAction,
  normalizeCaseChancesTx,
  openCaseTx,
  parseMusicLink,
  playBattleTx,
  restoreWithdrawnInventoryTx,
  removeItemFromCaseTx,
  removeTrackFromMusicRoom,
  removeTrackFromPlaylist,
  sellAllInventoryTx,
  sellInventoryTx,
  setAllCasesRtpTx,
  setCaseRtpTx,
  spinRouletteTx,
  syncPlayerFromRemote,
  toggleMemoryLike,
  updateCaseItemTx,
  updateCasePriceTx,
  updatePlayerProfile,
  upgradeItemsTx,
  withdrawBuildApplication,
} from "./db.mjs";
import {
  authenticateWithPikaMC,
  fetchLiveServerStats,
  fetchNexoCatalog,
  fetchPlayerBalance,
  getAdminDirectorySummary,
  giveItemInGame,
  hasPendingEconomySync,
  isBalanceFresh,
  markBalanceSynced,
  queueEconomyDelta,
  resolvePlayerRole,
  sendServerCommand,
  warmPikaCaches,
} from "./pikamc.mjs";
import { attachVoiceWebSocketServer } from "./voiceWs.mjs";

const PORT = Number(process.env.JV_API_PORT || 8787);
const HOST = "127.0.0.1";
const SESSION_SECRET =
  process.env.JV_SESSION_SECRET ||
  crypto.createHash("sha256").update(process.env.PIKAMC_API_KEY || "jv_dev_secret").digest("hex");
const COOKIE_NAME = "jv_session";
const UPLOAD_DIR = path.resolve(path.dirname(DB_PATH), "uploads", "memories");
const CHAT_UPLOAD_DIR = path.resolve(path.dirname(DB_PATH), "uploads", "chat");
const EMOTE_UPLOAD_DIR = path.resolve(path.dirname(DB_PATH), "uploads", "emotes");
const BLUEPRINT_UPLOAD_DIR = path.resolve(path.dirname(DB_PATH), "uploads", "blueprints");
const AVATAR_UPLOAD_DIR = path.resolve(path.dirname(DB_PATH), "uploads", "avatars");
const BANNER_UPLOAD_DIR = path.resolve(path.dirname(DB_PATH), "uploads", "banners");
const DIST_DIR = path.resolve(path.dirname(DB_PATH), "..", "dist");
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB for photos & videos
const MAX_CHAT_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB for chat photos & videos
const MAX_EMOTE_BYTES = 5 * 1024 * 1024; // 5 MB for custom static/animated emotes
const MAX_BLUEPRINT_BYTES = 15 * 1024 * 1024; // 15 MB for house blueprint images
const MAX_AVATAR_BYTES = 10 * 1024 * 1024; // 10 MB for profile avatars
const MAX_BANNER_BYTES = 20 * 1024 * 1024; // 20 MB for profile banners (supports animated GIFs)

const sseClients = new Map();
let cachedEmotesRef = null;
let cachedEmotesEtag = "";

function getChatEmotesHttpCache(emotes) {
  if (cachedEmotesRef !== emotes) {
    cachedEmotesRef = emotes;
    const hash = crypto
      .createHash("sha1")
      .update(emotes.map((e) => `${e.id}:${e.createdAt}`).join("|"))
      .digest("hex")
      .slice(0, 16);
    cachedEmotesEtag = `W/"emotes-${hash}"`;
  }
  return cachedEmotesEtag;
}

function broadcastChatEvent(eventName, payload, recipients = null) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  if (recipients === null) {
    for (const sockets of sseClients.values()) {
      for (const clientRes of sockets) {
        try {
          clientRes.write(frame);
        } catch {
          /* ignore broken pipe */
        }
      }
    }
    return;
  }
  const targetKeys = new Set(recipients.map((u) => String(u || "").toLowerCase()).filter(Boolean));
  for (const key of targetKeys) {
    const sockets = sseClients.get(key);
    if (!sockets) continue;
    for (const clientRes of sockets) {
      try {
        clientRes.write(frame);
      } catch {
        /* ignore broken pipe */
      }
    }
  }
}

const AVATAR_EXT_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
};

const AVATAR_MIME_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "image/bmp": ".bmp",
  "image/svg+xml": ".svg",
};

const MEDIA_EXT_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".ogv": "video/ogg",
  ".ogg": "video/ogg",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".3gp": "video/3gpp",
};

const MIME_DEFAULT_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "image/bmp": ".bmp",
  "image/svg+xml": ".svg",
  "image/heic": ".heic",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/ogg": ".ogv",
  "video/x-matroska": ".mkv",
  "video/x-msvideo": ".avi",
  "video/3gpp": ".3gp",
};

const VIDEO_EXTS = new Set([".mp4", ".m4v", ".webm", ".mov", ".ogv", ".ogg", ".mkv", ".avi", ".3gp"]);

function normalizeExternalMedia(rawUrl, preferredType) {
  const trimmed = String(rawUrl || "").trim();
  if (trimmed.startsWith("/api/memories/media/") || trimmed.startsWith("/static/")) {
    return { mediaUrl: trimmed, mediaType: preferredType || "image" };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiError(400, "INVALID_URL", "Đường dẫn media không hợp lệ.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ApiError(400, "INVALID_URL", "Chỉ hỗ trợ đường dẫn http hoặc https.");
  }

  // Convert YouTube watch / short / youtu.be URLs into embed URLs
  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
    let vid = "";
    if (host === "youtu.be") {
      vid = parsed.pathname.replace(/^\/+/, "").split("/")[0];
    } else if (parsed.pathname.startsWith("/shorts/")) {
      vid = parsed.pathname.split("/")[2] || "";
    } else if (parsed.pathname.startsWith("/embed/")) {
      vid = parsed.pathname.split("/")[2] || "";
    } else {
      vid = parsed.searchParams.get("v") || "";
    }
    if (vid && /^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
      return { mediaUrl: `https://www.youtube.com/embed/${vid}`, mediaType: "embed" };
    }
  }
  if (host === "vimeo.com") {
    const id = parsed.pathname.replace(/^\/+/, "").split("/")[0];
    if (/^\d+$/.test(id)) {
      return { mediaUrl: `https://player.vimeo.com/video/${id}`, mediaType: "embed" };
    }
  }

  const ext = path.extname(parsed.pathname).toLowerCase();
  if (preferredType === "video" || VIDEO_EXTS.has(ext)) {
    return { mediaUrl: trimmed, mediaType: "video" };
  }
  return { mediaUrl: trimmed, mediaType: preferredType || "image" };
}

function serveStreamedMediaFile(req, res, baseDir, rawName, notFoundMsg = "Không tìm thấy tệp media.") {
  let decoded = "";
  try {
    decoded = decodeURIComponent(rawName || "");
  } catch {
    return sendJson(res, 400, { error: { code: "INVALID_PATH", message: "Tên tệp không hợp lệ." } });
  }
  const safeName = path.basename(decoded);
  if (!safeName || safeName !== decoded || safeName.includes("..")) {
    return sendJson(res, 400, { error: { code: "INVALID_PATH", message: "Tên tệp không hợp lệ." } });
  }
  const fullPath = path.join(baseDir, safeName);
  if (!fs.existsSync(fullPath)) {
    return sendJson(res, 404, { error: { code: "NOT_FOUND", message: notFoundMsg } });
  }

  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_EXT_MIME[ext] || "application/octet-stream";
  const baseHeaders = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (ext === ".svg") {
    baseHeaders["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      return res.end();
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (start >= stat.size || start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      return res.end();
    }
    res.writeHead(206, {
      ...baseHeaders,
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Content-Length": end - start + 1,
    });
    return fs.createReadStream(fullPath, { start, end }).pipe(res);
  }

  res.writeHead(200, { ...baseHeaders, "Content-Length": stat.size });
  return fs.createReadStream(fullPath).pipe(res);
}

async function handleRawMediaUpload(req, { dir, prefix, maxBytes, maxLabel, urlPrefix }) {
  fs.mkdirSync(dir, { recursive: true });
  const rawContentType = String(req.headers["content-type"] || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const rawNameHeader = decodeURIComponent(String(req.headers["x-file-name"] || "media"));
  const origExt = path.extname(path.basename(rawNameHeader)).toLowerCase();

  let ext = origExt && MEDIA_EXT_MIME[origExt] ? origExt : MIME_DEFAULT_EXT[rawContentType] || "";
  if (!ext) {
    if (rawContentType.startsWith("video/")) ext = ".mp4";
    else if (rawContentType.startsWith("image/")) ext = ".png";
    else {
      throw new ApiError(
        400,
        "UNSUPPORTED_MEDIA",
        "Định dạng tệp chưa được hỗ trợ. Hãy chọn tệp ảnh hoặc video (PNG, JPG, WebP, GIF, AVIF, SVG, MP4, WebM, MOV, MKV...).",
      );
    }
  }

  const mediaType =
    VIDEO_EXTS.has(ext) || rawContentType.startsWith("video/") ? "video" : "image";
  const mimeType = rawContentType || MEDIA_EXT_MIME[ext] || "application/octet-stream";
  const savedName = `${prefix}_${Date.now()}_${crypto.randomBytes(5).toString("hex")}${ext}`;
  const fullPath = path.join(dir, savedName);

  let total = 0;
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(fullPath);
    let aborted = false;
    req.on("data", (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        out.destroy();
        fs.unlink(fullPath, () => {});
        reject(new ApiError(413, "PAYLOAD_TOO_LARGE", `Tệp quá lớn (tối đa ${maxLabel}).`));
        return;
      }
      out.write(chunk);
    });
    req.on("end", () => {
      if (!aborted) out.end();
    });
    req.on("error", (err) => {
      aborted = true;
      out.destroy();
      fs.unlink(fullPath, () => {});
      reject(err);
    });
    out.on("finish", resolve);
    out.on("error", (err) => {
      fs.unlink(fullPath, () => {});
      reject(err);
    });
  });

  if (total === 0) {
    fs.unlink(fullPath, () => {});
    throw new ApiError(400, "EMPTY_FILE", "Tệp tải lên rỗng.");
  }

  return {
    fileName: savedName,
    mediaUrl: `${urlPrefix}/${encodeURIComponent(savedName)}`,
    mediaType,
    mimeType,
    size: total,
  };
}

function serveProfileImageFile(req, res, rawName, baseDir, notFoundMsg) {
  let decoded = "";
  try {
    decoded = decodeURIComponent(rawName || "");
  } catch {
    return sendJson(res, 400, { error: { code: "INVALID_PATH", message: "Tên tệp không hợp lệ." } });
  }
  const safeName = path.basename(decoded);
  if (!safeName || safeName !== decoded || safeName.includes("..")) {
    return sendJson(res, 400, { error: { code: "INVALID_PATH", message: "Tên tệp không hợp lệ." } });
  }
  const fullPath = path.join(baseDir, safeName);
  if (!fs.existsSync(fullPath)) {
    return sendJson(res, 404, { error: { code: "NOT_FOUND", message: notFoundMsg } });
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = AVATAR_EXT_MIME[ext] || "application/octet-stream";
  const headers = {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (ext === ".svg") {
    headers["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
  }
  res.writeHead(200, headers);
  return fs.createReadStream(fullPath).pipe(res);
}

async function handleProfileImageUpload(
  req,
  { dir, prefix, maxBytes, maxLabel, routePrefix, allowGif = true },
) {
  fs.mkdirSync(dir, { recursive: true });
  const rawContentType = String(req.headers["content-type"] || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const rawNameHeader = decodeURIComponent(String(req.headers["x-file-name"] || prefix));
  const origExt = path.extname(path.basename(rawNameHeader)).toLowerCase();

  if (!allowGif && (rawContentType === "image/gif" || origExt === ".gif")) {
    throw new ApiError(
      400,
      "UNSUPPORTED_MEDIA",
      "Ảnh đại diện chỉ hỗ trợ ảnh tĩnh (PNG, JPG, WebP, AVIF, BMP, SVG), không hỗ trợ ảnh GIF.",
    );
  }

  let ext = origExt && AVATAR_EXT_MIME[origExt] ? origExt : AVATAR_MIME_EXT[rawContentType] || "";
  if (!ext) {
    if (rawContentType.startsWith("image/")) ext = ".png";
    else {
      throw new ApiError(
        400,
        "UNSUPPORTED_MEDIA",
        allowGif
          ? "Banner chỉ hỗ trợ ảnh tĩnh hoặc GIF động (GIF, PNG, JPG, WebP, AVIF, BMP, SVG)."
          : "Ảnh đại diện chỉ hỗ trợ ảnh tĩnh (PNG, JPG, WebP, AVIF, BMP, SVG), không hỗ trợ ảnh GIF.",
      );
    }
  }

  const mimeType = rawContentType || AVATAR_EXT_MIME[ext] || "image/png";
  const savedName = `${prefix}_${Date.now()}_${crypto.randomBytes(5).toString("hex")}${ext}`;
  const fullPath = path.join(dir, savedName);

  let total = 0;
  let headerChecked = false;
  let headBuf = Buffer.alloc(0);
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(fullPath);
    let aborted = false;
    req.on("data", (chunk) => {
      if (aborted) return;
      if (!allowGif && !headerChecked) {
        headBuf = Buffer.concat([headBuf, chunk.subarray(0, Math.max(0, 6 - headBuf.length))]);
        if (headBuf.length >= 6) {
          headerChecked = true;
          const sig = headBuf.subarray(0, 6).toString("ascii");
          if (sig === "GIF87a" || sig === "GIF89a") {
            aborted = true;
            out.destroy();
            fs.unlink(fullPath, () => {});
            reject(
              new ApiError(
                400,
                "UNSUPPORTED_MEDIA",
                "Ảnh đại diện chỉ hỗ trợ ảnh tĩnh (không hỗ trợ ảnh GIF).",
              ),
            );
            return;
          }
        }
      }
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        out.destroy();
        fs.unlink(fullPath, () => {});
        reject(new ApiError(413, "PAYLOAD_TOO_LARGE", `Tệp quá lớn (tối đa ${maxLabel}).`));
        return;
      }
      out.write(chunk);
    });
    req.on("end", () => {
      if (!aborted) out.end();
    });
    req.on("error", (err) => {
      aborted = true;
      out.destroy();
      fs.unlink(fullPath, () => {});
      reject(err);
    });
    out.on("finish", resolve);
    out.on("error", (err) => {
      fs.unlink(fullPath, () => {});
      reject(err);
    });
  });

  if (total === 0) {
    fs.unlink(fullPath, () => {});
    throw new ApiError(400, "EMPTY_FILE", "Tệp ảnh rỗng.");
  }

  return {
    fileName: savedName,
    url: `${routePrefix}/${encodeURIComponent(savedName)}`,
    mimeType,
    size: total,
  };
}

function signSession(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + 7 * 24 * 3600 * 1000 }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed?.u || parsed.exp < Date.now()) return null;
    return String(parsed.u);
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function getSessionUsername(req) {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

function requireSessionUser(req, bodyUsername) {
  const sessionUser = getSessionUsername(req);
  if (!sessionUser) {
    throw new ApiError(401, "UNAUTHORIZED", "Phiên đăng nhập hết hạn hoặc chưa đăng nhập.");
  }
  if (bodyUsername && bodyUsername.toLowerCase() !== sessionUser.toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Không có quyền thao tác trên tài khoản khác.");
  }
  return sessionUser;
}

async function requireAdminSession(req) {
  const sessionUser = getSessionUsername(req);
  if (!sessionUser) {
    throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập để truy cập trang quản trị.");
  }
  const roleInfo = await resolvePlayerRole(sessionUser);
  if (roleInfo.role !== "admin") {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Chỉ tài khoản Admin / OP trên server mới có quyền truy cập.",
    );
  }
  return { username: sessionUser, roleInfo };
}

function sendJson(res, status, data, extraHeaders = {}) {
  const raw = Buffer.from(JSON.stringify(data), "utf8");
  if (res._acceptsGzip && raw.length >= 1024) {
    const gz = zlib.gzipSync(raw, { level: 5 });
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Encoding": "gzip",
      Vary: "Accept-Encoding",
      "Content-Length": gz.length,
      ...extraHeaders,
    });
    res.end(gz);
    return;
  }
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": raw.length,
    ...extraHeaders,
  });
  res.end(raw);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1024 * 1024) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Payload quá lớn.");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "JSON không hợp lệ.");
  }
}

async function resolveMusicMetadata(parsed) {
  let oembedUrl = "";
  if (parsed.provider === "youtube") {
    oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.sourceUrl)}&format=json`;
  } else if (parsed.provider === "soundcloud") {
    oembedUrl = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(parsed.sourceUrl)}`;
  } else if (parsed.provider === "spotify") {
    oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.sourceUrl)}`;
  }
  if (!oembedUrl) {
    return {
      title: parsed.defaultTitle,
      artist: "",
      thumbnailUrl: parsed.thumbnailUrl || "",
    };
  }
  try {
    const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawTitle = String(data?.title || "").trim();
    const rawArtist = String(data?.author_name || "").replace(/\s*-\s*Topic$/i, "").trim();
    const thumb = String(data?.thumbnail_url || parsed.thumbnailUrl || "").trim();
    return {
      title: rawTitle || parsed.defaultTitle,
      artist: rawArtist,
      thumbnailUrl: thumb,
    };
  } catch {
    return {
      title: parsed.defaultTitle,
      artist: "",
      thumbnailUrl: parsed.thumbnailUrl || "",
    };
  }
}

const musicRoomSseClients = new Map();

function getActiveRoomListeners(roomId) {
  const clients = musicRoomSseClients.get(roomId);
  if (!clients || !clients.size) return [];
  const unique = new Set();
  for (const entry of clients) {
    if (entry?.username) unique.add(entry.username);
  }
  return [...unique].sort((a, b) => a.localeCompare(b));
}

function attachRoomListeners(detail) {
  if (!detail?.room?.id) return detail;
  return {
    ...detail,
    activeListeners: getActiveRoomListeners(detail.room.id),
    serverNow: Date.now(),
  };
}

function broadcastMusicRoomState(roomId, detail) {
  const clients = musicRoomSseClients.get(roomId);
  if (!clients || !clients.size) return;
  const payload = attachRoomListeners(detail);
  const frame = `event: room_state\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    try {
      client.res.write(frame);
    } catch {
      /* ignore broken pipe */
    }
  }
}

function broadcastMusicRoomDeleted(roomId) {
  const clients = musicRoomSseClients.get(roomId);
  if (!clients || !clients.size) return;
  const frame = `event: room_deleted\ndata: ${JSON.stringify({ roomId })}\n\n`;
  for (const client of clients) {
    try {
      client.res.write(frame);
    } catch {
      /* ignore broken pipe */
    }
  }
}

const bgSyncInFlight = new Set();
let cachedCasesRef = null;
let cachedCasesEtag = "";

function getCasesEtag(cases) {
  if (cachedCasesRef !== cases || !cachedCasesEtag) {
    cachedCasesRef = cases;
    cachedCasesEtag = `W/"${crypto.createHash("sha1").update(JSON.stringify(cases)).digest("hex").slice(0, 16)}"`;
  }
  return cachedCasesEtag;
}

async function syncRemoteOrLocalState(username) {
  let local = null;
  try {
    local = getPlayerState(username);
  } catch {
    local = null;
  }
  if (local && hasPendingEconomySync(username)) {
    return local;
  }
  const fallbackRole = local
    ? { role: local.user.role, isOp: local.user.isOp, groups: local.user.groups }
    : { role: "user", isOp: false, groups: ["default"] };
  const [eco, roleInfo] = await Promise.all([
    fetchPlayerBalance(username).catch(() => ({
      found: false,
      balance: local?.user.balance ?? 0,
    })),
    resolvePlayerRole(username).catch(() => fallbackRole),
  ]);
  markBalanceSynced(eco.found ? eco.name || username : username);
  return syncPlayerFromRemote(
    eco.found ? eco.name || username : username,
    eco.found ? eco.balance : local?.user.balance ?? 0,
    roleInfo,
  );
}

async function ensurePlayerSyncedFast(username) {
  if (!hasLocalPlayer(username)) {
    return syncRemoteOrLocalState(username);
  }
  const key = String(username || "").trim().toLowerCase();
  if (!isBalanceFresh(username) && !hasPendingEconomySync(username) && !bgSyncInFlight.has(key)) {
    bgSyncInFlight.add(key);
    void syncRemoteOrLocalState(username)
      .catch(() => {})
      .finally(() => {
        bgSyncInFlight.delete(key);
      });
  }
  return null;
}

const STATIC_EXT_MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".txt": "text/plain; charset=utf-8",
};
const COMPRESSIBLE_STATIC_EXTS = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".svg",
  ".glb",
  ".gltf",
  ".txt",
]);
const staticGzipCache = new Map();

function getDefaultStatsPlaceholder() {
  return {
    online: false,
    state: "unknown",
    onlinePlayers: 0,
    maxPlayers: 50,
    accountCount: 0,
    playerList: [],
  };
}

async function getFastBootstrapStats() {
  return Promise.race([
    fetchLiveServerStats().catch(() => getDefaultStatsPlaceholder()),
    new Promise((resolve) => setTimeout(() => resolve(getDefaultStatsPlaceholder()), 120)),
  ]);
}

function serveFrontendDist(req, res, pathname) {
  const indexHtml = path.join(DIST_DIR, "index.html");
  if (!fs.existsSync(indexHtml)) return false;

  let decodedPath = "/";
  try {
    decodedPath = decodeURIComponent(pathname || "/");
  } catch {
    return false;
  }

  const rel = decodedPath.replace(/^\/+/, "");
  const resolved = rel ? path.resolve(DIST_DIR, rel) : indexHtml;
  if (resolved !== DIST_DIR && !resolved.startsWith(DIST_DIR + path.sep)) {
    return false;
  }

  let targetPath = resolved;
  let exists = fs.existsSync(targetPath);
  if (exists && fs.statSync(targetPath).isDirectory()) {
    exists = false;
  }

  if (!exists || decodedPath === "/") {
    if (decodedPath.startsWith("/assets/") || decodedPath.startsWith("/static/")) {
      return false;
    }
    targetPath = indexHtml;
  }

  const stat = fs.statSync(targetPath);
  const ext = path.extname(targetPath).toLowerCase();
  if (ext === ".mp4" || ext === ".webm") {
    serveStreamedMediaFile(req, res, path.dirname(targetPath), path.basename(targetPath));
    return true;
  }

  const contentType = STATIC_EXT_MIME[ext] || "application/octet-stream";
  const relFromDist = path.relative(DIST_DIR, targetPath).replace(/\\/g, "/");
  let cacheControl = "public, max-age=3600";
  if (relFromDist === "index.html") {
    cacheControl = "no-store, no-cache, must-revalidate";
  } else if (relFromDist.startsWith("assets/")) {
    cacheControl = "public, max-age=31536000, immutable";
  } else if (relFromDist.startsWith("static/")) {
    cacheControl = "public, max-age=86400";
  }

  const headers = {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  };
  let etag = "";
  if (relFromDist !== "index.html") {
    etag = `W/"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
    headers.ETag = etag;
    if (String(req.headers["if-none-match"] || "").trim() === etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
  }
  if (ext === ".svg") {
    headers["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
  }

  if (
    res._acceptsGzip &&
    COMPRESSIBLE_STATIC_EXTS.has(ext) &&
    stat.size > 0 &&
    stat.size <= 4 * 1024 * 1024
  ) {
    const cacheKey = `${targetPath}:${stat.mtimeMs}`;
    let gz = staticGzipCache.get(cacheKey);
    if (!gz) {
      gz = zlib.gzipSync(fs.readFileSync(targetPath), { level: 5 });
      staticGzipCache.set(cacheKey, gz);
    }
    res.writeHead(200, {
      ...headers,
      "Content-Encoding": "gzip",
      Vary: "Accept-Encoding",
      "Content-Length": gz.length,
    });
    res.end(req.method === "HEAD" ? undefined : gz);
    return true;
  }

  res.writeHead(200, {
    ...headers,
    "Content-Length": stat.size,
  });
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  fs.createReadStream(targetPath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  res._acceptsGzip = /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""));
  try {
    const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    const p = url.pathname;

    if (req.method === "GET" && p === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        provider: "pikamc-hub",
        db: "sqlite",
        dbPath: DB_PATH,
        cases: getCases().length,
      });
    }

    if (req.method === "GET" && (p === "/api/stats" || p === "/api/online")) {
      const stats = await fetchLiveServerStats();
      return sendJson(
        res,
        200,
        { ...stats, online: stats.onlinePlayers },
        { "Cache-Control": "public, max-age=10" },
      );
    }

    if (req.method === "GET" && p === "/api/bootstrap") {
      const cases = getCases();
      const { drops, best } = getDrops();
      const stats = await getFastBootstrapStats();
      const username = getSessionUsername(req);
      let authPayload = { authenticated: false, user: null, inventory: [] };
      if (username) {
        if (hasLocalPlayer(username)) {
          void ensurePlayerSyncedFast(username);
          authPayload = { authenticated: true, ...getPlayerState(username) };
        } else {
          try {
            const state = await Promise.race([
              syncRemoteOrLocalState(username),
              new Promise((_, reject) => setTimeout(() => reject(new Error("sync timeout")), 1500)),
            ]);
            authPayload = { authenticated: true, ...state };
          } catch {
            authPayload = { authenticated: false, user: null, inventory: [] };
          }
        }
      }
      return sendJson(
        res,
        200,
        {
          cases,
          drops,
          best,
          stats: { ...stats, online: stats.onlinePlayers },
          ...authPayload,
        },
        { "Cache-Control": "private, no-cache" },
      );
    }

    if (req.method === "GET" && p === "/api/cases") {
      const cases = getCases();
      const etag = getCasesEtag(cases);
      const cacheControl = "public, max-age=15, stale-while-revalidate=60";
      if (req.headers["if-none-match"] === etag) {
        res.writeHead(304, { ETag: etag, "Cache-Control": cacheControl });
        return res.end();
      }
      return sendJson(res, 200, { cases }, { ETag: etag, "Cache-Control": cacheControl });
    }

    if (req.method === "GET" && p === "/api/drops") {
      return sendJson(res, 200, getDrops());
    }

    if (req.method === "GET" && p === "/api/memories") {
      const viewer = getSessionUsername(req);
      return sendJson(res, 200, { memories: listMemories(viewer) });
    }

    if (req.method === "GET" && p.startsWith("/api/memories/media/")) {
      const fname = p.slice("/api/memories/media/".length);
      return serveStreamedMediaFile(req, res, UPLOAD_DIR, fname);
    }

    if (req.method === "GET" && p.startsWith("/api/avatars/")) {
      const fname = p.slice("/api/avatars/".length);
      return serveProfileImageFile(req, res, fname, AVATAR_UPLOAD_DIR, "Không tìm thấy ảnh đại diện.");
    }

    if (req.method === "GET" && p.startsWith("/api/banners/")) {
      const fname = p.slice("/api/banners/".length);
      return serveProfileImageFile(req, res, fname, BANNER_UPLOAD_DIR, "Không tìm thấy ảnh bìa Banner.");
    }

    if (req.method === "GET" && p === "/api/profiles") {
      return sendJson(res, 200, { profiles: listCommunityProfiles(36) });
    }

    if (req.method === "GET" && p.startsWith("/api/profile/")) {
      const targetUser = decodeURIComponent(p.slice("/api/profile/".length));
      const viewer = getSessionUsername(req);
      const profile = getPublicProfile(targetUser, viewer);
      return sendJson(res, 200, { profile });
    }

    if (req.method === "POST" && p === "/api/profile/avatar/upload") {
      requireSessionUser(req);
      const uploaded = await handleProfileImageUpload(req, {
        dir: AVATAR_UPLOAD_DIR,
        prefix: "av",
        maxBytes: MAX_AVATAR_BYTES,
        maxLabel: "10 MB",
        routePrefix: "/api/avatars",
        allowGif: false,
      });
      return sendJson(res, 201, {
        avatarFile: uploaded.fileName,
        avatarUrl: uploaded.url,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
      });
    }

    if (req.method === "POST" && p === "/api/profile/banner/upload") {
      requireSessionUser(req);
      const uploaded = await handleProfileImageUpload(req, {
        dir: BANNER_UPLOAD_DIR,
        prefix: "bn",
        maxBytes: MAX_BANNER_BYTES,
        maxLabel: "20 MB",
        routePrefix: "/api/banners",
        allowGif: true,
      });
      return sendJson(res, 201, {
        bannerFile: uploaded.fileName,
        bannerUrl: uploaded.url,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
      });
    }

    if (req.method === "POST" && p === "/api/profile/update") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const result = updatePlayerProfile(username, {
        displayName: body.displayName,
        title: body.title,
        bio: body.bio,
        discord: body.discord,
        avatarUrl: body.avatarUrl,
        avatarFrame: body.avatarFrame,
        bannerTheme: body.bannerTheme,
        bannerUrl: body.bannerUrl,
        bannerPositionY: body.bannerPositionY,
      });
      if (result.oldAvatarFile) {
        const oldPath = path.join(AVATAR_UPLOAD_DIR, path.basename(result.oldAvatarFile));
        fs.unlink(oldPath, () => {});
      }
      if (result.oldBannerFile) {
        const oldBannerPath = path.join(BANNER_UPLOAD_DIR, path.basename(result.oldBannerFile));
        fs.unlink(oldBannerPath, () => {});
      }
      return sendJson(res, 200, { user: result.user, profile: result.profile });
    }

    if (req.method === "POST" && p === "/api/memories/upload") {
      requireSessionUser(req);
      const uploaded = await handleRawMediaUpload(req, {
        dir: UPLOAD_DIR,
        prefix: "mem",
        maxBytes: MAX_UPLOAD_BYTES,
        maxLabel: "100 MB",
        urlPrefix: "/api/memories/media",
      });
      return sendJson(res, 201, uploaded);
    }

    /* ---------------- ENCRYPTED CHAT ENDPOINTS ---------------- */

    if (req.method === "GET" && p === "/api/chat/emotes") {
      requireSessionUser(req);
      const emotes = listChatEmotes();
      const etag = getChatEmotesHttpCache(emotes);
      const cacheHeaders = { ETag: etag, "Cache-Control": "private, no-cache" };
      if (String(req.headers["if-none-match"] || "").trim() === etag) {
        res.writeHead(304, cacheHeaders);
        res.end();
        return;
      }
      return sendJson(res, 200, { emotes }, cacheHeaders);
    }

    if (req.method === "GET" && p.startsWith("/api/chat/emotes/media/")) {
      requireSessionUser(req);
      const fname = p.slice("/api/chat/emotes/media/".length);
      return serveProfileImageFile(req, res, fname, EMOTE_UPLOAD_DIR, "Không tìm thấy hình ảnh emote.");
    }

    if (req.method === "POST" && p === "/api/chat/emotes/upload") {
      requireSessionUser(req);
      const uploaded = await handleProfileImageUpload(req, {
        dir: EMOTE_UPLOAD_DIR,
        prefix: "em",
        maxBytes: MAX_EMOTE_BYTES,
        maxLabel: "5 MB",
        routePrefix: "/api/chat/emotes/media",
        allowGif: true,
      });
      return sendJson(res, 201, {
        fileName: uploaded.fileName,
        imageUrl: uploaded.url,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
      });
    }

    if (req.method === "POST" && p === "/api/chat/emotes") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const emote = createChatEmote(username, {
        code: body.code,
        label: body.label,
        imageUrl: body.imageUrl,
        fileName: body.fileName,
        mimeType: body.mimeType,
      });
      broadcastChatEvent("emote_updated", { action: "created", emote }, null);
      return sendJson(res, 201, { emote });
    }

    const chatEmoteDeleteMatch = /^\/api\/chat\/emotes\/([^/]+)$/.exec(p);
    if (req.method === "DELETE" && chatEmoteDeleteMatch) {
      const username = requireSessionUser(req);
      const id = decodeURIComponent(chatEmoteDeleteMatch[1]);
      const removed = deleteChatEmote(id, username, isLocalPlayerAdmin(username));
      if (removed.fileName) {
        const targetFile = path.join(EMOTE_UPLOAD_DIR, path.basename(removed.fileName));
        fs.unlink(targetFile, () => {});
      }
      broadcastChatEvent("emote_updated", { action: "deleted", id: removed.id }, null);
      return sendJson(res, 200, { ok: true, id: removed.id });
    }

    if (req.method === "GET" && p === "/api/chat/stream") {
      const username = requireSessionUser(req);
      const key = username.toLowerCase();

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, username })}\n\n`);

      if (!sseClients.has(key)) sseClients.set(key, new Set());
      const sockets = sseClients.get(key);
      sockets.add(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(": ping\n\n");
        } catch {
          clearInterval(keepAlive);
        }
      }, 15000);

      req.on("close", () => {
        clearInterval(keepAlive);
        sockets.delete(res);
        if (sockets.size === 0) sseClients.delete(key);
      });
      return;
    }

    if (req.method === "GET" && p === "/api/chat/users") {
      requireSessionUser(req);
      const q = url.searchParams.get("q") || "";
      return sendJson(res, 200, { users: listChatUsers(q) });
    }

    if (req.method === "GET" && p === "/api/chat/rooms") {
      const viewer = requireSessionUser(req);
      return sendJson(res, 200, { rooms: listChatRoomsForUser(viewer) });
    }

    if (req.method === "GET" && p === "/api/chat/voice/rooms") {
      const viewer = requireSessionUser(req);
      const accessibleIds = listChatRoomsForUser(viewer).map((r) => r.id);
      return sendJson(
        res,
        200,
        { rooms: voiceHub.getPresenceForRooms(accessibleIds) },
        { "Cache-Control": "private, no-store" },
      );
    }

    if (req.method === "POST" && p === "/api/chat/rooms/dm") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const resData = getOrCreateDmRoom(username, body.targetUsername);
      broadcastChatEvent("room_updated", { roomId: resData.room.id }, resData.recipients);
      return sendJson(res, 200, { room: resData.room });
    }

    if (req.method === "POST" && p === "/api/chat/rooms/private") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const resData = createPrivateChatRoom(username, {
        name: body.name,
        members: body.members,
      });
      broadcastChatEvent("room_updated", { roomId: resData.room.id }, resData.recipients);
      return sendJson(res, 201, { room: resData.room });
    }

    if (req.method === "POST" && p === "/api/chat/rooms/join") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const resData = joinPrivateRoomByCode(username, body.inviteCode);
      broadcastChatEvent("room_updated", { roomId: resData.room.id }, resData.recipients);
      return sendJson(res, 200, { room: resData.room });
    }

    const chatInviteMatch = /^\/api\/chat\/rooms\/([^/]+)\/invite$/.exec(p);
    if (req.method === "POST" && chatInviteMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(chatInviteMatch[1]);
      const body = await readJsonBody(req);
      const resData = inviteUserToPrivateRoom(username, roomId, body.username);
      broadcastChatEvent("room_updated", { roomId: resData.room.id }, resData.recipients);
      return sendJson(res, 200, {
        room: resData.room,
        invitedUsername: resData.invitedUsername,
      });
    }

    const chatMessagesMatch = /^\/api\/chat\/rooms\/([^/]+)\/messages$/.exec(p);
    if (req.method === "GET" && chatMessagesMatch) {
      const roomId = decodeURIComponent(chatMessagesMatch[1]);
      const viewer = requireSessionUser(req);
      const limit = Number(url.searchParams.get("limit") || 60);
      const before = url.searchParams.get("before");
      const afterId = url.searchParams.get("afterId");
      const messages = listChatMessages(roomId, viewer, { limit, beforeId: before, afterId });
      return sendJson(res, 200, { messages });
    }

    if (req.method === "POST" && chatMessagesMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(chatMessagesMatch[1]);
      const body = await readJsonBody(req);
      const clientTempId =
        typeof body.clientTempId === "string" ? body.clientTempId.trim().slice(0, 64) : "";
      const created = createChatMessage(roomId, username, {
        text: body.text,
        mediaType: body.mediaType,
        mediaUrl: body.mediaUrl,
        fileName: body.fileName,
        mimeType: body.mimeType,
        mediaSize: body.mediaSize,
      });
      const outMessage = clientTempId ? { ...created.message, clientTempId } : created.message;
      broadcastChatEvent(
        "message",
        { roomId: created.message.roomId, message: outMessage },
        created.recipients,
      );
      return sendJson(res, 201, { message: outMessage });
    }

    const chatUploadMatch = /^\/api\/chat\/rooms\/([^/]+)\/upload$/.exec(p);
    if (req.method === "POST" && chatUploadMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(chatUploadMatch[1]);
      const { room } = assertChatRoomAccess(roomId, username);
      const roomPrefix = `chat_${crypto.createHash("sha1").update(room.id).digest("hex").slice(0, 8)}`;
      const uploaded = await handleRawMediaUpload(req, {
        dir: CHAT_UPLOAD_DIR,
        prefix: roomPrefix,
        maxBytes: MAX_CHAT_UPLOAD_BYTES,
        maxLabel: "50 MB",
        urlPrefix: `/api/chat/media/${encodeURIComponent(room.id)}`,
      });
      return sendJson(res, 201, uploaded);
    }

    const chatMediaServeMatch = /^\/api\/chat\/media\/([^/]+)\/([^/]+)$/.exec(p);
    if (req.method === "GET" && chatMediaServeMatch) {
      const roomId = decodeURIComponent(chatMediaServeMatch[1]);
      const fname = chatMediaServeMatch[2];
      const viewer = requireSessionUser(req);
      assertChatRoomAccess(roomId, viewer);
      return serveStreamedMediaFile(req, res, CHAT_UPLOAD_DIR, fname, "Không tìm thấy tệp chat.");
    }

    const chatDeleteMatch = /^\/api\/chat\/rooms\/([^/]+)\/messages\/(\d+)$/.exec(p);
    if (req.method === "DELETE" && chatDeleteMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(chatDeleteMatch[1]);
      const msgId = Number(chatDeleteMatch[2]);
      const removed = deleteChatMessage(roomId, msgId, username, isLocalPlayerAdmin(username));
      if (removed.fileName) {
        const targetFile = path.join(CHAT_UPLOAD_DIR, path.basename(removed.fileName));
        fs.unlink(targetFile, () => {});
      }
      broadcastChatEvent(
        "message_deleted",
        { roomId: removed.roomId, id: removed.id },
        removed.recipients,
      );
      return sendJson(res, 200, { ok: true, id: removed.id });
    }

    if (req.method === "POST" && p === "/api/memories") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const normalized = normalizeExternalMedia(body.mediaUrl, body.mediaType);
      const memory = createMemoryEntry({
        author: username,
        title: body.title,
        caption: body.caption,
        mediaType: normalized.mediaType,
        mediaUrl: normalized.mediaUrl,
        mimeType: body.mimeType || "",
        fileName: body.fileName || "",
        frameStyle: body.frameStyle || "royal",
        tags: body.tags || "",
      });
      return sendJson(res, 201, { memory });
    }

    if (req.method === "POST" && /^\/api\/memories\/[^/]+\/like$/.test(p)) {
      const username = requireSessionUser(req);
      const id = decodeURIComponent(p.split("/")[3] || "");
      const likeState = toggleMemoryLike(id, username);
      return sendJson(res, 200, likeState);
    }

    if (req.method === "DELETE" && /^\/api\/memories\/[^/]+$/.test(p)) {
      const username = requireSessionUser(req);
      const id = decodeURIComponent(p.split("/")[3] || "");
      const roleInfo = await resolvePlayerRole(username).catch(() => ({ role: "user" }));
      const removed = deleteMemoryEntry(id, username, roleInfo.role === "admin");
      if (removed.fileName) {
        const targetFile = path.join(UPLOAD_DIR, path.basename(removed.fileName));
        fs.unlink(targetFile, () => {});
      }
      return sendJson(res, 200, { ok: true, id: removed.id });
    }

    if (req.method === "GET" && p === "/api/me") {
      const username = getSessionUsername(req);
      if (!username) {
        return sendJson(res, 200, { authenticated: false, user: null, inventory: [] });
      }
      if (hasLocalPlayer(username)) {
        void ensurePlayerSyncedFast(username);
        return sendJson(res, 200, { authenticated: true, ...getPlayerState(username) });
      }
      const state = await syncRemoteOrLocalState(username);
      return sendJson(res, 200, { authenticated: true, ...state });
    }

    if (req.method === "GET" && p.startsWith("/api/player/")) {
      const sessionUser = requireSessionUser(req);
      const requested = decodeURIComponent(p.slice("/api/player/".length));
      if (requested.toLowerCase() !== sessionUser.toLowerCase()) {
        const actorRole = await resolvePlayerRole(sessionUser);
        if (actorRole.role !== "admin") {
          throw new ApiError(403, "FORBIDDEN", "Không có quyền xem dữ liệu người chơi khác.");
        }
      }
      const state = await syncRemoteOrLocalState(requested);
      return sendJson(res, 200, state);
    }

    if (req.method === "POST" && p === "/api/login") {
      const body = await readJsonBody(req);
      const auth = await authenticateWithPikaMC(body.username, body.password);
      if (!auth.ok) {
        throw new ApiError(401, "INVALID_CREDENTIALS", auth.reason || "Đăng nhập thất bại.");
      }
      const [eco, roleInfo] = await Promise.all([
        fetchPlayerBalance(auth.username),
        resolvePlayerRole(auth.username, false),
      ]);
      markBalanceSynced(auth.username);
      const state = syncPlayerFromRemote(auth.username, eco.balance, roleInfo);
      const token = signSession(state.user.username);
      return sendJson(res, 200, state, {
        "Set-Cookie": `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 24 * 3600}`,
      });
    }

    if (req.method === "POST" && p === "/api/logout") {
      return sendJson(
        res,
        200,
        { ok: true },
        { "Set-Cookie": `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` },
      );
    }

    if (req.method === "POST" && p === "/api/gacha/open") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      await ensurePlayerSyncedFast(username);
      const result = openCaseTx(username, body.caseId);
      if (result.priceCharged > 0) {
        queueEconomyDelta(username, -result.priceCharged);
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/inventory/sell") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const result = sellInventoryTx(username, body.uid);
      if (result.soldValue > 0) {
        queueEconomyDelta(username, result.soldValue);
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/inventory/sell-all") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const result = sellAllInventoryTx(username);
      if (result.totalSold > 0) {
        queueEconomyDelta(username, result.totalSold);
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/inventory/withdraw") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const claimed = claimInventoryForWithdrawTx(username, body.uid);
      let given;
      try {
        given = await giveItemInGame(claimed.username, claimed.item_id);
      } catch (err) {
        restoreWithdrawnInventoryTx(claimed);
        throw err;
      }
      const next = getPlayerState(claimed.username);
      return sendJson(res, 200, { giveMethod: given.method, withdrawnItem: claimed, ...next });
    }

    if (req.method === "POST" && p === "/api/roulette/spin") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      await ensurePlayerSyncedFast(username);
      const result = spinRouletteTx(username, body.side, body.bet);
      const delta = (result.payout || 0) - Math.floor(Number(body.bet) || 0);
      if (delta !== 0) {
        queueEconomyDelta(username, delta);
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/battles/play") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      await ensurePlayerSyncedFast(username);
      const result = playBattleTx(username, body.caseId, body.botName);
      if (result.priceCharged > 0) {
        queueEconomyDelta(username, -result.priceCharged);
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/upgrade") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      return sendJson(res, 200, upgradeItemsTx(username, body.uids, body.targetItemId));
    }

    if (req.method === "POST" && p === "/api/bonus/claim") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const result = claimBonusTx(username);
      queueEconomyDelta(username, result.reward);
      return sendJson(res, 200, result);
    }

    /* ---------------- UTILITIES: PRIVATE MUSIC & BUILDERS ---------------- */

    if (req.method === "GET" && p === "/api/music") {
      const username = getSessionUsername(req);
      if (!username) {
        return sendJson(res, 200, { authenticated: false, tracks: [], playlists: [] });
      }
      return sendJson(res, 200, {
        authenticated: true,
        tracks: listMusicTracksForUser(username),
        playlists: listMusicPlaylistsForUser(username),
      });
    }

    if (req.method === "POST" && p === "/api/music/preview") {
      const body = await readJsonBody(req);
      const parsed = parseMusicLink(body.url);
      const meta = await resolveMusicMetadata(parsed);
      return sendJson(res, 200, {
        parsed: {
          ...parsed,
          defaultTitle: meta.title || parsed.defaultTitle,
          artist: meta.artist || "",
          thumbnailUrl: meta.thumbnailUrl || parsed.thumbnailUrl || "",
        },
      });
    }

    if (req.method === "GET" && p === "/api/music/rooms") {
      const username = requireSessionUser(req);
      const rooms = listMusicRoomsForUser(username).map((r) => ({
        ...r,
        activeListeners: getActiveRoomListeners(r.id).length,
      }));
      return sendJson(res, 200, { rooms });
    }

    if (req.method === "POST" && p === "/api/music/rooms") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const detail = createMusicRoom(username, {
        name: body.name,
        isPublic: body.isPublic !== false,
      });
      return sendJson(res, 201, attachRoomListeners(detail));
    }

    if (req.method === "POST" && p === "/api/music/rooms/join") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const detail = joinMusicRoom(username, {
        roomId: body.roomId,
        inviteCode: body.inviteCode,
      });
      broadcastMusicRoomState(detail.room.id, detail);
      return sendJson(res, 200, attachRoomListeners(detail));
    }

    const musicRoomStreamMatch = /^\/api\/music\/rooms\/([^/]+)\/stream$/.exec(p);
    if (req.method === "GET" && musicRoomStreamMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomStreamMatch[1]);
      const detail = getMusicRoomDetail(roomId, username);

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });

      if (!musicRoomSseClients.has(roomId)) musicRoomSseClients.set(roomId, new Set());
      const clients = musicRoomSseClients.get(roomId);
      const entry = { res, username };
      clients.add(entry);

      res.write(`event: room_state\ndata: ${JSON.stringify(attachRoomListeners(detail))}\n\n`);
      for (const other of clients) {
        if (other !== entry) {
          try {
            other.res.write(
              `event: room_state\ndata: ${JSON.stringify(attachRoomListeners(detail))}\n\n`,
            );
          } catch {
            /* ignore */
          }
        }
      }

      const keepAlive = setInterval(() => {
        try {
          res.write(": ping\n\n");
        } catch {
          clearInterval(keepAlive);
        }
      }, 15000);

      req.on("close", () => {
        clearInterval(keepAlive);
        clients.delete(entry);
        if (clients.size === 0) {
          musicRoomSseClients.delete(roomId);
        } else {
          try {
            const fresh = getMusicRoomDetail(roomId, username);
            broadcastMusicRoomState(roomId, fresh);
          } catch {
            /* ignore if room deleted */
          }
        }
      });
      return;
    }

    const musicRoomInviteMatch = /^\/api\/music\/rooms\/([^/]+)\/invite$/.exec(p);
    if (req.method === "POST" && musicRoomInviteMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomInviteMatch[1]);
      const body = await readJsonBody(req);
      const detail = inviteUserToMusicRoom(username, roomId, body.username);
      broadcastMusicRoomState(roomId, detail);
      return sendJson(res, 200, attachRoomListeners(detail));
    }

    const musicRoomLeaveMatch = /^\/api\/music\/rooms\/([^/]+)\/leave$/.exec(p);
    if (req.method === "POST" && musicRoomLeaveMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomLeaveMatch[1]);
      const out = leaveMusicRoom(username, roomId);
      if (out.deleted) {
        broadcastMusicRoomDeleted(roomId);
      } else if (out.detail) {
        broadcastMusicRoomState(roomId, out.detail);
      }
      return sendJson(res, 200, { ok: true, deleted: out.deleted, roomId });
    }

    const musicRoomQueueMatch = /^\/api\/music\/rooms\/([^/]+)\/queue$/.exec(p);
    if (req.method === "POST" && musicRoomQueueMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomQueueMatch[1]);
      const body = await readJsonBody(req);
      const parsed = parseMusicLink(body.url);
      let resolvedTitle = String(body.title || "").trim();
      let resolvedArtist = String(body.artist || "").trim();
      let resolvedThumb = String(body.thumbnailUrl || "").trim();
      if (!resolvedTitle || !resolvedArtist || !resolvedThumb) {
        const meta = await resolveMusicMetadata(parsed);
        if (!resolvedTitle) resolvedTitle = meta.title;
        if (!resolvedArtist) resolvedArtist = meta.artist;
        if (!resolvedThumb) resolvedThumb = meta.thumbnailUrl;
      }
      const detail = addTrackToMusicRoom(username, roomId, {
        url: body.url,
        title: resolvedTitle,
        artist: resolvedArtist,
        thumbnailUrl: resolvedThumb,
      });
      broadcastMusicRoomState(roomId, detail);
      return sendJson(res, 201, attachRoomListeners(detail));
    }

    const musicRoomQueueDelMatch = /^\/api\/music\/rooms\/([^/]+)\/queue\/([^/]+)$/.exec(p);
    if (req.method === "DELETE" && musicRoomQueueDelMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomQueueDelMatch[1]);
      const trackId = decodeURIComponent(musicRoomQueueDelMatch[2]);
      const detail = removeTrackFromMusicRoom(username, roomId, trackId);
      broadcastMusicRoomState(roomId, detail);
      return sendJson(res, 200, attachRoomListeners(detail));
    }

    const musicRoomControlMatch = /^\/api\/music\/rooms\/([^/]+)\/control$/.exec(p);
    if (req.method === "POST" && musicRoomControlMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomControlMatch[1]);
      const body = await readJsonBody(req);
      const detail = controlMusicRoomPlayback(username, roomId, {
        action: body.action,
        trackId: body.trackId,
        positionSec: body.positionSec,
      });
      broadcastMusicRoomState(roomId, detail);
      return sendJson(res, 200, attachRoomListeners(detail));
    }

    const musicRoomItemMatch = /^\/api\/music\/rooms\/([^/]+)$/.exec(p);
    if (req.method === "GET" && musicRoomItemMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomItemMatch[1]);
      const detail = getMusicRoomDetail(roomId, username);
      return sendJson(res, 200, attachRoomListeners(detail));
    }

    if (req.method === "DELETE" && musicRoomItemMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(musicRoomItemMatch[1]);
      const out = deleteMusicRoom(username, roomId);
      broadcastMusicRoomDeleted(roomId);
      return sendJson(res, 200, { ok: true, roomId: out.roomId });
    }

    if (req.method === "GET" && p === "/api/music/playlists") {
      const username = requireSessionUser(req);
      return sendJson(res, 200, { playlists: listMusicPlaylistsForUser(username) });
    }

    if (req.method === "POST" && p === "/api/music/playlists") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const playlist = createMusicPlaylist(username, body.name);
      return sendJson(res, 201, {
        playlist,
        playlists: listMusicPlaylistsForUser(username),
      });
    }

    const playlistTracksMatch = /^\/api\/music\/playlists\/([^/]+)\/tracks$/.exec(p);
    if (req.method === "POST" && playlistTracksMatch) {
      const username = requireSessionUser(req);
      const playlistId = decodeURIComponent(playlistTracksMatch[1]);
      const body = await readJsonBody(req);
      addTrackToPlaylist(playlistId, body.trackId, username);
      return sendJson(res, 200, {
        playlists: listMusicPlaylistsForUser(username),
        tracks: listMusicTracksForUser(username),
      });
    }

    const playlistTrackRemoveMatch = /^\/api\/music\/playlists\/([^/]+)\/tracks\/([^/]+)$/.exec(p);
    if (req.method === "DELETE" && playlistTrackRemoveMatch) {
      const username = requireSessionUser(req);
      const playlistId = decodeURIComponent(playlistTrackRemoveMatch[1]);
      const trackId = decodeURIComponent(playlistTrackRemoveMatch[2]);
      removeTrackFromPlaylist(playlistId, trackId, username);
      return sendJson(res, 200, {
        playlists: listMusicPlaylistsForUser(username),
        tracks: listMusicTracksForUser(username),
      });
    }

    const playlistDeleteMatch = /^\/api\/music\/playlists\/([^/]+)$/.exec(p);
    if (req.method === "DELETE" && playlistDeleteMatch) {
      const username = requireSessionUser(req);
      const playlistId = decodeURIComponent(playlistDeleteMatch[1]);
      deleteMusicPlaylist(playlistId, username);
      return sendJson(res, 200, {
        ok: true,
        playlists: listMusicPlaylistsForUser(username),
        tracks: listMusicTracksForUser(username),
      });
    }

    if (req.method === "POST" && p === "/api/music") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const parsed = parseMusicLink(body.url);
      let resolvedTitle = String(body.title || "").trim();
      let resolvedArtist = String(body.artist || "").trim();
      let resolvedThumb = String(body.thumbnailUrl || "").trim();
      if (!resolvedTitle || !resolvedArtist || !resolvedThumb) {
        const meta = await resolveMusicMetadata(parsed);
        if (!resolvedTitle) resolvedTitle = meta.title;
        if (!resolvedArtist) resolvedArtist = meta.artist;
        if (!resolvedThumb) resolvedThumb = meta.thumbnailUrl;
      }
      const track = addMusicTrack(username, {
        url: body.url,
        title: resolvedTitle,
        artist: resolvedArtist,
        thumbnailUrl: resolvedThumb,
        note: body.note,
        playlistId: body.playlistId,
      });
      return sendJson(res, 201, {
        track,
        playlists: listMusicPlaylistsForUser(username),
      });
    }

    const musicDeleteMatch = /^\/api\/music\/([^/]+)$/.exec(p);
    if (req.method === "DELETE" && musicDeleteMatch) {
      const username = requireSessionUser(req);
      const id = decodeURIComponent(musicDeleteMatch[1]);
      const removed = deleteMusicTrack(id, username);
      return sendJson(res, 200, {
        ok: true,
        id: removed.id,
        playlists: listMusicPlaylistsForUser(username),
      });
    }

    if (req.method === "GET" && p === "/api/builders/jobs") {
      return sendJson(res, 200, { jobs: listBuildJobs() });
    }

    if (req.method === "GET" && p.startsWith("/api/builders/media/")) {
      const fname = p.slice("/api/builders/media/".length);
      return serveProfileImageFile(
        req,
        res,
        fname,
        BLUEPRINT_UPLOAD_DIR,
        "Không tìm thấy ảnh bản thiết kế.",
      );
    }

    if (req.method === "POST" && p === "/api/builders/upload") {
      requireSessionUser(req);
      const uploaded = await handleProfileImageUpload(req, {
        dir: BLUEPRINT_UPLOAD_DIR,
        prefix: "bp",
        maxBytes: MAX_BLUEPRINT_BYTES,
        maxLabel: "15 MB",
        routePrefix: "/api/builders/media",
        allowGif: true,
      });
      return sendJson(res, 201, {
        fileName: uploaded.fileName,
        blueprintUrl: uploaded.url,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
      });
    }

    if (req.method === "POST" && p === "/api/builders/jobs") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const job = createBuildJob(username, {
        title: body.title,
        description: body.description,
        blueprintUrl: body.blueprintUrl,
        blueprintFile: body.blueprintFile,
        budget: body.budget,
        maxBuilders: body.maxBuilders,
        locationHint: body.locationHint,
      });
      return sendJson(res, 201, { job });
    }

    const buildApplyMatch = /^\/api\/builders\/jobs\/([^/]+)\/apply$/.exec(p);
    if (req.method === "POST" && buildApplyMatch) {
      const username = requireSessionUser(req);
      const jobId = decodeURIComponent(buildApplyMatch[1]);
      const body = await readJsonBody(req);
      const job = applyToBuildJob(jobId, username, { note: body.note });
      return sendJson(res, 200, { job });
    }

    if (req.method === "DELETE" && buildApplyMatch) {
      const username = requireSessionUser(req);
      const jobId = decodeURIComponent(buildApplyMatch[1]);
      const job = withdrawBuildApplication(jobId, username);
      return sendJson(res, 200, { job });
    }

    const buildDecisionMatch =
      /^\/api\/builders\/jobs\/([^/]+)\/applications\/(\d+)\/decision$/.exec(p);
    if (req.method === "POST" && buildDecisionMatch) {
      const username = requireSessionUser(req);
      const jobId = decodeURIComponent(buildDecisionMatch[1]);
      const appId = Number(buildDecisionMatch[2]);
      const body = await readJsonBody(req);
      const job = decideBuildApplication(jobId, appId, username, body.decision);
      return sendJson(res, 200, { job });
    }

    const buildCompleteMatch = /^\/api\/builders\/jobs\/([^/]+)\/complete$/.exec(p);
    if (req.method === "POST" && buildCompleteMatch) {
      const username = requireSessionUser(req);
      const jobId = decodeURIComponent(buildCompleteMatch[1]);
      const body = await readJsonBody(req);

      await ensurePlayerSyncedFast(username);

      const result = completeBuildJobTx(jobId, username, {
        payouts: body.payouts,
        builders: body.builders,
      });

      queueEconomyDelta(username, -result.totalPayout);
      for (const payout of result.payouts) {
        queueEconomyDelta(payout.username, payout.amount);
      }

      return sendJson(res, 200, {
        job: result.job,
        user: result.user,
        payouts: result.payouts,
        totalPayout: result.totalPayout,
      });
    }

    const buildCancelMatch = /^\/api\/builders\/jobs\/([^/]+)\/cancel$/.exec(p);
    if (req.method === "POST" && buildCancelMatch) {
      const username = requireSessionUser(req);
      const jobId = decodeURIComponent(buildCancelMatch[1]);
      const roleInfo = await resolvePlayerRole(username).catch(() => ({ role: "user" }));
      const cancelled = cancelBuildJob(jobId, username, roleInfo.role === "admin");
      return sendJson(res, 200, { job: cancelled.job });
    }

    /* ---------------- ADMIN-ONLY ENDPOINTS ---------------- */

    if (req.method === "GET" && p === "/api/admin/overview") {
      await requireAdminSession(req);
      const [stats, directory] = await Promise.all([
        fetchLiveServerStats(),
        getAdminDirectorySummary(),
      ]);
      return sendJson(res, 200, {
        stats,
        directory,
        players: listAllPlayers(),
        cases: getCases(),
        auditLogs: getAdminAuditLogs(),
      });
    }

    if (req.method === "GET" && p === "/api/admin/nexo/items") {
      await requireAdminSession(req);
      const refresh = url.searchParams.get("refresh") === "1";
      const catalog = await fetchNexoCatalog(refresh);
      return sendJson(res, 200, catalog);
    }

    if (req.method === "POST" && p === "/api/admin/cases/create") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const created = createCaseTx(body);
      logAdminAction(
        admin.username,
        "CREATE_CASE",
        created.createdId,
        `${body.name} (${body.price} Coin, ${body.chestVariant || "royal"})`,
      );
      return sendJson(res, 201, {
        createdId: created.createdId,
        cases: created.cases,
        auditLogs: getAdminAuditLogs(),
      });
    }

    if (req.method === "POST" && p === "/api/admin/cases/delete") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = deleteCaseTx(body.caseId);
      logAdminAction(
        admin.username,
        "DELETE_CASE",
        String(body.caseId || ""),
        "deleted",
      );
      return sendJson(res, 200, { cases, ...getDrops(), auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/update") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = updateCasePriceTx(body.caseId, body.price, body.description);
      logAdminAction(
        admin.username,
        "UPDATE_CASE",
        String(body.caseId || ""),
        `price=${body.price}`,
      );
      return sendJson(res, 200, { cases, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/items/add") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = addItemToCaseTx(body.caseId, body);
      logAdminAction(
        admin.username,
        "ADD_CASE_ITEM",
        String(body.caseId || ""),
        `${body.item_id} (${body.name}, ${body.value} Coin, ${body.chance}%)`,
      );
      return sendJson(res, 200, { cases, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/items/update") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = updateCaseItemTx(body.caseId, body.item_id, body);
      logAdminAction(
        admin.username,
        "UPDATE_CASE_ITEM",
        String(body.caseId || ""),
        `${body.item_id} (${body.value} Coin, ${body.chance}%)`,
      );
      return sendJson(res, 200, { cases, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/items/clear") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = clearCaseItemsTx(body.caseId);
      logAdminAction(
        admin.username,
        "CLEAR_CASE_ITEMS",
        String(body.caseId || ""),
        "emptied chest",
      );
      return sendJson(res, 200, { cases, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/items/normalize") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = normalizeCaseChancesTx(body.caseId);
      logAdminAction(
        admin.username,
        "NORMALIZE_CASE_CHANCES",
        String(body.caseId || ""),
        "normalized total chance to 100%",
      );
      return sendJson(res, 200, { cases, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/rtp") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = setCaseRtpTx(body.caseId, body.targetRtp, body.mode);
      logAdminAction(
        admin.username,
        "UPDATE_CASE_RTP",
        String(body.caseId || ""),
        `targetRtp=${body.targetRtp}% (${body.mode || "rebalance_chances"})`,
      );
      return sendJson(res, 200, { cases, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/rtp-all") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const result = setAllCasesRtpTx(body.targetRtp, body.mode);
      logAdminAction(
        admin.username,
        "UPDATE_ALL_CASES_RTP",
        "ALL",
        `targetRtp=${body.targetRtp}% (${body.mode || "rebalance_chances"}) -> ${result.updatedCount}/${result.totalCases}`,
      );
      return sendJson(res, 200, { ...result, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/cases/items/remove") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cases = removeItemFromCaseTx(body.caseId, body.item_id);
      logAdminAction(
        admin.username,
        "REMOVE_CASE_ITEM",
        String(body.caseId || ""),
        String(body.item_id || ""),
      );
      return sendJson(res, 200, { cases, auditLogs: getAdminAuditLogs() });
    }

    if (req.method === "POST" && p === "/api/admin/command") {
      const admin = await requireAdminSession(req);
      const body = await readJsonBody(req);
      const cmd = String(body.command || "").trim().replace(/^\/+/, "");
      if (!cmd || cmd.length > 200) {
        throw new ApiError(400, "VALIDATION_ERROR", "Lệnh không hợp lệ.");
      }
      await sendServerCommand(cmd);
      logAdminAction(admin.username, "CONSOLE_COMMAND", "de021d06", cmd);
      return sendJson(res, 200, { ok: true, auditLogs: getAdminAuditLogs() });
    }

    if ((req.method === "GET" || req.method === "HEAD") && !p.startsWith("/api/")) {
      if (serveFrontendDist(req, res, p)) return;
    }

    return sendJson(res, 404, {
      error: { code: "NOT_FOUND", message: `Không tìm thấy endpoint ${p}` },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return sendJson(res, err.status, {
        error: { code: err.code, message: err.message },
      });
    }
    return sendJson(res, 500, {
      error: { code: "INTERNAL_ERROR", message: err?.message || "Lỗi máy chủ." },
    });
  }
});

const voiceHub = attachVoiceWebSocketServer(server, {
  getSessionUsername,
  assertChatRoomAccess,
  getPlayerBrief,
  onPresenceChange(roomId, recipients, participants) {
    broadcastChatEvent("voice_presence", { roomId, participants }, recipients);
  },
});

server.listen(PORT, HOST, () => {
  console.log(`JellyVale PikaMC+SQLite RBAC API listening on http://${HOST}:${PORT}`);
  warmPikaCaches();
});

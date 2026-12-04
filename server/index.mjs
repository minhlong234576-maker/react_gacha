import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import {
  ApiError,
  DB_PATH,
  addItemToCaseTx,
  addMusicTrack,
  applyToBuildJob,
  assertChatRoomAccess,
  cancelBuildJob,
  claimBonusTx,
  completeBuildJobTx,
  createBuildJob,
  createChatEmote,
  createChatMessage,
  createMemoryEntry,
  createPrivateChatRoom,
  decideBuildApplication,
  deleteChatEmote,
  deleteChatMessage,
  deleteMemoryEntry,
  deleteMusicTrack,
  getAdminAuditLogs,
  getCases,
  getDrops,
  getOrCreateDmRoom,
  getPlayerState,
  getPublicProfile,
  inviteUserToPrivateRoom,
  joinPrivateRoomByCode,
  listAllPlayers,
  listBuildJobs,
  listChatEmotes,
  listChatMessages,
  listChatRoomsForUser,
  listChatUsers,
  listCommunityProfiles,
  listMemories,
  listMusicTracks,
  logAdminAction,
  openCaseTx,
  parseMusicLink,
  playBattleTx,
  removeItemFromCaseTx,
  sellAllInventoryTx,
  sellInventoryTx,
  spinRouletteTx,
  syncPlayerFromRemote,
  toggleMemoryLike,
  updateCasePriceTx,
  updatePlayerProfile,
  upgradeItemsTx,
  withdrawBuildApplication,
  withdrawInventoryTx,
} from "./db.mjs";
import {
  authenticateWithPikaMC,
  fetchLiveServerStats,
  fetchPlayerBalance,
  getAdminDirectorySummary,
  giveNexoItemInGame,
  resolvePlayerRole,
  sendServerCommand,
  syncEconomyDelta,
} from "./pikamc.mjs";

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
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB for photos & videos
const MAX_CHAT_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB for chat photos & videos
const MAX_EMOTE_BYTES = 5 * 1024 * 1024; // 5 MB for custom static/animated emotes
const MAX_BLUEPRINT_BYTES = 15 * 1024 * 1024; // 15 MB for house blueprint images
const MAX_AVATAR_BYTES = 10 * 1024 * 1024; // 10 MB for profile avatars
const MAX_BANNER_BYTES = 20 * 1024 * 1024; // 20 MB for profile banners (supports animated GIFs)

const sseClients = new Map();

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
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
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

async function syncRemoteOrLocalState(username) {
  let local = null;
  try {
    local = getPlayerState(username);
  } catch {
    local = null;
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
  return syncPlayerFromRemote(
    eco.found ? eco.name || username : username,
    eco.found ? eco.balance : local?.user.balance ?? 0,
    roleInfo,
  );
}

const server = http.createServer(async (req, res) => {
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
      return sendJson(res, 200, { ...stats, online: stats.onlinePlayers });
    }

    if (req.method === "GET" && p === "/api/cases") {
      return sendJson(res, 200, { cases: getCases() });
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
      return sendJson(res, 200, { emotes: listChatEmotes() });
    }

    if (req.method === "GET" && p.startsWith("/api/chat/emotes/media/")) {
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
      const roleInfo = await resolvePlayerRole(username).catch(() => ({ role: "user" }));
      const removed = deleteChatEmote(id, username, roleInfo.role === "admin");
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
      }, 25000);

      req.on("close", () => {
        clearInterval(keepAlive);
        sockets.delete(res);
        if (sockets.size === 0) sseClients.delete(key);
      });
      return;
    }

    if (req.method === "GET" && p === "/api/chat/users") {
      const q = url.searchParams.get("q") || "";
      return sendJson(res, 200, { users: listChatUsers(q) });
    }

    if (req.method === "GET" && p === "/api/chat/rooms") {
      const viewer = getSessionUsername(req);
      return sendJson(res, 200, { rooms: listChatRoomsForUser(viewer) });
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
      const viewer = getSessionUsername(req);
      const limit = Number(url.searchParams.get("limit") || 60);
      const before = url.searchParams.get("before");
      const messages = listChatMessages(roomId, viewer, { limit, beforeId: before });
      return sendJson(res, 200, { messages });
    }

    if (req.method === "POST" && chatMessagesMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(chatMessagesMatch[1]);
      const body = await readJsonBody(req);
      const created = createChatMessage(roomId, username, {
        text: body.text,
        mediaType: body.mediaType,
        mediaUrl: body.mediaUrl,
        fileName: body.fileName,
        mimeType: body.mimeType,
        mediaSize: body.mediaSize,
      });
      broadcastChatEvent(
        "message",
        { roomId: created.message.roomId, message: created.message },
        created.recipients,
      );
      return sendJson(res, 201, { message: created.message });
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
      const viewer = getSessionUsername(req);
      assertChatRoomAccess(roomId, viewer);
      return serveStreamedMediaFile(req, res, CHAT_UPLOAD_DIR, fname, "Không tìm thấy tệp chat.");
    }

    const chatDeleteMatch = /^\/api\/chat\/rooms\/([^/]+)\/messages\/(\d+)$/.exec(p);
    if (req.method === "DELETE" && chatDeleteMatch) {
      const username = requireSessionUser(req);
      const roomId = decodeURIComponent(chatDeleteMatch[1]);
      const msgId = Number(chatDeleteMatch[2]);
      const roleInfo = await resolvePlayerRole(username).catch(() => ({ role: "user" }));
      const removed = deleteChatMessage(roomId, msgId, username, roleInfo.role === "admin");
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
        resolvePlayerRole(auth.username, true),
      ]);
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
      const [eco, roleInfo] = await Promise.all([
        fetchPlayerBalance(username),
        resolvePlayerRole(username),
      ]);
      if (eco.found) syncPlayerFromRemote(eco.name || username, eco.balance, roleInfo);
      const result = openCaseTx(username, body.caseId);
      const chest = getCases().find((c) => c.id === body.caseId);
      if (chest) {
        await syncEconomyDelta(username, -chest.price).catch(() => {});
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/inventory/sell") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const before = getPlayerState(username);
      const target = before.inventory.find((i) => i.uid === body.uid);
      const result = sellInventoryTx(username, body.uid);
      if (target) {
        await syncEconomyDelta(username, target.value).catch(() => {});
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/inventory/sell-all") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const result = sellAllInventoryTx(username);
      if (result.totalSold > 0) {
        await syncEconomyDelta(username, result.totalSold).catch(() => {});
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/inventory/withdraw") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const state = getPlayerState(username);
      const item = state.inventory.find((i) => i.uid === body.uid);
      if (!item) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong túi.");
      await giveNexoItemInGame(username, item.item_id);
      const next = withdrawInventoryTx(username, body.uid);
      return sendJson(res, 200, next);
    }

    if (req.method === "POST" && p === "/api/roulette/spin") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const [eco, roleInfo] = await Promise.all([
        fetchPlayerBalance(username),
        resolvePlayerRole(username),
      ]);
      if (eco.found) syncPlayerFromRemote(eco.name || username, eco.balance, roleInfo);
      const result = spinRouletteTx(username, body.side, body.bet);
      const delta = (result.payout || 0) - Math.floor(Number(body.bet) || 0);
      if (delta !== 0) {
        await syncEconomyDelta(username, delta).catch(() => {});
      }
      return sendJson(res, 200, result);
    }

    if (req.method === "POST" && p === "/api/battles/play") {
      const body = await readJsonBody(req);
      const username = requireSessionUser(req, body.username);
      const [eco, roleInfo] = await Promise.all([
        fetchPlayerBalance(username),
        resolvePlayerRole(username),
      ]);
      if (eco.found) syncPlayerFromRemote(eco.name || username, eco.balance, roleInfo);
      const result = playBattleTx(username, body.caseId, body.botName);
      const chest = getCases().find((c) => c.id === body.caseId);
      if (chest) {
        await syncEconomyDelta(username, -chest.price).catch(() => {});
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
      await syncEconomyDelta(username, result.reward).catch(() => {});
      return sendJson(res, 200, result);
    }

    /* ---------------- UTILITIES: MUSIC & BUILDERS ---------------- */

    if (req.method === "GET" && p === "/api/music") {
      return sendJson(res, 200, { tracks: listMusicTracks() });
    }

    if (req.method === "POST" && p === "/api/music/preview") {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { parsed: parseMusicLink(body.url) });
    }

    if (req.method === "POST" && p === "/api/music") {
      const username = requireSessionUser(req);
      const body = await readJsonBody(req);
      const track = addMusicTrack(username, {
        url: body.url,
        title: body.title,
        note: body.note,
      });
      return sendJson(res, 201, { track });
    }

    const musicDeleteMatch = /^\/api\/music\/([^/]+)$/.exec(p);
    if (req.method === "DELETE" && musicDeleteMatch) {
      const username = requireSessionUser(req);
      const id = decodeURIComponent(musicDeleteMatch[1]);
      const roleInfo = await resolvePlayerRole(username).catch(() => ({ role: "user" }));
      const removed = deleteMusicTrack(id, username, roleInfo.role === "admin");
      return sendJson(res, 200, { ok: true, id: removed.id });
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

      const [eco, roleInfo] = await Promise.all([
        fetchPlayerBalance(username),
        resolvePlayerRole(username),
      ]);
      if (eco.found) syncPlayerFromRemote(eco.name || username, eco.balance, roleInfo);

      const result = completeBuildJobTx(jobId, username, {
        payouts: body.payouts,
        builders: body.builders,
      });

      await syncEconomyDelta(username, -result.totalPayout).catch(() => {});
      for (const payout of result.payouts) {
        await syncEconomyDelta(payout.username, payout.amount).catch(() => {});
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

server.listen(PORT, HOST, () => {
  console.log(`JellyVale PikaMC+SQLite RBAC API listening on http://${HOST}:${PORT}`);
});

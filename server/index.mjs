import crypto from "node:crypto";
import http from "node:http";
import {
  ApiError,
  DB_PATH,
  addItemToCaseTx,
  claimBonusTx,
  getAdminAuditLogs,
  getCases,
  getDrops,
  getPlayerState,
  listAllPlayers,
  logAdminAction,
  openCaseTx,
  playBattleTx,
  removeItemFromCaseTx,
  sellAllInventoryTx,
  sellInventoryTx,
  spinRouletteTx,
  syncPlayerFromRemote,
  updateCasePriceTx,
  upgradeItemsTx,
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

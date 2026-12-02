import crypto from "node:crypto";
import zlib from "node:zlib";

try {
  process.loadEnvFile();
} catch {
  /* ignore missing .env */
}

const BASE_URL = (process.env.PIKAMC_BASE_URL || "https://hub.pikamc.vn").replace(/\/+$/, "");
const SERVER_ID = process.env.PIKAMC_SERVER_ID || "de021d06";
const API_KEY = process.env.PIKAMC_API_KEY || "";

const USERNAME_RE = /^[a-zA-Z0-9_.]{1,32}$/;
const ITEM_ID_RE = /^[a-zA-Z0-9_:-]{1,64}$/;
const ADMIN_GROUPS = new Set(["admin", "owner", "developer"]);
const ROLE_CACHE_TTL_MS = 60_000;
let roleCache = { expiresAt: 0, oppedSet: new Set(), oppedList: [], lpUsersByName: new Map() };

export function validateUsername(raw) {
  const clean = String(raw || "").trim();
  if (!USERNAME_RE.test(clean)) {
    throw new Error("Tên nhân vật chỉ được chứa chữ, số, dấu chấm hoặc gạch dưới.");
  }
  return clean;
}

function getHeaders() {
  if (!API_KEY) {
    throw new Error("PIKAMC_API_KEY chưa được cấu hình trên server.");
  }
  return {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

async function pikamcJson(path, init = {}) {
  const res = await fetch(`${BASE_URL}/api/client/servers/${SERVER_ID}${path}`, {
    ...init,
    headers: {
      ...getHeaders(),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.errors?.[0] || data?.message || `PikaMC API HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export async function queryServerSqlite(file, query, readOnly = true) {
  const data = await pikamcJson("/files/sqlite-query", {
    method: "POST",
    body: JSON.stringify({ file, query, read_only: readOnly }),
  });
  const first = data?.results?.[0];
  if (!first) return [];
  const cols = (first.columns || []).map((c) => c.name);
  return (first.rows || []).map((row) => {
    const obj = {};
    cols.forEach((col, i) => {
      const cell = row[i];
      obj[col] = cell && typeof cell === "object" && "value" in cell ? cell.value : cell;
    });
    return obj;
  });
}

function verifyAuthMeSha256(password, storedHash) {
  // AuthMe SHA256 format: $SHA$<salt>$<hex>
  const parts = String(storedHash || "").split("$");
  if (parts.length === 4 && parts[1].toUpperCase() === "SHA") {
    const salt = parts[2];
    const expected = parts[3].toLowerCase();
    const first = crypto.createHash("sha256").update(password, "utf8").digest("hex");
    const actual = crypto
      .createHash("sha256")
      .update(first + salt, "utf8")
      .digest("hex")
      .toLowerCase();
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  }
  return false;
}

export async function authenticateWithPikaMC(rawUsername, rawPassword) {
  const username = validateUsername(rawUsername);
  const password = String(rawPassword || "");
  if (!password) {
    return { ok: false, reason: "Vui lòng nhập mật khẩu in-game." };
  }

  const rows = await queryServerSqlite(
    "/plugins/AuthMe/authme.db",
    `SELECT username, realname, password FROM authme WHERE LOWER(username) = LOWER('${username}') LIMIT 1`,
    true,
  );
  if (!rows.length) {
    return { ok: false, reason: "Tài khoản chưa đăng ký trên server Minecraft." };
  }

  const row = rows[0];
  if (!verifyAuthMeSha256(password, row.password)) {
    return { ok: false, reason: "Sai mật khẩu in-game." };
  }

  const realname = String(row.realname || row.username || username);
  return { ok: true, username: realname };
}

export async function fetchPlayerBalance(rawUsername) {
  const username = validateUsername(rawUsername);
  const rows = await queryServerSqlite(
    "/plugins/ExcellentEconomy/data.db",
    `SELECT name, money, coins, shards FROM excellenteconomy_users WHERE LOWER(name) = LOWER('${username}') LIMIT 1`,
    true,
  );
  if (!rows.length) return { found: false, balance: 0, coins: 0, shards: 0 };
  const r = rows[0];
  return {
    found: true,
    name: String(r.name || username),
    balance: Math.max(0, Math.floor(Number(r.money || 0))),
    coins: Math.max(0, Math.floor(Number(r.coins || 0))),
    shards: Math.max(0, Math.floor(Number(r.shards || 0))),
  };
}

export async function sendServerCommand(command) {
  return pikamcJson("/command", {
    method: "POST",
    body: JSON.stringify({ command }),
  });
}

export async function syncEconomyDelta(rawUsername, delta) {
  const username = validateUsername(rawUsername);
  const amount = Math.floor(Math.abs(Number(delta) || 0));
  if (!amount) return;
  const cmd = delta > 0 ? `money give ${username} ${amount}` : `money take ${username} ${amount}`;
  await sendServerCommand(cmd);
}

export async function giveNexoItemInGame(rawUsername, rawItemId) {
  const username = validateUsername(rawUsername);
  const itemId = String(rawItemId || "").trim();
  if (!ITEM_ID_RE.test(itemId)) {
    throw new Error("Mã vật phẩm Nexo không hợp lệ.");
  }
  await sendServerCommand(`nexo give ${username} ${itemId}`);
}

export async function fetchLiveServerStats() {
  const [playersRes, resourcesRes, authRows] = await Promise.all([
    pikamcJson("/minecraft/players").catch(() => null),
    pikamcJson("/resources").catch(() => null),
    queryServerSqlite(
      "/plugins/AuthMe/authme.db",
      "SELECT COUNT(*) AS total FROM authme",
      true,
    ).catch(() => []),
  ]);

  const onlinePlayers = Number(playersRes?.players?.online ?? 0);
  const maxPlayers = Number(playersRes?.players?.max ?? playersRes?.maxPlayers ?? 50);
  const accountCount = Number(authRows?.[0]?.total ?? 0);
  const state = resourcesRes?.resources?.state || (playersRes?.online ? "running" : "unknown");

  return {
    online: Boolean(playersRes?.online || state === "running"),
    state,
    onlinePlayers,
    maxPlayers,
    accountCount,
    playerList: (playersRes?.players?.list || []).map((p) => p.name),
  };
}

async function loadRoleDirectory(force = false) {
  const now = Date.now();
  if (!force && roleCache.expiresAt > now) {
    return roleCache;
  }

  const [playersRes, lpDirRes] = await Promise.all([
    pikamcJson("/minecraft/players").catch(() => null),
    pikamcJson(`/files/list?per_page=100&directory=${encodeURIComponent("/plugins/LuckPerms")}`).catch(
      () => null,
    ),
  ]);

  const oppedList = Array.isArray(playersRes?.opped) ? playersRes.opped : [];
  const oppedSet = new Set(oppedList.map((p) => String(p.name || "").toLowerCase()));
  const lpUsersByName = new Map();

  try {
    const entries = lpDirRes?.entries?.data || [];
    const syncFiles = entries
      .map((e) => e.name)
      .filter((n) => /^gacha_admin_sync_\d+\.json\.gz$/i.test(n))
      .sort()
      .reverse();
    const candidate =
      syncFiles[0] ||
      entries.find((e) => e.name === "backup.json.gz.json.gz")?.name ||
      entries.find((e) => e.name === "perms_backup.json.json.gz")?.name;

    if (candidate) {
      const dl = await pikamcJson(
        `/files/download?files=${encodeURIComponent(`/plugins/LuckPerms/${candidate}`)}`,
      );
      if (dl?.url) {
        const resp = await fetch(dl.url);
        const buf = Buffer.from(await resp.arrayBuffer());
        const json = JSON.parse(zlib.gunzipSync(buf).toString("utf8"));
        for (const u of Object.values(json.users || {})) {
          const uname = String(u?.username || "").toLowerCase();
          if (!uname) continue;
          const groups = (u.nodes || [])
            .map((n) => String(n?.key || ""))
            .filter((k) => k.startsWith("group."))
            .map((k) => k.slice("group.".length).toLowerCase());
          lpUsersByName.set(uname, groups);
        }
      }
    }
  } catch {
    /* keep oppedSet fallback if LuckPerms snapshot unavailable */
  }

  roleCache = {
    expiresAt: now + ROLE_CACHE_TTL_MS,
    oppedSet,
    oppedList,
    lpUsersByName,
  };
  return roleCache;
}

export async function resolvePlayerRole(rawUsername, force = false) {
  const username = validateUsername(rawUsername);
  const lower = username.toLowerCase();
  const dir = await loadRoleDirectory(force);
  const isOp = dir.oppedSet.has(lower);
  const groups = dir.lpUsersByName.get(lower) || [];
  const hasAdminGroup = groups.some((g) => ADMIN_GROUPS.has(g));
  const role = isOp || hasAdminGroup ? "admin" : "user";
  return {
    role,
    isOp,
    groups: groups.length ? groups : ["default"],
  };
}

export async function getAdminDirectorySummary() {
  const dir = await loadRoleDirectory(true);
  const lpStaff = [];
  for (const [username, groups] of dir.lpUsersByName.entries()) {
    if (groups.some((g) => ADMIN_GROUPS.has(g) || g === "mod")) {
      lpStaff.push({ username, groups });
    }
  }
  return {
    opped: dir.oppedList.map((p) => ({ name: p.name, level: p.level, uuid: p.uuid })),
    lpStaff,
  };
}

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
const ROLE_CACHE_TTL_MS = 300_000;
const STATS_CACHE_TTL_MS = 20_000;
const DEFAULT_BALANCE_TTL_MS = 45_000;
const PIKAMC_TIMEOUT_MS = 4500;
let roleCache = { expiresAt: 0, oppedSet: new Set(), oppedList: [], lpUsersByName: new Map() };
let roleInFlight = null;
let statsCache = { data: null, expiresAt: 0 };
let statsInFlight = null;
const balanceFreshUntil = new Map();
const economyQueues = new Map();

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
    signal: init.signal ?? AbortSignal.timeout(PIKAMC_TIMEOUT_MS),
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

export function markBalanceSynced(rawUsername, ttlMs = DEFAULT_BALANCE_TTL_MS) {
  const key = String(rawUsername || "").trim().toLowerCase();
  if (!key) return;
  balanceFreshUntil.set(key, Date.now() + ttlMs);
}

export function isBalanceFresh(rawUsername) {
  const key = String(rawUsername || "").trim().toLowerCase();
  if (!key) return false;
  return Date.now() < (balanceFreshUntil.get(key) || 0);
}

export function hasPendingEconomySync(rawUsername) {
  const key = String(rawUsername || "").trim().toLowerCase();
  const q = economyQueues.get(key);
  return Boolean(q && (q.running || q.pendingDelta !== 0));
}

export async function syncEconomyDelta(rawUsername, delta) {
  const username = validateUsername(rawUsername);
  const amount = Math.floor(Math.abs(Number(delta) || 0));
  if (!amount) return;
  const cmd = delta > 0 ? `money give ${username} ${amount}` : `money take ${username} ${amount}`;
  await sendServerCommand(cmd);
}

export function queueEconomyDelta(rawUsername, rawDelta) {
  const username = validateUsername(rawUsername);
  const delta = Math.trunc(Number(rawDelta) || 0);
  if (delta === 0) return;
  const key = username.toLowerCase();
  let entry = economyQueues.get(key);
  if (!entry) {
    entry = { pendingDelta: 0, running: false };
    economyQueues.set(key, entry);
  }
  entry.pendingDelta += delta;
  markBalanceSynced(username, 60_000);
  if (entry.running) return;

  entry.running = true;
  (async () => {
    try {
      while (entry.pendingDelta !== 0) {
        const chunk = entry.pendingDelta;
        entry.pendingDelta = 0;
        let synced = false;
        for (let attempt = 0; attempt < 3 && !synced; attempt++) {
          try {
            await syncEconomyDelta(username, chunk);
            synced = true;
          } catch {
            if (attempt < 2) {
              await new Promise((r) => setTimeout(r, attempt === 0 ? 500 : 1500));
            }
          }
        }
      }
    } finally {
      entry.running = false;
      markBalanceSynced(username, 15_000);
      if (entry.pendingDelta === 0) {
        economyQueues.delete(key);
      } else {
        queueEconomyDelta(username, 0);
      }
    }
  })().catch(() => {
    entry.running = false;
  });
}

export async function giveItemInGame(rawUsername, rawItemId) {
  const username = validateUsername(rawUsername);
  const itemId = String(rawItemId || "").trim();
  if (/^minecraft:/i.test(itemId)) {
    const vanillaSlug = itemId.slice("minecraft:".length).trim().toLowerCase();
    if (!/^[a-z0-9_]{1,64}$/.test(vanillaSlug)) {
      throw new Error("Mã vật phẩm Minecraft mặc định không hợp lệ.");
    }
    await sendServerCommand(`minecraft:give ${username} minecraft:${vanillaSlug} 1`);
    return { method: "minecraft:give", itemId: `minecraft:${vanillaSlug}` };
  }
  if (!ITEM_ID_RE.test(itemId)) {
    throw new Error("Mã vật phẩm Nexo không hợp lệ.");
  }
  await sendServerCommand(`nexo give ${username} ${itemId}`);
  return { method: "nexo give", itemId };
}

export const giveNexoItemInGame = giveItemInGame;

async function refreshLiveServerStats() {
  if (statsInFlight) return statsInFlight;
  statsInFlight = (async () => {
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

    const fresh = {
      online: Boolean(playersRes?.online || state === "running"),
      state,
      onlinePlayers,
      maxPlayers,
      accountCount,
      playerList: (playersRes?.players?.list || []).map((p) => p.name),
    };
    statsCache = { data: fresh, expiresAt: Date.now() + STATS_CACHE_TTL_MS };
    return fresh;
  })().finally(() => {
    statsInFlight = null;
  });
  return statsInFlight;
}

export async function fetchLiveServerStats() {
  const now = Date.now();
  if (statsCache.data) {
    if (now >= statsCache.expiresAt) {
      void refreshLiveServerStats().catch(() => {});
    }
    return statsCache.data;
  }
  return refreshLiveServerStats();
}

async function refreshRoleDirectory() {
  if (roleInFlight) return roleInFlight;
  roleInFlight = (async () => {
    const now = Date.now();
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
          const resp = await fetch(dl.url, { signal: AbortSignal.timeout(PIKAMC_TIMEOUT_MS) });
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
  })().finally(() => {
    roleInFlight = null;
  });
  return roleInFlight;
}

async function loadRoleDirectory(force = false) {
  const now = Date.now();
  if (!force && roleCache.expiresAt > 0) {
    if (roleCache.expiresAt <= now) {
      void refreshRoleDirectory().catch(() => {});
    }
    return roleCache;
  }
  return refreshRoleDirectory();
}

export function warmPikaCaches() {
  void fetchLiveServerStats().catch(() => {});
  void loadRoleDirectory(false).catch(() => {});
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

const NEXO_CACHE_TTL_MS = 600_000;
let nexoCatalogCache = { data: null, expiresAt: 0 };
let nexoCatalogInFlight = null;

async function pikamcText(filePath, init = {}) {
  const res = await fetch(
    `${BASE_URL}/api/client/servers/${SERVER_ID}/files/contents?file=${encodeURIComponent(filePath)}`,
    {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        Accept: "text/plain, application/json",
        ...(init.headers || {}),
      },
    },
  );
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`PikaMC file contents HTTP ${res.status}`);
  }
  return text;
}

function cleanYamlScalar(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  if (
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2) ||
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2)
  ) {
    s = s.slice(1, -1);
  }
  const hashIdx = s.search(/\s+#/);
  if (hashIdx > 0) s = s.slice(0, hashIdx);
  return s.trim();
}

function stripMinecraftFormatting(raw) {
  const clean = cleanYamlScalar(raw)
    .replace(/<[^>]+>/g, " ")
    .replace(/[&§][0-9a-fk-orx]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean;
}

export function parseNexoItemsYaml(yamlText, filePath) {
  const relFile = String(filePath || "").replace(/^\/plugins\/Nexo\/items\/?/, "");
  const pack = pathBasenameNoExt(relFile);
  const lines = String(yamlText || "").split(/\r?\n/);
  const out = [];
  let current = null;
  let section = "";

  const flush = () => {
    if (!current) return;
    if (!current.seenSubKey) {
      current = null;
      return;
    }
    const model = current.itemModel || current.packModel || current.packTexture || "";
    out.push({
      id: current.id,
      name: current.name || current.id,
      material: current.material || "PAPER",
      model,
      customModelData: current.customModelData || "",
      pack,
      file: relFile,
    });
    current = null;
  };

  for (const line of lines) {
    if (!line.trim() || /^\s*#/.test(line)) continue;

    if (line[0] !== " " && line[0] !== "\t") {
      const top = /^([a-zA-Z0-9_:-]{1,64}):\s*(?:#.*)?$/.exec(line);
      if (top) {
        flush();
        current = {
          id: top[1],
          name: "",
          material: "",
          itemModel: "",
          packModel: "",
          packTexture: "",
          customModelData: "",
          seenSubKey: false,
        };
        section = "";
      } else {
        flush();
        section = "";
      }
      continue;
    }

    if (!current) continue;

    const subKeyMatch = /^  ([a-zA-Z0-9_-]+):(.*)$/.exec(line);
    if (subKeyMatch) {
      current.seenSubKey = true;
      const key = subKeyMatch[1].toLowerCase();
      const val = subKeyMatch[2].trim();
      if (key === "pack" || key === "components" || key === "mechanics") {
        section = key;
      } else {
        section = "";
        if (key === "itemname" || key === "displayname") {
          const stripped = stripMinecraftFormatting(val);
          if (stripped) current.name = stripped;
        } else if (key === "material") {
          const mat = cleanYamlScalar(val);
          if (mat) current.material = mat;
        }
      }
      continue;
    }

    if (section === "components" || section === "pack") {
      const nested = /^\s{4,}([a-zA-Z0-9_-]+):(.*)$/.exec(line);
      if (!nested) continue;
      const key = nested[1].toLowerCase();
      const val = cleanYamlScalar(nested[2]);
      if (!val) continue;
      if (section === "components" && key === "item_model") {
        current.itemModel = val;
      } else if (section === "pack") {
        if (key === "model" && !current.packModel) current.packModel = val;
        else if (key === "texture" && !current.packTexture) current.packTexture = val;
        else if (key === "custom_model_data" && !current.customModelData) current.customModelData = val;
      }
    }
  }

  flush();
  return out;
}

function pathBasenameNoExt(relPath) {
  const parts = String(relPath || "").split("/");
  const base = parts[parts.length - 1] || "nexo";
  return base.replace(/\.ya?ml$/i, "");
}

async function listNexoYamlFiles(dirPath, depth = 0, acc = []) {
  if (depth > 3 || acc.length >= 60) return acc;
  const res = await pikamcJson(
    `/files/list?per_page=100&directory=${encodeURIComponent(dirPath)}`,
  ).catch(() => null);
  const entries = res?.entries?.data || [];
  const subDirs = [];
  for (const e of entries) {
    if (!e?.name) continue;
    const full = `${dirPath.replace(/\/+$/, "")}/${e.name}`;
    if (e.directory) {
      subDirs.push(full);
    } else if (e.file && /\.ya?ml$/i.test(e.name)) {
      acc.push(full);
      if (acc.length >= 60) break;
    }
  }
  for (const sub of subDirs) {
    if (acc.length >= 60) break;
    await listNexoYamlFiles(sub, depth + 1, acc);
  }
  return acc;
}

export async function fetchNexoCatalog(force = false) {
  const now = Date.now();
  if (!force && nexoCatalogCache.data && nexoCatalogCache.expiresAt > now) {
    return nexoCatalogCache.data;
  }
  if (nexoCatalogInFlight) return nexoCatalogInFlight;

  nexoCatalogInFlight = (async () => {
    const files = await listNexoYamlFiles("/plugins/Nexo/items");
    const byId = new Map();
    const concurrency = 6;
    let cursor = 0;

    async function worker() {
      while (cursor < files.length) {
        const idx = cursor++;
        const filePath = files[idx];
        try {
          const yamlText = await pikamcText(filePath);
          const parsed = parseNexoItemsYaml(yamlText, filePath);
          for (const item of parsed) {
            if (!byId.has(item.id)) {
              byId.set(item.id, item);
            }
          }
        } catch {
          /* skip unreadable file */
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, files.length)) }, () => worker()));

    const items = [...byId.values()].sort((a, b) =>
      a.pack !== b.pack ? a.pack.localeCompare(b.pack) : a.name.localeCompare(b.name),
    );
    const packs = [...new Set(items.map((x) => x.pack))].sort();
    const data = {
      items,
      packs,
      totalFiles: files.length,
      fetchedAt: Date.now(),
    };
    nexoCatalogCache = { data, expiresAt: Date.now() + NEXO_CACHE_TTL_MS };
    return data;
  })().finally(() => {
    nexoCatalogInFlight = null;
  });

  return nexoCatalogInFlight;
}

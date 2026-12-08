import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { CHAT_ENC_ALG, decryptChatPayload, encryptChatPayload } from "./chatCrypto.mjs";
import { SEED_CASES, SEED_DROPS } from "./seedData.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = path.resolve(__dirname, "../data/jellyvale.db");

function formatCoin(value) {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function hashPassword(password) {
  return crypto.createHash("sha256").update(`jv_salt:${password}`).digest("hex");
}

function createConnection() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA cache_size = -64000;
    PRAGMA mmap_size = 268435456;
    PRAGMA temp_store = MEMORY;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      item_count INTEGER NOT NULL,
      price INTEGER NOT NULL,
      price_fmt TEXT NOT NULL,
      accent TEXT NOT NULL,
      chest_variant TEXT NOT NULL,
      image TEXT NOT NULL,
      theme_tag TEXT NOT NULL,
      description TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS case_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      color TEXT NOT NULL,
      value INTEGER NOT NULL,
      chance REAL NOT NULL,
      image TEXT NOT NULL DEFAULT '/static/items/_placeholder.svg'
    );

    CREATE TABLE IF NOT EXISTS players (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 250000,
      last_bonus_at INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'user',
      is_op INTEGER NOT NULL DEFAULT 0,
      groups_json TEXT NOT NULL DEFAULT '["default"]',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_username TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory (
      uid TEXT PRIMARY KEY,
      username TEXT NOT NULL REFERENCES players(username) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      color TEXT NOT NULL,
      value INTEGER NOT NULL,
      case_id TEXT NOT NULL DEFAULT '',
      obtained_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player TEXT NOT NULL,
      is_bot INTEGER NOT NULL DEFAULT 0,
      item_id TEXT NOT NULL,
      name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      color TEXT NOT NULL,
      value INTEGER NOT NULL,
      image TEXT NOT NULL,
      case_id TEXT NOT NULL REFERENCES cases(id),
      created_at INTEGER NOT NULL,
      value_fmt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS roulette_rounds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL REFERENCES players(username) ON DELETE CASCADE,
      bet_side TEXT NOT NULL,
      bet_amount INTEGER NOT NULL,
      result_side TEXT NOT NULL,
      payout INTEGER NOT NULL,
      commit_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      author TEXT NOT NULL,
      title TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL,
      media_url TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL DEFAULT '',
      frame_style TEXT NOT NULL DEFAULT 'royal',
      tags TEXT NOT NULL DEFAULT '',
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memory_likes (
      memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (memory_id, username)
    );

    CREATE TABLE IF NOT EXISTS chat_rooms (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      invite_code TEXT UNIQUE,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_room_members (
      room_id TEXT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (room_id, username)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
      sender TEXT NOT NULL,
      payload_enc TEXT NOT NULL,
      iv TEXT NOT NULL,
      auth_tag TEXT NOT NULL,
      enc_alg TEXT NOT NULL DEFAULT 'aes-256-gcm',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_emotes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      file_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS music_tracks (
      id TEXT PRIMARY KEY,
      added_by TEXT NOT NULL,
      title TEXT NOT NULL,
      source_url TEXT NOT NULL,
      embed_url TEXT NOT NULL,
      provider TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS music_playlists (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS music_playlist_items (
      playlist_id TEXT NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      added_at INTEGER NOT NULL,
      PRIMARY KEY (playlist_id, track_id)
    );

    CREATE TABLE IF NOT EXISTS music_rooms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      invite_code TEXT NOT NULL UNIQUE,
      host TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      current_track_id TEXT NOT NULL DEFAULT '',
      is_playing INTEGER NOT NULL DEFAULT 0,
      position_sec REAL NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS music_room_members (
      room_id TEXT NOT NULL REFERENCES music_rooms(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (room_id, username)
    );

    CREATE TABLE IF NOT EXISTS music_room_queue (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES music_rooms(id) ON DELETE CASCADE,
      added_by TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL,
      embed_url TEXT NOT NULL,
      provider TEXT NOT NULL,
      video_id TEXT NOT NULL DEFAULT '',
      thumbnail_url TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS build_jobs (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      blueprint_url TEXT NOT NULL DEFAULT '',
      blueprint_file TEXT NOT NULL DEFAULT '',
      budget INTEGER NOT NULL,
      max_builders INTEGER NOT NULL DEFAULT 1,
      location_hint TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      payout_summary_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      completed_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS build_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id TEXT NOT NULL REFERENCES build_jobs(id) ON DELETE CASCADE,
      applicant TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      payout_amount INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE(job_id, applicant)
    );

    CREATE TABLE IF NOT EXISTS meta_flags (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_case_items_case ON case_items(case_id);
    CREATE INDEX IF NOT EXISTS idx_inventory_user ON inventory(username, obtained_at DESC);
    CREATE INDEX IF NOT EXISTS idx_drops_created ON drops(id DESC);
    CREATE INDEX IF NOT EXISTS idx_drops_value ON drops(value DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_memories_created ON memories(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_chat_messages_room ON chat_messages(room_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_chat_members_room ON chat_room_members(room_id);
    CREATE INDEX IF NOT EXISTS idx_chat_members_user ON chat_room_members(username);
    CREATE INDEX IF NOT EXISTS idx_chat_emotes_created ON chat_emotes(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_music_tracks_created ON music_tracks(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_music_tracks_owner ON music_tracks(added_by, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_music_playlists_owner ON music_playlists(owner, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_music_room_members_user ON music_room_members(username);
    CREATE INDEX IF NOT EXISTS idx_music_room_queue_room ON music_room_queue(room_id, position ASC, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_build_jobs_created ON build_jobs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_build_apps_job ON build_applications(job_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_players_role_bal ON players(role DESC, balance DESC);
  `);

  const playerCols = new Set(db.prepare("PRAGMA table_info(players)").all().map((c) => c.name));
  if (!playerCols.has("role")) {
    db.exec("ALTER TABLE players ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  }
  if (!playerCols.has("is_op")) {
    db.exec("ALTER TABLE players ADD COLUMN is_op INTEGER NOT NULL DEFAULT 0");
  }
  if (!playerCols.has("groups_json")) {
    db.exec(`ALTER TABLE players ADD COLUMN groups_json TEXT NOT NULL DEFAULT '["default"]'`);
  }
  if (!playerCols.has("display_name")) {
    db.exec(`ALTER TABLE players ADD COLUMN display_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("bio")) {
    db.exec(`ALTER TABLE players ADD COLUMN bio TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("title")) {
    db.exec(`ALTER TABLE players ADD COLUMN title TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("avatar_url")) {
    db.exec(`ALTER TABLE players ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("avatar_file")) {
    db.exec(`ALTER TABLE players ADD COLUMN avatar_file TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("avatar_frame")) {
    db.exec(`ALTER TABLE players ADD COLUMN avatar_frame TEXT NOT NULL DEFAULT 'none'`);
  }
  if (!playerCols.has("banner_theme")) {
    db.exec(`ALTER TABLE players ADD COLUMN banner_theme TEXT NOT NULL DEFAULT 'obsidian'`);
  }
  if (!playerCols.has("banner_url")) {
    db.exec(`ALTER TABLE players ADD COLUMN banner_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("banner_file")) {
    db.exec(`ALTER TABLE players ADD COLUMN banner_file TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("banner_position_y")) {
    db.exec(`ALTER TABLE players ADD COLUMN banner_position_y INTEGER NOT NULL DEFAULT 50`);
  }
  if (!playerCols.has("discord")) {
    db.exec(`ALTER TABLE players ADD COLUMN discord TEXT NOT NULL DEFAULT ''`);
  }
  if (!playerCols.has("updated_at")) {
    db.exec(`ALTER TABLE players ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0`);
  }

  const musicCols = new Set(db.prepare("PRAGMA table_info(music_tracks)").all().map((c) => c.name));
  if (!musicCols.has("artist")) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN artist TEXT NOT NULL DEFAULT ''`);
  }
  if (!musicCols.has("video_id")) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN video_id TEXT NOT NULL DEFAULT ''`);
  }
  if (!musicCols.has("lyrics")) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN lyrics TEXT NOT NULL DEFAULT ''`);
  }

  // Migrate legacy inventory table if case_id still has a blocking FK to cases(id)
  const invFks = db.prepare("PRAGMA foreign_key_list(inventory)").all();
  if (invFks.some((fk) => fk.table === "cases")) {
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(`
        CREATE TABLE inventory_v2 (
          uid TEXT PRIMARY KEY,
          username TEXT NOT NULL REFERENCES players(username) ON DELETE CASCADE,
          item_id TEXT NOT NULL,
          name TEXT NOT NULL,
          rarity TEXT NOT NULL,
          color TEXT NOT NULL,
          value INTEGER NOT NULL,
          case_id TEXT NOT NULL DEFAULT '',
          obtained_at INTEGER NOT NULL
        );
        INSERT INTO inventory_v2 (uid, username, item_id, name, rarity, color, value, case_id, obtained_at)
        SELECT uid, username, item_id, name, rarity, color, value, COALESCE(case_id, ''), obtained_at FROM inventory;
        DROP TABLE inventory;
        ALTER TABLE inventory_v2 RENAME TO inventory;
        CREATE INDEX IF NOT EXISTS idx_inventory_user ON inventory(username, obtained_at DESC);
      `);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    } finally {
      db.exec("PRAGMA foreign_keys = ON");
    }
  }

  return db;
}

export const db = createConnection();

export function seedIfEmpty() {
  const seededFlag = db
    .prepare(
      "SELECT value FROM meta_flags WHERE key IN ('cases_initial_seeded', 'cases_rebalanced_v2', 'cases_rebalanced_v3') LIMIT 1",
    )
    .get();
  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM cases").get();
  if (seededFlag || countRow.cnt > 0) {
    if (!seededFlag) {
      db.prepare(
        "INSERT OR REPLACE INTO meta_flags (key, value) VALUES ('cases_initial_seeded', ?)",
      ).run(String(Date.now()));
    }
    return false;
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    const insertCase = db.prepare(`
      INSERT INTO cases (id, name, item_count, price, price_fmt, accent, chest_variant, image, theme_tag, description, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertPoolItem = db.prepare(`
      INSERT INTO case_items (case_id, item_id, name, rarity, color, value, chance, image)
      VALUES (?, ?, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg')
    `);

    SEED_CASES.forEach((c, idx) => {
      insertCase.run(
        c.id,
        c.name,
        c.itemCount,
        c.price,
        c.priceFmt,
        c.accent,
        c.chestVariant,
        c.image,
        c.themeTag,
        c.description,
        idx,
      );
      for (const item of c.pool) {
        insertPoolItem.run(
          c.id,
          item.item_id,
          item.name,
          item.rarity,
          item.color,
          item.value,
          item.chance,
        );
      }
    });

    const insertDrop = db.prepare(`
      INSERT INTO drops (id, player, is_bot, item_id, name, rarity, color, value, image, case_id, created_at, value_fmt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of SEED_DROPS) {
      insertDrop.run(
        d.id,
        d.player,
        d.is_bot,
        d.item_id,
        d.name,
        d.rarity,
        d.color,
        d.value,
        d.image,
        d.case_id,
        d.created_at,
        d.value_fmt,
      );
    }

    db.prepare(`
      INSERT OR IGNORE INTO players (username, password_hash, balance, last_bonus_at, created_at)
      VALUES ('Steve', ?, 250000, 0, ?)
    `).run(hashPassword("demo"), Date.now());

    db.prepare(
      "INSERT OR REPLACE INTO meta_flags (key, value) VALUES ('cases_initial_seeded', ?)",
    ).run(String(Date.now()));

    db.exec("COMMIT");
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    invalidateCasesCache();
    invalidateDropsCache();
    return true;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function withTransaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function secureRandomFloat() {
  return crypto.randomBytes(4).readUInt32BE(0) / 0x100000000;
}

export function rollWeighted(pool) {
  const valid = (pool || []).filter((item) => Number(item?.chance) > 0);
  if (!valid.length) {
    throw new ApiError(400, "EMPTY_POOL", "Rương hiện đang trống — chưa có vật phẩm để mở.");
  }
  const total = valid.reduce((s, x) => s + Number(x.chance), 0);
  let r = secureRandomFloat() * total;
  for (const item of valid) {
    r -= Number(item.chance);
    if (r < 0) return item;
  }
  return valid[valid.length - 1];
}

function rebalanceSeedCasesV3() {
  const flag = db.prepare("SELECT value FROM meta_flags WHERE key = 'cases_rebalanced_v3'").get();
  if (flag) return;

  withTransaction(() => {
    const updateCase = db.prepare(
      "UPDATE cases SET item_count = ?, description = ? WHERE id = ?",
    );
    const updateItem = db.prepare(
      "UPDATE case_items SET value = ?, chance = ?, rarity = ?, color = ?, name = ? WHERE case_id = ? AND item_id = ?",
    );
    for (const c of SEED_CASES) {
      updateCase.run(c.pool.length, c.description, c.id);
      for (const item of c.pool) {
        updateItem.run(
          item.value,
          item.chance,
          item.rarity,
          item.color,
          item.name,
          c.id,
          item.item_id,
        );
      }
      db.prepare(
        "UPDATE cases SET item_count = (SELECT COUNT(*) FROM case_items WHERE case_id = ?) WHERE id = ?",
      ).run(c.id, c.id);
    }
    db.prepare(
      "INSERT OR REPLACE INTO meta_flags (key, value) VALUES ('cases_rebalanced_v3', ?)",
    ).run(String(Date.now()));
  });
  invalidateCasesCache();
}

let casesCache = null;

export function invalidateCasesCache() {
  casesCache = null;
}

export function getCases() {
  if (casesCache) return casesCache;
  const caseRows = db
    .prepare("SELECT * FROM cases ORDER BY sort_order ASC")
    .all();
  const itemRows = db
    .prepare("SELECT * FROM case_items ORDER BY id ASC")
    .all();
  const byCase = new Map();
  for (const item of itemRows) {
    if (!byCase.has(item.case_id)) byCase.set(item.case_id, []);
    byCase.get(item.case_id).push({
      item_id: item.item_id,
      name: item.name,
      rarity: item.rarity,
      color: item.color,
      value: item.value,
      chance: item.chance,
    });
  }
  casesCache = caseRows.map((c) => {
    const pool = byCase.get(c.id) || [];
    return {
      id: c.id,
      name: c.name,
      itemCount: pool.length,
      price: c.price,
      priceFmt: c.price_fmt,
      accent: c.accent,
      chestVariant: c.chest_variant,
      image: c.image,
      themeTag: c.theme_tag,
      description: c.description,
      pool,
    };
  });
  return casesCache;
}

let dropsCache = null;

export function invalidateDropsCache() {
  dropsCache = null;
}

export function getDrops() {
  if (dropsCache) return dropsCache;
  const drops = db
    .prepare("SELECT * FROM drops ORDER BY id DESC LIMIT 30")
    .all();
  const best =
    db.prepare("SELECT * FROM drops ORDER BY value DESC, id DESC LIMIT 1").get() ||
    null;
  dropsCache = { drops, best };
  return dropsCache;
}

function findPlayerRow(rawUsername) {
  const clean = String(rawUsername || "").trim();
  if (!clean) return null;
  return db.prepare("SELECT * FROM players WHERE LOWER(username) = LOWER(?)").get(clean) || null;
}

export function getPlayerInventory(username) {
  const clean = String(username || "").trim();
  if (!clean) return [];
  return db
    .prepare(
      `SELECT uid, item_id, name, rarity, color, value, case_id, obtained_at AS obtainedAt
       FROM inventory WHERE LOWER(username) = LOWER(?) ORDER BY obtained_at DESC`,
    )
    .all(clean);
}

export function loginOrCreatePlayer(username, password) {
  const clean = String(username || "").trim();
  if (!clean) throw new ApiError(400, "VALIDATION_ERROR", "Tên nhân vật không được trống.");
  const pwHash = hashPassword(String(password || ""));

  return withTransaction(() => {
    let player = db
      .prepare("SELECT username, balance, last_bonus_at FROM players WHERE username = ?")
      .get(clean);
    if (!player) {
      db.prepare(
        "INSERT INTO players (username, password_hash, balance, last_bonus_at, created_at) VALUES (?, ?, 250000, 0, ?)",
      ).run(clean, pwHash, Date.now());
      player = { username: clean, balance: 250000, last_bonus_at: 0 };
    }
    return {
      user: player,
      inventory: getPlayerInventory(clean),
    };
  });
}

export const ALLOWED_AVATAR_FRAMES = new Set([
  "none",
  "avatar-fire",
  "sakura",
  "naruto",
  "jjk",
  "onepiece",
  "conan",
  "doraemon",
  "gundam",
  "hellokitty",
  "demonslayer",
  "dragonball",
]);

export const ALLOWED_BANNER_THEMES = new Set([
  "obsidian",
  "sakura",
  "fire",
  "ocean",
  "royal",
  "emerald",
]);

function clampBannerPosY(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, n));
}

function formatPlayerRow(row) {
  let groups = ["default"];
  try {
    groups = JSON.parse(row.groups_json || '["default"]');
  } catch {
    groups = ["default"];
  }
  return {
    username: row.username,
    balance: row.balance,
    last_bonus_at: row.last_bonus_at,
    role: row.role === "admin" ? "admin" : "user",
    isOp: Boolean(row.is_op),
    groups,
    displayName: row.display_name || "",
    bio: row.bio || "",
    title: row.title || "",
    avatarUrl: row.avatar_url || "",
    avatarFrame: ALLOWED_AVATAR_FRAMES.has(row.avatar_frame) ? row.avatar_frame : "none",
    bannerTheme: ALLOWED_BANNER_THEMES.has(row.banner_theme) ? row.banner_theme : "obsidian",
    bannerUrl: row.banner_url || "",
    bannerPositionY: clampBannerPosY(row.banner_position_y),
    discord: row.discord || "",
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
  };
}

export function syncPlayerFromRemote(username, remoteBalance, roleInfo) {
  const clean = String(username || "").trim();
  const bal = Math.max(0, Math.floor(Number(remoteBalance) || 0));
  const role = roleInfo?.role === "admin" ? "admin" : "user";
  const isOp = roleInfo?.isOp ? 1 : 0;
  const groupsJson = JSON.stringify(roleInfo?.groups?.length ? roleInfo.groups : ["default"]);

  return withTransaction(() => {
    const existing = findPlayerRow(clean);
    let targetUsername = clean;
    if (!existing) {
      db.prepare(
        `INSERT INTO players (username, password_hash, balance, last_bonus_at, role, is_op, groups_json, created_at)
         VALUES (?, 'pikamc-authme', ?, 0, ?, ?, ?, ?)`,
      ).run(clean, bal, role, isOp, groupsJson, Date.now());
    } else {
      targetUsername = existing.username;
      db.prepare(
        "UPDATE players SET balance = ?, role = ?, is_op = ?, groups_json = ? WHERE username = ?",
      ).run(bal, role, isOp, groupsJson, targetUsername);
    }
    const updated = db.prepare("SELECT * FROM players WHERE username = ?").get(targetUsername);
    return {
      user: formatPlayerRow(updated),
      inventory: getPlayerInventory(targetUsername),
    };
  });
}

export function listAllPlayers() {
  return db
    .prepare("SELECT * FROM players ORDER BY role DESC, balance DESC")
    .all()
    .map(formatPlayerRow);
}

export function updateCasePriceTx(caseId, price, description) {
  const newPrice = Math.floor(Number(price));
  if (!Number.isFinite(newPrice) || newPrice < 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Giá rương không hợp lệ.");
  }
  return withTransaction(() => {
    const existing = db.prepare("SELECT * FROM cases WHERE id = ?").get(caseId);
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");
    const nextDesc =
      typeof description === "string" && description.trim()
        ? description.trim()
        : existing.description;
    db.prepare("UPDATE cases SET price = ?, price_fmt = ?, description = ? WHERE id = ?").run(
      newPrice,
      formatCoin(newPrice),
      nextDesc,
      caseId,
    );
    invalidateCasesCache();
    return getCases();
  });
}

const RARITY_COLOR_MAP = {
  consumer: "#b0c3d9",
  industrial: "#5e98d9",
  milspec: "#4b69ff",
  restricted: "#8847ff",
  classified: "#d32ce6",
  covert: "#eb4b4b",
};

function normalizeCaseItemInput(input, { defaultRarity = "consumer", fallbackNameToId = false } = {}) {
  const rawId = String(input?.item_id || "").trim();
  const source = String(input?.source || "").trim().toLowerCase();
  const isVanilla = source === "minecraft" || /^minecraft:/i.test(rawId);

  let itemId = "";
  if (isVanilla) {
    const vanillaSlug = rawId.replace(/^minecraft:/i, "").trim().toLowerCase();
    if (!/^[a-z0-9_]{1,50}$/.test(vanillaSlug)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Mã vật phẩm Minecraft mặc định chỉ gồm chữ thường, số và dấu gạch dưới (vd: diamond_sword).",
      );
    }
    itemId = `minecraft:${vanillaSlug}`;
  } else {
    if (!/^[a-zA-Z0-9_:-]{1,64}$/.test(rawId)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Mã vật phẩm (item_id) không hợp lệ.");
    }
    itemId = rawId;
  }

  const name = String(input?.name || (fallbackNameToId ? itemId : "")).trim();
  const rarity = String(input?.rarity || defaultRarity).trim().toLowerCase();
  const value = Math.floor(Number(input?.value));
  const chance = Number(input?.chance);

  if (!name) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tên vật phẩm không được trống.");
  }
  if (!Object.hasOwn(RARITY_COLOR_MAP, rarity)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Độ hiếm không hợp lệ.");
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Giá trị Coin không hợp lệ.");
  }
  if (!Number.isFinite(chance) || chance <= 0 || chance > 100) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tỉ lệ rơi phải nằm trong khoảng (0, 100].");
  }

  return {
    item_id: itemId,
    name,
    rarity,
    color: RARITY_COLOR_MAP[rarity],
    value,
    chance,
  };
}

export function addItemToCaseTx(caseId, input) {
  const item = normalizeCaseItemInput(input);

  return withTransaction(() => {
    const chest = db.prepare("SELECT id FROM cases WHERE id = ?").get(caseId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    const dup = db
      .prepare("SELECT id FROM case_items WHERE case_id = ? AND item_id = ?")
      .get(caseId, item.item_id);
    if (dup) {
      throw new ApiError(409, "DUPLICATE_ITEM", `Vật phẩm "${item.item_id}" đã tồn tại trong rương này.`);
    }

    db.prepare(
      `INSERT INTO case_items (case_id, item_id, name, rarity, color, value, chance, image)
       VALUES (?, ?, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg')`,
    ).run(caseId, item.item_id, item.name, item.rarity, item.color, item.value, item.chance);

    db.prepare(
      "UPDATE cases SET item_count = (SELECT COUNT(*) FROM case_items WHERE case_id = ?) WHERE id = ?",
    ).run(caseId, caseId);

    invalidateCasesCache();
    return getCases();
  });
}

export function updateCaseItemTx(caseId, itemId, input) {
  const cleanItemId = String(itemId || "").trim();
  if (!cleanItemId) {
    throw new ApiError(400, "VALIDATION_ERROR", "Thiếu mã vật phẩm cần sửa.");
  }

  return withTransaction(() => {
    const existing = db
      .prepare("SELECT * FROM case_items WHERE case_id = ? AND item_id = ?")
      .get(caseId, cleanItemId);
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong rương.");
    }

    const nextName = String(input?.name ?? existing.name).trim();
    const nextRarity = String(input?.rarity ?? existing.rarity).trim().toLowerCase();
    const nextValue = Math.floor(Number(input?.value ?? existing.value));
    const nextChance = Number(input?.chance ?? existing.chance);

    if (!nextName) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tên vật phẩm không được trống.");
    }
    if (!Object.hasOwn(RARITY_COLOR_MAP, nextRarity)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Độ hiếm không hợp lệ.");
    }
    if (!Number.isFinite(nextValue) || nextValue < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Giá trị Coin không hợp lệ.");
    }
    if (!Number.isFinite(nextChance) || nextChance <= 0 || nextChance > 100) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tỉ lệ rơi phải nằm trong khoảng (0, 100].");
    }

    db.prepare(
      `UPDATE case_items
       SET name = ?, rarity = ?, color = ?, value = ?, chance = ?
       WHERE id = ?`,
    ).run(nextName, nextRarity, RARITY_COLOR_MAP[nextRarity], nextValue, nextChance, existing.id);

    invalidateCasesCache();
    return getCases();
  });
}

function solveCaseRtpUpdates(chest, items, targetRtpPercent, mode = "rebalance_chances") {
  const price = Number(chest?.price || 0);
  if (!Number.isFinite(price) || price <= 0) {
    throw new ApiError(400, "VALIDATION_ERROR", `Rương "${chest?.name || ""}" có giá bằng 0, không tính được RTP.`);
  }
  if (!items.length) {
    throw new ApiError(400, "EMPTY_POOL", "Rương chưa có vật phẩm.");
  }

  const values = items.map((it) => Math.max(0, Number(it.value || 0)));
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const minRtp = (minV / price) * 100;
  const maxRtp = (maxV / price) * 100;

  if (mode === "scale_values") {
    const totalChance = items.reduce((s, it) => s + Math.max(0, Number(it.chance || 0)), 0);
    if (totalChance <= 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tổng tỉ lệ vật phẩm bằng 0.");
    }
    const currentEv = items.reduce(
      (s, it) => s + Math.max(0, Number(it.value || 0)) * (Math.max(0, Number(it.chance || 0)) / totalChance),
      0,
    );
    if (currentEv <= 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Giá trị kỳ vọng hiện tại bằng 0, không thể scale.");
    }
    const targetEv = price * (targetRtpPercent / 100);
    const factor = targetEv / currentEv;
    return items.map((it) => ({
      id: it.id,
      value: Math.max(1, Math.round(Math.max(1, Number(it.value || 1)) * factor)),
      chance: Number(it.chance),
    }));
  }

  if (targetRtpPercent < minRtp - 0.1 || targetRtpPercent > maxRtp + 0.1) {
    throw new ApiError(
      400,
      "RTP_OUT_OF_RANGE",
      `Giữ nguyên giá Coin từng món thì RTP rương "${chest.name}" chỉ đạt ${minRtp.toFixed(1)}% – ${maxRtp.toFixed(1)}%. Hãy chọn trong khoảng này hoặc đổi sang chế độ cân lại giá trị Coin.`,
    );
  }

  if (maxV === minV) {
    const total = items.reduce((s, it) => s + Math.max(0.01, Number(it.chance || 1)), 0);
    const normalized = items.map((it) =>
      Math.max(0.01, Math.round(((Math.max(0.01, Number(it.chance || 1)) / total) * 100) * 1000) / 1000),
    );
    return items.map((it, idx) => ({ id: it.id, value: Number(it.value), chance: normalized[idx] }));
  }

  const targetEv = Math.min(maxV, Math.max(minV, price * (targetRtpPercent / 100)));
  const meanV = values.reduce((s, v) => s + v, 0) / values.length;
  const spanV = Math.max(1, maxV - minV);
  const z = values.map((v) => (v - meanV) / spanV);
  const w0 = items.map((it) => Math.max(0.05, Number(it.chance || 1)));

  const evalBeta = (beta) => {
    const exps = z.map((zi) => beta * zi);
    const maxExp = Math.max(...exps);
    const rawW = w0.map((w, idx) => w * Math.exp(exps[idx] - maxExp));
    const sumW = rawW.reduce((s, x) => s + x, 0) || 1;
    const probs = rawW.map((w) => w / sumW);
    const ev = probs.reduce((s, p, idx) => s + values[idx] * p, 0);
    return { probs, ev };
  };

  let lo = -250;
  let hi = 250;
  for (let iter = 0; iter < 90; iter += 1) {
    const mid = (lo + hi) * 0.5;
    const { ev } = evalBeta(mid);
    if (Math.abs(ev - targetEv) < 1e-4) {
      lo = hi = mid;
      break;
    }
    if (ev < targetEv) lo = mid;
    else hi = mid;
  }

  const { probs } = evalBeta((lo + hi) * 0.5);
  const rounded = probs.map((p) => {
    const pct = p * 100;
    if (pct >= 1) return Math.round(pct * 100) / 100;
    if (pct >= 0.01) return Math.round(pct * 1000) / 1000;
    return Math.max(0.001, Math.round(pct * 10000) / 10000);
  });

  // Adjust the largest-weight item so rounded chances sum cleanly to 100%.
  let maxIdx = 0;
  for (let i = 1; i < rounded.length; i += 1) {
    if (rounded[i] > rounded[maxIdx]) maxIdx = i;
  }
  const otherSum = rounded.reduce((s, x, idx) => (idx === maxIdx ? s : s + x), 0);
  if (otherSum < 99.999) {
    rounded[maxIdx] = Math.max(0.001, Math.round((100 - otherSum) * 1000) / 1000);
  }

  return items.map((it, idx) => ({
    id: it.id,
    value: Number(it.value),
    chance: rounded[idx],
  }));
}

export function setCaseRtpTx(caseId, targetRtpPercent, mode = "rebalance_chances") {
  const cleanId = String(caseId || "").trim();
  const targetRtp = Number(targetRtpPercent);
  const cleanMode = mode === "scale_values" ? "scale_values" : "rebalance_chances";
  if (!cleanId) {
    throw new ApiError(400, "VALIDATION_ERROR", "Thiếu mã rương.");
  }
  if (!Number.isFinite(targetRtp) || targetRtp < 5 || targetRtp > 500) {
    throw new ApiError(400, "VALIDATION_ERROR", "RTP mục tiêu phải nằm trong khoảng 5% – 500%.");
  }

  return withTransaction(() => {
    const chest = db.prepare("SELECT * FROM cases WHERE id = ?").get(cleanId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    const items = db
      .prepare("SELECT * FROM case_items WHERE case_id = ? ORDER BY id ASC")
      .all(cleanId);
    const updates = solveCaseRtpUpdates(chest, items, targetRtp, cleanMode);

    const stmt = db.prepare("UPDATE case_items SET value = ?, chance = ? WHERE id = ?");
    for (const u of updates) {
      stmt.run(u.value, u.chance, u.id);
    }

    invalidateCasesCache();
    return getCases();
  });
}

export function setAllCasesRtpTx(targetRtpPercent, mode = "rebalance_chances") {
  const targetRtp = Number(targetRtpPercent);
  const cleanMode = mode === "scale_values" ? "scale_values" : "rebalance_chances";
  if (!Number.isFinite(targetRtp) || targetRtp < 5 || targetRtp > 500) {
    throw new ApiError(400, "VALIDATION_ERROR", "RTP mục tiêu phải nằm trong khoảng 5% – 500%.");
  }

  return withTransaction(() => {
    const allCases = db.prepare("SELECT * FROM cases ORDER BY sort_order ASC").all();
    const getItemsStmt = db.prepare("SELECT * FROM case_items WHERE case_id = ? ORDER BY id ASC");
    const updateStmt = db.prepare("UPDATE case_items SET value = ?, chance = ? WHERE id = ?");
    let updatedCount = 0;
    const skipped = [];

    for (const chest of allCases) {
      const items = getItemsStmt.all(chest.id);
      try {
        const updates = solveCaseRtpUpdates(chest, items, targetRtp, cleanMode);
        for (const u of updates) {
          updateStmt.run(u.value, u.chance, u.id);
        }
        updatedCount += 1;
      } catch (err) {
        skipped.push({
          id: chest.id,
          name: chest.name,
          reason: err instanceof Error ? err.message : "Không thể áp dụng RTP",
        });
      }
    }

    invalidateCasesCache();
    return {
      updatedCount,
      totalCases: allCases.length,
      skipped,
      cases: getCases(),
    };
  });
}

export function removeItemFromCaseTx(caseId, itemId) {
  return withTransaction(() => {
    const chest = db.prepare("SELECT id FROM cases WHERE id = ?").get(caseId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    const res = db
      .prepare("DELETE FROM case_items WHERE case_id = ? AND item_id = ?")
      .run(caseId, itemId);
    if (res.changes === 0) {
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong rương.");
    }
    db.prepare(
      "UPDATE cases SET item_count = (SELECT COUNT(*) FROM case_items WHERE case_id = ?) WHERE id = ?",
    ).run(caseId, caseId);
    invalidateCasesCache();
    return getCases();
  });
}

export function clearCaseItemsTx(caseId) {
  const cleanId = String(caseId || "").trim();
  if (!cleanId) throw new ApiError(400, "VALIDATION_ERROR", "Thiếu mã rương.");

  return withTransaction(() => {
    const chest = db.prepare("SELECT id FROM cases WHERE id = ?").get(cleanId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    db.prepare("DELETE FROM case_items WHERE case_id = ?").run(cleanId);
    db.prepare("UPDATE cases SET item_count = 0 WHERE id = ?").run(cleanId);
    invalidateCasesCache();
    return getCases();
  });
}

export function normalizeCaseChancesTx(caseId) {
  const cleanId = String(caseId || "").trim();
  if (!cleanId) throw new ApiError(400, "VALIDATION_ERROR", "Thiếu mã rương.");

  return withTransaction(() => {
    const chest = db.prepare("SELECT id FROM cases WHERE id = ?").get(cleanId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    const items = db
      .prepare("SELECT id, chance FROM case_items WHERE case_id = ? ORDER BY id ASC")
      .all(cleanId);
    if (!items.length) {
      throw new ApiError(400, "EMPTY_POOL", "Rương đang trống, chưa có vật phẩm để chuẩn hóa tỉ lệ.");
    }

    const weights = items.map((it) => Math.max(0.001, Number(it.chance || 1)));
    const total = weights.reduce((s, w) => s + w, 0) || 1;
    const rounded = weights.map((w) => {
      const pct = (w / total) * 100;
      if (pct >= 1) return Math.round(pct * 100) / 100;
      if (pct >= 0.01) return Math.round(pct * 1000) / 1000;
      return Math.max(0.001, Math.round(pct * 10000) / 10000);
    });

    let maxIdx = 0;
    for (let i = 1; i < rounded.length; i += 1) {
      if (rounded[i] > rounded[maxIdx]) maxIdx = i;
    }
    const otherSum = rounded.reduce((s, x, idx) => (idx === maxIdx ? s : s + x), 0);
    if (otherSum < 99.999) {
      rounded[maxIdx] = Math.max(0.001, Math.round((100 - otherSum) * 1000) / 1000);
    }

    const stmt = db.prepare("UPDATE case_items SET chance = ? WHERE id = ?");
    for (let i = 0; i < items.length; i += 1) {
      stmt.run(rounded[i], items[i].id);
    }

    invalidateCasesCache();
    return getCases();
  });
}

const CHEST_VARIANT_DEFAULTS = {
  nature: { image: "/static/cases/chest-nature.png", accent: "#34d399" },
  royal: { image: "/static/cases/chest-royal.png", accent: "#fbbf24" },
  ocean: { image: "/static/cases/chest-ocean.png", accent: "#38bdf8" },
  candy: { image: "/static/cases/chest-candy.png", accent: "#f472b6" },
};

function slugifyCaseId(name) {
  const ascii = String(name || "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 44);
  if (!ascii) return `case-${crypto.randomBytes(3).toString("hex")}`;
  return /^[a-z0-9]/.test(ascii) ? ascii : `case-${ascii}`;
}

export function createCaseTx(input) {
  const name = String(input?.name || "").trim();
  if (!name || name.length > 64) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tên rương phải từ 1–64 ký tự.");
  }

  const price = Math.floor(Number(input?.price));
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000_000) {
    throw new ApiError(400, "VALIDATION_ERROR", "Giá rương không hợp lệ.");
  }

  const rawVariant = String(input?.chestVariant || "royal").trim().toLowerCase();
  const chestVariant = Object.hasOwn(CHEST_VARIANT_DEFAULTS, rawVariant) ? rawVariant : "royal";
  const defaults = CHEST_VARIANT_DEFAULTS[chestVariant];

  const rawAccent = String(input?.accent || "").trim();
  const accent = /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent : defaults.accent;

  const themeTag = String(input?.themeTag || "Tùy chỉnh").trim().slice(0, 24) || "Tùy chỉnh";
  const description =
    String(input?.description || "").trim().slice(0, 240) || "Rương tùy chỉnh JellyVale.";

  const rawId = String(input?.id || "").trim().toLowerCase();
  const id = rawId || slugifyCaseId(name);
  if (!/^[a-z0-9][a-z0-9_-]{1,48}$/.test(id)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Mã rương chỉ gồm chữ thường a-z, số, dấu - hoặc _ (2–49 ký tự).",
    );
  }

  const init = input?.initialItem;
  const initialItem =
    init && String(init.item_id || "").trim()
      ? normalizeCaseItemInput(init, {
          defaultRarity: "milspec",
          fallbackNameToId: true,
        })
      : null;

  return withTransaction(() => {
    const dup = db.prepare("SELECT id FROM cases WHERE id = ?").get(id);
    if (dup) {
      throw new ApiError(409, "DUPLICATE_CASE", `Rương với mã "${id}" đã tồn tại.`);
    }
    const maxSortRow = db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM cases").get();
    const sortOrder = Number(maxSortRow?.max_sort ?? -1) + 1;
    const initCount = initialItem ? 1 : 0;

    db.prepare(
      `INSERT INTO cases (id, name, item_count, price, price_fmt, accent, chest_variant, image, theme_tag, description, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      name,
      initCount,
      price,
      formatCoin(price),
      accent,
      chestVariant,
      defaults.image,
      themeTag,
      description,
      sortOrder,
    );

    if (initialItem) {
      db.prepare(
        `INSERT INTO case_items (case_id, item_id, name, rarity, color, value, chance, image)
         VALUES (?, ?, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg')`,
      ).run(
        id,
        initialItem.item_id,
        initialItem.name,
        initialItem.rarity,
        initialItem.color,
        initialItem.value,
        initialItem.chance,
      );
    }

    invalidateCasesCache();
    return { createdId: id, cases: getCases() };
  });
}

export function deleteCaseTx(caseId) {
  const id = String(caseId || "").trim();
  if (!id) throw new ApiError(400, "VALIDATION_ERROR", "Thiếu mã rương cần xóa.");

  return withTransaction(() => {
    const existing = db.prepare("SELECT id FROM cases WHERE id = ?").get(id);
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    db.prepare(
      "INSERT OR REPLACE INTO meta_flags (key, value) VALUES ('cases_initial_seeded', ?)",
    ).run(String(Date.now()));
    db.prepare("DELETE FROM drops WHERE case_id = ?").run(id);
    db.prepare("DELETE FROM cases WHERE id = ?").run(id);
    invalidateCasesCache();
    invalidateDropsCache();
    return getCases();
  });
}

export function logAdminAction(adminUsername, action, target = "", detail = "") {
  db.prepare(
    `INSERT INTO admin_audit_logs (admin_username, action, target, detail, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(adminUsername, action, target, detail, Date.now());
}

export function getAdminAuditLogs() {
  return db.prepare("SELECT * FROM admin_audit_logs ORDER BY id DESC LIMIT 30").all();
}

export function claimInventoryForWithdrawTx(username, uid) {
  const cleanUid = String(uid || "").trim();
  if (!cleanUid) throw new ApiError(400, "VALIDATION_ERROR", "Thiếu mã vật phẩm cần rút.");
  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    const item = db
      .prepare("SELECT * FROM inventory WHERE uid = ? AND LOWER(username) = LOWER(?)")
      .get(cleanUid, player.username);
    if (!item) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong túi.");
    db.prepare("DELETE FROM inventory WHERE uid = ?").run(cleanUid);
    return item;
  });
}

export function restoreWithdrawnInventoryTx(item) {
  if (!item?.uid || !item?.username) return;
  withTransaction(() => {
    const player = findPlayerRow(item.username);
    if (!player) return;
    db.prepare(
      `INSERT OR IGNORE INTO inventory (uid, username, item_id, name, rarity, color, value, case_id, obtained_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      item.uid,
      player.username,
      item.item_id,
      item.name,
      item.rarity,
      item.color,
      item.value,
      item.case_id || "",
      item.obtained_at || Date.now(),
    );
  });
}

export function withdrawInventoryTx(username, uid) {
  const claimed = claimInventoryForWithdrawTx(username, uid);
  return {
    withdrawnItem: claimed,
    ...getPlayerState(claimed.username),
  };
}

export function hasLocalPlayer(username) {
  return Boolean(findPlayerRow(username));
}

export function getPlayerState(username) {
  const player = findPlayerRow(username);
  if (!player) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy người chơi.");
  return { user: formatPlayerRow(player), inventory: getPlayerInventory(player.username) };
}

export function openCaseTx(username, caseId) {
  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    const canonicalUser = player.username;

    const chest = db.prepare("SELECT * FROM cases WHERE id = ?").get(caseId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    if (player.balance < chest.price) {
      throw new ApiError(
        400,
        "INSUFFICIENT_BALANCE",
        `Không đủ Coin (cần ${chest.price_fmt} Coin).`,
      );
    }

    const pool = db
      .prepare("SELECT * FROM case_items WHERE case_id = ?")
      .all(caseId);
    const won = rollWeighted(pool);
    const now = Date.now();
    const uid = `${won.item_id}_${now}_${crypto.randomBytes(3).toString("hex")}`;
    const nextBalance = player.balance - chest.price;

    db.prepare("UPDATE players SET balance = ? WHERE username = ?").run(
      nextBalance,
      canonicalUser,
    );
    db.prepare(
      `INSERT INTO inventory (uid, username, item_id, name, rarity, color, value, case_id, obtained_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(uid, canonicalUser, won.item_id, won.name, won.rarity, won.color, won.value, caseId, now);

    const dropRes = db
      .prepare(
        `INSERT INTO drops (player, is_bot, item_id, name, rarity, color, value, image, case_id, created_at, value_fmt)
         VALUES (?, 0, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg', ?, ?, ?)`,
      )
      .run(
        canonicalUser,
        won.item_id,
        won.name,
        won.rarity,
        won.color,
        won.value,
        caseId,
        Math.floor(now / 1000),
        formatCoin(won.value),
      );

    invalidateDropsCache();
    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(canonicalUser);
    return {
      user: formatPlayerRow(updatedPlayer),
      priceCharged: chest.price,
      wonItem: {
        item_id: won.item_id,
        name: won.name,
        rarity: won.rarity,
        color: won.color,
        value: won.value,
        chance: won.chance,
      },
      inventoryItem: {
        uid,
        item_id: won.item_id,
        name: won.name,
        rarity: won.rarity,
        color: won.color,
        value: won.value,
        case_id: caseId,
        obtainedAt: now,
      },
      dropId: Number(dropRes.lastInsertRowid),
      ...getDrops(),
    };
  });
}

export function sellInventoryTx(username, uid) {
  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    const item = db
      .prepare("SELECT * FROM inventory WHERE uid = ? AND LOWER(username) = LOWER(?)")
      .get(uid, player.username);
    if (!item) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong túi.");

    db.prepare("DELETE FROM inventory WHERE uid = ?").run(uid);
    db.prepare("UPDATE players SET balance = balance + ? WHERE username = ?").run(
      item.value,
      player.username,
    );
    return { soldValue: item.value, ...getPlayerState(player.username) };
  });
}

export function sellAllInventoryTx(username) {
  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    const items = db
      .prepare("SELECT uid, value FROM inventory WHERE LOWER(username) = LOWER(?)")
      .all(player.username);
    if (!items.length) return { totalSold: 0, ...getPlayerState(player.username) };
    const totalSold = items.reduce((s, i) => s + Number(i.value || 0), 0);
    db.prepare("DELETE FROM inventory WHERE LOWER(username) = LOWER(?)").run(player.username);
    db.prepare("UPDATE players SET balance = balance + ? WHERE username = ?").run(
      totalSold,
      player.username,
    );
    return { totalSold, ...getPlayerState(player.username) };
  });
}

export function spinRouletteTx(username, side, bet) {
  const validSides = new Set(["village", "steve", "pillager"]);
  if (!validSides.has(side)) throw new ApiError(400, "VALIDATION_ERROR", "Cửa cược không hợp lệ.");
  const amount = Math.floor(Number(bet));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Số Coin cược phải lớn hơn 0.");
  }

  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    if (player.balance < amount) {
      throw new ApiError(400, "INSUFFICIENT_BALANCE", "Số dư Coin không đủ.");
    }

    const roll = crypto.randomInt(0, 100);
    let resultSide;
    if (side === "pillager") {
      resultSide = roll < 2 ? "pillager" : roll < 51 ? "village" : "steve";
    } else if (side === "village") {
      resultSide = roll < 25 ? "village" : roll < 98 ? "steve" : "pillager";
    } else {
      resultSide = roll < 25 ? "steve" : roll < 98 ? "village" : "pillager";
    }
    const mult = resultSide === "pillager" ? 14 : 2;
    const payout = resultSide === side ? amount * mult : 0;
    const nextBalance = player.balance - amount + payout;
    const commitHash = crypto.randomBytes(8).toString("hex");

    db.prepare("UPDATE players SET balance = ? WHERE username = ?").run(nextBalance, player.username);
    db.prepare(
      `INSERT INTO roulette_rounds (username, bet_side, bet_amount, result_side, payout, commit_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(player.username, side, amount, resultSide, payout, commitHash, Date.now());

    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(player.username);
    return {
      user: formatPlayerRow(updatedPlayer),
      resultSide,
      payout,
      commitHash,
    };
  });
}

export function playBattleTx(username, caseId, botName) {
  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    const canonicalUser = player.username;
    const chest = db.prepare("SELECT * FROM cases WHERE id = ?").get(caseId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");
    if (player.balance < chest.price) {
      throw new ApiError(400, "INSUFFICIENT_BALANCE", "Số dư Coin không đủ.");
    }

    const pool = db.prepare("SELECT * FROM case_items WHERE case_id = ?").all(caseId);
    const playerItem = rollWeighted(pool);
    const botRollA = rollWeighted(pool);
    const botRollB = rollWeighted(pool);
    const botItem = botRollB.value > botRollA.value ? botRollB : botRollA;
    const tieBreak = playerItem.value === botItem.value;
    const won =
      playerItem.value > botItem.value ||
      (tieBreak && crypto.randomInt(0, 100) < 20);
    const now = Date.now();
    const nextBalance = player.balance - chest.price;

    db.prepare("UPDATE players SET balance = ? WHERE username = ?").run(nextBalance, canonicalUser);

    const insertInv = db.prepare(
      `INSERT INTO inventory (uid, username, item_id, name, rarity, color, value, case_id, obtained_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertDrop = db.prepare(
      `INSERT INTO drops (player, is_bot, item_id, name, rarity, color, value, image, case_id, created_at, value_fmt)
       VALUES (?, ?, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg', ?, ?, ?)`,
    );

    if (won) {
      for (const item of [playerItem, botItem]) {
        const uid = `${item.item_id}_${now}_${crypto.randomBytes(3).toString("hex")}`;
        insertInv.run(uid, canonicalUser, item.item_id, item.name, item.rarity, item.color, item.value, caseId, now);
      }
      insertDrop.run(
        canonicalUser,
        0,
        playerItem.item_id,
        playerItem.name,
        playerItem.rarity,
        playerItem.color,
        playerItem.value,
        caseId,
        Math.floor(now / 1000),
        formatCoin(playerItem.value),
      );
    } else {
      insertDrop.run(
        botName || "JellyBot",
        1,
        botItem.item_id,
        botItem.name,
        botItem.rarity,
        botItem.color,
        botItem.value,
        caseId,
        Math.floor(now / 1000),
        formatCoin(botItem.value),
      );
    }

    invalidateDropsCache();
    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(canonicalUser);
    return {
      user: formatPlayerRow(updatedPlayer),
      priceCharged: chest.price,
      inventory: getPlayerInventory(canonicalUser),
      playerItem,
      botItem,
      won,
      tieBreak,
      ...getDrops(),
    };
  });
}

export function upgradeItemsTx(username, uids, targetItemId) {
  if (!Array.isArray(uids) || uids.length !== 2) {
    throw new ApiError(400, "VALIDATION_ERROR", "Cần chọn đúng 2 vật phẩm khác nhau.");
  }
  const cleanUids = uids.map((u) => (typeof u === "string" ? u.trim() : ""));
  if (!cleanUids[0] || !cleanUids[1] || cleanUids[0] === cleanUids[1]) {
    throw new ApiError(400, "VALIDATION_ERROR", "Cần chọn đúng 2 vật phẩm khác nhau.");
  }
  const cleanTargetId = typeof targetItemId === "string" ? targetItemId.trim() : "";
  if (!cleanTargetId) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng chọn vật phẩm đích hợp lệ.");
  }

  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    const canonicalUser = player.username;
    const placeholders = cleanUids.map(() => "?").join(",");
    const selected = db
      .prepare(`SELECT * FROM inventory WHERE LOWER(username) = LOWER(?) AND uid IN (${placeholders})`)
      .all(canonicalUser, ...cleanUids);
    if (selected.length !== 2) {
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đủ 2 vật phẩm trong túi.");
    }

    const target = db
      .prepare(
        `SELECT ci.*
         FROM case_items ci
         INNER JOIN cases c ON c.id = ci.case_id
         WHERE ci.item_id = ?
         ORDER BY c.sort_order ASC, ci.id ASC
         LIMIT 1`,
      )
      .get(cleanTargetId);
    if (!target) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm đích.");
    if (!Number.isFinite(target.value) || target.value <= 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Vật phẩm đích phải có giá trị lớn hơn 0 Coin.");
    }

    if (selected.some((s) => s.item_id === cleanTargetId)) {
      throw new ApiError(400, "DUPLICATE_ITEM_ID", "Không thể nâng cấp trùng ID với vật phẩm cược.");
    }

    const totalInput = selected.reduce((s, i) => s + Math.max(0, Number(i.value || 0)), 0);
    const rawChance = (90 * totalInput) / target.value;
    const chance = Number.isFinite(rawChance) ? Math.min(85, Math.max(1, rawChance)) : 1;
    const roll = secureRandomFloat() * 100;
    const success = roll < chance;
    const now = Date.now();

    db.prepare(`DELETE FROM inventory WHERE LOWER(username) = LOWER(?) AND uid IN (${placeholders})`).run(
      canonicalUser,
      ...cleanUids,
    );

    if (success) {
      const uid = `${target.item_id}_${now}_${crypto.randomBytes(3).toString("hex")}`;
      db.prepare(
        `INSERT INTO inventory (uid, username, item_id, name, rarity, color, value, case_id, obtained_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(uid, canonicalUser, target.item_id, target.name, target.rarity, target.color, target.value, target.case_id, now);
      db.prepare(
        `INSERT INTO drops (player, is_bot, item_id, name, rarity, color, value, image, case_id, created_at, value_fmt)
         VALUES (?, 0, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg', ?, ?, ?)`,
      ).run(
        canonicalUser,
        target.item_id,
        target.name,
        target.rarity,
        target.color,
        target.value,
        target.case_id,
        Math.floor(now / 1000),
        formatCoin(target.value),
      );
      invalidateDropsCache();
    }

    return {
      success,
      roll,
      chance,
      target,
      inventory: getPlayerInventory(canonicalUser),
      ...getDrops(),
    };
  });
}

export function claimBonusTx(username) {
  return withTransaction(() => {
    const player = findPlayerRow(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");

    const now = Date.now();
    if (now - player.last_bonus_at < 24 * 60 * 60 * 1000) {
      throw new ApiError(409, "COOLDOWN_ACTIVE", "Bạn đã nhận Bonus hôm nay rồi.");
    }

    const amounts = [2500, 5000, 10000, 15000, 25000, 50000];
    const reward = amounts[crypto.randomInt(0, amounts.length)];
    const nextBalance = player.balance + reward;

    db.prepare("UPDATE players SET balance = ?, last_bonus_at = ? WHERE username = ?").run(
      nextBalance,
      now,
      player.username,
    );

    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(player.username);
    return {
      reward,
      user: formatPlayerRow(updatedPlayer),
    };
  });
}

const ALLOWED_FRAMES = new Set([
  "fire",
  "naruto",
  "jjk",
  "onepiece",
  "conan",
  "doraemon",
  "gundam",
  "hellokitty",
  "demonslayer",
  "dragonball",
  "sakura",
  "royal",
  "nature",
  "ocean",
  "candy",
  "polaroid",
]);
const ALLOWED_MEDIA_TYPES = new Set(["image", "video", "embed"]);

function seedMemoriesIfEmpty() {
  const row = db.prepare("SELECT COUNT(*) AS cnt FROM memories").get();
  if (row.cnt > 0) return;
  const now = Date.now();
  const insert = db.prepare(`
    INSERT INTO memories (id, author, title, caption, media_type, media_url, mime_type, file_name, frame_style, tags, likes_count, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insert.run(
    "mem_seed_trailer",
    "JellyVale",
    "Khoảnh khắc khai trương server JellyVale",
    "Video kỷ niệm toàn cảnh thế giới voxel cùng anh em mở rương đầu mùa.",
    "video",
    "/static/media/landing-loop.mp4",
    "video/mp4",
    "",
    "royal",
    "trailer,server,season1",
    24,
    now - 3600_000 * 6,
  );
  insert.run(
    "mem_seed_poster",
    "BeeKeeper",
    "Hoàng hôn tại quảng trường Spawn",
    "Chụp bằng shader trước giờ sự kiện săn Boss tối thứ 7.",
    "image",
    "/static/media/landing-poster.jpg",
    "image/jpeg",
    "",
    "ocean",
    "spawn,shader,event",
    19,
    now - 3600_000 * 3,
  );
  insert.run(
    "mem_seed_chest",
    "NightOwl",
    "Rương Hoàng Gia 3D Blender đầu tiên",
    "Kỷ niệm đêm đập hộp trúng Ngai Vàng JellyVale trước toàn server!",
    "image",
    "/static/cases/chest-royal.png",
    "image/png",
    "",
    "fire",
    "gacha,jackpot,3d",
    31,
    now - 3600_000,
  );
}

export function listMemories(viewerUsername = null) {
  const rows = db
    .prepare(
      `SELECT id, author, title, caption, media_type, media_url, mime_type, file_name, frame_style, tags, likes_count, created_at
       FROM memories
       ORDER BY created_at DESC
       LIMIT 200`,
    )
    .all();

  const likedSet = new Set();
  if (viewerUsername) {
    const likes = db
      .prepare("SELECT memory_id FROM memory_likes WHERE LOWER(username) = LOWER(?)")
      .all(viewerUsername);
    for (const r of likes) likedSet.add(r.memory_id);
  }

  return rows.map((r) => ({
    id: r.id,
    author: r.author,
    title: r.title,
    caption: r.caption,
    mediaType: r.media_type,
    mediaUrl: r.media_url,
    mimeType: r.mime_type,
    frameStyle: ALLOWED_FRAMES.has(r.frame_style) ? r.frame_style : "royal",
    tags: r.tags
      ? r.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [],
    likesCount: Number(r.likes_count || 0),
    likedByMe: likedSet.has(r.id),
    createdAt: Number(r.created_at),
  }));
}

export function createMemoryEntry({
  author,
  title,
  caption = "",
  mediaType,
  mediaUrl,
  mimeType = "",
  fileName = "",
  frameStyle = "royal",
  tags = "",
}) {
  const cleanTitle = String(title || "").trim().slice(0, 120);
  const cleanCaption = String(caption || "").trim().slice(0, 600);
  const cleanUrl = String(mediaUrl || "").trim();
  const cleanType = ALLOWED_MEDIA_TYPES.has(mediaType) ? mediaType : "image";
  const cleanFrame = ALLOWED_FRAMES.has(frameStyle) ? frameStyle : "royal";
  const cleanTags = String(tags || "")
    .split(/[,#]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6)
    .join(",");

  if (!cleanTitle) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng nhập tiêu đề kỷ niệm.");
  }
  if (!cleanUrl) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng tải ảnh/video hoặc dán đường dẫn media.");
  }

  const id = `mem_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const now = Date.now();
  db.prepare(`
    INSERT INTO memories (id, author, title, caption, media_type, media_url, mime_type, file_name, frame_style, tags, likes_count, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    author,
    cleanTitle,
    cleanCaption,
    cleanType,
    cleanUrl,
    String(mimeType || "").slice(0, 120),
    String(fileName || "").slice(0, 200),
    cleanFrame,
    cleanTags,
    now,
  );
  return listMemories(author).find((m) => m.id === id);
}

export function toggleMemoryLike(memoryId, username) {
  return withTransaction(() => {
    const mem = db.prepare("SELECT id, likes_count FROM memories WHERE id = ?").get(memoryId);
    if (!mem) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy kỷ niệm.");

    const existing = db
      .prepare("SELECT 1 FROM memory_likes WHERE memory_id = ? AND LOWER(username) = LOWER(?)")
      .get(memoryId, username);

    let liked = false;
    let likesCount = Number(mem.likes_count || 0);
    if (existing) {
      db.prepare("DELETE FROM memory_likes WHERE memory_id = ? AND LOWER(username) = LOWER(?)").run(
        memoryId,
        username,
      );
      likesCount = Math.max(0, likesCount - 1);
      liked = false;
    } else {
      db.prepare("INSERT INTO memory_likes (memory_id, username, created_at) VALUES (?, ?, ?)").run(
        memoryId,
        username,
        Date.now(),
      );
      likesCount += 1;
      liked = true;
    }
    db.prepare("UPDATE memories SET likes_count = ? WHERE id = ?").run(likesCount, memoryId);
    return { id: memoryId, likedByMe: liked, likesCount };
  });
}

export function deleteMemoryEntry(memoryId, actorUsername, isAdmin = false) {
  const mem = db.prepare("SELECT id, author, file_name FROM memories WHERE id = ?").get(memoryId);
  if (!mem) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy kỷ niệm.");
  if (!isAdmin && mem.author.toLowerCase() !== actorUsername.toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn chỉ có thể xóa kỷ niệm do chính mình đăng.");
  }
  db.prepare("DELETE FROM memories WHERE id = ?").run(memoryId);
  return { id: memoryId, fileName: mem.file_name || "" };
}

function normalizeProfileMediaUrl(rawUrl, allowedLocalPrefix, label, { allowGif = true } = {}) {
  const trimmed = String(rawUrl || "").trim().slice(0, 500);
  if (!trimmed) return "";
  if (trimmed.startsWith(allowedLocalPrefix) || trimmed.startsWith("/static/")) {
    if (!allowGif && /\.gif(\?|#|$)/i.test(trimmed)) {
      throw new ApiError(400, "UNSUPPORTED_MEDIA", `${label} chỉ hỗ trợ ảnh tĩnh, không hỗ trợ ảnh GIF.`);
    }
    return trimmed;
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiError(400, "INVALID_URL", `Đường dẫn ${label} không hợp lệ.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ApiError(400, "INVALID_URL", `${label} chỉ hỗ trợ đường dẫn http hoặc https.`);
  }
  if (!allowGif && /\.gif$/i.test(parsed.pathname)) {
    throw new ApiError(400, "UNSUPPORTED_MEDIA", `${label} chỉ hỗ trợ ảnh tĩnh, không hỗ trợ ảnh GIF.`);
  }
  return trimmed;
}

export function getPublicProfile(rawUsername, viewerUsername = null) {
  const clean = String(rawUsername || "").trim();
  if (!clean) throw new ApiError(400, "VALIDATION_ERROR", "Tên người chơi không hợp lệ.");

  const player = db
    .prepare("SELECT * FROM players WHERE LOWER(username) = LOWER(?)")
    .get(clean);

  const memRows = db
    .prepare(
      `SELECT id, author, title, caption, media_type, media_url, mime_type, file_name, frame_style, tags, likes_count, created_at
       FROM memories
       WHERE LOWER(author) = LOWER(?)
       ORDER BY created_at DESC
       LIMIT 60`,
    )
    .all(clean);

  if (!player && memRows.length === 0) {
    throw new ApiError(404, "NOT_FOUND", "Không tìm thấy hồ sơ người chơi.");
  }

  const likedSet = new Set();
  if (viewerUsername && memRows.length > 0) {
    const likes = db
      .prepare("SELECT memory_id FROM memory_likes WHERE LOWER(username) = LOWER(?)")
      .all(viewerUsername);
    for (const r of likes) likedSet.add(r.memory_id);
  }

  const memories = memRows.map((r) => ({
    id: r.id,
    author: r.author,
    title: r.title,
    caption: r.caption,
    mediaType: r.media_type,
    mediaUrl: r.media_url,
    mimeType: r.mime_type,
    frameStyle: ALLOWED_FRAMES.has(r.frame_style) ? r.frame_style : "royal",
    tags: r.tags
      ? r.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [],
    likesCount: Number(r.likes_count || 0),
    likedByMe: likedSet.has(r.id),
    createdAt: Number(r.created_at),
  }));

  const totalLikesReceived = memories.reduce((sum, m) => sum + m.likesCount, 0);
  const canonicalUsername = player ? player.username : memRows[0].author;

  let inventoryCount = 0;
  if (player) {
    const invRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM inventory WHERE username = ?")
      .get(player.username);
    inventoryCount = Number(invRow?.cnt || 0);
  }

  const isMe = Boolean(
    viewerUsername && viewerUsername.toLowerCase() === canonicalUsername.toLowerCase(),
  );

  if (!player) {
    return {
      username: canonicalUsername,
      displayName: canonicalUsername,
      bio: "Thành viên cộng đồng JellyVale.",
      title: "Cư dân JellyVale",
      avatarUrl: "",
      avatarFrame: "none",
      bannerTheme: "obsidian",
      bannerUrl: "",
      bannerPositionY: 50,
      discord: "",
      role: "user",
      isOp: false,
      createdAt: memories[memories.length - 1]?.createdAt || Date.now(),
      updatedAt: 0,
      isMe,
      stats: {
        inventoryCount: 0,
        memoriesCount: memories.length,
        totalLikesReceived,
      },
      memories,
    };
  }

  const formatted = formatPlayerRow(player);
  return {
    username: formatted.username,
    displayName: formatted.displayName || formatted.username,
    bio: formatted.bio,
    title: formatted.title,
    avatarUrl: formatted.avatarUrl,
    avatarFrame: formatted.avatarFrame,
    bannerTheme: formatted.bannerTheme,
    bannerUrl: formatted.bannerUrl,
    bannerPositionY: formatted.bannerPositionY,
    discord: formatted.discord,
    role: formatted.role,
    isOp: formatted.isOp,
    createdAt: formatted.createdAt,
    updatedAt: formatted.updatedAt,
    isMe,
    stats: {
      inventoryCount,
      memoriesCount: memories.length,
      totalLikesReceived,
    },
    memories,
  };
}

export function listCommunityProfiles(limit = 36) {
  const safeLimit = Math.min(60, Math.max(1, Number(limit) || 36));
  const players = db
    .prepare("SELECT * FROM players ORDER BY updated_at DESC, created_at DESC LIMIT ?")
    .all(safeLimit);

  const memStatsRows = db
    .prepare(
      `SELECT author, COUNT(*) AS memories_count, COALESCE(SUM(likes_count), 0) AS total_likes
       FROM memories
       GROUP BY LOWER(author)`,
    )
    .all();

  const memMap = new Map();
  for (const row of memStatsRows) {
    memMap.set(String(row.author).toLowerCase(), {
      author: row.author,
      memoriesCount: Number(row.memories_count || 0),
      totalLikesReceived: Number(row.total_likes || 0),
    });
  }

  const seen = new Set();
  const out = [];

  for (const p of players) {
    const key = p.username.toLowerCase();
    seen.add(key);
    const formatted = formatPlayerRow(p);
    const ms = memMap.get(key) || { memoriesCount: 0, totalLikesReceived: 0 };
    out.push({
      username: formatted.username,
      displayName: formatted.displayName || formatted.username,
      bio: formatted.bio,
      title: formatted.title,
      avatarUrl: formatted.avatarUrl,
      avatarFrame: formatted.avatarFrame,
      bannerTheme: formatted.bannerTheme,
      bannerUrl: formatted.bannerUrl,
      role: formatted.role,
      memoriesCount: ms.memoriesCount,
      totalLikesReceived: ms.totalLikesReceived,
    });
  }

  for (const [key, ms] of memMap.entries()) {
    if (seen.has(key)) continue;
    out.push({
      username: ms.author,
      displayName: ms.author,
      bio: "Thành viên cộng đồng JellyVale.",
      title: "Cư dân JellyVale",
      avatarUrl: "",
      avatarFrame: "none",
      bannerTheme: "obsidian",
      bannerUrl: "",
      role: "user",
      memoriesCount: ms.memoriesCount,
      totalLikesReceived: ms.totalLikesReceived,
    });
  }

  return out.slice(0, safeLimit);
}

export function updatePlayerProfile(username, input = {}) {
  return withTransaction(() => {
    const existing = db
      .prepare("SELECT * FROM players WHERE LOWER(username) = LOWER(?)")
      .get(username);
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy tài khoản người chơi.");
    }

    const displayName = String(input.displayName ?? existing.display_name ?? "")
      .trim()
      .slice(0, 40);
    const title = String(input.title ?? existing.title ?? "")
      .trim()
      .slice(0, 48);
    const bio = String(input.bio ?? existing.bio ?? "")
      .trim()
      .slice(0, 500);
    const discord = String(input.discord ?? existing.discord ?? "")
      .trim()
      .slice(0, 64);

    const rawFrame = String(input.avatarFrame ?? existing.avatar_frame ?? "none").trim();
    const avatarFrame = ALLOWED_AVATAR_FRAMES.has(rawFrame) ? rawFrame : "none";

    const rawTheme = String(input.bannerTheme ?? existing.banner_theme ?? "obsidian").trim();
    const bannerTheme = ALLOWED_BANNER_THEMES.has(rawTheme) ? rawTheme : "obsidian";

    const avatarUrl =
      input.avatarUrl !== undefined
        ? normalizeProfileMediaUrl(input.avatarUrl, "/api/avatars/", "Ảnh đại diện", {
            allowGif: false,
          })
        : existing.avatar_url || "";

    let avatarFile = "";
    if (avatarUrl.startsWith("/api/avatars/")) {
      avatarFile = path.basename(decodeURIComponent(avatarUrl.slice("/api/avatars/".length)));
    }

    const oldAvatarFile =
      existing.avatar_file && existing.avatar_file !== avatarFile ? existing.avatar_file : "";

    const bannerUrl =
      input.bannerUrl !== undefined
        ? normalizeProfileMediaUrl(input.bannerUrl, "/api/banners/", "Ảnh bìa Banner", {
            allowGif: true,
          })
        : existing.banner_url || "";

    let bannerFile = "";
    if (bannerUrl.startsWith("/api/banners/")) {
      bannerFile = path.basename(decodeURIComponent(bannerUrl.slice("/api/banners/".length)));
    }

    const oldBannerFile =
      existing.banner_file && existing.banner_file !== bannerFile ? existing.banner_file : "";

    const bannerPositionY =
      input.bannerPositionY !== undefined
        ? clampBannerPosY(input.bannerPositionY)
        : clampBannerPosY(existing.banner_position_y);

    const now = Date.now();
    db.prepare(
      `UPDATE players
       SET display_name = ?, bio = ?, title = ?, avatar_url = ?, avatar_file = ?, avatar_frame = ?, banner_theme = ?, banner_url = ?, banner_file = ?, banner_position_y = ?, discord = ?, updated_at = ?
       WHERE username = ?`,
    ).run(
      displayName,
      bio,
      title,
      avatarUrl,
      avatarFile,
      avatarFrame,
      bannerTheme,
      bannerUrl,
      bannerFile,
      bannerPositionY,
      discord,
      now,
      existing.username,
    );

    const updated = db.prepare("SELECT * FROM players WHERE username = ?").get(existing.username);
    return {
      user: formatPlayerRow(updated),
      profile: getPublicProfile(existing.username, existing.username),
      oldAvatarFile,
      oldBannerFile,
    };
  });
}

seedIfEmpty();
rebalanceSeedCasesV3();
seedMemoriesIfEmpty();

/* ==================== ENCRYPTED CHAT (AES-256-GCM) ==================== */

const GLOBAL_ROOM_ID = "global";
const CHAT_USERNAME_RE = /^[a-zA-Z0-9_.-]{2,32}$/;

function seedChatIfEmpty() {
  const existing = db.prepare("SELECT id FROM chat_rooms WHERE id = ?").get(GLOBAL_ROOM_ID);
  if (existing) return;
  const now = Date.now();
  db.prepare(
    `INSERT INTO chat_rooms (id, type, name, invite_code, created_by, created_at, updated_at)
     VALUES (?, 'public', 'Chat Chung JellyVale', NULL, 'JellyVale', ?, ?)`,
  ).run(GLOBAL_ROOM_ID, now, now);

  const welcomeEnc = encryptChatPayload(
    {
      text: "Chào mừng đến với Phòng Chat Chung JellyVale! Mọi tin nhắn, ảnh và video đều được mã hóa AES-256-GCM khi lưu vào CSDL.",
      mediaType: "",
      mediaUrl: "",
      fileName: "",
      mimeType: "",
      mediaSize: 0,
    },
    GLOBAL_ROOM_ID,
  );
  db.prepare(
    `INSERT INTO chat_messages (room_id, sender, payload_enc, iv, auth_tag, enc_alg, created_at)
     VALUES (?, 'JellyVale', ?, ?, ?, ?, ?)`,
  ).run(
    GLOBAL_ROOM_ID,
    welcomeEnc.cipherText,
    welcomeEnc.iv,
    welcomeEnc.authTag,
    welcomeEnc.alg,
    now,
  );
}

seedChatIfEmpty();

function seedEmotesIfEmpty() {
  const row = db.prepare("SELECT COUNT(*) AS cnt FROM chat_emotes").get();
  if (row.cnt > 0) return;
  const now = Date.now();
  const starters = [
    ["em_seed_royal", "jv_royal", "Rương Hoàng Gia", "/static/cases/chest-royal.png", "image/png"],
    ["em_seed_candy", "jv_candy", "Rương Kẹo Ngọt", "/static/cases/chest-candy.png", "image/png"],
    ["em_seed_ocean", "jv_ocean", "Rương Đại Dương", "/static/cases/chest-ocean.png", "image/png"],
    ["em_seed_covert", "jv_covert", "Đỏ Huyền Thoại", "/static/items/rarity-covert.png", "image/png"],
    ["em_seed_classified", "jv_classified", "Hồng Siêu Hiếm", "/static/items/rarity-classified.png", "image/png"],
    ["em_seed_restricted", "jv_restricted", "Tím Hiếm", "/static/items/rarity-restricted.png", "image/png"],
  ];
  const insert = db.prepare(
    `INSERT INTO chat_emotes (id, code, label, image_url, file_name, mime_type, created_by, created_at)
     VALUES (?, ?, ?, ?, '', ?, 'JellyVale', ?)`,
  );
  starters.forEach(([id, code, label, imageUrl, mimeType], idx) => {
    insert.run(id, code, label, imageUrl, mimeType, now - (starters.length - idx) * 1000);
  });
}

seedEmotesIfEmpty();

function resolveCanonicalUsername(rawUsername) {
  const clean = String(rawUsername || "").trim();
  if (!clean) return "";
  const player = db
    .prepare("SELECT username FROM players WHERE LOWER(username) = LOWER(?)")
    .get(clean);
  return player ? player.username : clean;
}

/** Check whether a player has admin role in local SQLite storage. */
export function isLocalPlayerAdmin(username) {
  const clean = String(username || "").trim();
  if (!clean) return false;
  const row = db
    .prepare("SELECT role FROM players WHERE LOWER(username) = LOWER(?)")
    .get(clean);
  return row?.role === "admin";
}

function getPlayerBriefMap(usernames) {
  const unique = [...new Set(usernames.map((u) => String(u || "").trim()).filter(Boolean))];
  const map = new Map();
  if (!unique.length) return map;

  const lowerKeys = [...new Set(unique.map((u) => u.toLowerCase()))];
  const placeholders = lowerKeys.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT username, display_name, avatar_url, role
       FROM players
       WHERE LOWER(username) IN (${placeholders})`,
    )
    .all(...lowerKeys);

  for (const row of rows) {
    map.set(row.username.toLowerCase(), {
      username: row.username,
      displayName: row.display_name || row.username,
      avatarUrl: row.avatar_url || "",
      role: row.role === "admin" ? "admin" : "user",
    });
  }
  for (const name of unique) {
    const key = name.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        username: name,
        displayName: name,
        avatarUrl: "",
        role: "user",
      });
    }
  }
  return map;
}

export function getPlayerBrief(username) {
  const clean = String(username || "").trim();
  if (!clean) {
    return { username: "", displayName: "", avatarUrl: "", role: "user" };
  }
  const map = getPlayerBriefMap([clean]);
  return (
    map.get(clean.toLowerCase()) || {
      username: clean,
      displayName: clean,
      avatarUrl: "",
      role: "user",
    }
  );
}

function getRoomMemberUsernames(roomId) {
  return db
    .prepare("SELECT username FROM chat_room_members WHERE room_id = ? ORDER BY joined_at ASC")
    .all(roomId)
    .map((r) => r.username);
}

export function assertChatRoomAccess(roomId, username) {
  if (!username) {
    throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập để truy cập kênh chat.");
  }
  const cleanRoomId = String(roomId || "").trim();
  const room = db.prepare("SELECT * FROM chat_rooms WHERE id = ?").get(cleanRoomId);
  if (!room) {
    throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phòng chat.");
  }
  const members = getRoomMemberUsernames(room.id);
  if (room.type !== "public") {
    const isMember = members.some((m) => m.toLowerCase() === username.toLowerCase());
    if (!isMember) {
      throw new ApiError(403, "FORBIDDEN", "Bạn không phải thành viên của phòng chat riêng này.");
    }
  }
  return { room, members };
}

function buildFormattedChatRoom(room, memberNames, briefMap, lastRow, viewerUsername) {
  const members = memberNames.map(
    (m) =>
      briefMap.get(m.toLowerCase()) || {
        username: m,
        displayName: m,
        avatarUrl: "",
        role: "user",
      },
  );

  let peer = null;
  let displayName = room.name;
  if (room.type === "dm") {
    peer =
      members.find((m) => m.username.toLowerCase() !== String(viewerUsername || "").toLowerCase()) ||
      members[0] ||
      null;
    if (peer) displayName = peer.displayName || peer.username;
  }

  let lastMessage = null;
  if (lastRow) {
    const dec = decryptChatPayload({
      cipherText: lastRow.payload_enc,
      iv: lastRow.iv,
      authTag: lastRow.auth_tag,
      roomId: room.id,
    });
    const preview =
      dec.text ||
      (dec.mediaType === "video"
        ? "🎬 Đã gửi một video"
        : dec.mediaType === "image"
          ? "🖼️ Đã gửi một hình ảnh"
          : "");
    lastMessage = {
      id: Number(lastRow.id),
      sender: lastRow.sender,
      preview: preview.slice(0, 90),
      mediaType: dec.mediaType,
      createdAt: Number(lastRow.created_at),
    };
  }

  return {
    id: room.id,
    type: room.type,
    name: displayName,
    inviteCode: room.type === "private" ? room.invite_code || "" : "",
    createdBy: room.created_by,
    createdAt: Number(room.created_at),
    updatedAt: Number(room.updated_at),
    memberCount: members.length,
    members,
    peer,
    lastMessage,
    encryption: CHAT_ENC_ALG,
  };
}

function formatChatRoom(room, viewerUsername) {
  const memberNames = getRoomMemberUsernames(room.id);
  const briefMap = getPlayerBriefMap(memberNames);
  const lastRow = db
    .prepare(
      `SELECT id, room_id, sender, payload_enc, iv, auth_tag, enc_alg, created_at
       FROM chat_messages
       WHERE room_id = ?
       ORDER BY id DESC
       LIMIT 1`,
    )
    .get(room.id);
  return buildFormattedChatRoom(room, memberNames, briefMap, lastRow, viewerUsername);
}

export function listChatRoomsForUser(username) {
  if (!username) return [];
  const publicRooms = db
    .prepare("SELECT * FROM chat_rooms WHERE type = 'public' ORDER BY updated_at DESC")
    .all();

  const privateRooms = db
    .prepare(
      `SELECT r.*
       FROM chat_rooms r
       INNER JOIN chat_room_members m ON m.room_id = r.id
       WHERE LOWER(m.username) = LOWER(?) AND r.type != 'public'
       ORDER BY r.updated_at DESC`,
    )
    .all(username);

  const rooms = [...publicRooms, ...privateRooms];
  if (!rooms.length) return [];

  const roomIds = rooms.map((r) => r.id);
  const placeholders = roomIds.map(() => "?").join(", ");

  const memberRows = db
    .prepare(
      `SELECT room_id, username
       FROM chat_room_members
       WHERE room_id IN (${placeholders})
       ORDER BY joined_at ASC`,
    )
    .all(...roomIds);

  const membersByRoom = new Map();
  const allMemberNames = [];
  for (const row of memberRows) {
    let list = membersByRoom.get(row.room_id);
    if (!list) {
      list = [];
      membersByRoom.set(row.room_id, list);
    }
    list.push(row.username);
    allMemberNames.push(row.username);
  }

  const lastRows = db
    .prepare(
      `SELECT m.id, m.room_id, m.sender, m.payload_enc, m.iv, m.auth_tag, m.enc_alg, m.created_at
       FROM chat_messages m
       INNER JOIN (
         SELECT room_id, MAX(id) AS max_id
         FROM chat_messages
         WHERE room_id IN (${placeholders})
         GROUP BY room_id
       ) latest ON m.id = latest.max_id`,
    )
    .all(...roomIds);

  const lastRowByRoom = new Map(lastRows.map((row) => [row.room_id, row]));
  const briefMap = getPlayerBriefMap(allMemberNames);

  return rooms.map((room) =>
    buildFormattedChatRoom(
      room,
      membersByRoom.get(room.id) || [],
      briefMap,
      lastRowByRoom.get(room.id) || null,
      username,
    ),
  );
}

export function getOrCreateDmRoom(username, rawTarget) {
  const selfName = resolveCanonicalUsername(username);
  const targetClean = String(rawTarget || "").trim();
  if (!targetClean || !CHAT_USERNAME_RE.test(targetClean)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tên người chơi nhận tin nhắn không hợp lệ.");
  }
  const targetName = resolveCanonicalUsername(targetClean);
  if (selfName.toLowerCase() === targetName.toLowerCase()) {
    throw new ApiError(400, "VALIDATION_ERROR", "Không thể tự tạo phòng nhắn riêng với chính mình.");
  }

  const pair = [selfName.toLowerCase(), targetName.toLowerCase()].sort();
  const roomId = `dm_${pair[0]}__${pair[1]}`;

  return withTransaction(() => {
    let room = db.prepare("SELECT * FROM chat_rooms WHERE id = ?").get(roomId);
    const now = Date.now();
    if (!room) {
      db.prepare(
        `INSERT INTO chat_rooms (id, type, name, invite_code, created_by, created_at, updated_at)
         VALUES (?, 'dm', ?, NULL, ?, ?, ?)`,
      ).run(roomId, `${selfName} & ${targetName}`, selfName, now, now);
      const addMember = db.prepare(
        "INSERT OR IGNORE INTO chat_room_members (room_id, username, joined_at) VALUES (?, ?, ?)",
      );
      addMember.run(roomId, selfName, now);
      addMember.run(roomId, targetName, now);
      room = db.prepare("SELECT * FROM chat_rooms WHERE id = ?").get(roomId);
    }
    return {
      room: formatChatRoom(room, selfName),
      recipients: getRoomMemberUsernames(roomId),
    };
  });
}

function generateInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(6);
  let code = "JV-";
  for (let i = 0; i < 6; i += 1) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

export function createPrivateChatRoom(username, { name, members = [] } = {}) {
  const selfName = resolveCanonicalUsername(username);
  const cleanName = String(name || "").trim().slice(0, 60);
  if (!cleanName) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng nhập tên phòng chat riêng.");
  }

  const invitedList = Array.isArray(members)
    ? members
        .map((m) => String(m || "").trim())
        .filter((m) => m && CHAT_USERNAME_RE.test(m))
        .slice(0, 20)
    : [];

  return withTransaction(() => {
    const roomId = `prv_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    let inviteCode = generateInviteCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const dup = db.prepare("SELECT 1 FROM chat_rooms WHERE invite_code = ?").get(inviteCode);
      if (!dup) break;
      inviteCode = generateInviteCode();
    }

    const now = Date.now();
    db.prepare(
      `INSERT INTO chat_rooms (id, type, name, invite_code, created_by, created_at, updated_at)
       VALUES (?, 'private', ?, ?, ?, ?, ?)`,
    ).run(roomId, cleanName, inviteCode, selfName, now, now);

    const addMember = db.prepare(
      "INSERT OR IGNORE INTO chat_room_members (room_id, username, joined_at) VALUES (?, ?, ?)",
    );
    addMember.run(roomId, selfName, now);
    for (const rawMem of invitedList) {
      const canonical = resolveCanonicalUsername(rawMem);
      if (canonical.toLowerCase() !== selfName.toLowerCase()) {
        addMember.run(roomId, canonical, now);
      }
    }

    const room = db.prepare("SELECT * FROM chat_rooms WHERE id = ?").get(roomId);
    return {
      room: formatChatRoom(room, selfName),
      recipients: getRoomMemberUsernames(roomId),
    };
  });
}

export function joinPrivateRoomByCode(username, rawCode) {
  const selfName = resolveCanonicalUsername(username);
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng nhập mã mời phòng chat.");
  }

  return withTransaction(() => {
    const room = db
      .prepare("SELECT * FROM chat_rooms WHERE type = 'private' AND UPPER(invite_code) = ?")
      .get(code);
    if (!room) {
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phòng riêng với mã mời này.");
    }
    const existingMember = db
      .prepare(
        "SELECT 1 FROM chat_room_members WHERE room_id = ? AND LOWER(username) = LOWER(?)",
      )
      .get(room.id, selfName);
    if (!existingMember) {
      db.prepare(
        "INSERT INTO chat_room_members (room_id, username, joined_at) VALUES (?, ?, ?)",
      ).run(room.id, selfName, Date.now());
    }
    return {
      room: formatChatRoom(room, selfName),
      recipients: getRoomMemberUsernames(room.id),
    };
  });
}

export function inviteUserToPrivateRoom(actorUsername, roomId, rawTarget) {
  const targetClean = String(rawTarget || "").trim();
  if (!targetClean || !CHAT_USERNAME_RE.test(targetClean)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tên người chơi muốn mời không hợp lệ.");
  }
  const targetName = resolveCanonicalUsername(targetClean);

  return withTransaction(() => {
    const { room } = assertChatRoomAccess(roomId, actorUsername);
    if (room.type !== "private") {
      throw new ApiError(400, "VALIDATION_ERROR", "Chỉ có thể mời thành viên vào phòng chat riêng.");
    }
    const existing = db
      .prepare(
        "SELECT 1 FROM chat_room_members WHERE room_id = ? AND LOWER(username) = LOWER(?)",
      )
      .get(room.id, targetName);
    if (!existing) {
      db.prepare(
        "INSERT INTO chat_room_members (room_id, username, joined_at) VALUES (?, ?, ?)",
      ).run(room.id, targetName, Date.now());
    }
    const updatedRoom = db.prepare("SELECT * FROM chat_rooms WHERE id = ?").get(room.id);
    return {
      room: formatChatRoom(updatedRoom, actorUsername),
      invitedUsername: targetName,
      recipients: getRoomMemberUsernames(room.id),
    };
  });
}

function hydrateMessageRow(row, briefMap) {
  const dec = decryptChatPayload({
    cipherText: row.payload_enc,
    iv: row.iv,
    authTag: row.auth_tag,
    roomId: row.room_id,
  });
  const senderBrief = briefMap.get(String(row.sender).toLowerCase()) || {
    username: row.sender,
    displayName: row.sender,
    avatarUrl: "",
    role: "user",
  };
  return {
    id: Number(row.id),
    roomId: row.room_id,
    sender: senderBrief.username,
    senderDisplayName: senderBrief.displayName,
    senderAvatarUrl: senderBrief.avatarUrl,
    senderRole: senderBrief.role,
    text: dec.text,
    mediaType: dec.mediaType,
    mediaUrl: dec.mediaUrl,
    mimeType: dec.mimeType,
    mediaSize: dec.mediaSize,
    encrypted: true,
    encAlg: row.enc_alg || CHAT_ENC_ALG,
    createdAt: Number(row.created_at),
  };
}

export function listChatMessages(
  roomId,
  username,
  { limit = 60, beforeId = null, afterId = null } = {},
) {
  const { room } = assertChatRoomAccess(roomId, username);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 60));

  let rows;
  if (afterId && Number.isFinite(Number(afterId))) {
    rows = db
      .prepare(
        `SELECT * FROM chat_messages
         WHERE room_id = ? AND id > ?
         ORDER BY id ASC
         LIMIT ?`,
      )
      .all(room.id, Number(afterId), safeLimit);
  } else if (beforeId && Number.isFinite(Number(beforeId))) {
    rows = db
      .prepare(
        `SELECT * FROM chat_messages
         WHERE room_id = ? AND id < ?
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(room.id, Number(beforeId), safeLimit);
    rows.reverse();
  } else {
    rows = db
      .prepare(
        `SELECT * FROM chat_messages
         WHERE room_id = ?
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(room.id, safeLimit);
    rows.reverse();
  }

  const briefMap = getPlayerBriefMap(rows.map((r) => r.sender));
  return rows.map((r) => hydrateMessageRow(r, briefMap));
}

export function createChatMessage(
  roomId,
  senderUsername,
  { text = "", mediaType = "", mediaUrl = "", fileName = "", mimeType = "", mediaSize = 0 } = {},
) {
  const { room, members } = assertChatRoomAccess(roomId, senderUsername);
  const cleanText = String(text || "").trim().slice(0, 2000);
  const cleanMediaType = mediaType === "image" || mediaType === "video" ? mediaType : "";
  const cleanMediaUrl = String(mediaUrl || "").trim().slice(0, 500);
  const cleanFileName = String(fileName || "").trim().slice(0, 200);
  const cleanMimeType = String(mimeType || "").trim().slice(0, 120);
  const cleanMediaSize = Math.max(0, Math.floor(Number(mediaSize) || 0));

  if (!cleanText && !cleanMediaUrl) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng nhập nội dung tin nhắn hoặc đính kèm ảnh/video.");
  }

  if (cleanMediaUrl) {
    const expectedPrefix = `/api/chat/media/${encodeURIComponent(room.id)}/`;
    if (!cleanMediaUrl.startsWith(expectedPrefix) && !cleanMediaUrl.startsWith("/static/")) {
      throw new ApiError(400, "INVALID_MEDIA_URL", "Tệp đính kèm không thuộc phòng chat này.");
    }
  }

  const canonicalSender = resolveCanonicalUsername(senderUsername);
  const enc = encryptChatPayload(
    {
      text: cleanText,
      mediaType: cleanMediaType,
      mediaUrl: cleanMediaUrl,
      fileName: cleanFileName,
      mimeType: cleanMimeType,
      mediaSize: cleanMediaSize,
    },
    room.id,
  );

  const now = Date.now();
  const insertedRow = withTransaction(() => {
    const res = db
      .prepare(
        `INSERT INTO chat_messages (room_id, sender, payload_enc, iv, auth_tag, enc_alg, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(room.id, canonicalSender, enc.cipherText, enc.iv, enc.authTag, enc.alg, now);

    db.prepare("UPDATE chat_rooms SET updated_at = ? WHERE id = ?").run(now, room.id);
    return db.prepare("SELECT * FROM chat_messages WHERE id = ?").get(res.lastInsertRowid);
  });

  const briefMap = getPlayerBriefMap([canonicalSender]);
  return {
    message: hydrateMessageRow(insertedRow, briefMap),
    recipients: room.type === "public" ? null : members,
  };
}

export function deleteChatMessage(roomId, messageId, actorUsername, isAdmin = false) {
  const { room, members } = assertChatRoomAccess(roomId, actorUsername);
  const row = db
    .prepare("SELECT * FROM chat_messages WHERE id = ? AND room_id = ?")
    .get(Number(messageId), room.id);
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Không tìm thấy tin nhắn.");
  }
  if (!isAdmin && row.sender.toLowerCase() !== actorUsername.toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn chỉ có thể xóa tin nhắn của chính mình.");
  }

  const dec = decryptChatPayload({
    cipherText: row.payload_enc,
    iv: row.iv,
    authTag: row.auth_tag,
    roomId: room.id,
  });

  db.prepare("DELETE FROM chat_messages WHERE id = ?").run(row.id);
  return {
    id: Number(row.id),
    roomId: room.id,
    fileName: dec.fileName || "",
    recipients: room.type === "public" ? null : members,
  };
}

export function listChatUsers(query = "") {
  const q = String(query || "").trim().toLowerCase();
  const profiles = listCommunityProfiles(60);
  if (!q) return profiles;
  return profiles.filter(
    (p) =>
      p.username.toLowerCase().includes(q) ||
      (p.displayName && p.displayName.toLowerCase().includes(q)),
  );
}

const EMOTE_CODE_RE = /^[a-z0-9_]{2,24}$/;

function formatEmoteRow(row) {
  return {
    id: row.id,
    code: row.code,
    label: row.label || row.code,
    imageUrl: row.image_url,
    mimeType: row.mime_type || "",
    createdBy: row.created_by,
    createdAt: Number(row.created_at),
  };
}

let chatEmotesCache = null;

function invalidateChatEmotesCache() {
  chatEmotesCache = null;
}

export function listChatEmotes() {
  if (chatEmotesCache) return chatEmotesCache;
  chatEmotesCache = db
    .prepare(
      `SELECT id, code, label, image_url, mime_type, created_by, created_at
       FROM chat_emotes
       ORDER BY created_at DESC`,
    )
    .all()
    .map(formatEmoteRow);
  return chatEmotesCache;
}

export function createChatEmote(
  creatorUsername,
  { code, label = "", imageUrl = "", fileName = "", mimeType = "" } = {},
) {
  const cleanCode = String(code || "")
    .trim()
    .replace(/^:+|:+$/g, "")
    .toLowerCase();
  if (!EMOTE_CODE_RE.test(cleanCode)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Mã emote chỉ gồm 2-24 ký tự chữ thường, số hoặc gạch dưới (_).",
    );
  }

  const cleanImageUrl = normalizeProfileMediaUrl(
    imageUrl,
    "/api/chat/emotes/media/",
    "hình ảnh emote",
    { allowGif: true },
  );
  if (!cleanImageUrl) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng tải lên hình ảnh hoặc GIF cho emote.");
  }

  const dup = db
    .prepare("SELECT id FROM chat_emotes WHERE LOWER(code) = LOWER(?)")
    .get(cleanCode);
  if (dup) {
    throw new ApiError(
      409,
      "DUPLICATE_EMOTE",
      `Mã emote :${cleanCode}: đã tồn tại, hãy chọn mã khác.`,
    );
  }

  const id = `em_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const cleanLabel = String(label || cleanCode).trim().slice(0, 40) || cleanCode;
  const canonicalCreator = resolveCanonicalUsername(creatorUsername);
  const now = Date.now();

  db.prepare(
    `INSERT INTO chat_emotes (id, code, label, image_url, file_name, mime_type, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    cleanCode,
    cleanLabel,
    cleanImageUrl,
    String(fileName || "").slice(0, 200),
    String(mimeType || "").slice(0, 120),
    canonicalCreator,
    now,
  );

  const inserted = db.prepare("SELECT * FROM chat_emotes WHERE id = ?").get(id);
  invalidateChatEmotesCache();
  return formatEmoteRow(inserted);
}

export function deleteChatEmote(emoteId, actorUsername, isAdmin = false) {
  const row = db.prepare("SELECT * FROM chat_emotes WHERE id = ?").get(String(emoteId || "").trim());
  if (!row) {
    throw new ApiError(404, "NOT_FOUND", "Không tìm thấy emote.");
  }
  if (!isAdmin && row.created_by.toLowerCase() !== String(actorUsername || "").toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn chỉ có thể xóa emote do chính mình tạo.");
  }
  db.prepare("DELETE FROM chat_emotes WHERE id = ?").run(row.id);
  invalidateChatEmotesCache();
  return {
    id: row.id,
    code: row.code,
    fileName: row.file_name || "",
  };
}

/* ==================== UTILITIES: MUSIC PLAYER ==================== */

const DIRECT_AUDIO_EXT_RE = /\.(mp3|ogg|wav|m4a|flac|aac|opus|webm)$/i;

export function parseMusicLink(rawUrl) {
  const cleanUrl = String(rawUrl || "").trim().slice(0, 700);
  if (!cleanUrl) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng dán đường dẫn nhạc (YouTube, Spotify, SoundCloud...).");
  }
  let parsed;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    throw new ApiError(400, "INVALID_URL", "Đường dẫn nhạc không hợp lệ.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ApiError(400, "INVALID_URL", "Chỉ hỗ trợ đường dẫn http hoặc https.");
  }

  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtu.be"
  ) {
    let vid = "";
    if (host === "youtu.be") {
      vid = parsed.pathname.replace(/^\/+/, "").split("/")[0] || "";
    } else if (parsed.pathname.startsWith("/shorts/")) {
      vid = parsed.pathname.split("/")[2] || "";
    } else if (parsed.pathname.startsWith("/embed/")) {
      vid = parsed.pathname.split("/")[2] || "";
    } else if (parsed.pathname.startsWith("/live/")) {
      vid = parsed.pathname.split("/")[2] || "";
    } else {
      vid = parsed.searchParams.get("v") || "";
    }
    const listId = parsed.searchParams.get("list") || "";
    if (vid && /^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
      return {
        provider: "youtube",
        videoId: vid,
        sourceUrl: cleanUrl,
        embedUrl: `https://www.youtube.com/embed/${vid}?autoplay=1&enablejsapi=1`,
        thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        defaultTitle: "YouTube Track",
      };
    }
    if (listId && /^[a-zA-Z0-9_-]{10,60}$/.test(listId)) {
      return {
        provider: "youtube",
        videoId: "",
        sourceUrl: cleanUrl,
        embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}&autoplay=1`,
        thumbnailUrl: "",
        defaultTitle: "YouTube Playlist",
      };
    }
  }

  if (host === "open.spotify.com") {
    const match = /^(?:\/intl-[a-z-]+)?\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/i.exec(
      parsed.pathname,
    );
    if (match) {
      const kind = match[1].toLowerCase();
      const id = match[2];
      return {
        provider: "spotify",
        videoId: "",
        sourceUrl: cleanUrl,
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
        thumbnailUrl: "",
        defaultTitle: `Spotify ${kind}`,
      };
    }
  }

  if (host === "soundcloud.com" || host === "m.soundcloud.com" || host === "on.soundcloud.com") {
    return {
      provider: "soundcloud",
      videoId: "",
      sourceUrl: cleanUrl,
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(cleanUrl)}&color=%23ff5500&auto_play=true&hide_related=false&show_comments=false&show_user=true&show_reposts=false&show_teaser=true&visual=false`,
      thumbnailUrl: "",
      defaultTitle: "SoundCloud Track",
    };
  }

  if (host === "music.apple.com") {
    return {
      provider: "apple",
      videoId: "",
      sourceUrl: cleanUrl,
      embedUrl: `https://embed.music.apple.com${parsed.pathname}${parsed.search}`,
      thumbnailUrl: "",
      defaultTitle: "Apple Music",
    };
  }

  if (DIRECT_AUDIO_EXT_RE.test(parsed.pathname)) {
    const fname = decodeURIComponent(path.basename(parsed.pathname)) || "Audio Track";
    return {
      provider: "audio",
      videoId: "",
      sourceUrl: cleanUrl,
      embedUrl: cleanUrl,
      thumbnailUrl: "",
      defaultTitle: fname,
    };
  }

  throw new ApiError(
    400,
    "UNSUPPORTED_MUSIC_URL",
    "Chưa hỗ trợ liên kết này. Hãy dán link YouTube, Spotify, SoundCloud, Apple Music hoặc tệp âm thanh (.mp3/.ogg/.wav/.m4a).",
  );
}

function extractYoutubeIdFromStrings(sourceUrl, embedUrl) {
  const m1 = /\/embed\/([a-zA-Z0-9_-]{6,20})/.exec(String(embedUrl || ""));
  if (m1 && m1[1] !== "videoseries") return m1[1];
  const m2 = /(?:[?&]v=|youtu\.be\/|\/shorts\/|\/live\/)([a-zA-Z0-9_-]{6,20})/.exec(
    String(sourceUrl || ""),
  );
  return m2 ? m2[1] : "";
}

function formatMusicRow(row, playlistIds = []) {
  const videoId =
    row.video_id ||
    (row.provider === "youtube" ? extractYoutubeIdFromStrings(row.source_url, row.embed_url) : "");
  return {
    id: row.id,
    addedBy: row.added_by,
    title: row.title,
    artist: row.artist || "",
    sourceUrl: row.source_url,
    embedUrl: row.embed_url,
    provider: row.provider,
    videoId,
    thumbnailUrl: row.thumbnail_url || "",
    note: row.note || "",
    playlistIds,
    createdAt: Number(row.created_at),
  };
}

function getTrackPlaylistMap(username) {
  const rows = db
    .prepare(
      `SELECT pi.playlist_id, pi.track_id
       FROM music_playlist_items pi
       JOIN music_playlists p ON p.id = pi.playlist_id
       WHERE LOWER(p.owner) = LOWER(?)
       ORDER BY pi.position ASC, pi.added_at ASC`,
    )
    .all(String(username || ""));
  const byTrack = new Map();
  for (const r of rows) {
    if (!byTrack.has(r.track_id)) byTrack.set(r.track_id, []);
    byTrack.get(r.track_id).push(r.playlist_id);
  }
  return byTrack;
}

export function listMusicTracksForUser(username) {
  const cleanUser = String(username || "").trim();
  if (!cleanUser) return [];
  const rows = db
    .prepare("SELECT * FROM music_tracks WHERE LOWER(added_by) = LOWER(?) ORDER BY created_at DESC LIMIT 200")
    .all(cleanUser);
  const byTrack = getTrackPlaylistMap(cleanUser);
  return rows.map((r) => formatMusicRow(r, byTrack.get(r.id) || []));
}

export function listMusicPlaylistsForUser(username) {
  const cleanUser = String(username || "").trim();
  if (!cleanUser) return [];
  const playlists = db
    .prepare("SELECT * FROM music_playlists WHERE LOWER(owner) = LOWER(?) ORDER BY created_at ASC")
    .all(cleanUser);
  const items = db
    .prepare(
      `SELECT pi.playlist_id, pi.track_id
       FROM music_playlist_items pi
       JOIN music_playlists p ON p.id = pi.playlist_id
       WHERE LOWER(p.owner) = LOWER(?)
       ORDER BY pi.position ASC, pi.added_at ASC`,
    )
    .all(cleanUser);
  const byPlaylist = new Map();
  for (const row of items) {
    if (!byPlaylist.has(row.playlist_id)) byPlaylist.set(row.playlist_id, []);
    byPlaylist.get(row.playlist_id).push(row.track_id);
  }
  return playlists.map((p) => ({
    id: p.id,
    owner: p.owner,
    name: p.name,
    trackIds: byPlaylist.get(p.id) || [],
    createdAt: Number(p.created_at),
  }));
}

export function getMusicTrackForUser(trackId, username) {
  const cleanId = String(trackId || "").trim();
  const cleanUser = String(username || "").trim();
  if (!cleanId || !cleanUser) return null;
  const row = db
    .prepare("SELECT * FROM music_tracks WHERE id = ? AND LOWER(added_by) = LOWER(?)")
    .get(cleanId, cleanUser);
  if (!row) return null;
  const pls = db
    .prepare(
      `SELECT pi.playlist_id
       FROM music_playlist_items pi
       JOIN music_playlists p ON p.id = pi.playlist_id
       WHERE pi.track_id = ? AND LOWER(p.owner) = LOWER(?)`,
    )
    .all(row.id, cleanUser)
    .map((x) => x.playlist_id);
  return formatMusicRow(row, pls);
}

export function addMusicTrack(
  username,
  { url, title = "", artist = "", thumbnailUrl = "", note = "", playlistId = "" } = {},
) {
  const parsed = parseMusicLink(url);
  const cleanTitle = String(title || "").trim().slice(0, 120) || parsed.defaultTitle;
  const cleanArtist = String(artist || "").trim().slice(0, 100);
  const cleanThumb = String(thumbnailUrl || "").trim().slice(0, 500) || parsed.thumbnailUrl;
  const cleanNote = String(note || "").trim().slice(0, 200);
  const canonicalUser = resolveCanonicalUsername(username);
  const id = `mus_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const now = Date.now();

  return withTransaction(() => {
    db.prepare(
      `INSERT INTO music_tracks (id, added_by, title, artist, source_url, embed_url, provider, video_id, thumbnail_url, note, lyrics, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
    ).run(
      id,
      canonicalUser,
      cleanTitle,
      cleanArtist,
      parsed.sourceUrl,
      parsed.embedUrl,
      parsed.provider,
      parsed.videoId || "",
      cleanThumb,
      cleanNote,
      now,
    );

    const plId = String(playlistId || "").trim();
    if (plId) {
      const playlist = db
        .prepare("SELECT id FROM music_playlists WHERE id = ? AND LOWER(owner) = LOWER(?)")
        .get(plId, canonicalUser);
      if (playlist) {
        const posRow = db
          .prepare("SELECT COALESCE(MAX(position), -1) AS max_pos FROM music_playlist_items WHERE playlist_id = ?")
          .get(plId);
        db.prepare(
          `INSERT OR IGNORE INTO music_playlist_items (playlist_id, track_id, position, added_at)
           VALUES (?, ?, ?, ?)`,
        ).run(plId, id, Number(posRow?.max_pos ?? -1) + 1, now);
      }
    }

    return getMusicTrackForUser(id, canonicalUser);
  });
}

export function deleteMusicTrack(trackId, actorUsername) {
  const row = db
    .prepare("SELECT * FROM music_tracks WHERE id = ?")
    .get(String(trackId || "").trim());
  if (!row) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy bài nhạc.");
  if (row.added_by.toLowerCase() !== String(actorUsername || "").trim().toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn chỉ có thể xóa bài nhạc trong không gian của mình.");
  }
  db.prepare("DELETE FROM music_tracks WHERE id = ?").run(row.id);
  return { id: row.id };
}

export function createMusicPlaylist(username, name) {
  const cleanName = String(name || "").trim().slice(0, 60);
  if (!cleanName) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tên playlist phải từ 1–60 ký tự.");
  }
  const canonicalUser = resolveCanonicalUsername(username);
  const id = `pl_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const now = Date.now();
  db.prepare("INSERT INTO music_playlists (id, owner, name, created_at) VALUES (?, ?, ?, ?)").run(
    id,
    canonicalUser,
    cleanName,
    now,
  );
  return {
    id,
    owner: canonicalUser,
    name: cleanName,
    trackIds: [],
    createdAt: now,
  };
}

export function deleteMusicPlaylist(playlistId, username) {
  const row = db
    .prepare("SELECT * FROM music_playlists WHERE id = ?")
    .get(String(playlistId || "").trim());
  if (!row) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy playlist.");
  if (row.owner.toLowerCase() !== String(username || "").trim().toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn không sở hữu playlist này.");
  }
  db.prepare("DELETE FROM music_playlists WHERE id = ?").run(row.id);
  return { id: row.id };
}

export function addTrackToPlaylist(playlistId, trackId, username) {
  const cleanUser = String(username || "").trim();
  const pl = db.prepare("SELECT * FROM music_playlists WHERE id = ?").get(String(playlistId || "").trim());
  if (!pl) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy playlist.");
  if (pl.owner.toLowerCase() !== cleanUser.toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn không sở hữu playlist này.");
  }
  const track = db.prepare("SELECT * FROM music_tracks WHERE id = ?").get(String(trackId || "").trim());
  if (!track) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy bài nhạc.");
  if (track.added_by.toLowerCase() !== cleanUser.toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn chỉ có thể thêm bài nhạc của chính mình.");
  }
  const posRow = db
    .prepare("SELECT COALESCE(MAX(position), -1) AS max_pos FROM music_playlist_items WHERE playlist_id = ?")
    .get(pl.id);
  db.prepare(
    `INSERT OR IGNORE INTO music_playlist_items (playlist_id, track_id, position, added_at)
     VALUES (?, ?, ?, ?)`,
  ).run(pl.id, track.id, Number(posRow?.max_pos ?? -1) + 1, Date.now());
  return { playlistId: pl.id, trackId: track.id };
}

export function removeTrackFromPlaylist(playlistId, trackId, username) {
  const cleanUser = String(username || "").trim();
  const pl = db.prepare("SELECT * FROM music_playlists WHERE id = ?").get(String(playlistId || "").trim());
  if (!pl) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy playlist.");
  if (pl.owner.toLowerCase() !== cleanUser.toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Bạn không sở hữu playlist này.");
  }
  db.prepare("DELETE FROM music_playlist_items WHERE playlist_id = ? AND track_id = ?").run(
    pl.id,
    String(trackId || "").trim(),
  );
  return { playlistId: pl.id, trackId: String(trackId || "").trim() };
}

/* ==================== SHARED MUSIC LISTENING ROOMS ==================== */

function generateRoomInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 16; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    const dup = db.prepare("SELECT id FROM music_rooms WHERE invite_code = ?").get(code);
    if (!dup) return code;
  }
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function formatMusicRoomQueueRow(row) {
  const videoId =
    row.video_id ||
    (row.provider === "youtube" ? extractYoutubeIdFromStrings(row.source_url, row.embed_url) : "");
  return {
    id: row.id,
    roomId: row.room_id,
    addedBy: row.added_by,
    title: row.title,
    artist: row.artist || "",
    sourceUrl: row.source_url,
    embedUrl: row.embed_url,
    provider: row.provider,
    videoId,
    thumbnailUrl: row.thumbnail_url || "",
    position: Number(row.position || 0),
    createdAt: Number(row.created_at),
  };
}

function formatMusicRoomRecord(row) {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    host: row.host,
    isPublic: Boolean(row.is_public),
    currentTrackId: row.current_track_id || "",
    isPlaying: Boolean(row.is_playing),
    positionSec: Number(row.position_sec || 0),
    updatedAt: Number(row.updated_at || 0),
    createdAt: Number(row.created_at || 0),
  };
}

function assertMusicRoomAccess(roomId, username) {
  const cleanId = String(roomId || "").trim();
  const cleanUser = String(username || "").trim();
  const room = db.prepare("SELECT * FROM music_rooms WHERE id = ?").get(cleanId);
  if (!room) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phòng nghe nhạc.");
  const membership = cleanUser
    ? db
        .prepare("SELECT 1 FROM music_room_members WHERE room_id = ? AND LOWER(username) = LOWER(?)")
        .get(room.id, cleanUser)
    : null;
  if (!room.is_public && !membership) {
    throw new ApiError(403, "FORBIDDEN", "Bạn chưa là thành viên của phòng riêng tư này.");
  }
  return { room, isMember: Boolean(membership) };
}

export function listMusicRoomsForUser(username) {
  const cleanUser = String(username || "").trim();
  if (!cleanUser) return [];
  const rows = db
    .prepare(
      `SELECT r.*,
        EXISTS(
          SELECT 1 FROM music_room_members m
          WHERE m.room_id = r.id AND LOWER(m.username) = LOWER(?)
        ) AS is_member,
        (SELECT COUNT(*) FROM music_room_members m WHERE m.room_id = r.id) AS member_count,
        (SELECT COUNT(*) FROM music_room_queue q WHERE q.room_id = r.id) AS queue_count,
        (SELECT q.title FROM music_room_queue q WHERE q.id = r.current_track_id LIMIT 1) AS current_track_title
       FROM music_rooms r
       WHERE r.is_public = 1
          OR EXISTS(
            SELECT 1 FROM music_room_members m
            WHERE m.room_id = r.id AND LOWER(m.username) = LOWER(?)
          )
       ORDER BY r.updated_at DESC, r.created_at DESC
       LIMIT 60`,
    )
    .all(cleanUser, cleanUser);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    inviteCode: r.is_member || r.is_public ? r.invite_code : "",
    host: r.host,
    isPublic: Boolean(r.is_public),
    isMember: Boolean(r.is_member),
    memberCount: Number(r.member_count || 0),
    queueCount: Number(r.queue_count || 0),
    currentTrackTitle: r.current_track_title || "",
    isPlaying: Boolean(r.is_playing),
    createdAt: Number(r.created_at || 0),
  }));
}

export function getMusicRoomDetail(roomId, username) {
  const { room } = assertMusicRoomAccess(roomId, username);
  const members = db
    .prepare(
      `SELECT username, joined_at AS joinedAt
       FROM music_room_members
       WHERE room_id = ?
       ORDER BY joined_at ASC`,
    )
    .all(room.id)
    .map((m) => ({ username: m.username, joinedAt: Number(m.joinedAt) }));
  const queue = db
    .prepare(
      `SELECT * FROM music_room_queue
       WHERE room_id = ?
       ORDER BY position ASC, created_at ASC`,
    )
    .all(room.id)
    .map(formatMusicRoomQueueRow);
  return {
    room: formatMusicRoomRecord(room),
    members,
    queue,
    serverNow: Date.now(),
  };
}

export function createMusicRoom(username, { name, isPublic = true } = {}) {
  const cleanName = String(name || "").trim().slice(0, 60);
  if (!cleanName) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tên phòng nghe nhạc phải từ 1–60 ký tự.");
  }
  const canonicalUser = resolveCanonicalUsername(username);
  const id = `mrm_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const inviteCode = generateRoomInviteCode();
  const now = Date.now();
  const pubFlag = isPublic === false ? 0 : 1;

  return withTransaction(() => {
    db.prepare(
      `INSERT INTO music_rooms (id, name, invite_code, host, is_public, current_track_id, is_playing, position_sec, updated_at, created_at)
       VALUES (?, ?, ?, ?, ?, '', 0, 0, ?, ?)`,
    ).run(id, cleanName, inviteCode, canonicalUser, pubFlag, now, now);

    db.prepare(
      `INSERT INTO music_room_members (room_id, username, joined_at)
       VALUES (?, ?, ?)`,
    ).run(id, canonicalUser, now);

    return getMusicRoomDetail(id, canonicalUser);
  });
}

export function joinMusicRoom(username, { roomId = "", inviteCode = "" } = {}) {
  const canonicalUser = resolveCanonicalUsername(username);
  const cleanCode = String(inviteCode || "").trim().toUpperCase();
  const cleanId = String(roomId || "").trim();
  let room = null;
  if (cleanCode) {
    room = db.prepare("SELECT * FROM music_rooms WHERE UPPER(invite_code) = ?").get(cleanCode);
    if (!room) throw new ApiError(404, "NOT_FOUND", "Mã mời phòng không tồn tại.");
  } else if (cleanId) {
    const access = assertMusicRoomAccess(cleanId, canonicalUser);
    room = access.room;
  } else {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng chọn phòng hoặc nhập mã mời.");
  }

  db.prepare(
    `INSERT OR IGNORE INTO music_room_members (room_id, username, joined_at)
     VALUES (?, ?, ?)`,
  ).run(room.id, canonicalUser, Date.now());

  return getMusicRoomDetail(room.id, canonicalUser);
}

export function inviteUserToMusicRoom(actorUsername, roomId, targetUsername) {
  const { room, isMember } = assertMusicRoomAccess(roomId, actorUsername);
  if (!isMember) {
    throw new ApiError(403, "FORBIDDEN", "Bạn cần tham gia phòng trước khi mời người khác.");
  }
  const cleanTarget = String(targetUsername || "").trim();
  if (!cleanTarget) {
    throw new ApiError(400, "VALIDATION_ERROR", "Vui lòng nhập tên người chơi cần mời.");
  }
  const playerRow = db
    .prepare("SELECT username FROM players WHERE LOWER(username) = LOWER(?)")
    .get(cleanTarget);
  if (!playerRow) {
    throw new ApiError(404, "NOT_FOUND", `Không tìm thấy người chơi "${cleanTarget}".`);
  }

  db.prepare(
    `INSERT OR IGNORE INTO music_room_members (room_id, username, joined_at)
     VALUES (?, ?, ?)`,
  ).run(room.id, playerRow.username, Date.now());

  return getMusicRoomDetail(room.id, actorUsername);
}

export function leaveMusicRoom(username, roomId) {
  const cleanId = String(roomId || "").trim();
  const cleanUser = String(username || "").trim();
  const room = db.prepare("SELECT * FROM music_rooms WHERE id = ?").get(cleanId);
  if (!room) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phòng nghe nhạc.");

  return withTransaction(() => {
    db.prepare(
      "DELETE FROM music_room_members WHERE room_id = ? AND LOWER(username) = LOWER(?)",
    ).run(room.id, cleanUser);

    const remaining = db
      .prepare("SELECT username FROM music_room_members WHERE room_id = ? ORDER BY joined_at ASC")
      .all(room.id);

    if (!remaining.length) {
      db.prepare("DELETE FROM music_rooms WHERE id = ?").run(room.id);
      return { deleted: true, roomId: room.id };
    }

    if (room.host.toLowerCase() === cleanUser.toLowerCase()) {
      db.prepare("UPDATE music_rooms SET host = ?, updated_at = ? WHERE id = ?").run(
        remaining[0].username,
        Date.now(),
        room.id,
      );
    }

    return { deleted: false, roomId: room.id, detail: getMusicRoomDetail(room.id, remaining[0].username) };
  });
}

export function deleteMusicRoom(username, roomId) {
  const cleanId = String(roomId || "").trim();
  const cleanUser = String(username || "").trim();
  const room = db.prepare("SELECT * FROM music_rooms WHERE id = ?").get(cleanId);
  if (!room) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phòng nghe nhạc.");
  if (room.host.toLowerCase() !== cleanUser.toLowerCase()) {
    throw new ApiError(403, "FORBIDDEN", "Chỉ chủ phòng mới có quyền xóa phòng.");
  }
  db.prepare("DELETE FROM music_rooms WHERE id = ?").run(room.id);
  return { deleted: true, roomId: room.id };
}

export function addTrackToMusicRoom(
  username,
  roomId,
  { url, title = "", artist = "", thumbnailUrl = "" } = {},
) {
  const canonicalUser = resolveCanonicalUsername(username);
  const { room, isMember } = assertMusicRoomAccess(roomId, canonicalUser);
  if (!isMember) {
    db.prepare(
      "INSERT OR IGNORE INTO music_room_members (room_id, username, joined_at) VALUES (?, ?, ?)",
    ).run(room.id, canonicalUser, Date.now());
  }

  const parsed = parseMusicLink(url);
  const cleanTitle = String(title || "").trim().slice(0, 120) || parsed.defaultTitle;
  const cleanArtist = String(artist || "").trim().slice(0, 100);
  const cleanThumb = String(thumbnailUrl || "").trim().slice(0, 500) || parsed.thumbnailUrl;
  const trackId = `mrq_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const now = Date.now();

  return withTransaction(() => {
    const posRow = db
      .prepare("SELECT COALESCE(MAX(position), -1) AS max_pos FROM music_room_queue WHERE room_id = ?")
      .get(room.id);
    db.prepare(
      `INSERT INTO music_room_queue (id, room_id, added_by, title, artist, source_url, embed_url, provider, video_id, thumbnail_url, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      trackId,
      room.id,
      canonicalUser,
      cleanTitle,
      cleanArtist,
      parsed.sourceUrl,
      parsed.embedUrl,
      parsed.provider,
      parsed.videoId || "",
      cleanThumb,
      Number(posRow?.max_pos ?? -1) + 1,
      now,
    );

    if (!room.current_track_id) {
      db.prepare(
        "UPDATE music_rooms SET current_track_id = ?, is_playing = 1, position_sec = 0, updated_at = ? WHERE id = ?",
      ).run(trackId, now, room.id);
    } else {
      db.prepare("UPDATE music_rooms SET updated_at = ? WHERE id = ?").run(now, room.id);
    }

    return getMusicRoomDetail(room.id, canonicalUser);
  });
}

export function removeTrackFromMusicRoom(username, roomId, trackId) {
  const cleanUser = String(username || "").trim();
  const cleanTrackId = String(trackId || "").trim();
  const { room, isMember } = assertMusicRoomAccess(roomId, cleanUser);
  if (!isMember) {
    throw new ApiError(403, "FORBIDDEN", "Bạn chưa là thành viên của phòng.");
  }
  const target = db
    .prepare("SELECT * FROM music_room_queue WHERE id = ? AND room_id = ?")
    .get(cleanTrackId, room.id);
  if (!target) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy bài hát trong phòng.");
  if (
    room.host.toLowerCase() !== cleanUser.toLowerCase() &&
    target.added_by.toLowerCase() !== cleanUser.toLowerCase()
  ) {
    throw new ApiError(403, "FORBIDDEN", "Chỉ chủ phòng hoặc người thêm bài mới được xóa.");
  }

  return withTransaction(() => {
    const queueBefore = db
      .prepare("SELECT id FROM music_room_queue WHERE room_id = ? ORDER BY position ASC, created_at ASC")
      .all(room.id);
    db.prepare("DELETE FROM music_room_queue WHERE id = ?").run(target.id);

    const now = Date.now();
    if (room.current_track_id === target.id) {
      const remaining = queueBefore.filter((q) => q.id !== target.id);
      if (remaining.length) {
        const oldIdx = queueBefore.findIndex((q) => q.id === target.id);
        const nextRow = remaining[oldIdx % remaining.length];
        db.prepare(
          "UPDATE music_rooms SET current_track_id = ?, is_playing = 1, position_sec = 0, updated_at = ? WHERE id = ?",
        ).run(nextRow.id, now, room.id);
      } else {
        db.prepare(
          "UPDATE music_rooms SET current_track_id = '', is_playing = 0, position_sec = 0, updated_at = ? WHERE id = ?",
        ).run(now, room.id);
      }
    } else {
      db.prepare("UPDATE music_rooms SET updated_at = ? WHERE id = ?").run(now, room.id);
    }

    return getMusicRoomDetail(room.id, cleanUser);
  });
}

export function controlMusicRoomPlayback(username, roomId, { action, trackId = "", positionSec } = {}) {
  const cleanUser = String(username || "").trim();
  const { room, isMember } = assertMusicRoomAccess(roomId, cleanUser);
  if (!isMember) {
    db.prepare(
      "INSERT OR IGNORE INTO music_room_members (room_id, username, joined_at) VALUES (?, ?, ?)",
    ).run(room.id, resolveCanonicalUsername(cleanUser), Date.now());
  }

  const queue = db
    .prepare("SELECT * FROM music_room_queue WHERE room_id = ? ORDER BY position ASC, created_at ASC")
    .all(room.id);
  const now = Date.now();
  const elapsedLive = room.is_playing
    ? Math.max(0, Number(room.position_sec || 0) + (now - Number(room.updated_at || now)) / 1000)
    : Number(room.position_sec || 0);

  let nextTrackId = room.current_track_id || (queue[0]?.id || "");
  let nextPlaying = Boolean(room.is_playing);
  let nextPos = elapsedLive;

  if (action === "play") {
    if (!nextTrackId && queue[0]) nextTrackId = queue[0].id;
    if (!nextTrackId) throw new ApiError(400, "EMPTY_QUEUE", "Phòng chưa có bài hát nào.");
    nextPlaying = true;
    if (Number.isFinite(Number(positionSec))) nextPos = Math.max(0, Number(positionSec));
  } else if (action === "pause") {
    nextPlaying = false;
    nextPos = Number.isFinite(Number(positionSec)) ? Math.max(0, Number(positionSec)) : elapsedLive;
  } else if (action === "seek") {
    nextPos = Math.max(0, Number(positionSec) || 0);
  } else if (action === "select") {
    const target = queue.find((q) => q.id === String(trackId || "").trim());
    if (!target) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy bài hát trong hàng đợi.");
    nextTrackId = target.id;
    nextPlaying = true;
    nextPos = 0;
  } else if (action === "next" || action === "prev") {
    if (!queue.length) throw new ApiError(400, "EMPTY_QUEUE", "Phòng chưa có bài hát nào.");
    const idx = Math.max(
      0,
      queue.findIndex((q) => q.id === nextTrackId),
    );
    const delta = action === "next" ? 1 : -1;
    const nextRow = queue[(idx + delta + queue.length) % queue.length];
    nextTrackId = nextRow.id;
    nextPlaying = true;
    nextPos = 0;
  } else {
    throw new ApiError(400, "VALIDATION_ERROR", "Lệnh điều khiển phòng không hợp lệ.");
  }

  db.prepare(
    `UPDATE music_rooms
     SET current_track_id = ?, is_playing = ?, position_sec = ?, updated_at = ?
     WHERE id = ?`,
  ).run(nextTrackId, nextPlaying ? 1 : 0, nextPos, now, room.id);

  return getMusicRoomDetail(room.id, cleanUser);
}

/* ==================== UTILITIES: BUILDER HIRING ==================== */

function hydrateBuildJobs(jobRows) {
  if (!jobRows.length) return [];
  const jobIds = jobRows.map((j) => j.id);
  const placeholders = jobIds.map(() => "?").join(",");
  const appRows = db
    .prepare(
      `SELECT * FROM build_applications
       WHERE job_id IN (${placeholders})
       ORDER BY created_at ASC`,
    )
    .all(...jobIds);

  const usernames = [
    ...jobRows.map((j) => j.owner),
    ...appRows.map((a) => a.applicant),
  ];
  const briefMap = getPlayerBriefMap(usernames);

  const appsByJob = new Map();
  for (const a of appRows) {
    if (!appsByJob.has(a.job_id)) appsByJob.set(a.job_id, []);
    const brief = briefMap.get(String(a.applicant).toLowerCase()) || {
      username: a.applicant,
      displayName: a.applicant,
      avatarUrl: "",
      role: "user",
    };
    appsByJob.get(a.job_id).push({
      id: Number(a.id),
      jobId: a.job_id,
      applicant: brief.username,
      applicantDisplayName: brief.displayName,
      applicantAvatarUrl: brief.avatarUrl,
      note: a.note || "",
      status: a.status,
      payoutAmount: Number(a.payout_amount || 0),
      createdAt: Number(a.created_at),
    });
  }

  return jobRows.map((j) => {
    const ownerBrief = briefMap.get(String(j.owner).toLowerCase()) || {
      username: j.owner,
      displayName: j.owner,
      avatarUrl: "",
      role: "user",
    };
    const apps = appsByJob.get(j.id) || [];
    let payoutSummary = [];
    try {
      payoutSummary = JSON.parse(j.payout_summary_json || "[]");
    } catch {
      payoutSummary = [];
    }
    return {
      id: j.id,
      owner: ownerBrief.username,
      ownerProfile: ownerBrief,
      title: j.title,
      description: j.description || "",
      blueprintUrl: j.blueprint_url || "",
      budget: Number(j.budget),
      maxBuilders: Number(j.max_builders || 1),
      locationHint: j.location_hint || "",
      status: j.status,
      acceptedCount: apps.filter((a) => a.status === "accepted").length,
      applications: apps,
      payoutSummary,
      createdAt: Number(j.created_at),
      completedAt: Number(j.completed_at || 0),
    };
  });
}

function getHydratedJobById(jobId) {
  const row = db.prepare("SELECT * FROM build_jobs WHERE id = ?").get(jobId);
  if (!row) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn thuê xây nhà.");
  return hydrateBuildJobs([row])[0];
}

export function listBuildJobs() {
  const rows = db
    .prepare("SELECT * FROM build_jobs ORDER BY created_at DESC LIMIT 80")
    .all();
  return hydrateBuildJobs(rows);
}

export function createBuildJob(
  ownerUsername,
  {
    title,
    description = "",
    blueprintUrl = "",
    blueprintFile = "",
    budget,
    maxBuilders = 1,
    locationHint = "",
  } = {},
) {
  const cleanTitle = String(title || "").trim().slice(0, 120);
  if (cleanTitle.length < 3) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tiêu đề bản thiết kế cần ít nhất 3 ký tự.");
  }
  const cleanBudget = Math.floor(Number(budget));
  if (!Number.isFinite(cleanBudget) || cleanBudget < 100 || cleanBudget > 100000000) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Thù lao Coin phải từ 100 đến 100.000.000 Coin.",
    );
  }
  const cleanMax = Math.floor(Number(maxBuilders));
  if (!Number.isFinite(cleanMax) || cleanMax < 1 || cleanMax > 10) {
    throw new ApiError(400, "VALIDATION_ERROR", "Số thợ cần tuyển phải từ 1 đến 10 người.");
  }

  const cleanBlueprintUrl = blueprintUrl
    ? normalizeProfileMediaUrl(blueprintUrl, "/api/builders/media/", "ảnh bản thiết kế", {
        allowGif: true,
      })
    : "";
  if (!cleanBlueprintUrl) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Vui lòng tải ảnh bản thiết kế nhà hoặc dán đường dẫn ảnh.",
    );
  }

  let resolvedFile = String(blueprintFile || "").trim().slice(0, 200);
  if (!resolvedFile && cleanBlueprintUrl.startsWith("/api/builders/media/")) {
    resolvedFile = path.basename(
      decodeURIComponent(cleanBlueprintUrl.slice("/api/builders/media/".length)),
    );
  }

  const canonicalOwner = resolveCanonicalUsername(ownerUsername);
  const id = `bld_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const now = Date.now();

  db.prepare(
    `INSERT INTO build_jobs
       (id, owner, title, description, blueprint_url, blueprint_file, budget, max_builders, location_hint, status, payout_summary_json, created_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', '[]', ?, 0)`,
  ).run(
    id,
    canonicalOwner,
    cleanTitle,
    String(description || "").trim().slice(0, 1000),
    cleanBlueprintUrl,
    resolvedFile,
    cleanBudget,
    cleanMax,
    String(locationHint || "").trim().slice(0, 100),
    now,
  );

  return getHydratedJobById(id);
}

export function applyToBuildJob(jobId, applicantUsername, { note = "" } = {}) {
  const cleanJobId = String(jobId || "").trim();
  const canonicalApplicant = resolveCanonicalUsername(applicantUsername);
  return withTransaction(() => {
    const job = db.prepare("SELECT * FROM build_jobs WHERE id = ?").get(cleanJobId);
    if (!job) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn thuê xây nhà.");
    if (job.status !== "open" && job.status !== "in_progress") {
      throw new ApiError(409, "JOB_CLOSED", "Đơn thuê xây nhà này đã hoàn thành hoặc bị hủy.");
    }
    if (job.owner.toLowerCase() === canonicalApplicant.toLowerCase()) {
      throw new ApiError(400, "VALIDATION_ERROR", "Bạn không thể tự ứng tuyển vào đơn thuê của chính mình.");
    }
    const dup = db
      .prepare("SELECT id FROM build_applications WHERE job_id = ? AND LOWER(applicant) = LOWER(?)")
      .get(cleanJobId, canonicalApplicant);
    if (dup) {
      throw new ApiError(409, "ALREADY_APPLIED", "Bạn đã apply đơn xây nhà này rồi.");
    }
    db.prepare(
      `INSERT INTO build_applications (job_id, applicant, note, status, payout_amount, created_at)
       VALUES (?, ?, ?, 'pending', 0, ?)`,
    ).run(cleanJobId, canonicalApplicant, String(note || "").trim().slice(0, 300), Date.now());
    return getHydratedJobById(cleanJobId);
  });
}

export function withdrawBuildApplication(jobId, applicantUsername) {
  const cleanJobId = String(jobId || "").trim();
  return withTransaction(() => {
    const job = db.prepare("SELECT * FROM build_jobs WHERE id = ?").get(cleanJobId);
    if (!job) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn thuê xây nhà.");
    if (job.status === "completed") {
      throw new ApiError(409, "JOB_CLOSED", "Đơn đã hoàn thành, không thể hủy ứng tuyển.");
    }
    const app = db
      .prepare("SELECT * FROM build_applications WHERE job_id = ? AND LOWER(applicant) = LOWER(?)")
      .get(cleanJobId, applicantUsername);
    if (!app) throw new ApiError(404, "NOT_FOUND", "Bạn chưa apply đơn này.");
    if (app.status === "accepted") {
      throw new ApiError(
        409,
        "ALREADY_ACCEPTED",
        "Bạn đã được người thuê nhận làm thợ, hãy liên hệ chủ đơn nếu cần rút.",
      );
    }
    db.prepare("DELETE FROM build_applications WHERE id = ?").run(app.id);
    return getHydratedJobById(cleanJobId);
  });
}

export function decideBuildApplication(jobId, appId, ownerUsername, decision) {
  const cleanDecision = String(decision || "").trim().toLowerCase();
  if (cleanDecision !== "accepted" && cleanDecision !== "rejected") {
    throw new ApiError(400, "VALIDATION_ERROR", "Trạng thái duyệt phải là 'accepted' hoặc 'rejected'.");
  }
  const cleanJobId = String(jobId || "").trim();

  return withTransaction(() => {
    const job = db.prepare("SELECT * FROM build_jobs WHERE id = ?").get(cleanJobId);
    if (!job) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn thuê xây nhà.");
    if (job.owner.toLowerCase() !== String(ownerUsername || "").toLowerCase()) {
      throw new ApiError(403, "FORBIDDEN", "Chỉ người đăng đơn thuê mới có quyền duyệt thợ.");
    }
    if (job.status === "completed" || job.status === "cancelled") {
      throw new ApiError(409, "JOB_CLOSED", "Đơn đã kết thúc, không thể thay đổi danh sách thợ.");
    }
    const app = db
      .prepare("SELECT * FROM build_applications WHERE id = ? AND job_id = ?")
      .get(Number(appId), cleanJobId);
    if (!app) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn ứng tuyển.");

    if (cleanDecision === "accepted" && app.status !== "accepted") {
      const cnt = db
        .prepare("SELECT COUNT(*) AS cnt FROM build_applications WHERE job_id = ? AND status = 'accepted'")
        .get(cleanJobId).cnt;
      if (cnt >= job.max_builders) {
        throw new ApiError(
          409,
          "MAX_BUILDERS_REACHED",
          `Đã nhận đủ tối đa ${job.max_builders} thợ cho đơn này.`,
        );
      }
    }

    db.prepare("UPDATE build_applications SET status = ? WHERE id = ?").run(cleanDecision, app.id);

    const acceptedAfter = db
      .prepare("SELECT COUNT(*) AS cnt FROM build_applications WHERE job_id = ? AND status = 'accepted'")
      .get(cleanJobId).cnt;
    const nextStatus = acceptedAfter > 0 ? "in_progress" : "open";
    db.prepare("UPDATE build_jobs SET status = ? WHERE id = ?").run(nextStatus, cleanJobId);

    return getHydratedJobById(cleanJobId);
  });
}

export function completeBuildJobTx(jobId, ownerUsername, { payouts = null, builders = null } = {}) {
  const cleanJobId = String(jobId || "").trim();

  return withTransaction(() => {
    const job = db.prepare("SELECT * FROM build_jobs WHERE id = ?").get(cleanJobId);
    if (!job) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn thuê xây nhà.");
    if (job.owner.toLowerCase() !== String(ownerUsername || "").toLowerCase()) {
      throw new ApiError(403, "FORBIDDEN", "Chỉ người thuê mới có thể xác nhận hoàn thành và trả Coin.");
    }
    if (job.status === "completed" || job.status === "cancelled") {
      throw new ApiError(409, "ALREADY_COMPLETED", "Đơn thuê xây nhà này đã được hoàn thành hoặc hủy.");
    }

    const apps = db
      .prepare("SELECT * FROM build_applications WHERE job_id = ? ORDER BY created_at ASC")
      .all(cleanJobId);
    if (!apps.length) {
      throw new ApiError(400, "NO_APPLICANTS", "Chưa có người chơi nào apply xây nhà cho đơn này.");
    }

    const appByLower = new Map(apps.map((a) => [a.applicant.toLowerCase(), a]));
    const budget = Number(job.budget);
    let normalizedPayouts = [];

    if (Array.isArray(payouts) && payouts.length > 0) {
      const seen = new Set();
      let sum = 0;
      for (const entry of payouts) {
        const rawUser = String(entry?.username || "").trim();
        const appRow = appByLower.get(rawUser.toLowerCase());
        if (!appRow) {
          throw new ApiError(400, "INVALID_BUILDER", `Người chơi "${rawUser}" chưa apply vào đơn này.`);
        }
        const key = appRow.applicant.toLowerCase();
        if (seen.has(key)) {
          throw new ApiError(400, "DUPLICATE_BUILDER", "Danh sách trả thưởng bị trùng người nhận.");
        }
        seen.add(key);
        const amt = Math.floor(Number(entry?.amount));
        if (!Number.isFinite(amt) || amt <= 0) {
          throw new ApiError(400, "VALIDATION_ERROR", "Số Coin thưởng cho mỗi thợ phải lớn hơn 0.");
        }
        sum += amt;
        normalizedPayouts.push({ username: appRow.applicant, amount: amt });
      }
      if (sum !== budget) {
        throw new ApiError(
          400,
          "BUDGET_MISMATCH",
          `Tổng tiền chia (${formatCoin(sum)} Coin) phải bằng đúng ngân sách đơn (${formatCoin(budget)} Coin).`,
        );
      }
    } else {
      let targetUsernames = [];
      if (Array.isArray(builders) && builders.length > 0) {
        const seen = new Set();
        for (const rawUser of builders) {
          const appRow = appByLower.get(String(rawUser || "").trim().toLowerCase());
          if (!appRow) {
            throw new ApiError(400, "INVALID_BUILDER", `Người chơi "${rawUser}" chưa apply vào đơn này.`);
          }
          const key = appRow.applicant.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            targetUsernames.push(appRow.applicant);
          }
        }
      } else {
        targetUsernames = apps.filter((a) => a.status === "accepted").map((a) => a.applicant);
      }

      if (!targetUsernames.length) {
        throw new ApiError(
          400,
          "NO_BUILDERS_SELECTED",
          "Hãy chọn ít nhất 1 thợ xây đã apply để trả thưởng Coin.",
        );
      }

      const n = targetUsernames.length;
      const base = Math.floor(budget / n);
      const rem = budget % n;
      normalizedPayouts = targetUsernames.map((uname, idx) => ({
        username: uname,
        amount: idx === 0 ? base + rem : base,
      }));
    }

    const totalPayout = normalizedPayouts.reduce((s, p) => s + p.amount, 0);
    const ownerPlayer = db
      .prepare("SELECT * FROM players WHERE LOWER(username) = LOWER(?)")
      .get(job.owner);
    if (!ownerPlayer) {
      throw new ApiError(401, "UNAUTHORIZED", "Không tìm thấy tài khoản người thuê.");
    }
    if (Number(ownerPlayer.balance) < totalPayout) {
      throw new ApiError(
        400,
        "INSUFFICIENT_BALANCE",
        `Số dư Coin không đủ để trả thưởng (cần ${formatCoin(totalPayout)} Coin, hiện có ${formatCoin(ownerPlayer.balance)} Coin).`,
      );
    }

    db.prepare("UPDATE players SET balance = balance - ? WHERE username = ?").run(
      totalPayout,
      ownerPlayer.username,
    );

    const now = Date.now();
    for (const p of normalizedPayouts) {
      const existingBuilder = db
        .prepare("SELECT username FROM players WHERE LOWER(username) = LOWER(?)")
        .get(p.username);
      if (!existingBuilder) {
        db.prepare(
          `INSERT INTO players (username, password_hash, balance, last_bonus_at, created_at)
           VALUES (?, 'pikamc-authme', ?, 0, ?)`,
        ).run(p.username, p.amount, now);
      } else {
        db.prepare("UPDATE players SET balance = balance + ? WHERE username = ?").run(
          p.amount,
          existingBuilder.username,
        );
      }

      db.prepare(
        "UPDATE build_applications SET status = 'accepted', payout_amount = ? WHERE job_id = ? AND LOWER(applicant) = LOWER(?)",
      ).run(p.amount, cleanJobId, p.username);
    }

    db.prepare(
      `UPDATE build_jobs
       SET status = 'completed', payout_summary_json = ?, completed_at = ?
       WHERE id = ?`,
    ).run(JSON.stringify(normalizedPayouts), now, cleanJobId);

    const updatedOwner = db
      .prepare("SELECT * FROM players WHERE username = ?")
      .get(ownerPlayer.username);

    return {
      job: getHydratedJobById(cleanJobId),
      user: formatPlayerRow(updatedOwner),
      totalPayout,
      payouts: normalizedPayouts,
    };
  });
}

export function cancelBuildJob(jobId, actorUsername, isAdmin = false) {
  const cleanJobId = String(jobId || "").trim();
  return withTransaction(() => {
    const job = db.prepare("SELECT * FROM build_jobs WHERE id = ?").get(cleanJobId);
    if (!job) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn thuê xây nhà.");
    if (!isAdmin && job.owner.toLowerCase() !== String(actorUsername || "").toLowerCase()) {
      throw new ApiError(403, "FORBIDDEN", "Chỉ người đăng đơn hoặc Admin mới có thể hủy đơn.");
    }
    if (job.status === "completed") {
      throw new ApiError(409, "ALREADY_COMPLETED", "Không thể hủy đơn đã hoàn thành & trả Coin.");
    }
    db.prepare("UPDATE build_jobs SET status = 'cancelled' WHERE id = ?").run(cleanJobId);
    return {
      job: getHydratedJobById(cleanJobId),
      blueprintFile: job.blueprint_file || "",
    };
  });
}


import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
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
      case_id TEXT NOT NULL REFERENCES cases(id),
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

    CREATE INDEX IF NOT EXISTS idx_case_items_case ON case_items(case_id);
    CREATE INDEX IF NOT EXISTS idx_inventory_user ON inventory(username, obtained_at DESC);
    CREATE INDEX IF NOT EXISTS idx_drops_created ON drops(id DESC);
    CREATE INDEX IF NOT EXISTS idx_memories_created ON memories(created_at DESC);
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
  return db;
}

export const db = createConnection();

export function seedIfEmpty() {
  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM cases").get();
  if (countRow.cnt > 0) return false;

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

    db.exec("COMMIT");
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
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

function rollWeighted(pool) {
  const total = pool.reduce((s, x) => s + x.chance, 0);
  let r = Math.random() * total;
  for (const item of pool) {
    r -= item.chance;
    if (r <= 0) return item;
  }
  return pool[0];
}

export function getCases() {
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
  return caseRows.map((c) => ({
    id: c.id,
    name: c.name,
    itemCount: c.item_count,
    price: c.price,
    priceFmt: c.price_fmt,
    accent: c.accent,
    chestVariant: c.chest_variant,
    image: c.image,
    themeTag: c.theme_tag,
    description: c.description,
    pool: byCase.get(c.id) || [],
  }));
}

export function getDrops() {
  const drops = db
    .prepare("SELECT * FROM drops ORDER BY id DESC LIMIT 30")
    .all();
  const best =
    db.prepare("SELECT * FROM drops ORDER BY value DESC, id DESC LIMIT 1").get() ||
    null;
  return { drops, best };
}

export function getPlayerInventory(username) {
  return db
    .prepare(
      `SELECT uid, item_id, name, rarity, color, value, case_id, obtained_at AS obtainedAt
       FROM inventory WHERE username = ? ORDER BY obtained_at DESC`,
    )
    .all(username);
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
  };
}

export function syncPlayerFromRemote(username, remoteBalance, roleInfo) {
  const clean = String(username || "").trim();
  const bal = Math.max(0, Math.floor(Number(remoteBalance) || 0));
  const role = roleInfo?.role === "admin" ? "admin" : "user";
  const isOp = roleInfo?.isOp ? 1 : 0;
  const groupsJson = JSON.stringify(roleInfo?.groups?.length ? roleInfo.groups : ["default"]);

  return withTransaction(() => {
    const existing = db.prepare("SELECT * FROM players WHERE username = ?").get(clean);
    if (!existing) {
      db.prepare(
        `INSERT INTO players (username, password_hash, balance, last_bonus_at, role, is_op, groups_json, created_at)
         VALUES (?, 'pikamc-authme', ?, 0, ?, ?, ?, ?)`,
      ).run(clean, bal, role, isOp, groupsJson, Date.now());
    } else {
      db.prepare(
        "UPDATE players SET balance = ?, role = ?, is_op = ?, groups_json = ? WHERE username = ?",
      ).run(bal, role, isOp, groupsJson, clean);
    }
    const updated = db.prepare("SELECT * FROM players WHERE username = ?").get(clean);
    return {
      user: formatPlayerRow(updated),
      inventory: getPlayerInventory(clean),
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

export function addItemToCaseTx(caseId, input) {
  const itemId = String(input?.item_id || "").trim();
  const name = String(input?.name || "").trim();
  const rarity = String(input?.rarity || "consumer").trim().toLowerCase();
  const value = Math.floor(Number(input?.value));
  const chance = Number(input?.chance);

  if (!/^[a-zA-Z0-9_:-]{1,64}$/.test(itemId)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Mã vật phẩm (item_id) không hợp lệ.");
  }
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

  return withTransaction(() => {
    const chest = db.prepare("SELECT id FROM cases WHERE id = ?").get(caseId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");

    const dup = db
      .prepare("SELECT id FROM case_items WHERE case_id = ? AND item_id = ?")
      .get(caseId, itemId);
    if (dup) {
      throw new ApiError(409, "DUPLICATE_ITEM", `Vật phẩm "${itemId}" đã tồn tại trong rương này.`);
    }

    db.prepare(
      `INSERT INTO case_items (case_id, item_id, name, rarity, color, value, chance, image)
       VALUES (?, ?, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg')`,
    ).run(caseId, itemId, name, rarity, RARITY_COLOR_MAP[rarity], value, chance);

    db.prepare(
      "UPDATE cases SET item_count = (SELECT COUNT(*) FROM case_items WHERE case_id = ?) WHERE id = ?",
    ).run(caseId, caseId);

    return getCases();
  });
}

export function removeItemFromCaseTx(caseId, itemId) {
  return withTransaction(() => {
    const res = db
      .prepare("DELETE FROM case_items WHERE case_id = ? AND item_id = ?")
      .run(caseId, itemId);
    if (res.changes === 0) {
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong rương.");
    }
    db.prepare(
      "UPDATE cases SET item_count = (SELECT COUNT(*) FROM case_items WHERE case_id = ?) WHERE id = ?",
    ).run(caseId, caseId);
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

export function withdrawInventoryTx(username, uid) {
  return withTransaction(() => {
    const item = db
      .prepare("SELECT * FROM inventory WHERE uid = ? AND username = ?")
      .get(uid, username);
    if (!item) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong túi.");
    db.prepare("DELETE FROM inventory WHERE uid = ?").run(uid);
    return {
      withdrawnItem: item,
      ...getPlayerState(username),
    };
  });
}

export function getPlayerState(username) {
  const player = db.prepare("SELECT * FROM players WHERE username = ?").get(username);
  if (!player) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy người chơi.");
  return { user: formatPlayerRow(player), inventory: getPlayerInventory(username) };
}

export function openCaseTx(username, caseId) {
  return withTransaction(() => {
    const player = db
      .prepare("SELECT username, balance, last_bonus_at FROM players WHERE username = ?")
      .get(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");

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
      username,
    );
    db.prepare(
      `INSERT INTO inventory (uid, username, item_id, name, rarity, color, value, case_id, obtained_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(uid, username, won.item_id, won.name, won.rarity, won.color, won.value, caseId, now);

    const dropRes = db
      .prepare(
        `INSERT INTO drops (player, is_bot, item_id, name, rarity, color, value, image, case_id, created_at, value_fmt)
         VALUES (?, 0, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg', ?, ?, ?)`,
      )
      .run(
        username,
        won.item_id,
        won.name,
        won.rarity,
        won.color,
        won.value,
        caseId,
        Math.floor(now / 1000),
        formatCoin(won.value),
      );

    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(username);
    return {
      user: formatPlayerRow(updatedPlayer),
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
    const item = db
      .prepare("SELECT * FROM inventory WHERE uid = ? AND username = ?")
      .get(uid, username);
    if (!item) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy vật phẩm trong túi.");

    db.prepare("DELETE FROM inventory WHERE uid = ?").run(uid);
    db.prepare("UPDATE players SET balance = balance + ? WHERE username = ?").run(
      item.value,
      username,
    );
    return getPlayerState(username);
  });
}

export function sellAllInventoryTx(username) {
  return withTransaction(() => {
    const items = db
      .prepare("SELECT uid, value FROM inventory WHERE username = ?")
      .all(username);
    if (!items.length) return { totalSold: 0, ...getPlayerState(username) };
    const totalSold = items.reduce((s, i) => s + Number(i.value || 0), 0);
    db.prepare("DELETE FROM inventory WHERE username = ?").run(username);
    db.prepare("UPDATE players SET balance = balance + ? WHERE username = ?").run(
      totalSold,
      username,
    );
    return { totalSold, ...getPlayerState(username) };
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
    const player = db
      .prepare("SELECT username, balance, last_bonus_at FROM players WHERE username = ?")
      .get(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    if (player.balance < amount) {
      throw new ApiError(400, "INSUFFICIENT_BALANCE", "Số dư Coin không đủ.");
    }

    const r = Math.random();
    const resultSide = r < 0.46 ? "village" : r < 0.92 ? "steve" : "pillager";
    const mult = resultSide === "pillager" ? 14 : 2;
    const payout = resultSide === side ? amount * mult : 0;
    const nextBalance = player.balance - amount + payout;
    const commitHash = crypto.randomBytes(8).toString("hex");

    db.prepare("UPDATE players SET balance = ? WHERE username = ?").run(nextBalance, username);
    db.prepare(
      `INSERT INTO roulette_rounds (username, bet_side, bet_amount, result_side, payout, commit_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(username, side, amount, resultSide, payout, commitHash, Date.now());

    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(username);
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
    const player = db
      .prepare("SELECT username, balance, last_bonus_at FROM players WHERE username = ?")
      .get(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");
    const chest = db.prepare("SELECT * FROM cases WHERE id = ?").get(caseId);
    if (!chest) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy rương.");
    if (player.balance < chest.price) {
      throw new ApiError(400, "INSUFFICIENT_BALANCE", "Số dư Coin không đủ.");
    }

    const pool = db.prepare("SELECT * FROM case_items WHERE case_id = ?").all(caseId);
    const playerItem = pool[Math.floor(Math.random() * pool.length)];
    const botItem = pool[Math.floor(Math.random() * pool.length)];
    const won = playerItem.value >= botItem.value;
    const now = Date.now();
    const nextBalance = player.balance - chest.price;

    db.prepare("UPDATE players SET balance = ? WHERE username = ?").run(nextBalance, username);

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
        insertInv.run(uid, username, item.item_id, item.name, item.rarity, item.color, item.value, caseId, now);
      }
      insertDrop.run(
        username,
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

    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(username);
    return {
      user: formatPlayerRow(updatedPlayer),
      inventory: getPlayerInventory(username),
      playerItem,
      botItem,
      won,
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
    const placeholders = cleanUids.map(() => "?").join(",");
    const selected = db
      .prepare(`SELECT * FROM inventory WHERE username = ? AND uid IN (${placeholders})`)
      .all(username, ...cleanUids);
    if (selected.length !== 2) {
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đủ 2 vật phẩm trong túi.");
    }

    const target = db
      .prepare("SELECT * FROM case_items WHERE item_id = ? LIMIT 1")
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
    const roll = Math.random() * 100;
    const success = roll <= chance;
    const now = Date.now();

    db.prepare(`DELETE FROM inventory WHERE username = ? AND uid IN (${placeholders})`).run(
      username,
      ...cleanUids,
    );

    if (success) {
      const uid = `${target.item_id}_${now}_${crypto.randomBytes(3).toString("hex")}`;
      db.prepare(
        `INSERT INTO inventory (uid, username, item_id, name, rarity, color, value, case_id, obtained_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(uid, username, target.item_id, target.name, target.rarity, target.color, target.value, target.case_id, now);
      db.prepare(
        `INSERT INTO drops (player, is_bot, item_id, name, rarity, color, value, image, case_id, created_at, value_fmt)
         VALUES (?, 0, ?, ?, ?, ?, ?, '/static/items/_placeholder.svg', ?, ?, ?)`,
      ).run(
        username,
        target.item_id,
        target.name,
        target.rarity,
        target.color,
        target.value,
        target.case_id,
        Math.floor(now / 1000),
        formatCoin(target.value),
      );
    }

    return {
      success,
      roll,
      chance,
      target,
      inventory: getPlayerInventory(username),
      ...getDrops(),
    };
  });
}

export function claimBonusTx(username) {
  return withTransaction(() => {
    const player = db
      .prepare("SELECT username, balance, last_bonus_at FROM players WHERE username = ?")
      .get(username);
    if (!player) throw new ApiError(401, "UNAUTHORIZED", "Bạn cần đăng nhập.");

    const now = Date.now();
    if (now - player.last_bonus_at < 24 * 60 * 60 * 1000) {
      throw new ApiError(409, "COOLDOWN_ACTIVE", "Bạn đã nhận Bonus hôm nay rồi.");
    }

    const amounts = [2500, 5000, 10000, 15000, 25000, 50000];
    const reward = amounts[Math.floor(Math.random() * amounts.length)];
    const nextBalance = player.balance + reward;

    db.prepare("UPDATE players SET balance = ?, last_bonus_at = ? WHERE username = ?").run(
      nextBalance,
      now,
      username,
    );

    const updatedPlayer = db.prepare("SELECT * FROM players WHERE username = ?").get(username);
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

seedIfEmpty();
seedMemoriesIfEmpty();


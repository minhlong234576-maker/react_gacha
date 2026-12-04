import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MASTER_KEY_FILE = path.resolve(__dirname, "../data/.chat_master_key");
const ENC_SALT = "jellyvale-chat-aes256gcm-v1";
export const CHAT_ENC_ALG = "aes-256-gcm";

let cachedKey = null;

function resolveEncryptionKey() {
  if (cachedKey) return cachedKey;

  const envSecret =
    process.env.JV_CHAT_ENC_KEY ||
    process.env.JV_SESSION_SECRET ||
    process.env.PIKAMC_API_KEY ||
    "";

  if (envSecret) {
    cachedKey = crypto.scryptSync(envSecret, ENC_SALT, 32);
    return cachedKey;
  }

  fs.mkdirSync(path.dirname(MASTER_KEY_FILE), { recursive: true });
  if (fs.existsSync(MASTER_KEY_FILE)) {
    const raw = fs.readFileSync(MASTER_KEY_FILE, "utf8").trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      cachedKey = Buffer.from(raw, "hex");
      return cachedKey;
    }
  }

  const generated = crypto.randomBytes(32);
  fs.writeFileSync(MASTER_KEY_FILE, generated.toString("hex"), { mode: 0o600 });
  cachedKey = generated;
  return cachedKey;
}

export function encryptChatPayload(payloadObj, roomId) {
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(CHAT_ENC_ALG, key, iv);
  cipher.setAAD(Buffer.from(String(roomId), "utf8"));

  const plaintext = JSON.stringify(payloadObj);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    cipherText: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    alg: CHAT_ENC_ALG,
  };
}

export function decryptChatPayload({ cipherText, iv, authTag, roomId }) {
  try {
    const key = resolveEncryptionKey();
    const decipher = crypto.createDecipheriv(CHAT_ENC_ALG, key, Buffer.from(iv, "base64"));
    decipher.setAAD(Buffer.from(String(roomId), "utf8"));
    decipher.setAuthTag(Buffer.from(authTag, "base64"));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherText, "base64")),
      decipher.final(),
    ]);
    const parsed = JSON.parse(decrypted.toString("utf8"));
    return {
      text: String(parsed?.text || ""),
      mediaType: parsed?.mediaType || "",
      mediaUrl: String(parsed?.mediaUrl || ""),
      fileName: String(parsed?.fileName || ""),
      mimeType: String(parsed?.mimeType || ""),
      mediaSize: Number(parsed?.mediaSize || 0),
      decrypted: true,
    };
  } catch {
    return {
      text: "[Tin nhắn mã hóa không thể giải mã]",
      mediaType: "",
      mediaUrl: "",
      fileName: "",
      mimeType: "",
      mediaSize: 0,
      decrypted: false,
    };
  }
}


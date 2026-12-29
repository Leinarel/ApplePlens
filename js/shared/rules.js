export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export const CATEGORIES = ["Seni", "Arsitektur", "Fashion", "Makanan", "Perjalanan", "Interior", "Fotografi", "Kecantikan"];

export const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

export const VIDEO_TYPES = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };

export const BANNER_TYPES = { ...IMAGE_TYPES, ...VIDEO_TYPES };

export const MEDIA_KINDS = ["avatar", "banner"];

export const DEMO_MAX_BYTES = 25 * 1024 * 1024;

const SINGLE_LINE_CONTROL = /[\u0000-\u001F\u007F]/g;
const MULTI_LINE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const USERNAME = /^[a-z0-9_]{3,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE64 = /^[A-Za-z0-9+\/]*={0,2}$/;

export function text(value, { field, min = 0, max, multiline = false }) {
  const cleaned = String(value ?? "").replace(multiline ? MULTI_LINE_CONTROL : SINGLE_LINE_CONTROL, "").trim();
  if (cleaned.length < min) throw new AppError(400, "VALIDATION", `${field} minimal ${min} karakter.`);
  if (cleaned.length > max) throw new AppError(400, "VALIDATION", `${field} maksimal ${max} karakter.`);
  return cleaned;
}

export function oneOf(value, list, field) {
  if (!list.includes(value)) throw new AppError(400, "VALIDATION", `${field} tidak valid.`);
  return value;
}

export function username(value) {
  const cleaned = String(value ?? "").trim().toLowerCase();
  if (!USERNAME.test(cleaned)) {
    throw new AppError(400, "VALIDATION", "Nama pengguna 3 sampai 20 karakter: huruf kecil, angka, atau garis bawah.");
  }
  return cleaned;
}

export function password(value) {
  const cleaned = String(value ?? "");
  if (cleaned.length < 8 || cleaned.length > 72) {
    throw new AppError(400, "VALIDATION", "Kata sandi harus 8 sampai 72 karakter.");
  }
  return cleaned;
}

export function uuid(value, status = 404) {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new AppError(status, "NOT_FOUND", "Data tidak ditemukan.");
  }
  return value.toLowerCase();
}

export function httpUrl(value) {
  const cleaned = String(value ?? "").trim();
  if (!cleaned) return "";
  if (cleaned.length > 500) throw new AppError(400, "VALIDATION", "Tautan maksimal 500 karakter.");
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new AppError(400, "VALIDATION", "Tautan tidak valid.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new AppError(400, "VALIDATION", "Tautan harus diawali https:// atau http://.");
  }
  return parsed.href;
}

export function flag(value, field) {
  if (typeof value !== "boolean") throw new AppError(400, "VALIDATION", `${field} harus benar atau salah.`);
  return value;
}

export function searchWords(value) {
  return String(value ?? "")
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

export function isBase64(value) {
  return BASE64.test(value) && value.length % 4 === 0;
}

export function sniffImage(bytes) {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return "image/gif";
  const riff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  const webp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  if (riff && webp) return "image/webp";
  return null;
}

export function mediaTypesFor(kind) {
  return kind === "avatar" ? IMAGE_TYPES : BANNER_TYPES;
}

export function sniffMedia(bytes) {
  const image = sniffImage(bytes);
  if (image) return image;
  if (bytes.length < 12) return null;
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return "video/mp4";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "video/webm";
  return null;
}

export function mediaMatches(sniffed, declared) {
  if (!sniffed) return false;
  if (sniffed === declared) return true;
  return sniffed === "video/mp4" && declared === "video/quicktime";
}

export function limitLabel(megabytes) {
  if (!(megabytes > 0)) return "tanpa batas";
  return megabytes % 1024 === 0 ? `${megabytes / 1024} GB` : `${megabytes} MB`;
}

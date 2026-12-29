import {
  AppError,
  CATEGORIES,
  IMAGE_TYPES,
  MEDIA_KINDS,
  flag,
  httpUrl,
  isBase64,
  mediaMatches,
  mediaTypesFor,
  oneOf,
  password,
  searchWords,
  sniffImage,
  sniffMedia,
  text,
  username,
  uuid,
} from "./rules.js";
import { fromBase64, hashPassword, randomToken, randomUuid, sha256Hex, verifyPassword } from "./crypto.js";

const SESSION_DAYS = 30;
const FEED_LIMIT = 60;
const SCAN_LIMIT = 200;
const SEARCH_HISTORY = 12;
const COLLAGE_LIMIT = 9;

export const notFound = (message = "Data tidak ditemukan.") => new AppError(404, "NOT_FOUND", message);
const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.");

export function createContext({ db, storage, media = storage, clock = () => new Date().toISOString(), limits = {} }) {
  return {
    db,
    storage,
    media,
    now: clock,
    id: randomUuid,
    limits: { maxBytes: limits.maxBytes ?? Infinity, label: limits.label || "" },
  };
}

export const publicUser = (user) => ({
  id: user.id,
  username: user.username,
  name: user.name,
  bio: user.bio,
  is_private: user.is_private,
  created_at: user.created_at,
  avatar_url: user.avatar_url || null,
  avatar_kind: user.avatar_kind || null,
  banner_url: user.banner_url || null,
  banner_kind: user.banner_kind || null,
});

export const settingsOf = (user) => ({
  is_private: user.is_private,
  notify_suka: user.notify_suka,
  notify_simpan: user.notify_simpan,
});

let dummyRef = null;

async function dummyCredentials() {
  if (!dummyRef) {
    const creds = await hashPassword("pint-dummy-password");
    dummyRef = { password_salt: creds.salt, password_hash: creds.hash };
  }
  return dummyRef;
}

async function userById(ctx, id) {
  const [row] = await ctx.db.select("users", { where: { id }, limit: 1 });
  return row || null;
}

async function userByName(ctx, name) {
  const [row] = await ctx.db.select("users", { where: { username: name }, limit: 1 });
  return row || null;
}

async function requireUser(ctx, id) {
  const user = await userById(ctx, id);
  if (!user) throw unauthorized();
  return user;
}

async function removeImages(ctx, pins) {
  const paths = pins.map((pin) => pin.image_path).filter(Boolean);
  if (paths.length) await ctx.storage.remove(paths).catch(() => 0);
}

export async function createSession(ctx, userId) {
  const token = randomToken();
  await ctx.db.insert("sessions", {
    token_hash: await sha256Hex(token),
    user_id: userId,
    created_at: ctx.now(),
    expires_at: new Date(Date.now() + SESSION_DAYS * 86400000).toISOString(),
  });
  return token;
}

export async function resolveSession(ctx, token) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const tokenHash = await sha256Hex(token);
  const [session] = await ctx.db.select("sessions", { where: { token_hash: tokenHash }, limit: 1 });
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await ctx.db.remove("sessions", { token_hash: tokenHash });
    return null;
  }
  return session.user_id;
}

export async function endSession(ctx, token) {
  if (typeof token !== "string" || !token) return;
  await ctx.db.remove("sessions", { token_hash: await sha256Hex(token) });
}

export async function register(ctx, input) {
  const name = text(input.name, { field: "Nama lengkap", min: 2, max: 40 });
  const handle = username(input.username);
  const secret = password(input.password);
  if (await userByName(ctx, handle)) {
    throw new AppError(409, "USERNAME_TAKEN", "Nama pengguna sudah dipakai.");
  }
  const creds = await hashPassword(secret);
  const user = await ctx.db.insert("users", {
    id: ctx.id(),
    username: handle,
    name,
    bio: "",
    password_salt: creds.salt,
    password_hash: creds.hash,
    is_private: false,
    notify_suka: true,
    notify_simpan: true,
    created_at: ctx.now(),
  });
  return { user: publicUser(user), settings: settingsOf(user), token: await createSession(ctx, user.id) };
}

export async function login(ctx, input) {
  const handle = String(input.username ?? "").trim().toLowerCase();
  const secret = String(input.password ?? "");
  const user = /^[a-z0-9_]{3,20}$/.test(handle) ? await userByName(ctx, handle) : null;
  const reference = user || (await dummyCredentials());
  const valid = await verifyPassword(secret, reference.password_salt, reference.password_hash);
  if (!user || !valid) throw new AppError(401, "BAD_LOGIN", "Nama pengguna atau kata sandi salah.");
  return { user: publicUser(user), settings: settingsOf(user), token: await createSession(ctx, user.id) };
}

export async function changePassword(ctx, userId, input) {
  const user = await requireUser(ctx, userId);
  const current = String(input.current ?? "");
  if (!(await verifyPassword(current, user.password_salt, user.password_hash))) {
    throw new AppError(400, "BAD_PASSWORD", "Kata sandi sekarang tidak sesuai.");
  }
  const creds = await hashPassword(password(input.next));
  await ctx.db.update("users", { id: userId }, { password_salt: creds.salt, password_hash: creds.hash });
  await ctx.db.remove("sessions", { user_id: userId });
  return { token: await createSession(ctx, userId) };
}

export async function getMe(ctx, userId) {
  const user = await requireUser(ctx, userId);
  return { user: publicUser(user), settings: settingsOf(user) };
}

export async function updateProfile(ctx, userId, input) {
  const name = text(input.name, { field: "Nama lengkap", min: 2, max: 40 });
  const bio = text(input.bio ?? "", { field: "Bio", max: 160, multiline: true });
  const [user] = await ctx.db.update("users", { id: userId }, { name, bio });
  if (!user) throw unauthorized();
  return { user: publicUser(user) };
}

export async function updateSettings(ctx, userId, input) {
  const patch = {};
  if (input.is_private !== undefined) patch.is_private = flag(input.is_private, "Visibilitas profil");
  if (input.notify_suka !== undefined) patch.notify_suka = flag(input.notify_suka, "Notifikasi suka");
  if (input.notify_simpan !== undefined) patch.notify_simpan = flag(input.notify_simpan, "Notifikasi simpan");
  if (!Object.keys(patch).length) throw new AppError(400, "VALIDATION", "Tidak ada pengaturan yang diubah.");
  const [user] = await ctx.db.update("users", { id: userId }, patch);
  if (!user) throw unauthorized();
  return { user: publicUser(user), settings: settingsOf(user) };
}

export async function deleteAccount(ctx, userId, input) {
  const user = await requireUser(ctx, userId);
  if (!(await verifyPassword(String(input.password ?? ""), user.password_salt, user.password_hash))) {
    throw new AppError(400, "BAD_PASSWORD", "Kata sandi tidak sesuai.");
  }
  const pins = await ctx.db.select("pins", { where: { user_id: userId } });
  const boards = await ctx.db.select("boards", { where: { user_id: userId } });
  for (const board of boards) {
    await ctx.db.remove("board_pins", { board_id: board.id });
  }
  for (const pin of pins) {
    await ctx.db.remove("board_pins", { pin_id: pin.id });
    await ctx.db.remove("likes", { pin_id: pin.id });
  }
  await removeImages(ctx, pins);
  await removeMediaFiles(ctx, [user.avatar_path, user.banner_path]);
  await ctx.db.remove("likes", { user_id: userId });
  await ctx.db.remove("notifications", { user_id: userId });
  await ctx.db.remove("searches", { user_id: userId });
  await ctx.db.remove("boards", { user_id: userId });
  await ctx.db.remove("pins", { user_id: userId });
  await ctx.db.remove("sessions", { user_id: userId });
  await ctx.db.remove("users", { id: userId });
  return { ok: true };
}

export async function exportData(ctx, userId) {
  const user = await requireUser(ctx, userId);
  const pins = await ctx.db.select("pins", { where: { user_id: userId }, order: { col: "created_at", desc: true } });
  const boards = await ctx.db.select("boards", { where: { user_id: userId }, order: { col: "created_at", desc: true } });
  const links = boards.length
    ? await ctx.db.select("board_pins", { inWhere: { board_id: boards.map((board) => board.id) } })
    : [];
  const likes = await ctx.db.select("likes", { where: { user_id: userId } });
  const notifications = await ctx.db.select("notifications", { where: { user_id: userId } });
  const searches = await ctx.db.select("searches", { where: { user_id: userId } });
  return {
    aplikasi: "Pint",
    versi: 2,
    diekspor: ctx.now(),
    profil: publicUser(user),
    pengaturan: settingsOf(user),
    pin: pins.map(({ image_path: _internal, ...rest }) => rest),
    papan: boards,
    papan_pin: links,
    suka: likes,
    notifikasi: notifications,
    pencarian: searches,
  };
}

async function authorsOf(ctx, pins) {
  const ids = [...new Set(pins.map((pin) => pin.user_id))];
  if (!ids.length) return new Map();
  const users = await ctx.db.select("users", { inWhere: { id: ids } });
  return new Map(users.map((user) => [user.id, user]));
}

function canSee(pin, authors, viewerId) {
  const author = authors.get(pin.user_id);
  if (!author) return false;
  return !author.is_private || pin.user_id === viewerId;
}

function pinCard(pin, author) {
  return {
    id: pin.id,
    title: pin.title,
    category: pin.category,
    image_url: pin.image_url,
    aspect_ratio: pin.aspect_ratio,
    created_at: pin.created_at,
    author: author
      ? {
          username: author.username,
          name: author.name,
          avatar_url: author.avatar_url || null,
          avatar_kind: author.avatar_kind || null,
        }
      : null,
  };
}

async function toCards(ctx, viewerId, pins) {
  const authors = await authorsOf(ctx, pins);
  return pins
    .filter((pin) => canSee(pin, authors, viewerId))
    .map((pin) => pinCard(pin, authors.get(pin.user_id)));
}

async function pinById(ctx, id) {
  const [row] = await ctx.db.select("pins", { where: { id }, limit: 1 });
  return row || null;
}

async function visiblePinWithAuthor(ctx, viewerId, pinId) {
  const pin = await pinById(ctx, pinId);
  if (!pin) throw notFound("Pin tidak ditemukan.");
  const authors = await authorsOf(ctx, [pin]);
  const author = authors.get(pin.user_id);
  if (!canSee(pin, authors, viewerId)) throw notFound("Pin tidak ditemukan.");
  return { pin, author };
}

async function visiblePin(ctx, viewerId, pinId) {
  return (await visiblePinWithAuthor(ctx, viewerId, pinId)).pin;
}

function parseCategory(value) {
  if (value === null || value === undefined || value === "") return null;
  return oneOf(value, CATEGORIES, "Kategori");
}

function decodeImage(encoded) {
  const value = String(encoded ?? "");
  if (!value) throw new AppError(400, "VALIDATION", "Pilih foto terlebih dahulu.");
  if (!isBase64(value)) throw new AppError(400, "VALIDATION", "Format foto tidak valid.");
  let bytes;
  try {
    bytes = fromBase64(value);
  } catch {
    throw new AppError(400, "VALIDATION", "Format foto tidak valid.");
  }
  return bytes;
}

async function ownedBoard(ctx, userId, boardId) {
  const [board] = await ctx.db.select("boards", { where: { id: boardId, user_id: userId }, limit: 1 });
  if (!board) throw notFound("Papan tidak ditemukan.");
  return board;
}

async function notify(ctx, recipientId, kind, message, pinId = null) {
  const recipient = await userById(ctx, recipientId);
  if (!recipient) return;
  const allowed = kind === "suka" ? recipient.notify_suka : kind === "simpan" ? recipient.notify_simpan : true;
  if (!allowed) return;
  await ctx.db.insert("notifications", {
    id: ctx.id(),
    user_id: recipientId,
    kind,
    text: message,
    pin_id: pinId,
    is_read: false,
    created_at: ctx.now(),
  });
}

function hashText(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

async function interestProfile(ctx, viewerId) {
  const weights = new Map();
  const add = (category, points) => weights.set(category, (weights.get(category) || 0) + points);
  const likes = await ctx.db.select("likes", { where: { user_id: viewerId }, order: { col: "created_at", desc: true }, limit: 100 });
  const liked = likes.length ? await ctx.db.select("pins", { inWhere: { id: likes.map((like) => like.pin_id) } }) : [];
  for (const pin of liked) add(pin.category, 3);
  const boards = await ctx.db.select("boards", { where: { user_id: viewerId } });
  const links = boards.length ? await ctx.db.select("board_pins", { inWhere: { board_id: boards.map((board) => board.id) }, limit: 300 }) : [];
  const savedIds = [...new Set(links.map((entry) => entry.pin_id))];
  const saved = savedIds.length ? await ctx.db.select("pins", { inWhere: { id: savedIds } }) : [];
  for (const pin of saved) add(pin.category, 4);
  const own = await ctx.db.select("pins", { where: { user_id: viewerId }, limit: 200 });
  for (const pin of own) add(pin.category, 2);
  const searches = await ctx.db.select("searches", { where: { user_id: viewerId }, order: { col: "created_at", desc: true }, limit: SEARCH_HISTORY });
  const terms = searches.map((row) => String(row.term || "").toLowerCase()).filter(Boolean);
  return { weights, terms };
}

function rankPins(pins, profile, viewerId) {
  const now = Date.now();
  return pins
    .map((pin) => {
      const ageDays = Math.max(0, now - new Date(pin.created_at).getTime()) / 86400000;
      const text = `${pin.title} ${pin.description || ""}`.toLowerCase();
      const termHits = profile.terms.filter((term) => text.includes(term)).length;
      const score =
        (profile.weights.get(pin.category) || 0) * 2 +
        termHits * 2 +
        1 / (1 + ageDays / 7) +
        (hashText(`${pin.id}${viewerId}`) % 100) / 400;
      return { pin, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.pin);
}

export async function listFeed(ctx, viewerId, input = {}) {
  const category = parseCategory(input.category);
  const rows = await ctx.db.select("pins", {
    where: category ? { category } : undefined,
    order: { col: "created_at", desc: true },
    limit: SCAN_LIMIT,
  });
  const profile = await interestProfile(ctx, viewerId);
  return { items: (await toCards(ctx, viewerId, rankPins(rows, profile, viewerId))).slice(0, FEED_LIMIT) };
}

export async function searchPins(ctx, viewerId, input = {}) {
  const term = searchWords(input.q);
  const category = parseCategory(input.category);
  if (term.length < 2 && !category) return { items: [] };
  const rows = await ctx.db.select("pins", {
    where: category ? { category } : undefined,
    search: term.length >= 2 ? { cols: ["title", "description"], term } : undefined,
    order: { col: "created_at", desc: true },
    limit: SCAN_LIMIT,
  });
  return { items: (await toCards(ctx, viewerId, rows)).slice(0, FEED_LIMIT) };
}

export async function listMyPins(ctx, userId) {
  const rows = await ctx.db.select("pins", {
    where: { user_id: userId },
    order: { col: "created_at", desc: true },
    limit: 500,
  });
  return { items: rows.map((pin) => pinCard(pin, null)) };
}

export async function getPin(ctx, viewerId, pinId) {
  const { pin, author } = await visiblePinWithAuthor(ctx, viewerId, pinId);
  const [likes, boards] = await Promise.all([
    ctx.db.select("likes", { where: { pin_id: pin.id } }),
    ctx.db.select("boards", { where: { user_id: viewerId } }),
  ]);
  const links = boards.length
    ? await ctx.db.select("board_pins", { where: { pin_id: pin.id }, inWhere: { board_id: boards.map((board) => board.id) } })
    : [];
  return {
    pin: {
      ...pinCard(pin, author),
      description: pin.description,
      link: pin.link,
      is_mine: pin.user_id === viewerId,
    },
    likes: likes.length,
    liked: likes.some((like) => like.user_id === viewerId),
    board_ids: links.map((entry) => entry.board_id),
  };
}

export async function publicProfile(ctx, viewerId, username) {
  const handle = String(username ?? "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(handle)) throw notFound("Pengguna tidak ditemukan.");
  const user = await userByName(ctx, handle);
  if (!user) throw notFound("Pengguna tidak ditemukan.");
  const isMe = user.id === viewerId;
  const hidden = Boolean(user.is_private && !isMe);
  const pins = hidden ? [] : await ctx.db.select("pins", { where: { user_id: user.id }, order: { col: "created_at", desc: true }, limit: 200 });
  return {
    user: hidden ? stripMedia(publicUser(user)) : publicUser(user),
    is_me: isMe,
    private: hidden,
    pin_count: hidden ? null : pins.length,
    items: pins.map((pin) => pinCard(pin, user)),
  };
}

export async function createPin(ctx, userId, input) {
  const title = text(input.title, { field: "Judul", min: 2, max: 80 });
  const description = text(input.description ?? "", { field: "Deskripsi", max: 500, multiline: true });
  const category = oneOf(input.category, CATEGORIES, "Kategori");
  const link = httpUrl(input.link);
  const aspect = Number(input.aspect_ratio);
  if (!Number.isFinite(aspect) || aspect < 0.2 || aspect > 5) {
    throw new AppError(400, "VALIDATION", "Rasio gambar tidak valid.");
  }
  const bytes = decodeImage(input.image_base64);
  const mime = sniffImage(bytes);
  if (!mime) throw new AppError(400, "VALIDATION", "Gambar harus JPG, PNG, WEBP, atau GIF.");
  const boardId = input.board_id ? uuid(input.board_id, 400) : null;
  if (boardId) await ownedBoard(ctx, userId, boardId);
  const pinId = ctx.id();
  const path = `${userId}/${pinId}.${IMAGE_TYPES[mime]}`;
  const imageUrl = await ctx.storage.put(path, bytes, mime);
  const pin = await ctx.db.insert("pins", {
    id: pinId,
    user_id: userId,
    title,
    description,
    category,
    link,
    image_url: imageUrl,
    image_path: path,
    aspect_ratio: aspect,
    created_at: ctx.now(),
  });
  if (boardId) {
    await ctx.db.insert("board_pins", { board_id: boardId, pin_id: pinId, created_at: ctx.now() });
  }
  return { pin: pinCard(pin, null) };
}

export async function createPinStream(ctx, userId, input, upload) {
  validatePin(input);
  if (!IMAGE_TYPES[upload.mime]) throw new AppError(400, "VALIDATION", "Gambar harus JPG, PNG, WEBP, atau GIF.");
  const pinId = ctx.id();
  const path = `${userId}/${pinId}.${IMAGE_TYPES[upload.mime]}`;
  const url = await ctx.storage.putStream(path, upload.stream, upload.mime);
  try {
    return await registerPinUpload(ctx, userId, input, { id: pinId, mime: upload.mime, path, url });
  } catch (err) {
    await ctx.storage.remove([path]).catch(() => 0);
    throw err;
  }
}

export async function deletePin(ctx, userId, pinId) {
  const pin = await pinById(ctx, pinId);
  if (!pin || pin.user_id !== userId) throw notFound("Pin tidak ditemukan.");
  await ctx.db.remove("board_pins", { pin_id: pin.id });
  await ctx.db.remove("likes", { pin_id: pin.id });
  await ctx.db.remove("notifications", { pin_id: pin.id });
  await ctx.db.remove("pins", { id: pin.id });
  await removeImages(ctx, [pin]);
  return { ok: true };
}

export async function toggleLike(ctx, userId, pinId) {
  const pin = await visiblePin(ctx, userId, pinId);
  const [existing] = await ctx.db.select("likes", { where: { user_id: userId, pin_id: pin.id }, limit: 1 });
  if (existing) {
    await ctx.db.remove("likes", { user_id: userId, pin_id: pin.id });
  } else {
    await ctx.db.insert("likes", { user_id: userId, pin_id: pin.id, created_at: ctx.now() });
    if (pin.user_id !== userId) {
      await notify(ctx, pin.user_id, "suka", `Seseorang menyukai pin "${pin.title}".`, pin.id);
    }
  }
  const likes = await ctx.db.select("likes", { where: { pin_id: pin.id } });
  return { liked: !existing, likes: likes.length };
}

function boardCard(board, pinCount, coverUrl) {
  return {
    id: board.id,
    name: board.name,
    description: board.description,
    created_at: board.created_at,
    kind: board.kind || "papan",
    pin_count: pinCount,
    cover_url: coverUrl || null,
  };
}

export async function listBoards(ctx, userId, input = {}) {
  const kind = input.kind === "kolase" ? "kolase" : "papan";
  const boards = (await ctx.db.select("boards", { where: { user_id: userId }, order: { col: "created_at", desc: true } })).filter((board) => (board.kind || "papan") === kind);
  if (!boards.length) return { items: [] };
  const links = await ctx.db.select("board_pins", {
    inWhere: { board_id: boards.map((board) => board.id) },
    order: { col: "created_at", desc: true },
  });
  const pinIds = [...new Set(links.map((entry) => entry.pin_id))];
  const pins = pinIds.length ? await ctx.db.select("pins", { inWhere: { id: pinIds } }) : [];
  const byId = new Map(pins.map((pin) => [pin.id, pin]));
  const items = boards.map((board) => {
    const mine = links.filter((entry) => entry.board_id === board.id);
    const cover = mine.map((entry) => byId.get(entry.pin_id)).find(Boolean);
    return boardCard(board, mine.length, cover ? cover.image_url : null);
  });
  return { items };
}

export async function createBoard(ctx, userId, input) {
  const name = text(input.name, { field: "Nama papan", min: 2, max: 60 });
  const description = text(input.description ?? "", { field: "Deskripsi", max: 160, multiline: true });
  const kind = input.kind === "kolase" ? "kolase" : "papan";
  const board = await ctx.db.insert("boards", {
    id: ctx.id(),
    user_id: userId,
    name,
    description,
    kind,
    created_at: ctx.now(),
  });
  return { board: boardCard(board, 0, null) };
}

export async function updateBoard(ctx, userId, boardId, input) {
  await ownedBoard(ctx, userId, boardId);
  const patch = {};
  if (input.name !== undefined) patch.name = text(input.name, { field: "Nama papan", min: 2, max: 60 });
  if (input.description !== undefined) {
    patch.description = text(input.description, { field: "Deskripsi", max: 160, multiline: true });
  }
  if (!Object.keys(patch).length) throw new AppError(400, "VALIDATION", "Tidak ada perubahan.");
  const [board] = await ctx.db.update("boards", { id: boardId, user_id: userId }, patch);
  if (!board) throw notFound("Papan tidak ditemukan.");
  const count = (await ctx.db.select("board_pins", { where: { board_id: boardId } })).length;
  return { board: boardCard(board, count, null) };
}

export async function deleteBoard(ctx, userId, boardId) {
  await ownedBoard(ctx, userId, boardId);
  await ctx.db.remove("board_pins", { board_id: boardId });
  await ctx.db.remove("boards", { id: boardId, user_id: userId });
  return { ok: true };
}

export async function getBoard(ctx, userId, boardId) {
  const board = await ownedBoard(ctx, userId, boardId);
  const links = await ctx.db.select("board_pins", {
    where: { board_id: boardId },
    order: { col: "created_at", desc: true },
  });
  const pinIds = links.map((entry) => entry.pin_id);
  const pins = pinIds.length ? await ctx.db.select("pins", { inWhere: { id: pinIds } }) : [];
  const byId = new Map(pins.map((pin) => [pin.id, pin]));
  const items = await toCards(ctx, userId, pinIds.map((id) => byId.get(id)).filter(Boolean));
  return { board: boardCard(board, items.length, items[0] ? items[0].image_url : null), items };
}

export async function savePin(ctx, userId, pinId, input) {
  const boardId = uuid(input.board_id, 400);
  const board = await ownedBoard(ctx, userId, boardId);
  const pin = await visiblePin(ctx, userId, pinId);
  if (board.kind === "kolase") {
    const members = await ctx.db.select("board_pins", { where: { board_id: boardId } });
    const alreadyIn = members.some((entry) => entry.pin_id === pin.id);
    if (!alreadyIn && members.length >= COLLAGE_LIMIT) {
      throw new AppError(400, "LIMIT", `Kolase maksimal ${COLLAGE_LIMIT} pin.`);
    }
  }
  const [existing] = await ctx.db.select("board_pins", {
    where: { board_id: boardId, pin_id: pin.id },
    limit: 1,
  });
  if (!existing) {
    const userBoards = await ctx.db.select("boards", { where: { user_id: userId } });
    const alreadySaved = userBoards.length
      ? await ctx.db.select("board_pins", {
          where: { pin_id: pin.id },
          inWhere: { board_id: userBoards.map((board) => board.id) },
          limit: 1,
        })
      : [];
    await ctx.db.insert("board_pins", { board_id: boardId, pin_id: pin.id, created_at: ctx.now() });
    if (!alreadySaved.length && pin.user_id !== userId) {
      await notify(ctx, pin.user_id, "simpan", `Pin "${pin.title}" Anda disimpan ke papan.`, pin.id);
    }
  }
  return { saved: true, board_id: boardId };
}

export async function unsavePin(ctx, userId, boardId, pinId) {
  await ownedBoard(ctx, userId, boardId);
  await ctx.db.remove("board_pins", { board_id: boardId, pin_id: pinId });
  return { saved: false };
}

export async function listSaved(ctx, userId) {
  const boards = await ctx.db.select("boards", { where: { user_id: userId } });
  if (!boards.length) return { items: [] };
  const links = await ctx.db.select("board_pins", {
    inWhere: { board_id: boards.map((board) => board.id) },
    order: { col: "created_at", desc: true },
  });
  const pinIds = [...new Set(links.map((entry) => entry.pin_id))];
  const pins = pinIds.length ? await ctx.db.select("pins", { inWhere: { id: pinIds } }) : [];
  const byId = new Map(pins.map((pin) => [pin.id, pin]));
  return { items: await toCards(ctx, userId, pinIds.map((id) => byId.get(id)).filter(Boolean)) };
}

export async function listNotifications(ctx, userId) {
  const rows = await ctx.db.select("notifications", {
    where: { user_id: userId },
    order: { col: "created_at", desc: true },
    limit: 100,
  });
  return {
    items: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      text: row.text,
      pin_id: row.pin_id,
      is_read: row.is_read,
      created_at: row.created_at,
    })),
    unread: rows.filter((row) => !row.is_read).length,
  };
}

export async function markNotificationsRead(ctx, userId) {
  await ctx.db.update("notifications", { user_id: userId, is_read: false }, { is_read: true });
  return { ok: true };
}

export async function rememberSearch(ctx, userId, input) {
  const term = searchWords(input.q);
  if (term.length < 2) return { ok: true };
  await ctx.db.remove("searches", { user_id: userId, term });
  await ctx.db.insert("searches", { id: ctx.id(), user_id: userId, term, created_at: ctx.now() });
  const all = await ctx.db.select("searches", { where: { user_id: userId }, order: { col: "created_at", desc: true } });
  for (const old of all.slice(SEARCH_HISTORY)) {
    await ctx.db.remove("searches", { id: old.id });
  }
  return { ok: true };
}

export async function listSearches(ctx, userId) {
  const rows = await ctx.db.select("searches", {
    where: { user_id: userId },
    order: { col: "created_at", desc: true },
    limit: SEARCH_HISTORY,
  });
  return { items: rows.map((row) => ({ id: row.id, term: row.term })) };
}

export function validatePin(input) {
  const title = text(input.title, { field: "Judul", min: 2, max: 80 });
  const description = text(input.description ?? "", { field: "Deskripsi", max: 500, multiline: true });
  const category = oneOf(input.category, CATEGORIES, "Kategori");
  const link = httpUrl(input.link ?? "");
  const aspect = Number(input.aspect_ratio);
  if (!Number.isFinite(aspect) || aspect < 0.2 || aspect > 5) {
    throw new AppError(400, "VALIDATION", "Rasio gambar tidak valid.");
  }
  const boardId = input.board_id ? uuid(input.board_id, 400) : null;
  return { title, description, category, link, aspect, boardId };
}

export async function registerPinUpload(ctx, userId, input, upload) {
  const fields = validatePin(input);
  if (!IMAGE_TYPES[upload.mime]) throw new AppError(400, "VALIDATION", "Gambar harus JPG, PNG, WEBP, atau GIF.");
  if (fields.boardId) await ownedBoard(ctx, userId, fields.boardId);
  const pinId = upload.id || ctx.id();
  const pin = await ctx.db.insert("pins", {
    id: pinId,
    user_id: userId,
    title: fields.title,
    description: fields.description,
    category: fields.category,
    link: fields.link,
    image_url: upload.url,
    image_path: upload.path,
    aspect_ratio: fields.aspect,
    created_at: ctx.now(),
  });
  if (fields.boardId) {
    await ctx.db.insert("board_pins", { board_id: fields.boardId, pin_id: pinId, created_at: ctx.now() });
  }
  return { pin: pinCard(pin, null) };
}

const MEDIA_MESSAGES = {
  avatar: "Foto profil harus berupa foto (JPG, PNG, WEBP, GIF) atau video (MP4, MOV, WEBM).",
  banner: "Banner harus berupa foto (JPG, PNG, WEBP, GIF) atau video (MP4, MOV, WEBM).",
};

export const mediaMessage = (kind) => MEDIA_MESSAGES[kind] || "Berkas tidak didukung.";

const stripMedia = (user) => ({ ...user, avatar_url: null, avatar_kind: null, banner_url: null, banner_kind: null });

async function removeMediaFiles(ctx, paths) {
  const list = paths.filter(Boolean);
  if (list.length) await ctx.media.remove(list).catch(() => 0);
}

function mediaMime(kind, declared) {
  const mime = String(declared ?? "").split(";")[0].trim().toLowerCase();
  if (!mediaTypesFor(kind)[mime]) throw new AppError(400, "VALIDATION", mediaMessage(kind));
  return mime;
}

function mediaPath(userId, kind, mime, id) {
  return `${userId}/${kind}-${id}.${mediaTypesFor(kind)[mime]}`;
}

export async function attachProfileMedia(ctx, userId, { kind, mime, path, url }) {
  const user = await requireUser(ctx, userId);
  const patch = kind === "avatar"
    ? { avatar_url: url, avatar_path: path, avatar_kind: mime.startsWith("video/") ? "video" : "image" }
    : { banner_url: url, banner_path: path, banner_kind: mime.startsWith("video/") ? "video" : "image" };
  let rows;
  try {
    rows = await ctx.db.update("users", { id: userId }, patch);
  } catch (err) {
    await removeMediaFiles(ctx, [path]);
    throw err;
  }
  const [updated] = rows;
  if (!updated) {
    await removeMediaFiles(ctx, [path]);
    throw unauthorized();
  }
  const previous = kind === "avatar" ? user.avatar_path : user.banner_path;
  if (previous && previous !== path) await removeMediaFiles(ctx, [previous]);
  return { user: publicUser(updated) };
}

export async function saveProfileMedia(ctx, userId, input) {
  const kind = oneOf(input.kind, MEDIA_KINDS, "Jenis media");
  const mime = mediaMime(kind, input.mime);
  const limit = ctx.limits.maxBytes;
  const encoded = String(input.data ?? "");
  const tooLarge = () => new AppError(413, "TOO_LARGE", `Ukuran berkas maksimal ${ctx.limits.label || "sesuai batas"}.`);
  if (encoded.length > Math.ceil(limit / 3) * 4 + 16) throw tooLarge();
  if (!isBase64(encoded)) throw new AppError(400, "VALIDATION", "Format berkas tidak valid.");
  let bytes;
  try {
    bytes = fromBase64(encoded);
  } catch {
    throw new AppError(400, "VALIDATION", "Format berkas tidak valid.");
  }
  if (bytes.length > limit) throw tooLarge();
  if (!mediaMatches(sniffMedia(bytes), mime)) {
    throw new AppError(400, "VALIDATION", "Isi berkas tidak cocok dengan jenisnya.");
  }
  const path = mediaPath(userId, kind, mime, ctx.id());
  const url = await ctx.media.put(path, bytes, mime);
  return attachProfileMedia(ctx, userId, { kind, mime, path, url });
}

export async function clearProfileMedia(ctx, userId, input) {
  const kind = oneOf(input.kind, MEDIA_KINDS, "Jenis media");
  const user = await requireUser(ctx, userId);
  const patch = kind === "avatar"
    ? { avatar_url: null, avatar_path: null, avatar_kind: null }
    : { banner_url: null, banner_path: null, banner_kind: null };
  const [updated] = await ctx.db.update("users", { id: userId }, patch);
  if (!updated) throw unauthorized();
  await removeMediaFiles(ctx, [kind === "avatar" ? user.avatar_path : user.banner_path]);
  return { user: publicUser(updated) };
}

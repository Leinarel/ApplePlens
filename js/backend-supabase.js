import * as core from "./shared/core.js";
import { randomUuid } from "./shared/crypto.js";
import {
  AppError,
  IMAGE_TYPES,
  MEDIA_KINDS,
  limitLabel,
  mediaMatches,
  mediaTypesFor,
  oneOf,
  password,
  sniffImage,
  sniffMedia,
  text,
  username,
} from "./shared/rules.js";

const SESSION_KEY = "pint-sesi";
const ACCOUNTS_KEY = "pint-akun-sesi";
const EMAIL_DOMAIN = "pint.local";
const HEAD_BYTES = 16;
const PAGE_SIZE = 1000;
const REMOVE_BATCH = 500;
const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

const emailFor = (handle) => `${handle}@${EMAIL_DOMAIN}`;
const encodePath = (value) => value.split("/").map(encodeURIComponent).join("/");
const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.");

function browserStore() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

async function readJson(res) {
  const raw = await res.text();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function authError(status, data) {
  const detail = String((data && (data.msg || data.error_description || data.message || data.error)) || "");
  if (status === 429) return new AppError(429, "RATE_LIMIT", "Terlalu banyak percobaan. Coba lagi sebentar.");
  if (/already/i.test(detail)) return new AppError(409, "USERNAME_TAKEN", "Nama pengguna sudah dipakai.");
  if (status >= 500) return new AppError(502, "UPSTREAM", "Layanan akun sedang bermasalah.");
  return new AppError(400, "AUTH", detail || "Permintaan akun gagal.");
}

function dbError(status, data) {
  const code = data && data.code ? String(data.code) : "";
  if (code === "23505") return new AppError(409, "CONFLICT", "Data sudah ada.");
  if (code.startsWith("23") || code === "22001") return new AppError(400, "VALIDATION", "Data tidak valid.");
  if (status === 401 || status === 403 || code === "42501") return new AppError(403, "FORBIDDEN", "Akses ditolak.");
  return new AppError(502, "UPSTREAM", "Permintaan ke database gagal.");
}

function sendFile({ url, headers, file, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new AppError(502, "UPSTREAM", "Gagal mengunggah berkas."));
    });
    xhr.addEventListener("error", () => reject(new AppError(502, "UPSTREAM", "Unggahan terputus. Coba lagi.")));
    xhr.addEventListener("abort", () => reject(new AppError(499, "ABORTED", "Unggahan dibatalkan.")));
    xhr.send(file);
  });
}

export function createSupabaseBackend(config, deps = {}) {
  const base = String(config.supabaseUrl || "").replace(/\/+$/, "");
  const anon = String(config.supabaseAnonKey || "");
  const fetchImpl = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
  const store = deps.store === undefined ? browserStore() : deps.store;
  const clock = deps.clock || (() => Date.now());
  const transfer = deps.transfer || sendFile;
  const maxMb = Number(config.maxUploadMb) || 0;
  const limitBytes = maxMb > 0 ? maxMb * 1024 * 1024 : Infinity;
  const label = limitLabel(maxMb);
  const pinBucket = config.pinBucket || "pin-media";
  const profilBucket = config.profilBucket || "profil-media";

  const readSession = () => {
    try {
      const raw = store ? store.getItem(SESSION_KEY) : null;
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const readAccounts = () => {
    try {
      const raw = store ? store.getItem(ACCOUNTS_KEY) : null;
      const accounts = raw ? JSON.parse(raw) : [];
      return Array.isArray(accounts) ? accounts : [];
    } catch {
      return [];
    }
  };

  const writeAccounts = (accounts) => {
    try {
      if (store) store.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    } catch {
      return undefined;
    }
    return undefined;
  };

  function rememberAccount(session, user) {
    const accounts = readAccounts().filter((account) => account.user_id !== user.id);
    accounts.push({
      user_id: user.id,
      username: user.username,
      name: user.name,
      ...session,
    });
    writeAccounts(accounts);
  }

  function removeAccount(userId) {
    writeAccounts(readAccounts().filter((account) => account.user_id !== userId));
  }

  const writeSession = (session) => {
    try {
      if (store) store.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      return undefined;
    }
    return undefined;
  };

  const clearSession = () => {
    try {
      if (store) store.removeItem(SESSION_KEY);
    } catch {
      return undefined;
    }
    return undefined;
  };

  async function switchAccount(userId) {
    const saved = readAccounts().find((account) => account.user_id === userId);
    if (!saved) throw unauthorized();
    const previous = readSession();
    writeSession(saved);
    try {
      if (!(await currentUserId())) {
        removeAccount(userId);
        throw unauthorized();
      }
      return core.publicUser(await userRow(userId));
    } catch (err) {
      if (previous) writeSession(previous);
      else clearSession();
      throw err;
    }
  }

  function rememberCurrentAccount(user) {
    const session = readSession();
    if (session && user) rememberAccount(session, user);
  }

  function addAccount() {
    clearSession();
  }

  function listAccounts() {
    const activeId = readSession()?.user_id;
    return readAccounts().map(({ user_id, username, name }) => ({
      id: user_id,
      username,
      name,
      active: user_id === activeId,
    }));
  }

  async function authRequest(path, { method = "POST", body, token } = {}) {
    const headers = { apikey: anon, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try {
      res = await fetchImpl(`${base}/auth/v1${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new AppError(502, "UPSTREAM", "Gagal terhubung ke layanan akun.");
    }
    const data = await readJson(res);
    if (!res.ok) throw authError(res.status, data);
    return data;
  }

  const tokenByPassword = (email, secret) =>
    authRequest("/token?grant_type=password", { body: { email, password: secret } });

  function saveSession(data) {
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: clock() + Number(data.expires_in || 3600) * 1000,
      user_id: data.user.id,
    };
    const saved = readAccounts();
    const existing = saved.find((account) => account.user_id === session.user_id);
    if (existing) {
      writeAccounts(saved.map((account) => account.user_id === session.user_id ? { ...account, ...session } : account));
    }
    writeSession(session);
    return session;
  }

  async function refreshSession(session) {
    try {
      const data = await authRequest("/token?grant_type=refresh_token", {
        body: { refresh_token: session.refresh_token },
      });
      return saveSession(data);
    } catch {
      clearSession();
      return null;
    }
  }

  async function currentSession() {
    const session = readSession();
    if (!session) return null;
    if (session.expires_at - 60000 > clock()) return session;
    return refreshSession(session);
  }

  async function accessToken() {
    const session = await currentSession();
    return session ? session.access_token : null;
  }

  async function currentUserId() {
    const session = await currentSession();
    return session ? session.user_id : null;
  }

  async function requireUserId() {
    const id = await currentUserId();
    if (!id) throw unauthorized();
    return id;
  }

  async function rest(table, method, query = "", { body, prefer } = {}) {
    const headers = { apikey: anon, Accept: "application/json" };
    const token = await accessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (prefer) headers.Prefer = prefer;
    let res;
    try {
      res = await fetchImpl(`${base}/rest/v1/${table}${query ? `?${query}` : ""}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new AppError(502, "UPSTREAM", "Gagal terhubung ke database.");
    }
    const data = await readJson(res);
    if (!res.ok) throw dbError(res.status, data);
    return data;
  }

  function filterParams(where = {}, inWhere = {}) {
    const params = new URLSearchParams();
    for (const [col, value] of Object.entries(where)) params.append(col, `eq.${value}`);
    for (const [col, values] of Object.entries(inWhere)) params.append(col, `in.(${values.join(",")})`);
    return params;
  }

  function selectQuery(query = {}) {
    const params = filterParams(query.where, query.inWhere);
    params.set("select", "*");
    if (query.search && query.search.term) {
      const term = String(query.search.term).replace(/[^\p{L}\p{N} _-]/gu, "");
      if (term) params.append("or", `(${query.search.cols.map((col) => `${col}.ilike."*${term}*"`).join(",")})`);
    }
    if (query.order) params.append("order", `${query.order.col}.${query.order.desc ? "desc" : "asc"}`);
    if (query.limit) params.append("limit", String(query.limit));
    return params;
  }

  const db = {
    kind: "supabase",
    async select(table, query = {}) {
      const rows = await rest(table, "GET", selectQuery(query).toString());
      return Array.isArray(rows) ? rows : [];
    },
    async insert(table, row) {
      const rows = await rest(table, "POST", "", { body: row, prefer: "return=representation" });
      return Array.isArray(rows) ? rows[0] : rows;
    },
    async update(table, where, patch) {
      const rows = await rest(table, "PATCH", filterParams(where).toString(), {
        body: patch,
        prefer: "return=representation",
      });
      return Array.isArray(rows) ? rows : [];
    },
    async remove(table, where) {
      if (!where || !Object.keys(where).length) throw new AppError(500, "INTERNAL", "Penghapusan tanpa filter ditolak.");
      const rows = await rest(table, "DELETE", filterParams(where).toString(), { prefer: "return=representation" });
      return Array.isArray(rows) ? rows.length : 0;
    },
  };

  const publicUrl = (bucket, path) => `${base}/storage/v1/object/public/${bucket}/${encodePath(path)}`;
  const objectUrl = (bucket, path) => `${base}/storage/v1/object/${bucket}/${encodePath(path)}`;

  async function objectHeaders(mime) {
    const headers = {
      apikey: anon,
      "Content-Type": mime,
      "x-upsert": "false",
      "Cache-Control": "public, max-age=31536000",
    };
    const token = await accessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  async function putBytes(bucket, path, bytes, mime) {
    const headers = await objectHeaders(mime);
    let res;
    try {
      res = await fetchImpl(objectUrl(bucket, path), { method: "POST", headers, body: bytes });
    } catch {
      throw new AppError(502, "UPSTREAM", "Gagal mengunggah berkas.");
    }
    if (!res.ok) throw new AppError(502, "UPSTREAM", "Gagal mengunggah berkas.");
    return publicUrl(bucket, path);
  }

  async function putFile(bucket, path, file, mime, onProgress) {
    const headers = await objectHeaders(mime);
    await transfer({ url: objectUrl(bucket, path), headers, file, onProgress });
    return publicUrl(bucket, path);
  }

  function storageFor(bucket) {
    return {
      put: (path, bytes, mime) => putBytes(bucket, path, bytes, mime),
      async putStream() {
        throw new AppError(500, "INTERNAL", "Unggah aliran tidak didukung di browser.");
      },
      async remove(paths) {
        const list = (paths || []).filter(Boolean);
        if (!list.length) return 0;
        const headers = { apikey: anon, "Content-Type": "application/json" };
        const token = await accessToken();
        if (token) headers.Authorization = `Bearer ${token}`;
        let res;
        try {
          res = await fetchImpl(`${base}/storage/v1/object/${bucket}`, {
            method: "DELETE",
            headers,
            body: JSON.stringify({ prefixes: list }),
          });
        } catch {
          return 0;
        }
        return res.ok ? list.length : 0;
      },
    };
  }

  const pinStore = storageFor(pinBucket);
  const profilStore = storageFor(profilBucket);
  const ctx = core.createContext({
    db,
    storage: pinStore,
    media: profilStore,
    limits: { maxBytes: limitBytes, label },
  });

  async function readHead(file) {
    return new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  }

  function checkSize(size) {
    if (size > limitBytes) throw new AppError(413, "TOO_LARGE", `Ukuran berkas maksimal ${label}.`);
  }

  async function userRow(id) {
    const [row] = await db.select("users", { where: { id }, limit: 1 });
    if (!row) throw unauthorized();
    return row;
  }

  async function createPinFile(file, meta = {}, onProgress) {
    const uid = await requireUserId();
    core.validatePin(meta);
    const mime = sniffImage(await readHead(file));
    if (!mime || mime !== file.type || !IMAGE_TYPES[mime]) {
      throw new AppError(400, "VALIDATION", "Gambar harus JPG, PNG, WEBP, atau GIF.");
    }
    checkSize(file.size);
    const pinId = randomUuid();
    const path = `${uid}/${pinId}.${IMAGE_TYPES[mime]}`;
    const url = await putFile(pinBucket, path, file, mime, onProgress);
    try {
      return await core.registerPinUpload(ctx, uid, meta, { id: pinId, mime, path, url });
    } catch (err) {
      await pinStore.remove([path]);
      throw err;
    }
  }

  async function uploadMedia(kind, file, onProgress) {
    const uid = await requireUserId();
    const kindValue = oneOf(kind, MEDIA_KINDS, "Jenis media");
    const declared = String(file.type || "").toLowerCase();
    const ext = mediaTypesFor(kindValue)[declared];
    if (!ext) throw new AppError(400, "VALIDATION", core.mediaMessage(kindValue));
    if (!mediaMatches(sniffMedia(await readHead(file)), declared)) {
      throw new AppError(400, "VALIDATION", "Isi berkas tidak cocok dengan jenisnya.");
    }
    checkSize(file.size);
    const path = `${uid}/${kindValue}-${randomUuid()}.${ext}`;
    const url = await putFile(profilBucket, path, file, declared, onProgress);
    try {
      return await core.attachProfileMedia(ctx, uid, { kind: kindValue, mime: declared, path, url });
    } catch (err) {
      await profilStore.remove([path]);
      throw err;
    }
  }

  async function register(body = {}) {
    const name = text(body.name, { field: "Nama lengkap", min: 2, max: 40 });
    const handle = username(body.username);
    const secret = password(body.password);
    const [taken] = await db.select("users", { where: { username: handle }, limit: 1 });
    if (taken) throw new AppError(409, "USERNAME_TAKEN", "Nama pengguna sudah dipakai.");
    const email = emailFor(handle);
    let data = await authRequest("/signup", { body: { email, password: secret, data: { username: handle, name } } });
    if (!data.access_token) {
      try {
        data = await tokenByPassword(email, secret);
      } catch {
        throw new AppError(400, "CONFIRM_REQUIRED", "Akun dibuat, tetapi belum bisa masuk. Di Supabase, matikan Confirm email.");
      }
    }
    const session = saveSession(data);
    const row = await userRow(session.user_id);
    rememberAccount(session, row);
    return { user: core.publicUser(row), settings: core.settingsOf(row) };
  }

  async function login(body = {}) {
    const handle = String(body.username ?? "").trim().toLowerCase();
    const secret = String(body.password ?? "");
    if (!USERNAME_PATTERN.test(handle) || !secret) {
      throw new AppError(401, "BAD_LOGIN", "Nama pengguna atau kata sandi salah.");
    }
    let data;
    try {
      data = await tokenByPassword(emailFor(handle), secret);
    } catch (err) {
      if (err.status === 429) throw err;
      throw new AppError(401, "BAD_LOGIN", "Nama pengguna atau kata sandi salah.");
    }
    const session = saveSession(data);
    const row = await userRow(session.user_id);
    rememberAccount(session, row);
    return { user: core.publicUser(row), settings: core.settingsOf(row) };
  }

  async function logout() {
    const session = readSession();
    if (session) {
      await authRequest("/logout", { token: session.access_token }).catch(() => undefined);
    }
    clearSession();
    if (session) removeAccount(session.user_id);
    return { ok: true };
  }

  async function changePassword(body = {}) {
    const uid = await requireUserId();
    const row = await userRow(uid);
    const next = password(body.next);
    try {
      saveSession(await tokenByPassword(emailFor(row.username), String(body.current ?? "")));
    } catch (err) {
      if (err.status === 429) throw err;
      throw new AppError(400, "BAD_PASSWORD", "Kata sandi sekarang tidak sesuai.");
    }
    await authRequest("/user", { method: "PUT", body: { password: next }, token: await accessToken() });
    return { ok: true };
  }

  async function allPinPaths(uid) {
    const paths = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const params = new URLSearchParams({
        select: "image_path",
        user_id: `eq.${uid}`,
        order: "id.asc",
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      const rows = await rest("pins", "GET", params.toString());
      if (!Array.isArray(rows) || !rows.length) break;
      for (const row of rows) {
        if (row.image_path) paths.push(row.image_path);
      }
      if (rows.length < PAGE_SIZE) break;
    }
    return paths;
  }

  async function removeInBatches(store, paths) {
    for (let index = 0; index < paths.length; index += REMOVE_BATCH) {
      await store.remove(paths.slice(index, index + REMOVE_BATCH));
    }
  }

  async function rpc(name, token) {
    const headers = { apikey: anon, "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try {
      res = await fetchImpl(`${base}/rest/v1/rpc/${name}`, { method: "POST", headers, body: "{}" });
    } catch {
      throw new AppError(502, "UPSTREAM", "Gagal terhubung ke database.");
    }
    if (!res.ok) throw new AppError(502, "UPSTREAM", "Hapus akun gagal. Coba lagi.");
  }

  async function deleteAccount(body = {}) {
    const uid = await requireUserId();
    const row = await userRow(uid);
    try {
      saveSession(await tokenByPassword(emailFor(row.username), String(body.password ?? "")));
    } catch (err) {
      if (err.status === 429) throw err;
      throw new AppError(400, "BAD_PASSWORD", "Kata sandi tidak sesuai.");
    }
    await removeInBatches(pinStore, await allPinPaths(uid));
    await profilStore.remove([row.avatar_path, row.banner_path].filter(Boolean));
    await rpc("hapus_akun_saya", await accessToken());
    clearSession();
    removeAccount(uid);
    return { ok: true };
  }

  return {
    kind: "supabase",
    db,
    storage: pinStore,
    media: profilStore,
    ctx,
    limits: { maxUploadBytes: Number.isFinite(limitBytes) ? limitBytes : null, maxUploadLabel: label },
    currentUserId,
    listAccounts,
    switchAccount,
    rememberCurrentAccount,
    addAccount,
    register,
    login,
    logout,
    changePassword,
    deleteAccount,
    createPinFile,
    uploadMedia,
  };
}

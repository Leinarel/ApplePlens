import { createApi } from "./shared/api.js";
import { createMemoryStorage, createMemoryStore } from "./shared/store-memory.js";
import { DEMO_MAX_BYTES, limitLabel } from "./shared/rules.js";
import { CONFIG } from "./config.js";
import { createSupabaseBackend } from "./backend-supabase.js";

const DB_NAME = "pint-demo";
const STORE_NAME = "kv";
const SNAPSHOT_KEY = "snapshot";
const LEGACY_KEY = "pint-demo-db";
const TOKEN_KEY = "pint-demo-token";
const ACCOUNTS_KEY = "pint-demo-accounts";
const DEMO_LIMITS = Object.freeze({ maxUploadBytes: DEMO_MAX_BYTES, maxUploadLabel: limitLabel(25) });

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

let mode = "demo";
let demo = null;
let writing = Promise.resolve();
let backend = null;
let router = null;

const toApiError = (err) => {
  if (err instanceof ApiError) return err;
  if (err && err.status) return new ApiError(err.message, err.status, err.code);
  return err;
};

function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setToken(value) {
  try {
    window.localStorage.setItem(TOKEN_KEY, value);
  } catch {
    return undefined;
  }
  return undefined;
}

function clearToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    return undefined;
  }
  return undefined;
}

function demoAccounts() {
  try {
    const accounts = JSON.parse(window.localStorage.getItem(ACCOUNTS_KEY) || "[]");
    return Array.isArray(accounts) ? accounts : [];
  } catch {
    return [];
  }
}

function saveDemoAccounts(accounts) {
  try {
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    return;
  }
}

function rememberDemoAccount(user, token) {
  if (!user || !token) return;
  const accounts = demoAccounts().filter((account) => account.id !== user.id);
  accounts.push({ id: user.id, username: user.username, name: user.name, token });
  saveDemoAccounts(accounts);
}

function removeDemoAccount(token) {
  if (!token) return;
  saveDemoAccounts(demoAccounts().filter((account) => account.token !== token));
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB tidak tersedia."));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readSnapshot() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(SNAPSHOT_KEY);
    request.onsuccess = () => {
      db.close();
      resolve(request.result || null);
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function writeSnapshot(snapshot) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(snapshot, SNAPSHOT_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("Penyimpanan dibatalkan."));
    };
  });
}

function readLegacySnapshot() {
  try {
    return JSON.parse(window.localStorage.getItem(LEGACY_KEY) || "null");
  } catch {
    return null;
  }
}

async function loadDemo() {
  let snapshot = null;
  try {
    snapshot = await readSnapshot();
  } catch {
    snapshot = null;
  }
  if (!snapshot) snapshot = readLegacySnapshot();
  const db = createMemoryStore(snapshot);
  demo = { db, api: createApi({ db, storage: createMemoryStorage(), media: createMemoryStorage() }) };
}

function persistDemo() {
  if (!demo) return;
  const snapshot = demo.db.snapshot();
  writing = writing
    .then(() => writeSnapshot(snapshot))
    .then(() => {
      try {
        window.localStorage.removeItem(LEGACY_KEY);
      } catch {
        return undefined;
      }
      return undefined;
    })
    .catch((err) => console.warn("Data demo gagal disimpan:", err));
}

async function demoCall(method, path, body) {
  const token = getToken();
  try {
    const out = await demo.api.handle({ method, path, body, token });
    if (out.token) setToken(out.token);
    if (out.clear) clearToken();
    if (out.data && out.data.user && ["/me", "/auth/login", "/auth/register"].includes(path)) {
      rememberDemoAccount(out.data.user, out.token || token);
    }
    if (out.clear) removeDemoAccount(token);
    persistDemo();
    return out.data;
  } catch (err) {
    throw toApiError(err);
  }
}

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const dataUrl = String(reader.result);
      resolve(dataUrl.slice(dataUrl.indexOf(",") + 1));
    });
    reader.addEventListener("error", () => reject(new ApiError("Berkas gagal dibaca.", 0, "READ")));
    reader.readAsDataURL(file);
  });
}

async function uploadMediaDemo(kind, file) {
  const data = await readBase64(file);
  return demoCall("POST", `/me/media/${kind}`, { mime: file.type, data });
}

const SPECIAL_ROUTES = {
  "POST /auth/register": (body) => backend.register(body),
  "POST /auth/login": (body) => backend.login(body),
  "POST /auth/logout": () => backend.logout(),
  "POST /me/password": (body) => backend.changePassword(body),
  "DELETE /me": (body) => backend.deleteAccount(body),
};

async function supabaseCall(method, path, body) {
  const key = `${method} ${path.split("?")[0]}`;
  try {
    const special = SPECIAL_ROUTES[key];
    if (special) return await special(body || {});
    const out = await router.handle({ method, path, body: body || {}, token: null, ip: "browser" });
    return out.data;
  } catch (err) {
    throw toApiError(err);
  }
}

export const api = {
  get mode() {
    return mode;
  },

  get limits() {
    if (mode === "supabase" && backend) return backend.limits;
    return DEMO_LIMITS;
  },

  async init() {
    if (CONFIG.supabaseUrl && CONFIG.supabaseAnonKey) {
      backend = createSupabaseBackend(CONFIG);
      router = createApi({
        db: backend.db,
        storage: backend.storage,
        media: backend.media,
        config: backend.limits,
        resolveUser: () => backend.currentUserId(),
      });
      mode = "supabase";
      return mode;
    }
    mode = "demo";
    await loadDemo();
    return mode;
  },

  call(method, path, body) {
    return mode === "supabase" ? supabaseCall(method, path, body) : demoCall(method, path, body);
  },

  async accounts() {
    if (mode === "supabase") {
      try {
        const { user } = await supabaseCall("GET", "/me");
        backend.rememberCurrentAccount(user);
      } catch (err) {
        if (err.status !== 401) throw err;
      }
      return backend.listAccounts();
    }
    const activeToken = getToken();
    return demoAccounts().map(({ id, username, name, token }) => ({
      id,
      username,
      name,
      active: token === activeToken,
    }));
  },

  async switchAccount(id) {
    if (mode === "supabase") return backend.switchAccount(id);
    const account = demoAccounts().find((entry) => entry.id === id);
    if (!account) throw new ApiError("Akun tidak ditemukan di perangkat ini.", 404, "NOT_FOUND");
    const previous = getToken();
    setToken(account.token);
    try {
      const { user } = await demoCall("GET", "/me");
      return user;
    } catch (err) {
      if (previous) setToken(previous);
      else clearToken();
      throw err;
    }
  },

  addAccount() {
    if (mode === "supabase") backend.addAccount();
    else clearToken();
  },

  upload(file, meta, onProgress) {
    if (mode !== "supabase") {
      return Promise.reject(new ApiError("Unggah langsung hanya tersedia saat Supabase terhubung.", 0, "DEMO"));
    }
    return backend.createPinFile(file, meta, onProgress).catch((err) => {
      throw toApiError(err);
    });
  },

  uploadMedia(kind, file, onProgress) {
    if (mode === "supabase") {
      return backend.uploadMedia(kind, file, onProgress).catch((err) => {
        throw toApiError(err);
      });
    }
    return uploadMediaDemo(kind, file).catch((err) => {
      throw toApiError(err);
    });
  },
};

import { test } from "node:test";
import assert from "node:assert/strict";
import { createApi } from "../js/shared/api.js";
import { createMemoryStorage, createMemoryStore } from "../js/shared/store-memory.js";
import { createSupabaseBackend } from "../js/backend-supabase.js";
import { limitLabel, mediaMatches, mediaTypesFor, sniffMedia } from "../js/shared/rules.js";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const DEMO_LIMIT = { maxUploadBytes: 25 * 1024 * 1024, maxUploadLabel: "25 MB" };
const SUPABASE = {
  supabaseUrl: "https://proyek.supabase.co/",
  supabaseAnonKey: "anon-kunci-publik",
  maxUploadMb: 81920,
  pinBucket: "pin-media",
  profilBucket: "profil-media",
};
const UID = "33333333-3333-3333-3333-333333333333";

const mp4Bytes = (size = 64) => {
  const bytes = Buffer.alloc(size);
  bytes.write("ftyp", 4, "ascii");
  bytes.write("isom", 8, "ascii");
  return bytes;
};
const mp4Base64 = (size = 64) => mp4Bytes(size).toString("base64");

function newApi(config = DEMO_LIMIT) {
  return createApi({ db: createMemoryStore(), storage: createMemoryStorage(), media: createMemoryStorage(), config });
}

const call = (api, method, path, body, token = null) => api.handle({ method, path, body, token, ip: "test" });

async function account(api, username) {
  const out = await call(api, "POST", "/auth/register", { name: "Pengguna Uji", username, password: "rahasia123" });
  return { token: out.token, user: out.data.user };
}

function sessionStore(initial = null) {
  const items = new Map(initial ? [["pint-sesi", JSON.stringify(initial)]] : []);
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
  };
}

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const text = String(url);
    calls.push({ url: text, method: init.method || "GET", headers: init.headers || {}, body: init.body });
    const route = routes.find((item) => item.test(text, init)) || null;
    const reply = route ? route.reply(text, init) : { status: 404, body: { message: "tidak ditemukan" } };
    return new Response(reply.body === undefined ? "" : JSON.stringify(reply.body), {
      status: reply.status || 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { fetchImpl, calls };
}

test("avatar author pin tersedia di feed dan detail untuk foto dan video", async () => {
  const api = newApi();
  const owner = await account(api, "pinavatar12");
  await call(api, "POST", "/me/media/avatar", { mime: "image/png", data: PNG }, owner.token);
  const created = await call(
    api,
    "POST",
    "/pins",
    { title: "Pin avatar uji", description: "", category: "Fotografi", link: "", image_base64: PNG, aspect_ratio: 1 },
    owner.token,
  );
  const pinId = created.data.pin.id;

  const feed = await call(api, "GET", "/feed", undefined, owner.token);
  assert.equal(feed.data.items[0].author.avatar_kind, "image");
  assert.ok(feed.data.items[0].author.avatar_url);

  const detail = await call(api, "GET", `/pins/${pinId}`, undefined, owner.token);
  assert.equal(detail.data.pin.author.avatar_kind, "image");
  assert.ok(detail.data.pin.author.avatar_url);

  await call(api, "POST", "/me/media/avatar", { mime: "video/mp4", data: mp4Base64() }, owner.token);
  const videoDetail = await call(api, "GET", `/pins/${pinId}`, undefined, owner.token);
  assert.equal(videoDetail.data.pin.author.avatar_kind, "video");
  assert.match(videoDetail.data.pin.author.avatar_url, /^data:video\/mp4;base64,/);
});

test("deteksi media dari isi berkas, bukan dari nama", () => {
  assert.equal(sniffMedia(Buffer.from(PNG, "base64")), "image/png");
  assert.equal(sniffMedia(mp4Bytes()), "video/mp4");
  assert.equal(sniffMedia(Buffer.from("1a45dfa3000000000000000000", "hex")), "video/webm");
  assert.equal(sniffMedia(Buffer.from("teks biasa tanpa tanda pengenal")), null);
  assert.equal(mediaMatches("video/mp4", "video/quicktime"), true);
  assert.equal(mediaMatches("video/mp4", "image/png"), false);
  assert.equal(mediaTypesFor("avatar")["video/mp4"], "mp4");
  assert.equal(mediaTypesFor("banner")["video/mp4"], "mp4");
});

test("label batas unggah sesuai pengaturan", () => {
  assert.equal(limitLabel(81920), "80 GB");
  assert.equal(limitLabel(0), "tanpa batas");
  assert.equal(limitLabel(500), "500 MB");
});

test("pin, suka, simpan, dan notifikasi bekerja di mode demo", async () => {
  const api = newApi();
  const owner = await account(api, "ujicoba10");
  const viewer = await account(api, "ujicoba11");
  const pin = await call(api, "POST", "/pins", { title: "Pagi di kota", description: "Uji", category: "Fotografi", link: "", image_base64: PNG, aspect_ratio: 1 }, owner.token);
  const pinId = pin.data.pin.id;
  const like = await call(api, "POST", `/pins/${pinId}/like`, undefined, viewer.token);
  assert.equal(like.data.liked, true);
  const board = await call(api, "POST", "/boards", { name: "Ide Uji", kind: "papan" }, viewer.token);
  await call(api, "POST", `/pins/${pinId}/save`, { board_id: board.data.board.id }, viewer.token);
  const notes = await call(api, "GET", "/notifications", undefined, owner.token);
  assert.ok(notes.data.unread >= 2);
  const feed = await call(api, "GET", "/feed", undefined, viewer.token);
  assert.ok(feed.data.items.some((item) => item.id === pinId));
});

test("foto profil dan banner video bisa diganti lalu dihapus", async () => {
  const api = newApi();
  const { token } = await account(api, "ujicoba03");
  const avatar = await call(api, "POST", "/me/media/avatar", { mime: "image/png", data: PNG }, token);
  assert.match(avatar.data.user.avatar_url, /^data:image\/png;base64,/);
  const avatarVideo = await call(api, "POST", "/me/media/avatar", { mime: "video/mp4", data: mp4Base64() }, token);
  assert.equal(avatarVideo.data.user.avatar_kind, "video");
  const banner = await call(api, "POST", "/me/media/banner", { mime: "video/mp4", data: mp4Base64() }, token);
  assert.equal(banner.data.user.banner_kind, "video");
  const me = await call(api, "GET", "/me", undefined, token);
  assert.ok(me.data.user.avatar_url && me.data.user.banner_url);
  assert.equal(me.data.user.avatar_kind, "video");
  const cleared = await call(api, "DELETE", "/me/media/banner", undefined, token);
  assert.equal(cleared.data.user.banner_url, null);
  assert.equal(cleared.data.user.banner_kind, null);
  assert.equal(cleared.data.user.avatar_kind, "video");
  assert.ok(cleared.data.user.avatar_url);
});

test("tipe media yang tidak cocok dengan isi ditolak", async () => {
  const api = newApi();
  const { token } = await account(api, "ujicoba04");
  await assert.rejects(call(api, "POST", "/me/media/avatar", { mime: "video/mp4", data: PNG }, token), (err) => err.status === 400);
  await assert.rejects(call(api, "POST", "/me/media/banner", { mime: "image/png", data: mp4Base64() }, token), (err) => err.status === 400);
});

test("batas ukuran berkas diterapkan sebelum disimpan", async () => {
  const api = newApi({ maxUploadBytes: 100, maxUploadLabel: "100 B" });
  const { token } = await account(api, "ujicoba05");
  await assert.rejects(call(api, "POST", "/me/media/banner", { mime: "video/mp4", data: mp4Base64(200) }, token), (err) => err.status === 413);
});

test("akun privat tidak memperlihatkan foto dan banner ke orang lain", async () => {
  const api = newApi();
  const owner = await account(api, "ujicoba06");
  const viewer = await account(api, "ujicoba07");
  await call(api, "POST", "/me/media/avatar", { mime: "image/png", data: PNG }, owner.token);
  await call(api, "PATCH", "/me/settings", { is_private: true }, owner.token);
  const seenByViewer = await call(api, "GET", "/users/ujicoba06", undefined, viewer.token);
  assert.equal(seenByViewer.data.private, true);
  assert.equal(seenByViewer.data.user.avatar_url, null);
  const seenByOwner = await call(api, "GET", "/users/ujicoba06", undefined, owner.token);
  assert.ok(seenByOwner.data.user.avatar_url);
});

test("lapisan Supabase membangun permintaan REST dengan filter yang benar", async () => {
  const { fetchImpl, calls } = fakeFetch([
    { test: (url) => url.includes("/rest/v1/pins"), reply: () => ({ status: 200, body: [{ id: "1" }] }) },
  ]);
  const backend = createSupabaseBackend(SUPABASE, { fetchImpl, store: null });
  const rows = await backend.db.select("pins", {
    where: { user_id: UID },
    order: { col: "created_at", desc: true },
    limit: 5,
  });
  assert.equal(rows.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.origin, "https://proyek.supabase.co");
  assert.equal(url.pathname, "/rest/v1/pins");
  assert.equal(url.searchParams.get("user_id"), `eq.${UID}`);
  assert.equal(url.searchParams.get("order"), "created_at.desc");
  assert.equal(url.searchParams.get("limit"), "5");
  assert.equal(calls[0].headers.apikey, "anon-kunci-publik");
  assert.equal(calls[0].headers.Authorization, undefined);
});

test("pelanggaran unik dari database diterjemahkan menjadi pesan yang aman", async () => {
  const { fetchImpl } = fakeFetch([
    { test: () => true, reply: () => ({ status: 409, body: { code: "23505", message: "duplicate key value" } }) },
  ]);
  const backend = createSupabaseBackend(SUPABASE, { fetchImpl, store: null });
  await assert.rejects(backend.db.insert("boards", { id: "x" }), (err) => err.status === 409 && err.message === "Data sudah ada.");
});

test("masuk menyimpan sesi lalu memakai token untuk mengambil profil", async () => {
  const seen = [];
  const { fetchImpl, calls } = fakeFetch([
    {
      test: (url) => url.includes("grant_type=password"),
      reply: () => ({
        status: 200,
        body: { access_token: "akses-uji", refresh_token: "segar-uji", expires_in: 3600, user: { id: UID } },
      }),
    },
    {
      test: (url) => url.includes("/rest/v1/users"),
      reply: () => ({
        status: 200,
        body: [{ id: UID, username: "ujicoba08", name: "Uji Delapan", bio: "", is_private: false, notify_suka: true, notify_simpan: true, created_at: "2026-01-01T00:00:00Z" }],
      }),
    },
  ]);
  const store = sessionStore();
  const backend = createSupabaseBackend(SUPABASE, { fetchImpl, store, clock: () => 1000 });
  const out = await backend.login({ username: "UjiCoba08", password: "rahasia123" });
  seen.push(out.user.username);
  assert.deepEqual(seen, ["ujicoba08"]);
  assert.equal(JSON.parse(calls[0].body).email, "ujicoba08@pint.local");
  assert.equal(calls[1].headers.Authorization, "Bearer akses-uji");
  assert.equal(await backend.currentUserId(), UID);
  assert.deepEqual(backend.listAccounts(), [{ id: UID, username: "ujicoba08", name: "Uji Delapan", active: true }]);
  backend.addAccount();
  assert.equal(await backend.currentUserId(), null);
  const switched = await backend.switchAccount(UID);
  assert.equal(switched.username, "ujicoba08");
  assert.equal(await backend.currentUserId(), UID);
  await backend.logout();
  assert.deepEqual(backend.listAccounts(), []);
});

test("kata sandi salah menghasilkan pesan masuk yang sama untuk semua kasus", async () => {
  const { fetchImpl } = fakeFetch([
    {
      test: () => true,
      reply: () => ({ status: 400, body: { error: "invalid_grant", error_description: "Invalid login credentials" } }),
    },
  ]);
  const backend = createSupabaseBackend(SUPABASE, { fetchImpl, store: null });
  await assert.rejects(
    backend.login({ username: "ujicoba08", password: "salah-sekali" }),
    (err) => err.status === 401 && err.message === "Nama pengguna atau kata sandi salah.",
  );
});

test("unggah video foto profil dan banner lalu mencatat jenis media", async () => {
  const row = {
    id: UID,
    username: "ujicoba09",
    name: "Uji Sembilan",
    bio: "",
    is_private: false,
    notify_suka: true,
    notify_simpan: true,
    avatar_url: null,
    avatar_path: null,
    banner_url: null,
    banner_path: null,
    banner_kind: null,
    created_at: "2026-01-01T00:00:00Z",
  };
  const { fetchImpl, calls } = fakeFetch([
    {
      test: (url, init) => url.includes("/rest/v1/users") && init.method === "PATCH",
      reply: (url, init) => ({ status: 200, body: [{ ...row, ...JSON.parse(init.body) }] }),
    },
    { test: (url) => url.includes("/rest/v1/users"), reply: () => ({ status: 200, body: [row] }) },
  ]);
  const uploads = [];
  const transfer = async ({ url, headers, file }) => {
    uploads.push({ url, contentType: headers["Content-Type"], size: file.size });
  };
  const store = sessionStore({ access_token: "akses-uji", refresh_token: "segar", expires_at: 9e15, user_id: UID });
  const backend = createSupabaseBackend(SUPABASE, { fetchImpl, store, transfer, clock: () => 1000 });
  const avatarFile = new File([mp4Bytes(2048)], "avatar.mp4", { type: "video/mp4" });
  const avatar = await backend.uploadMedia("avatar", avatarFile);
  assert.equal(avatar.user.avatar_kind, "video");
  assert.match(uploads[0].url, /\/storage\/v1\/object\/profil-media\/33333333-3333-3333-3333-333333333333\/avatar-[0-9a-f-]+\.mp4$/);
  const avatarPatch = calls.find((entry) => entry.method === "PATCH");
  assert.equal(JSON.parse(avatarPatch.body).avatar_kind, "video");
  const file = new File([mp4Bytes(2048)], "banner.mp4", { type: "video/mp4" });
  const out = await backend.uploadMedia("banner", file);
  assert.equal(out.user.banner_kind, "video");
  assert.match(uploads[1].url, /\/storage\/v1\/object\/profil-media\/33333333-3333-3333-3333-333333333333\/banner-[0-9a-f-]+\.mp4$/);
  assert.equal(uploads[1].contentType, "video/mp4");
  const patch = calls.filter((entry) => entry.method === "PATCH").at(-1);
  assert.equal(JSON.parse(patch.body).banner_kind, "video");
});

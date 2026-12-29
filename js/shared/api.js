import {
  clearProfileMedia,
  createContext,
  createPin,
  createBoard,
  deleteAccount,
  deleteBoard,
  deletePin,
  endSession,
  exportData,
  getBoard,
  getMe,
  getPin,
  listBoards,
  listFeed,
  listMyPins,
  listNotifications,
  listSaved,
  listSearches,
  login,
  markNotificationsRead,
  publicProfile,
  register,
  rememberSearch,
  resolveSession,
  savePin,
  saveProfileMedia,
  searchPins,
  toggleLike,
  updateBoard,
  updateProfile,
  updateSettings,
  unsavePin,
} from "./core.js";
import { AppError } from "./rules.js";

const notFound = () => new AppError(404, "NOT_FOUND", "Halaman tidak ditemukan.");
const segments = (pathname) => pathname.split("/").filter(Boolean).map(decodeURIComponent);

function readInput(path) {
  const url = new URL(path, "https://pint.local");
  return { pathname: url.pathname, query: Object.fromEntries(url.searchParams) };
}

export function createApi({ db, storage, media = storage, config = {}, resolveUser } = {}) {
  if (!db || !storage) throw new TypeError("Database dan penyimpanan harus tersedia.");
  const maxBytes = config.maxBytes ?? config.maxUploadBytes ?? Infinity;
  const label = config.label ?? config.maxUploadLabel ?? "";
  const ctx = createContext({ db, storage, media, limits: { maxBytes, label } });

  async function handle({ method, path, body = {}, token = null } = {}) {
    const verb = String(method || "GET").toUpperCase();
    const { pathname, query } = readInput(String(path || "/"));
    const parts = segments(pathname);
    const input = body && typeof body === "object" ? body : {};

    if (verb === "POST" && pathname === "/auth/register") {
      const out = await register(ctx, input);
      return { data: { user: out.user, settings: out.settings }, token: out.token };
    }
    if (verb === "POST" && pathname === "/auth/login") {
      const out = await login(ctx, input);
      return { data: { user: out.user, settings: out.settings }, token: out.token };
    }
    if (verb === "POST" && pathname === "/auth/logout") {
      const userToken = typeof token === "string" ? token : "";
      if (userToken) await endSession(ctx, userToken);
      return { data: { ok: true }, clear: true };
    }

    const userId = resolveUser ? await resolveUser() : await resolveSession(ctx, token);
    const requireUser = () => {
      if (!userId) throw new AppError(401, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.");
      return userId;
    };

    if (verb === "GET" && pathname === "/me") return { data: await getMe(ctx, requireUser()) };
    if (verb === "PATCH" && pathname === "/me") return { data: await updateProfile(ctx, requireUser(), input) };
    if (verb === "DELETE" && pathname === "/me") {
      const result = await deleteAccount(ctx, requireUser(), input);
      return { data: result, clear: true };
    }
    if (verb === "PATCH" && pathname === "/me/settings") {
      return { data: await updateSettings(ctx, requireUser(), input) };
    }
    if (verb === "GET" && pathname === "/me/export") return { data: await exportData(ctx, requireUser()) };
    if (verb === "GET" && pathname === "/me/pins") return { data: await listMyPins(ctx, requireUser()) };
    if (parts[0] === "me" && parts[1] === "media" && parts.length === 3) {
      if (verb === "POST") return { data: await saveProfileMedia(ctx, requireUser(), { ...input, kind: parts[2] }) };
      if (verb === "DELETE") return { data: await clearProfileMedia(ctx, requireUser(), { kind: parts[2] }) };
    }
    if (verb === "GET" && pathname === "/feed") return { data: await listFeed(ctx, requireUser(), query) };
    if (verb === "GET" && pathname === "/search") return { data: await searchPins(ctx, requireUser(), query) };
    if (pathname === "/searches" && verb === "GET") return { data: await listSearches(ctx, requireUser()) };
    if (pathname === "/searches" && verb === "POST") return { data: await rememberSearch(ctx, requireUser(), input) };
    if (parts[0] === "users" && parts.length === 2 && verb === "GET") {
      return { data: await publicProfile(ctx, userId, parts[1]) };
    }
    if (pathname === "/pins" && verb === "POST") return { data: await createPin(ctx, requireUser(), input) };
    if (parts[0] === "pins" && parts.length === 2 && verb === "GET") {
      return { data: await getPin(ctx, requireUser(), parts[1]) };
    }
    if (parts[0] === "pins" && parts.length === 2 && verb === "DELETE") {
      return { data: await deletePin(ctx, requireUser(), parts[1]) };
    }
    if (parts[0] === "pins" && parts.length === 3 && parts[2] === "like" && verb === "POST") {
      return { data: await toggleLike(ctx, requireUser(), parts[1]) };
    }
    if (parts[0] === "pins" && parts.length === 3 && parts[2] === "save" && verb === "POST") {
      return { data: await savePin(ctx, requireUser(), parts[1], input) };
    }
    if (pathname === "/saved" && verb === "GET") return { data: await listSaved(ctx, requireUser()) };
    if (pathname === "/boards" && verb === "GET") return { data: await listBoards(ctx, requireUser(), query) };
    if (pathname === "/boards" && verb === "POST") return { data: await createBoard(ctx, requireUser(), input) };
    if (parts[0] === "boards" && parts.length === 2 && verb === "GET") {
      return { data: await getBoard(ctx, requireUser(), parts[1]) };
    }
    if (parts[0] === "boards" && parts.length === 2 && verb === "PATCH") {
      return { data: await updateBoard(ctx, requireUser(), parts[1], input) };
    }
    if (parts[0] === "boards" && parts.length === 2 && verb === "DELETE") {
      return { data: await deleteBoard(ctx, requireUser(), parts[1]) };
    }
    if (parts[0] === "boards" && parts.length === 4 && parts[2] === "pins" && verb === "DELETE") {
      return { data: await unsavePin(ctx, requireUser(), parts[1], parts[3]) };
    }
    if (pathname === "/notifications" && verb === "GET") {
      return { data: await listNotifications(ctx, requireUser()) };
    }
    if (pathname === "/notifications/read" && verb === "POST") {
      return { data: await markNotificationsRead(ctx, requireUser()) };
    }
    throw notFound();
  }

  return { handle };
}

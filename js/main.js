import { api } from "./api.js";
import { $, $$, applyTheme, closeSheet, el, icon, reveal, sheetOpen } from "./ui.js";
import { errorNode, loadingNode } from "./widgets.js";
import { viewAuth } from "./views/auth.js";
import { viewFeed } from "./views/feed.js";
import { viewSearch } from "./views/search.js?v=20261229-1533";
import { viewInbox } from "./views/inbox.js";
import { viewSaved } from "./views/saved.js";
import { viewBoard } from "./views/board.js";
import { viewPin } from "./views/pin.js";
import { openPinActions } from "./views/pin-actions.js";
import { viewUser } from "./views/user.js";
import { viewProfile } from "./views/profile.js?v=20261229-1551";
import { viewAccount } from "./views/account.js";
import { openCreateSheet } from "./views/create.js";

const ROUTES = [
  { re: /^\/$/, tab: "beranda", view: viewFeed },
  { re: /^\/cari$/, tab: "cari", view: viewSearch },
  { re: /^\/kotak$/, tab: "kotak", view: viewInbox },
  { re: /^\/disimpan$/, tab: "disimpan", view: viewSaved },
  { re: /^\/papan\/([^/]+)$/, tab: "disimpan", view: viewBoard },
  { re: /^\/pin\/([^/]+)$/, tab: null, view: viewPin },
  { re: /^\/pengguna\/([^/]+)$/, tab: null, view: viewUser },
  { re: /^\/profil$/, tab: "disimpan", view: viewProfile },
  { re: /^\/akun$/, tab: "disimpan", view: viewAccount },
];

const ALIAS = { "/pengaturan": "/akun" };

const state = { user: null, seq: 0 };

function currentRoute() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [pathname, search = ""] = raw.split("?");
  const base = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return { path: ALIAS[base] || base, query: new URLSearchParams(search) };
}

function setActiveTab(name) {
  for (const link of $$("[data-tab]")) {
    if (link.dataset.tab === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function setTopbar({ title, center, left, actions }) {
  $("#topLeft").replaceChildren(...(left ? [left] : []));
  $("#topCenter").replaceChildren(center || el("h1", { class: "page-title", text: title === undefined ? "Pint" : title }));
  $("#topActions").replaceChildren(...(actions || []).filter(Boolean));
}

function forget() {
  state.user = null;
  if (location.hash !== "#/") location.hash = "#/";
  render();
}

const ctx = {
  api,
  get user() {
    return state.user;
  },
  go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },
  refresh() {
    render();
  },
  setUser(user) {
    state.user = { ...state.user, ...user };
  },
  topbar: setTopbar,
  back(fallback = "#/") {
    const button = el("button", { class: "icon-btn", type: "button", "aria-label": "Kembali" }, icon("back"));
    button.addEventListener("click", () => {
      if (history.length > 1) history.back();
      else location.hash = fallback;
    });
    return button;
  },
  openCreate() {
    openCreateSheet(ctx);
  },
  signedIn(out) {
    state.user = out.user;
    if (location.hash !== "#/") location.hash = "#/";
    render();
  },
  async addAccount() {
    api.addAccount();
    forget();
  },
  async switchAccount(id) {
    const user = await api.switchAccount(id);
    ctx.signedIn({ user });
  },
  async logout() {
    await api.call("POST", "/auth/logout").catch(() => undefined);
    forget();
  },
  forget,
};

async function render() {
  const seq = ++state.seq;
  const view = $("#view");
  if (!state.user) {
    document.body.dataset.auth = "true";
    setActiveTab(null);
    view.replaceChildren(viewAuth(ctx));
    return;
  }
  delete document.body.dataset.auth;
  const { path, query } = currentRoute();
  if (path === "/buat") {
    openCreateSheet(ctx);
    location.hash = "#/";
    return;
  }
  let matched = null;
  for (const route of ROUTES) {
    const hit = path.match(route.re);
    if (hit) {
      matched = { route, params: hit.slice(1) };
      break;
    }
  }
  if (!matched) {
    location.hash = "#/";
    return;
  }
  setActiveTab(matched.route.tab);
  view.replaceChildren(loadingNode());
  try {
    const node = await matched.route.view(ctx, { params: matched.params, query });
    if (seq !== state.seq) return;
    view.replaceChildren(node);
    view.classList.remove("view-in");
    void view.offsetWidth;
    view.classList.add("view-in");
    reveal(view);
    window.scrollTo(0, 0);
  } catch (err) {
    if (seq !== state.seq) return;
    if (err && err.status === 401) {
      forget();
      return;
    }
    view.replaceChildren(errorNode(err && err.message));
  }
}

$("#sheetClose").addEventListener("click", closeSheet);
$("#scrim").addEventListener("click", closeSheet);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sheetOpen()) closeSheet();
});
document.addEventListener("pint:pin-menu", (event) => openPinActions(event.detail.pin, ctx, { showOpen: true, onDelete: () => ctx.refresh() }));
$("#tabBuat").addEventListener("click", () => openCreateSheet(ctx));
window.addEventListener("hashchange", () => {
  closeSheet();
  render();
});
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

async function boot() {
  applyTheme();
  for (const node of $$("[data-icon]")) {
    node.append(icon(node.dataset.icon));
  }
  await api.init();
  try {
    const out = await api.call("GET", "/me");
    state.user = out.user;
  } catch {
    state.user = null;
  }
  if (!location.hash) location.hash = "#/";
  await render();
}

boot().catch((err) => {
  $("#view").replaceChildren(errorNode(`Aplikasi gagal dimuat: ${err.message}`));
});

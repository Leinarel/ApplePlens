import { api } from "../api.js";
import { el, icon, masonry, openSheet, reveal, toast } from "../ui.js";
import { avatarNode, coverNode, emptyState, segTabs } from "../widgets.js?v=20261229-1537";
import { profileFormBody } from "./account-sheets.js";

let tab = "dibuat";

export function profileWithCachedMedia(user, cachedUser) {
  return {
    ...user,
    avatar_url: cachedUser?.avatar_url || user.avatar_url || null,
    avatar_kind: cachedUser?.avatar_url ? cachedUser.avatar_kind || null : user.avatar_kind || null,
    banner_url: cachedUser?.banner_url || user.banner_url || null,
    banner_kind: cachedUser?.banner_url ? cachedUser.banner_kind || null : user.banner_kind || null,
  };
}

export async function viewProfile(ctx) {
  const [{ user }, mine, saved] = await Promise.all([api.call("GET", "/me"), api.call("GET", "/me/pins"), api.call("GET", "/saved")]);
  const profileUser = profileWithCachedMedia(user, ctx.user);
  const share = el("button", { class: "icon-btn", type: "button", "aria-label": "Salin tautan profil" }, icon("share"));
  share.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}#/profil`);
      toast("Tautan profil disalin.");
    } catch {
      toast("Tautan tidak bisa disalin.");
    }
  });
  ctx.topbar({ title: "Profil", left: ctx.back("#/akun"), actions: [share] });
  const body = el("div", { class: "profile-body" });
  const paint = () => {
    const items = tab === "dibuat" ? mine.items : saved.items;
    body.replaceChildren(
      items.length
        ? masonry(items)
        : emptyState(
            "ruang ini masih kosong",
            tab === "dibuat" ? "Belum ada pin yang Anda buat." : "Belum ada pin yang Anda simpan.",
            tab === "dibuat" ? "Pin yang Anda unggah akan tampil di sini." : "Simpan ide dari halaman pin.",
            { label: "Buat pin", onClick: () => ctx.openCreate() },
          ),
    );
    reveal(body);
  };
  const tabs = segTabs(
    [
      ["dibuat", "Dibuat"],
      ["disimpan", "Disimpan"],
    ],
    tab,
    (key) => {
      tab = key;
      paint();
    },
  );
  const editBtn = el("button", { class: "ghost-btn", type: "button" }, icon("edit"), "Edit profil");
  editBtn.addEventListener("click", () =>
    openSheet(
      "Edit profil",
      profileFormBody(profileUser, (next) => {
        ctx.setUser(next);
        ctx.refresh();
      }),
    ),
  );
  paint();
  return el(
    "section",
    { class: "stack" },
    el(
      "header",
      { class: "profile-hero reveal" },
      coverNode(profileUser),
      el(
        "div",
        { class: "profile-id" },
        avatarNode(profileUser, "xl ring"),
        el(
          "div",
          { class: "profile-copy" },
          el("h2", { class: "profile-name", text: user.name }),
          el("p", { class: "mono", text: `@${user.username}` + (user.is_private ? " · privat" : "") }),
          el("p", { class: "profile-bio", text: user.bio || "Belum ada bio." }),
          el("p", { class: "mono", text: `${mine.items.length} pin dibuat · ${saved.items.length} pin disimpan` }),
        ),
        el("div", { class: "profile-actions" }, editBtn),
      ),
    ),
    tabs,
    body,
  );
}

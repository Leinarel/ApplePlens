import { api } from "../api.js";
import { el, masonry, reveal } from "../ui.js";
import { avatarNode, coverNode, emptyState, loadingNode } from "../widgets.js";

export async function viewUser(ctx, route) {
  const username = route.params[0];
  const data = await api.call("GET", `/users/${username}`);
  if (data.is_me) {
    ctx.go("#/profil");
    return loadingNode();
  }
  ctx.topbar({ title: data.user.name, left: ctx.back("#/") });
  const header = el(
    "header",
    { class: "profile-hero reveal" },
    coverNode(data.user),
    el(
      "div",
      { class: "profile-id" },
      avatarNode(data.user, "xl ring"),
      el(
        "div",
        { class: "profile-copy" },
        el("h2", { class: "profile-name", text: data.user.name }),
        el("p", { class: "mono", text: `@${data.user.username}` + (data.private ? " · privat" : "") }),
        data.user.bio ? el("p", { class: "profile-bio", text: data.user.bio }) : null,
        data.private ? null : el("p", { class: "mono", text: `${data.pin_count} pin` }),
      ),
    ),
  );
  const body = data.private
    ? emptyState("profil ini privat", "Pin pengguna ini tidak ditampilkan.", "Hanya pemilik akun yang bisa melihat pinnya.")
    : data.items.length
      ? masonry(data.items)
      : emptyState("ruang ini masih kosong", "Belum ada pin.", "Pengguna ini belum mengunggah foto.");
  const section = el("section", { class: "stack" }, header, body);
  reveal(section);
  return section;
}

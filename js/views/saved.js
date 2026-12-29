import { api } from "../api.js";
import { el, fadeIn, icon, masonry, reveal } from "../ui.js";
import { avatarNode, emptyState, errorNode, loadingNode, segTabs } from "../widgets.js";

let tab = "pin";
let query = "";

function boardItem(board) {
  const cover = board.cover_url
    ? el("img", { src: board.cover_url, alt: "" })
    : el("span", { class: "board-empty" }, icon(board.kind === "kolase" ? "collage" : "board"));
  if (board.cover_url) fadeIn(cover);
  return el(
    "li",
    {},
    el(
      "a",
      { class: "board reveal", href: `#/papan/${board.id}` },
      el("div", { class: "board-cover" }, cover),
      el("div", { class: "board-info" }, el("h3", { text: board.name }), el("p", { class: "mono", text: `${board.pin_count} pin` })),
    ),
  );
}

export async function viewSaved(ctx) {
  const avatar = el("button", { class: "avatar-btn", type: "button", "aria-label": "Akun Anda" }, avatarNode(ctx.user));
  avatar.addEventListener("click", () => ctx.go("#/akun"));
  const plus = el("button", { class: "icon-btn", type: "button", "aria-label": "Buat" }, icon("plus"));
  plus.addEventListener("click", () => ctx.openCreate());
  const input = el("input", { type: "search", placeholder: "Cari Pin Anda", maxlength: "40", autocomplete: "off", "aria-label": "Cari di Disimpan", value: query });
  const body = el("div", { class: "saved-body" });

  const paint = async () => {
    body.replaceChildren(loadingNode());
    try {
      if (tab === "pin") {
        const { items } = await api.call("GET", "/saved");
        const list = items.filter((pin) => !query || `${pin.title} ${pin.category}`.toLowerCase().includes(query));
        body.replaceChildren(
          list.length
            ? masonry(list)
            : emptyState("ruang ini masih kosong", "Belum ada pin tersimpan.", "Simpan ide dari halaman pin ke papan Anda.", { label: "Jelajahi beranda", onClick: () => ctx.go("#/") }),
        );
      } else {
        const kind = tab === "kolase" ? "kolase" : "papan";
        const { items } = await api.call("GET", `/boards?kind=${kind}`);
        const list = items.filter((board) => !query || board.name.toLowerCase().includes(query));
        if (list.length) {
          body.replaceChildren(el("ul", { class: "boards" }, list.map(boardItem)));
        } else if (kind === "kolase") {
          body.replaceChildren(
            emptyState("belum ada kolase", "Belum ada kolase.", "Pilih beberapa pin yang sudah disimpan dan susun menjadi kolase.", { label: "Buat kolase", onClick: () => ctx.openCreate() }),
          );
        } else {
          body.replaceChildren(emptyState("belum ada papan", "Belum ada papan.", "Buat papan untuk mengelompokkan ide.", { label: "Buat papan", onClick: () => ctx.openCreate() }));
        }
      }
      reveal(body);
    } catch (err) {
      body.replaceChildren(errorNode(err.message));
    }
  };

  input.addEventListener("input", () => {
    query = input.value.trim().toLowerCase();
    paint();
  });
  const center = segTabs(
    [
      ["pin", "Pin"],
      ["papan", "Papan"],
      ["kolase", "Kolase"],
    ],
    tab,
    (key) => {
      tab = key;
      paint();
    },
    "top",
  );
  ctx.topbar({ left: avatar, center });
  paint();
  return el(
    "section",
    { class: "stack" },
    el("div", { class: "search-row" }, el("form", { class: "search", role: "search", onsubmit: (event) => event.preventDefault() }, icon("search"), input), plus),
    body,
  );
}

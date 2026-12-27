import { api } from "../api.js";
import { closeSheet, dateLabel, el, fadeIn, icon, masonry, openSheet, toast } from "../ui.js";
import { confirmBody, emptyState, loadingNode } from "../widgets.js";
import { boardFormBody } from "./create.js";

const COLLAGE_LIMIT = 9;

function cell(pin, onRemove) {
  const img = el("img", { src: pin.image_url, alt: pin.title, loading: "lazy", decoding: "async" });
  fadeIn(img);
  const node = el("div", { class: "collage-cell reveal" }, el("a", { class: "collage-link", href: `#/pin/${pin.id}`, "aria-label": pin.title }, img));
  const remove = el("button", { class: "cell-x", type: "button", "aria-label": "Hapus dari kolase" }, icon("close"));
  remove.addEventListener("click", onRemove);
  node.append(remove);
  return node;
}

function addSheet(ctx, board, existing) {
  const picks = new Set();
  const room = COLLAGE_LIMIT - existing.size;
  const counter = el("p", { class: "mono pad", text: `0 dari ${room} tempat tersisa` });
  const grid = el("div", { class: "pick-grid" }, loadingNode());
  const submit = el("button", { class: "btn wide", type: "button", text: "Tambahkan ke kolase" });
  submit.addEventListener("click", async () => {
    if (!picks.size) {
      toast("Pilih minimal satu pin.");
      return;
    }
    submit.disabled = true;
    try {
      for (const pinId of picks) {
        await api.call("POST", `/pins/${pinId}/save`, { board_id: board.id });
      }
      closeSheet();
      toast("Pin ditambahkan ke kolase.");
      ctx.refresh();
    } catch (err) {
      toast(err.message);
    } finally {
      submit.disabled = false;
    }
  });
  const pick = (pin, node) => {
    if (picks.has(pin.id)) {
      picks.delete(pin.id);
    } else if (picks.size < room) {
      picks.add(pin.id);
    } else {
      toast(`Kolase maksimal ${COLLAGE_LIMIT} pin.`);
      return;
    }
    node.classList.toggle("on", picks.has(pin.id));
    counter.textContent = `${picks.size} dari ${room} tempat tersisa`;
  };
  api
    .call("GET", "/saved")
    .then(({ items }) => {
      const free = items.filter((pin) => !existing.has(pin.id));
      if (!free.length) {
        grid.replaceChildren(el("p", { class: "pad mono", text: "Tidak ada pin lain di Disimpan." }));
        return;
      }
      grid.replaceChildren(
        ...free.map((pin) => {
          const node = el("button", { class: "pick-thumb", type: "button", "aria-label": pin.title }, el("img", { src: pin.image_url, alt: "" }));
          node.addEventListener("click", () => pick(pin, node));
          return node;
        }),
      );
    })
    .catch((err) => grid.replaceChildren(el("p", { class: "err", text: err.message })));
  return el("div", { class: "form" }, counter, grid, submit);
}

export async function viewBoard(ctx, route) {
  const id = route.params[0];
  const { board, items } = await api.call("GET", `/boards/${id}`);
  const isCollage = board.kind === "kolase";
  const editBtn = el("button", { class: "icon-btn", type: "button", "aria-label": "Ubah" }, icon("edit"));
  editBtn.addEventListener("click", () => openSheet(isCollage ? "Ubah kolase" : "Ubah papan", boardFormBody(board, () => ctx.refresh())));
  ctx.topbar({ title: board.name, left: ctx.back("#/disimpan"), actions: [editBtn] });
  const existing = new Set(items.map((pin) => pin.id));
  const header = el(
    "header",
    { class: "masthead reveal" },
    el("p", { class: "script", text: isCollage ? "kolase Anda" : "papan Anda" }),
    el("h2", { class: "display", text: board.name }),
    board.description ? el("p", { class: "lead", text: board.description }) : null,
    el("p", { class: "mono pad", text: `${items.length} pin · dibuat ${dateLabel(board.created_at)}` }),
  );
  let body;
  if (isCollage) {
    body = items.length
      ? el(
          "div",
          { class: "collage-grid" },
          items.map((pin) =>
            cell(pin, async () => {
              try {
                await api.call("DELETE", `/boards/${id}/pins/${pin.id}`);
                toast("Pin dihapus dari kolase.");
                ctx.refresh();
              } catch (err) {
                toast(err.message);
              }
            }),
          ),
        )
      : emptyState("kolase ini masih kosong", "Belum ada pin di kolase ini.", "Tambahkan pin dari Disimpan untuk mengisi kolase.");
  } else {
    body = items.length
      ? masonry(items)
      : emptyState("papan ini masih kosong", "Belum ada pin di papan ini.", "Simpan pin dari halamannya ke papan ini.", { label: "Jelajahi beranda", onClick: () => ctx.go("#/") });
  }
  const actions = el("div", { class: "pad form" });
  if (isCollage && items.length < COLLAGE_LIMIT) {
    const add = el("button", { class: "ghost-btn wide", type: "button" }, icon("plus"), "Tambah pin");
    add.addEventListener("click", () => openSheet("Tambah ke kolase", addSheet(ctx, board, existing)));
    actions.append(add);
  }
  const removeBtn = el("button", { class: "btn danger wide", type: "button" }, icon("trash"), isCollage ? "Hapus kolase" : "Hapus papan");
  removeBtn.addEventListener("click", () =>
    openSheet(
      isCollage ? "Hapus kolase?" : "Hapus papan?",
      confirmBody(
        isCollage ? "Kolase ini akan dihapus. Pin di dalamnya tetap ada di Pint." : "Papan ini akan dihapus. Pin di dalamnya tetap ada di Pint.",
        isCollage ? "Hapus kolase" : "Hapus papan",
        async () => {
          await api.call("DELETE", `/boards/${id}`);
          closeSheet();
          toast(isCollage ? "Kolase dihapus." : "Papan dihapus.");
          ctx.go("#/disimpan");
        },
      ),
    ),
  );
  actions.append(removeBtn);
  return el("section", { class: "stack" }, header, body, actions);
}

import { api } from "../api.js";
import { closeSheet, el, icon, openSheet, toast } from "../ui.js";
import { field, loadingNode } from "../widgets.js";
import { pinFormBody } from "./pin-form.js";

const COLLAGE_LIMIT = 9;

export function openCreateSheet(ctx) {
  const option = (label, iconName, onOpen) => {
    const node = el("button", { class: "create-opt", type: "button" }, el("span", { class: "create-ic" }, icon(iconName)), el("span", { class: "create-lb", text: label }));
    node.addEventListener("click", onOpen);
    return node;
  };
  openSheet(
    "Mulai berkreasi sekarang",
    el(
      "div",
      { class: "create-grid" },
      option("Pin", "pin", () => openSheet("Buat pin", pinFormBody(ctx))),
      option("Kolase", "collage", () => openSheet("Buat kolase", collageFormBody(ctx))),
      option("Papan", "board", () => openSheet("Buat papan", boardFormBody(null, () => ctx.refresh()))),
    ),
  );
}

export function boardFormBody(board, onDone) {
  const name = el("input", { name: "name", maxlength: "60", placeholder: "Nama papan", "aria-label": "Nama papan", value: board ? board.name : "" });
  const description = el(
    "textarea",
    { name: "description", maxlength: "160", rows: "3", placeholder: "Deskripsi singkat (opsional)", "aria-label": "Deskripsi papan" },
    board ? board.description : "",
  );
  const message = el("p", { class: "err", role: "alert" });
  const save = el("button", { class: "btn wide", type: "submit", text: board ? "Simpan perubahan" : "Buat papan" });
  const form = el("form", { class: "form", novalidate: true }, field("Nama papan", name), field("Deskripsi", description), message, save);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    save.disabled = true;
    try {
      const body = { name: name.value, description: description.value };
      const out = board ? await api.call("PATCH", `/boards/${board.id}`, body) : await api.call("POST", "/boards", body);
      closeSheet();
      toast(board ? "Perubahan disimpan." : "Papan dibuat.");
      if (onDone) onDone(out.board);
    } catch (err) {
      message.textContent = err.message;
    } finally {
      save.disabled = false;
    }
  });
  return form;
}

export function collageFormBody(ctx) {
  const picks = new Set();
  const name = el("input", { name: "name", maxlength: "60", placeholder: "Nama kolase", "aria-label": "Nama kolase" });
  const description = el("textarea", { name: "description", maxlength: "160", rows: "2", placeholder: "Deskripsi singkat (opsional)", "aria-label": "Deskripsi kolase" });
  const counter = el("p", { class: "mono pad", text: `0 dari ${COLLAGE_LIMIT} pin dipilih` });
  const message = el("p", { class: "err", role: "alert" });
  const grid = el("div", { class: "pick-grid" }, loadingNode());
  const save = el("button", { class: "btn wide", type: "submit", text: "Buat kolase" });
  const toggle = (pin, node) => {
    if (picks.has(pin.id)) {
      picks.delete(pin.id);
    } else if (picks.size < COLLAGE_LIMIT) {
      picks.add(pin.id);
    } else {
      toast(`Kolase maksimal ${COLLAGE_LIMIT} pin.`);
      return;
    }
    node.classList.toggle("on", picks.has(pin.id));
    node.setAttribute("aria-pressed", String(picks.has(pin.id)));
    counter.textContent = `${picks.size} dari ${COLLAGE_LIMIT} pin dipilih`;
  };
  api
    .call("GET", "/saved")
    .then(({ items }) => {
      if (!items.length) {
        grid.replaceChildren(el("p", { class: "pad mono", text: "Simpan pin dulu sebelum membuat kolase." }));
        return;
      }
      grid.replaceChildren(
        ...items.map((pin) => {
          const node = el("button", { class: "pick-thumb", type: "button", "aria-label": pin.title, "aria-pressed": "false" }, el("img", { src: pin.image_url, alt: "" }));
          node.addEventListener("click", () => toggle(pin, node));
          return node;
        }),
      );
    })
    .catch((err) => grid.replaceChildren(el("p", { class: "err", text: err.message })));
  const form = el("form", { class: "form", novalidate: true }, field("Nama kolase", name), field("Deskripsi", description), counter, grid, message, save);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    if (!picks.size) {
      message.textContent = "Pilih minimal satu pin.";
      return;
    }
    save.disabled = true;
    try {
      const { board } = await api.call("POST", "/boards", { name: name.value, description: description.value, kind: "kolase" });
      for (const pinId of picks) {
        await api.call("POST", `/pins/${pinId}/save`, { board_id: board.id });
      }
      closeSheet();
      toast("Kolase dibuat.");
      ctx.go(`#/papan/${board.id}`);
    } catch (err) {
      message.textContent = err.message;
    } finally {
      save.disabled = false;
    }
  });
  return form;
}

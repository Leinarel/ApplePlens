import { api } from "../api.js";
import { el, icon, openSheet, setSheetBody, toast } from "../ui.js";
import { errorNode, loadingNode } from "../widgets.js";

export function openSaveSheet(pin, onChange) {
  openSheet("Simpan ke papan", loadingNode());
  load(pin, onChange);
}

async function load(pin, onChange) {
  try {
    const [pinData, boards] = await Promise.all([api.call("GET", `/pins/${pin.id}`), api.call("GET", "/boards?kind=papan")]);
    setSheetBody(buildBody(pin, new Set(pinData.board_ids), boards.items, onChange));
  } catch (err) {
    setSheetBody(errorNode(err.message));
  }
}

function buildBody(pin, saved, boards, onChange) {
  const notify = () => onChange(saved.size);
  const rows = boards.length
    ? boards.map((board) => boardRow(pin, board, saved, notify))
    : [el("p", { class: "pad mono", text: "Belum ada papan. Buat papan pertama di bawah." })];
  const nameInput = el("input", { maxlength: "60", placeholder: "Nama papan baru", "aria-label": "Nama papan baru" });
  const createBtn = el("button", { class: "ghost-btn wide", type: "button" }, icon("plus"), "Buat papan dan simpan");
  createBtn.addEventListener("click", async () => {
    const name = nameInput.value.trim();
    if (name.length < 2) {
      toast("Nama papan minimal 2 karakter.");
      return;
    }
    createBtn.disabled = true;
    try {
      const { board } = await api.call("POST", "/boards", { name });
      await api.call("POST", `/pins/${pin.id}/save`, { board_id: board.id });
      saved.add(board.id);
      notify();
      toast(`Disimpan ke ${board.name}.`);
      load(pin, onChange);
    } catch (err) {
      toast(err.message);
      createBtn.disabled = false;
    }
  });
  return el("div", { class: "pick" }, rows, el("div", { class: "pad form" }, nameInput, createBtn));
}

function boardRow(pin, board, saved, notify) {
  const on = () => saved.has(board.id);
  const sw = el("span", { class: "switch" + (on() ? " on" : ""), "aria-hidden": "true" }, el("i"));
  const row = el("button", { class: "pick-row", type: "button", "aria-pressed": String(on()) }, el("span", { text: board.name }), sw);
  row.addEventListener("click", async () => {
    row.disabled = true;
    try {
      if (on()) {
        await api.call("DELETE", `/boards/${board.id}/pins/${pin.id}`);
        saved.delete(board.id);
      } else {
        await api.call("POST", `/pins/${pin.id}/save`, { board_id: board.id });
        saved.add(board.id);
      }
      sw.classList.toggle("on", on());
      row.setAttribute("aria-pressed", String(on()));
      notify();
    } catch (err) {
      toast(err.message);
    } finally {
      row.disabled = false;
    }
  });
  return row;
}

import { api } from "../api.js";
import { CATEGORIES } from "../shared/rules.js";
import { el, icon, masonry, reveal, shuffled } from "../ui.js";
import { chipRow, emptyState, errorNode, loadingNode, masthead } from "../widgets.js";

export async function viewFeed(ctx) {
  let category = "Semua";
  let shuffle = false;
  let seq = 0;
  const grid = el("div", { class: "feed-grid" });
  const chips = chipRow(["Semua", ...CATEGORIES], category, (name) => {
    category = name;
    paint();
  });
  const shuffleBtn = el("button", { class: "icon-btn", type: "button", "aria-label": "Acak ide" }, icon("shuffle"));
  shuffleBtn.addEventListener("click", () => {
    shuffle = !shuffle;
    shuffleBtn.classList.toggle("on", shuffle);
    paint();
  });
  ctx.topbar({ title: "Untuk Anda", actions: [shuffleBtn] });
  const paint = async () => {
    const mine = ++seq;
    grid.replaceChildren(loadingNode());
    try {
      const qs = category === "Semua" ? "" : `?category=${encodeURIComponent(category)}`;
      const { items } = await api.call("GET", `/feed${qs}`);
      if (mine !== seq) return;
      chips.hidden = !items.length && category === "Semua";
      if (items.length) {
        const list = shuffle ? shuffled(items, Date.now()) : items;
        grid.replaceChildren(masthead("untuk Anda hari ini", "Pilih ide yang ingin Anda kembangkan."), masonry(list));
      } else if (category === "Semua") {
        grid.replaceChildren(emptyState("ruang ini masih kosong", "Belum ada postingan.", "Foto yang diunggah pengguna akan tampil di sini.", { label: "Buat pin pertama", onClick: () => ctx.openCreate() }));
      } else {
        grid.replaceChildren(el("p", { class: "meta mono", text: "Belum ada pin di kategori ini." }));
      }
      reveal(grid);
    } catch (err) {
      if (mine === seq) grid.replaceChildren(errorNode(err.message));
    }
  };
  paint();
  return el("section", { class: "stack" }, chips, grid);
}

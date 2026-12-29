import { api } from "../api.js";
import { closeSheet, el, openSheet, setSheetBody, toast } from "../ui.js";
import { confirmBody, errorNode, loadingNode, menuRow } from "../widgets.js";
import { openSaveSheet } from "./save-sheet.js";

async function sharePin(pin) {
  const url = `${location.origin}${location.pathname}#/pin/${pin.id}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: pin.title, url });
    } else {
      await navigator.clipboard.writeText(url);
      toast("Tautan pin disalin.");
    }
  } catch (err) {
    if (err && err.name !== "AbortError") toast("Gagal membagikan pin.");
  }
}

async function downloadPin(pin) {
  const base = String(pin.title || "pin").normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "pin";
  try {
    const res = await fetch(pin.image_url);
    if (!res.ok) throw new Error("gagal mengunduh");
    const blob = await res.blob();
    const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg").replace("svg+xml", "svg");
    const url = URL.createObjectURL(blob);
    const link = el("a", { href: url, download: `${base}.${ext}` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast("Unduhan dimulai.");
  } catch {
    window.open(pin.image_url, "_blank", "noopener");
    toast("Gambar dibuka di tab baru. Simpan dari sana.");
  }
}

function askDelete(pin, ctx, options) {
  openSheet(
    "Hapus pin?",
    confirmBody("Pin ini akan dihapus dari semua papan dan kolase.", "Hapus pin", async () => {
      await api.call("DELETE", `/pins/${pin.id}`);
      closeSheet();
      toast("Pin dihapus.");
      if (options.onDelete) options.onDelete();
      else ctx.go("#/");
    }),
  );
}

function actionsBody(pin, state, ctx, options) {
  const redraw = () => setSheetBody(actionsBody(pin, state, ctx, options));
  const rows = [
    menuRow(state.liked ? `Batal suka · ${state.likes}` : `Suka · ${state.likes}`, "heart", async () => {
      try {
        const out = await api.call("POST", `/pins/${pin.id}/like`);
        state.liked = out.liked;
        state.likes = out.likes;
        redraw();
      } catch (err) {
        toast(err.message);
      }
    }),
    menuRow("Simpan ke papan", "bookmark", () => {
      closeSheet();
      openSaveSheet(pin, () => undefined);
    }),
  ];
  if (options.showOpen) {
    rows.push(
      menuRow("Buka pin", "chevron", () => {
        closeSheet();
        ctx.go(`#/pin/${pin.id}`);
      }),
    );
  }
  rows.push(
    menuRow("Bagikan", "share", () => {
      closeSheet();
      sharePin(pin);
    }),
    menuRow("Unduh gambar", "download", () => {
      closeSheet();
      downloadPin(pin);
    }),
  );
  if (state.author && !state.mine) {
    rows.push(
      menuRow(`Lihat profil @${state.author.username}`, "user", () => {
        closeSheet();
        ctx.go(`#/pengguna/${state.author.username}`);
      }),
    );
  }
  if (state.mine) {
    rows.push(menuRow("Hapus pin", "trash", () => askDelete(pin, ctx, options)));
  }
  return el("div", { class: "pick" }, rows);
}

export async function openPinActions(pin, ctx, options = {}) {
  openSheet(pin.title, el("div", { class: "pick" }, loadingNode()));
  try {
    const data = await api.call("GET", `/pins/${pin.id}`);
    const state = { liked: data.liked, likes: data.likes, mine: data.pin.is_mine, author: data.pin.author };
    setSheetBody(actionsBody(pin, state, ctx, options));
  } catch (err) {
    setSheetBody(errorNode(err.message));
  }
}

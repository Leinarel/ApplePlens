import { api } from "../api.js";
import { CATEGORIES } from "../shared/rules.js";
import { closeSheet, el, toast } from "../ui.js";
import { field } from "../widgets.js";

const IMAGE_ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function probeAspect(url) {
  return new Promise((resolve, reject) => {
    const probe = new Image();
    probe.addEventListener("load", () => {
      if (!probe.naturalWidth || !probe.naturalHeight) {
        reject(new Error("Foto tidak bisa dibaca."));
        return;
      }
      resolve(probe.naturalWidth / probe.naturalHeight);
    });
    probe.addEventListener("error", () => reject(new Error("Foto tidak bisa dibaca.")));
    probe.src = url;
  });
}

function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const dataUrl = String(reader.result);
      resolve(dataUrl.slice(dataUrl.indexOf(",") + 1));
    });
    reader.addEventListener("error", () => reject(new Error("Berkas gagal dibaca.")));
    reader.readAsDataURL(file);
  });
}

function cleanMeta(meta) {
  return Object.fromEntries(Object.entries(meta).filter(([, value]) => value !== ""));
}

export function pinFormBody(ctx) {
  const state = { file: null, aspect: 0.75 };
  const remote = api.mode === "supabase";
  const message = el("p", { class: "err", role: "alert" });
  const input = el("input", { type: "file", accept: IMAGE_ACCEPT.join(","), class: "sr", "aria-label": "Pilih foto" });
  const zone = el(
    "label",
    { class: "drop-zone", tabindex: "0" },
    el("span", { class: "mono", text: `Pilih foto · JPG, PNG, WEBP, GIF · ${api.limits.maxUploadBytes ? "maks " + api.limits.maxUploadLabel : "tanpa batas ukuran dari aplikasi"}` }),
    input,
  );
  input.addEventListener("change", async () => {
    message.textContent = "";
    const picked = input.files && input.files[0];
    if (!picked) return;
    if (!IMAGE_ACCEPT.includes(picked.type)) {
      message.textContent = "Format foto harus JPG, PNG, WEBP, atau GIF.";
      input.value = "";
      return;
    }
    const limit = api.limits.maxUploadBytes;
    if (limit && picked.size > limit) {
      message.textContent = remote
        ? `Ukuran foto maksimal ${api.limits.maxUploadLabel}.`
        : `Mode demo hanya menerima berkas sampai ${api.limits.maxUploadLabel}. Hubungkan Supabase untuk batas lebih besar.`;
      input.value = "";
      return;
    }
    try {
      const url = URL.createObjectURL(picked);
      state.aspect = await probeAspect(url);
      state.file = picked;
      zone.replaceChildren(el("img", { src: url, alt: "Pratinjau pin" }), input);
    } catch (err) {
      state.file = null;
      message.textContent = err.message;
    }
  });
  const title = el("input", { name: "title", maxlength: "80", placeholder: "Judul pin", "aria-label": "Judul" });
  const description = el("textarea", { name: "description", maxlength: "500", rows: "3", placeholder: "Ceritakan tentang pin ini", "aria-label": "Deskripsi" });
  const category = el("select", { name: "category", "aria-label": "Kategori" }, CATEGORIES.map((name) => el("option", { value: name, text: name })));
  const link = el("input", { name: "link", type: "url", maxlength: "500", placeholder: "https://… (opsional)", inputmode: "url", "aria-label": "Tautan" });
  const board = el("select", { name: "board", "aria-label": "Simpan ke papan" }, el("option", { value: "", text: "Tanpa papan" }));
  api
    .call("GET", "/boards?kind=papan")
    .then(({ items }) => board.append(...items.map((entry) => el("option", { value: entry.id, text: entry.name }))))
    .catch(() => undefined);
  const submit = el("button", { class: "btn wide", type: "submit", text: "Terbitkan pin" });
  const form = el(
    "form",
    { class: "form", novalidate: true },
    zone,
    field("Judul", title),
    field("Deskripsi", description),
    field("Kategori", category),
    field("Tautan", link),
    field("Simpan ke papan", board),
    message,
    submit,
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    if (!state.file) {
      message.textContent = "Pilih foto terlebih dahulu.";
      return;
    }
    submit.disabled = true;
    submit.textContent = "Mengunggah…";
    try {
      const meta = cleanMeta({
        title: title.value,
        description: description.value,
        category: category.value,
        link: link.value,
        aspect_ratio: String(Math.min(5, Math.max(0.2, state.aspect))),
        board_id: board.value,
      });
      const { pin } = remote
        ? await api.upload(state.file, meta)
        : await api.call("POST", "/pins", { ...meta, aspect_ratio: Number(meta.aspect_ratio), image_base64: await readAsBase64(state.file) });
      closeSheet();
      toast("Pin diterbitkan.");
      ctx.go(`#/pin/${pin.id}`);
    } catch (err) {
      message.textContent = err.message;
      submit.disabled = false;
      submit.textContent = "Terbitkan pin";
    }
  });
  return form;
}

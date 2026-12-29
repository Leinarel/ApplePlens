import { api } from "../api.js";
import { closeSheet, el, icon, setThemePref, themePref, toast } from "../ui.js";
import { avatarNode, coverNode, field, prose, switchRow } from "../widgets.js";
import { HELP_PAGES } from "../content.js";

const IMAGE_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const VIDEO_MIME = ["video/mp4", "video/quicktime", "video/webm"];

export function themeBody(ctx) {
  const current = themePref();
  return el(
    "div",
    { class: "pick" },
    [
      ["system", "Ikuti sistem"],
      ["light", "Terang"],
      ["dark", "Gelap"],
    ].map(([value, label]) => {
      const row = el("button", { class: "pick-row", type: "button" }, el("span", { text: label }), current === value ? icon("check") : null);
      row.addEventListener("click", () => {
        setThemePref(value);
        closeSheet();
        ctx.refresh();
      });
      return row;
    }),
  );
}

export function notifBody(settings) {
  return el(
    "div",
    { class: "pick" },
    switchRow("Suka", "Saat ada yang menyukai pin Anda", settings.notify_suka, (value) => api.call("PATCH", "/me/settings", { notify_suka: value })),
    switchRow("Simpan", "Saat ada yang menyimpan pin Anda", settings.notify_simpan, (value) => api.call("PATCH", "/me/settings", { notify_simpan: value })),
  );
}

export function helpBody(key) {
  return prose(HELP_PAGES[key].paras);
}

export function passwordBody() {
  const current = el("input", { name: "current", type: "password", autocomplete: "current-password", maxlength: "72", "aria-label": "Kata sandi sekarang" });
  const next = el("input", { name: "next", type: "password", autocomplete: "new-password", maxlength: "72", "aria-label": "Kata sandi baru" });
  const again = el("input", { name: "again", type: "password", autocomplete: "new-password", maxlength: "72", "aria-label": "Ulangi kata sandi baru" });
  const save = el("button", { class: "btn wide", type: "submit", text: "Perbarui kata sandi" });
  const message = el("p", { class: "err", role: "alert" });
  const form = el(
    "form",
    { class: "form", novalidate: true },
    field("Kata sandi sekarang", current),
    field("Kata sandi baru", next),
    field("Ulangi kata sandi baru", again),
    message,
    save,
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    if (next.value !== again.value) {
      message.textContent = "Ulangi kata sandi baru dengan benar.";
      return;
    }
    save.disabled = true;
    try {
      await api.call("POST", "/me/password", { current: current.value, next: next.value });
      closeSheet();
      toast("Kata sandi diperbarui.");
    } catch (err) {
      message.textContent = err.message;
    } finally {
      save.disabled = false;
    }
  });
  return form;
}

function downloadJson(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = el("a", { href: url, download: "pint-data.json" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function privacyBody(ctx) {
  const exportBtn = el("button", { class: "ghost-btn wide", type: "button" }, icon("download"), "Ekspor data saya");
  exportBtn.addEventListener("click", async () => {
    exportBtn.disabled = true;
    try {
      downloadJson(await api.call("GET", "/me/export"));
      toast("Ekspor data dimulai.");
    } catch (err) {
      toast(err.message);
    } finally {
      exportBtn.disabled = false;
    }
  });
  const password = el("input", { name: "password", type: "password", autocomplete: "current-password", maxlength: "72", "aria-label": "Kata sandi untuk hapus akun" });
  const message = el("p", { class: "err", role: "alert" });
  const deleteBtn = el("button", { class: "btn danger wide", type: "button" }, icon("trash"), "Hapus akun dan semua data");
  deleteBtn.addEventListener("click", async () => {
    message.textContent = "";
    deleteBtn.disabled = true;
    try {
      await api.call("DELETE", "/me", { password: password.value });
      closeSheet();
      toast("Akun dan data dihapus.");
      ctx.forget();
    } catch (err) {
      message.textContent = err.message;
      deleteBtn.disabled = false;
    }
  });
  return el(
    "div",
    { class: "form" },
    el("p", { class: "lead", text: "Ekspor menghasilkan berkas JSON berisi profil, papan, kolase, pin Anda, dan aktivitas. Kata sandi tidak ikut diekspor." }),
    exportBtn,
    field("Kata sandi untuk hapus akun", password),
    message,
    deleteBtn,
  );
}

function limitNote() {
  return api.limits.maxUploadBytes ? `maks ${api.limits.maxUploadLabel}` : "tanpa batas ukuran dari aplikasi";
}

function mediaPicker(kind, user, onChange) {
  const isAvatar = kind === "avatar";
  const title = isAvatar ? "Foto profil" : "Banner";
  const hint = isAvatar ? "JPG, PNG, WEBP, atau GIF" : "Foto (JPG, PNG, WEBP, GIF) atau video (MP4, MOV, WEBM)";
  const allowed = isAvatar ? IMAGE_MIME : IMAGE_MIME.concat(VIDEO_MIME);
  const state = { current: user };
  const preview = el("div", { class: isAvatar ? "media-preview round" : "media-preview wide" });
  const note = el("p", { class: "media-note mono", text: `${hint} · ${limitNote()}` });
  const error = el("p", { class: "err", role: "alert" });
  const fill = el("span", { class: "upload-fill" });
  const track = el("span", { class: "upload-track", hidden: true }, fill);
  const input = el("input", {
    type: "file",
    accept: allowed.join(","),
    class: "sr-only",
    tabindex: "-1",
    "aria-label": `Pilih ${title.toLowerCase()} dari galeri`,
  });
  const pick = el("button", { class: "ghost-btn", type: "button" }, icon("plus"), "Pilih dari galeri");
  const drop = el("button", { class: "ghost-btn", type: "button" }, icon("trash"), "Hapus");

  const hasMedia = () => (isAvatar ? Boolean(state.current.avatar_url) : Boolean(state.current.banner_url));

  const render = () => {
    preview.replaceChildren(isAvatar ? avatarNode(state.current, "xl") : coverNode(state.current, "cover cover-sheet"));
    drop.hidden = !hasMedia();
  };

  const setBusy = (on) => {
    pick.disabled = on;
    drop.disabled = on;
    track.hidden = !on;
    if (!on) {
      fill.style.width = "0%";
      note.textContent = `${hint} · ${limitNote()}`;
    }
  };

  const setProgress = (percent) => {
    fill.style.width = `${percent}%`;
    note.textContent = `Mengunggah ${percent}%`;
  };

  const problemOf = (file) => {
    if (!allowed.includes(file.type)) {
      return isAvatar
        ? "Foto profil harus JPG, PNG, WEBP, atau GIF."
        : "Banner harus berupa foto (JPG, PNG, WEBP, GIF) atau video (MP4, MOV, WEBM).";
    }
    const max = api.limits.maxUploadBytes;
    if (max && file.size > max) return `Ukuran berkas maksimal ${api.limits.maxUploadLabel}.`;
    return "";
  };

  const apply = (updated) => {
    state.current = { ...state.current, ...updated };
    render();
    if (onChange) onChange(updated);
  };

  pick.addEventListener("click", () => input.click());

  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    input.value = "";
    error.textContent = "";
    if (!file) return;
    const problem = problemOf(file);
    if (problem) {
      error.textContent = problem;
      return;
    }
    setBusy(true);
    try {
      const out = await api.uploadMedia(kind, file, setProgress);
      apply(out.user);
      toast(isAvatar ? "Foto profil diperbarui." : "Banner diperbarui.");
    } catch (err) {
      error.textContent = err.message || "Unggah gagal.";
    } finally {
      setBusy(false);
    }
  });

  drop.addEventListener("click", async () => {
    error.textContent = "";
    setBusy(true);
    try {
      const out = await api.call("DELETE", `/me/media/${kind}`);
      apply(out.user);
      toast(isAvatar ? "Foto profil dihapus." : "Banner dihapus.");
    } catch (err) {
      error.textContent = err.message || "Hapus gagal.";
    } finally {
      setBusy(false);
    }
  });

  render();
  return el(
    "div",
    { class: "media-block" },
    el("div", { class: "media-head" }, el("h3", { class: "media-title", text: title })),
    preview,
    note,
    track,
    el("div", { class: "media-row" }, pick, drop, input),
    error,
  );
}

export function profileFormBody(user, onDone) {
  const name = el("input", { name: "name", maxlength: "40", placeholder: "Nama lengkap", "aria-label": "Nama lengkap", value: user.name });
  const bio = el("textarea", { name: "bio", maxlength: "160", rows: "3", placeholder: "Bio singkat", "aria-label": "Bio" }, user.bio || "");
  const save = el("button", { class: "btn wide", type: "submit", text: "Simpan profil" });
  const message = el("p", { class: "err", role: "alert" });
  const form = el("form", { class: "form", novalidate: true }, field("Nama lengkap", name), field("Bio", bio), message, save);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    save.disabled = true;
    try {
      const out = await api.call("PATCH", "/me", { name: name.value, bio: bio.value });
      closeSheet();
      toast("Profil diperbarui.");
      if (onDone) onDone(out.user);
    } catch (err) {
      message.textContent = err.message;
    } finally {
      save.disabled = false;
    }
  });
  const media = el("div", { class: "media-set" }, mediaPicker("avatar", user, onDone), mediaPicker("banner", user, onDone));
  return el("div", { class: "form-stack" }, media, form);
}

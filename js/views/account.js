import { api } from "../api.js";
import { el, icon, openSheet, themePref, toast } from "../ui.js";
import { avatarNode, group, infoRow, navRow, switchRow } from "../widgets.js";
import { HELP_PAGES } from "../content.js";
import { helpBody, notifBody, passwordBody, privacyBody, profileFormBody, themeBody } from "./account-sheets.js";

const HELP_ORDER = ["bantuan", "syarat", "privasi", "tentang"];

export async function viewAccount(ctx) {
  const [{ user, settings }, accounts] = await Promise.all([api.call("GET", "/me"), api.accounts()]);
  ctx.topbar({ title: "Akun Anda", left: ctx.back("#/disimpan") });
  const pref = themePref();
  const themeText = pref === "dark" ? "Gelap" : pref === "light" ? "Terang" : "Ikuti sistem";
  const userRow = el(
    "button",
    { class: "prow", type: "button" },
    avatarNode(user),
    el("span", { class: "srow-main" }, el("span", { class: "srow-label", text: user.name }), el("span", { class: "srow-desc", text: `Lihat profil · @${user.username}` })),
    icon("chevron"),
  );
  userRow.addEventListener("click", () => ctx.go("#/profil"));
  const refreshUser = (next) => {
    ctx.setUser(next);
    ctx.refresh();
  };
  return el(
    "section",
    { class: "settings" },
    userRow,
    group("Pengaturan"),
    navRow("Manajemen akun", "Foto, banner, nama lengkap, dan bio", () => openSheet("Manajemen akun", profileFormBody(user, refreshUser))),
    switchRow("Visibilitas profil", "Profil privat hanya terlihat oleh Anda", settings.is_private, (value) => api.call("PATCH", "/me/settings", { is_private: value })),
    navRow("Tampilan", themeText, () => openSheet("Tampilan", themeBody(ctx))),
    navRow("Notifikasi", "Suka dan simpan", () => openSheet("Notifikasi", notifBody(settings))),
    navRow("Privasi dan data", "Ekspor atau hapus data", () => openSheet("Privasi dan data", privacyBody(ctx))),
    navRow("Keamanan", "Ganti kata sandi", () => openSheet("Keamanan", passwordBody())),
    group("Dukungan"),
    ...HELP_ORDER.map((key) => navRow(HELP_PAGES[key].title, "", () => openSheet(HELP_PAGES[key].title, helpBody(key)))),
    group("Aplikasi"),
    infoRow("Mode aplikasi", api.mode === "supabase" ? "Terhubung ke Supabase" : "Mode demo: data di browser ini"),
    group("Sesi"),
    navRow("Hapus akun", "Hapus akun ini beserta semua datanya", () => openSheet("Privasi dan data", privacyBody(ctx)), icon("trash")),
    navRow("Keluar akun", "Keluar dari akun ini di perangkat", () => ctx.logout(), icon("logout")),
    navRow("Tambahkan akun", "Masuk atau buat akun lain di perangkat ini", () => ctx.addAccount(), icon("plus")),
    ...(accounts.some((account) => !account.active) ? [group("Beralih akun")] : []),
    ...accounts.filter((account) => !account.active).map((account) =>
      navRow(`@${account.username}`, account.name, async () => {
        try {
          await ctx.switchAccount(account.id);
        } catch (err) {
          toast(err.message);
        }
      }, avatarNode(account)),
    ),
  );
}

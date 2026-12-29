import { api } from "../api.js";
import { el, icon, isDark, setThemePref } from "../ui.js";
import { field } from "../widgets.js";

function runAuth(message, button, action, ctx) {
  message.textContent = "";
  button.disabled = true;
  return action()
    .then((out) => ctx.signedIn(out))
    .catch((err) => {
      message.textContent = err.message || "Permintaan gagal.";
    })
    .finally(() => {
      button.disabled = false;
    });
}

export function viewAuth(ctx) {
  const message = el("p", { class: "err", role: "alert" });
  const themeBtn = el("button", { class: "icon-btn", type: "button", "aria-label": "Ganti tema" }, icon(isDark() ? "sun" : "moon"));
  themeBtn.addEventListener("click", () => {
    setThemePref(isDark() ? "light" : "dark");
    themeBtn.replaceChildren(icon(isDark() ? "sun" : "moon"));
  });
  const tabLogin = el("button", { class: "seg-btn on", type: "button", role: "tab", "aria-selected": "true", text: "Masuk" });
  const tabSignup = el("button", { class: "seg-btn", type: "button", role: "tab", "aria-selected": "false", text: "Daftar" });
  const loginBtn = el("button", { class: "btn wide", type: "submit", text: "Masuk" });
  const signupBtn = el("button", { class: "btn wide", type: "submit", text: "Buat akun" });
  const loginForm = el(
    "form",
    { class: "form", novalidate: true },
    field("Nama pengguna", el("input", { name: "username", autocomplete: "username", maxlength: "20", required: true })),
    field("Kata sandi", el("input", { name: "password", type: "password", autocomplete: "current-password", maxlength: "72", required: true })),
    loginBtn,
  );
  const signupForm = el(
    "form",
    { class: "form", novalidate: true, hidden: true },
    field("Nama pengguna", el("input", { name: "username", autocomplete: "username", maxlength: "20", required: true })),
    field("Nama lengkap", el("input", { name: "name", autocomplete: "name", maxlength: "40", required: true })),
    field("Kata sandi", el("input", { name: "password", type: "password", autocomplete: "new-password", maxlength: "72", required: true })),
    field("Ulangi kata sandi", el("input", { name: "again", type: "password", autocomplete: "new-password", maxlength: "72", required: true })),
    signupBtn,
  );
  const show = (login) => {
    loginForm.hidden = !login;
    signupForm.hidden = login;
    tabLogin.classList.toggle("on", login);
    tabSignup.classList.toggle("on", !login);
    tabLogin.setAttribute("aria-selected", String(login));
    tabSignup.setAttribute("aria-selected", String(!login));
    message.textContent = "";
  };
  tabLogin.addEventListener("click", () => show(true));
  tabSignup.addEventListener("click", () => show(false));
  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(loginForm);
    runAuth(message, loginBtn, () => api.call("POST", "/auth/login", { username: data.get("username"), password: data.get("password") }), ctx);
  });
  signupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(signupForm);
    if (data.get("password") !== data.get("again")) {
      message.textContent = "Ulangi kata sandi dengan benar.";
      return;
    }
    runAuth(
      message,
      signupBtn,
      () => api.call("POST", "/auth/register", { name: data.get("name"), username: data.get("username"), password: data.get("password") }),
      ctx,
    );
  });
  const note = api.mode === "demo" ? "Mode demo: data disimpan di browser ini, bukan di server." : "Kata sandi di-hash sebelum disimpan.";
  return el(
    "section",
    { class: "auth" },
    el("div", { class: "auth-top" }, themeBtn),
    el("header", { class: "auth-head" }, el("p", { class: "script", text: "ide-ide yang menyala pelan-pelan" }), el("h1", { class: "brand", text: "Pint" })),
    el("div", { class: "seg", role: "tablist" }, tabLogin, tabSignup),
    loginForm,
    signupForm,
    message,
    el("p", { class: "fine mono", text: note }),
  );
}

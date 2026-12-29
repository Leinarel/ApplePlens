const P = {
  home: '<path d="M3 11 12 4l9 7v8a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  shuffle: '<path d="M3 7h3c4 0 5 10 9 10h3M3 17h3c1.5 0 2.5-1.5 3.3-3.5M15 7h6M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  logout: '<path d="M9 21H5V3h4M16 17l5-5-5-5M21 12H9"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  pin: '<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/>',
  board: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 12h18M12 12v9"/>',
  collage: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  filter: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
};

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "text") node.textContent = String(value);
    else if (key === "class") node.className = value;
    else if (key === "style") Object.assign(node.style, value);
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ic");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = P[name] || "";
  return svg;
}

const io =
  typeof IntersectionObserver === "function"
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("in");
              io.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.08, rootMargin: "0px 0px -4% 0px" },
      )
    : null;

export function reveal(root) {
  if (!root) return;
  for (const node of root.querySelectorAll(".reveal")) {
    if (io) io.observe(node);
    else node.classList.add("in");
  }
}

export function fadeIn(img) {
  img.addEventListener("load", () => img.classList.add("ok"), { once: true });
  img.addEventListener("error", () => img.classList.add("ok"), { once: true });
}

let toastTimer = 0;
export function toast(message) {
  const node = document.getElementById("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 2800);
}

export function openSheet(title, content) {
  document.getElementById("sheetTitle").textContent = title;
  setSheetBody(content);
  document.getElementById("sheet").classList.add("open");
  document.getElementById("scrim").classList.add("open");
  document.getElementById("sheet").setAttribute("aria-hidden", "false");
}

export function setSheetBody(content) {
  const body = document.getElementById("sheetBody");
  body.replaceChildren(content);
  document.getElementById("sheet").scrollTop = 0;
  reveal(body);
}

export function closeSheet() {
  document.getElementById("sheet").classList.remove("open");
  document.getElementById("scrim").classList.remove("open");
  document.getElementById("sheet").setAttribute("aria-hidden", "true");
}

export function sheetOpen() {
  return document.getElementById("sheet").classList.contains("open");
}

export function tile(pin, delay = 0) {
  const img = el("img", { src: pin.image_url, alt: pin.title, loading: "lazy", decoding: "async" });
  fadeIn(img);
  const ratio = pin.aspect_ratio > 0 ? pin.aspect_ratio : 0.75;
  const dots = el("button", { class: "dots", type: "button", "aria-label": "Opsi pin" }, "•••");
  dots.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    document.dispatchEvent(new CustomEvent("pint:pin-menu", { detail: { pin } }));
  });
  const node = el(
    "article",
    { class: "pin reveal" },
    el("a", { class: "pin-link", href: `#/pin/${pin.id}`, "aria-label": pin.title }, el("div", { class: "pin-img", style: { aspectRatio: String(ratio) } }, img)),
    el("div", { class: "pin-meta" }, el("a", { class: "pin-title", href: `#/pin/${pin.id}`, text: pin.title }), dots),
  );
  node.style.transitionDelay = `${Math.min(delay, 490)}ms`;
  return node;
}

export function masonry(pins) {
  return el("div", { class: "masonry" }, pins.map((pin, index) => tile(pin, (index % 8) * 70)));
}

export function shuffled(list, seed) {
  const out = list.slice();
  let state = seed % 2147483646 || 1;
  for (let i = out.length - 1; i > 0; i -= 1) {
    state = (state * 48271) % 2147483647;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function timeAgo(iso) {
  const minutes = (Date.now() - new Date(iso).getTime()) / 60000;
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${Math.floor(minutes)} mnt lalu`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} jam lalu`;
  if (minutes < 43200) return `${Math.floor(minutes / 1440)} hari lalu`;
  return dateLabel(iso);
}

export function dateLabel(iso) {
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

export function safeHref(value) {
  try {
    const parsed = new URL(String(value || ""));
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

export const initialOf = (user) => {
  const name = String((user && user.name) || "").trim();
  return (name.charAt(0) || "P").toUpperCase();
};

const THEME_KEY = "pint-theme";
let themeFallback = "";

export function themePref() {
  try {
    return window.localStorage.getItem(THEME_KEY) || themeFallback || "system";
  } catch {
    return themeFallback || "system";
  }
}

export function isDark() {
  return document.documentElement.dataset.theme === "dark";
}

export function applyTheme() {
  const pref = themePref();
  const dark = pref === "dark" || (pref !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function setThemePref(value) {
  themeFallback = value;
  try {
    window.localStorage.setItem(THEME_KEY, value);
  } catch {
    applyTheme();
    return;
  }
  applyTheme();
}

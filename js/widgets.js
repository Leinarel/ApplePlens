import { closeSheet, el, fadeIn, icon, initialOf, toast } from "./ui.js";

export function field(label, control) {
  return el("label", { class: "field" }, el("span", { class: "field-label", text: label }), control);
}

export function loadingNode() {
  return el("p", { class: "loading mono", text: "Memuat…" });
}

export function errorNode(message) {
  return el("p", { class: "meta mono err-text", text: message || "Terjadi kesalahan. Coba lagi sebentar." });
}

export function group(label) {
  return el("p", { class: "group", text: label });
}

export function masthead(kicker, title) {
  return el("header", { class: "masthead reveal" }, el("p", { class: "script", text: kicker }), el("h2", { class: "display", text: title }));
}

export function emptyState(kicker, title, body, action = null) {
  return el(
    "section",
    { class: "empty-state reveal" },
    el("span", { class: "empty-mark", "aria-hidden": "true" }, icon("pin")),
    el("p", { class: "script", text: kicker }),
    el("h2", { class: "empty-title", text: title }),
    el("p", { class: "empty-text", text: body }),
    action ? el("button", { class: "btn", type: "button", onclick: action.onClick }, icon("plus"), action.label) : null,
  );
}

export function segTabs(items, active, onPick, extra = "") {
  const buttons = items.map(([key, label]) => {
    const node = el("button", { class: "seg-btn" + (key === active ? " on" : ""), type: "button", role: "tab", "aria-selected": String(key === active), text: label });
    node.dataset.key = key;
    node.addEventListener("click", () => {
      for (const other of buttons) {
        const on = other.dataset.key === key;
        other.classList.toggle("on", on);
        other.setAttribute("aria-selected", String(on));
      }
      onPick(key);
    });
    return node;
  });
  return el("div", { class: extra ? `seg ${extra}` : "seg", role: "tablist" }, buttons);
}

export function chipRow(names, active, onPick) {
  const chips = names.map((name) => {
    const node = el("button", { class: "chip" + (name === active ? " on" : ""), type: "button", text: name, "aria-pressed": String(name === active) });
    node.dataset.key = name;
    node.addEventListener("click", () => {
      for (const other of chips) {
        const on = other.dataset.key === name;
        other.classList.toggle("on", on);
        other.setAttribute("aria-pressed", String(on));
      }
      onPick(name);
    });
    return node;
  });
  return el("div", { class: "chips" }, chips);
}

export function switchRow(label, desc, initial, onToggle) {
  let on = Boolean(initial);
  const sw = el("span", { class: "switch" + (on ? " on" : ""), "aria-hidden": "true" }, el("i"));
  const row = el(
    "button",
    { class: "srow", type: "button", role: "switch", "aria-checked": String(on) },
    el("span", { class: "srow-main" }, el("span", { class: "srow-label", text: label }), el("span", { class: "srow-desc", text: desc })),
    sw,
  );
  row.addEventListener("click", async () => {
    row.disabled = true;
    try {
      const next = !on;
      await onToggle(next);
      on = next;
      sw.classList.toggle("on", on);
      row.setAttribute("aria-checked", String(on));
    } catch (err) {
      toast(err.message);
    } finally {
      row.disabled = false;
    }
  });
  return row;
}

export function navRow(label, desc, onClick, trailing = null) {
  const row = el(
    "button",
    { class: "srow", type: "button" },
    el("span", { class: "srow-main" }, el("span", { class: "srow-label", text: label }), el("span", { class: "srow-desc", text: desc })),
    trailing || icon("chevron"),
  );
  row.addEventListener("click", onClick);
  return row;
}

export function infoRow(label, desc) {
  return el("div", { class: "srow" }, el("span", { class: "srow-main" }, el("span", { class: "srow-label", text: label }), el("span", { class: "srow-desc", text: desc })));
}

export function menuRow(label, iconName, onClick) {
  const row = el("button", { class: "pick-row", type: "button" }, el("span", { text: label }), icon(iconName));
  row.addEventListener("click", onClick);
  return row;
}

export function confirmBody(message, label, action) {
  const confirm = el("button", { class: "btn danger", type: "button" }, label);
  confirm.addEventListener("click", async () => {
    confirm.disabled = true;
    try {
      await action();
    } catch (err) {
      toast(err.message);
      confirm.disabled = false;
    }
  });
  return el(
    "div",
    { class: "form" },
    el("p", { class: "lead", text: message }),
    el("div", { class: "row-btns" }, el("button", { class: "ghost-btn", type: "button", onclick: () => closeSheet() }, "Batal"), confirm),
  );
}

export function prose(paragraphs) {
  return el("div", { class: "prose" }, paragraphs.map((paragraph) => el("p", { text: paragraph })));
}

export function avatarNode(user, size = "") {
  const className = size ? `avatar ${size}` : "avatar";
  const holder = el("span", { class: className });
  if (user && user.avatar_url) {
    if (user.avatar_kind === "video") {
      const video = el("video", {
        class: "avatar-media",
        src: user.avatar_url,
        autoplay: true,
        loop: true,
        muted: true,
        playsinline: true,
        preload: "metadata",
        "aria-hidden": "true",
      });
      video.muted = true;
      video.volume = 0;
      video.addEventListener("error", () => holder.replaceChildren(document.createTextNode(initialOf(user))));
      holder.append(video);
      return holder;
    }
    const img = el("img", { src: user.avatar_url, alt: "", loading: "lazy", decoding: "async" });
    img.addEventListener("error", () => holder.replaceChildren(document.createTextNode(initialOf(user))));
    holder.append(img);
    return holder;
  }
  holder.textContent = initialOf(user);
  return holder;
}

export function coverNode(user, className = "cover") {
  const holder = el("div", { class: className });
  if (user && user.banner_url && user.banner_kind === "video") {
    const video = el("video", { class: "cover-media", src: user.banner_url, loop: true, playsinline: true, preload: "metadata" });
    video.muted = true;
    video.volume = 0;
    const toggle = el("button", { class: "cover-toggle", type: "button", "aria-label": "Jeda video", text: "Jeda" });
    const setPlaying = (playing) => {
      toggle.textContent = playing ? "Jeda" : "Putar";
      toggle.setAttribute("aria-label", playing ? "Jeda video" : "Putar video");
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlaying(false);
    } else {
      video.autoplay = true;
    }
    toggle.addEventListener("click", () => {
      if (video.paused) {
        video.play().then(() => setPlaying(true)).catch(() => undefined);
      } else {
        video.pause();
        setPlaying(false);
      }
    });
    video.addEventListener("error", () =>
      holder.replaceChildren(el("span", { class: "cover-note mono", text: "Video tidak bisa diputar di browser ini." })),
    );
    holder.append(video, toggle);
    return holder;
  }
  if (user && user.banner_url) {
    const img = el("img", { class: "cover-media", src: user.banner_url, alt: "", loading: "lazy", decoding: "async" });
    fadeIn(img);
    holder.append(img);
    return holder;
  }
  holder.classList.add("cover-empty");
  return holder;
}

import { api } from "../api.js";
import { el, icon, masonry, reveal, tile } from "../ui.js";
import { emptyState, errorNode, loadingNode } from "../widgets.js";

function catRow(name, items) {
  return el(
    "section",
    { class: "cat-row reveal" },
    el("p", { class: "row-kicker", text: "Ide-ide buat Anda" }),
    el("h3", { class: "row-title", text: name }),
    el("div", { class: "scroller" }, items.slice(0, 8).map((pin, index) => tile(pin, index * 70))),
  );
}

export async function viewSearch(ctx, route) {
  ctx.topbar({ title: "Cari" });
  const input = el("input", {
    type: "search",
    placeholder: "Cari ide",
    maxlength: "40",
    autocomplete: "off",
    spellcheck: "false",
    "aria-label": "Cari ide",
    value: route.query.get("q") || "",
  });
  const recent = el("div", { class: "chips recent" });
  const results = el("div", { class: "results" });
  const videoUrl = "https://videotourl.com/videos/1798554527315-d9ee8b77-67de-4f90-a4c2-811eb324c402.mp4";
  const video = el("video", {
    autoplay: true,
    muted: true,
    loop: true,
    playsinline: true,
    preload: "metadata",
    "aria-label": "Video inspirasi",
  });
  video.muted = true;
  video.volume = 0;
  const timestamp = (seconds) => {
    if (!Number.isFinite(seconds)) return "0:00";
    const minutes = Math.floor(seconds / 60);
    const remainder = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${minutes}:${remainder}`;
  };
  const progress = el("input", {
    class: "search-banner-progress",
    type: "range",
    min: "0",
    max: "1000",
    step: "1",
    value: "0",
    "aria-label": "Posisi video",
  });
  const time = el("span", { class: "search-banner-time", text: "0:00 / 0:00" });
  let seeking = false;
  const updateTimeline = () => {
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    time.textContent = `${timestamp(video.currentTime)} / ${timestamp(duration)}`;
    if (!seeking) progress.value = String(Math.round((video.currentTime / duration) * 1000));
  };
  video.addEventListener("loadedmetadata", updateTimeline);
  video.addEventListener("timeupdate", updateTimeline);
  progress.addEventListener("pointerdown", () => { seeking = true; });
  progress.addEventListener("pointerup", () => { seeking = false; });
  progress.addEventListener("input", () => {
    if (Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = video.duration * (Number(progress.value) / 1000);
      updateTimeline();
    }
  });
  progress.addEventListener("change", () => { seeking = false; });
  video.src = videoUrl;
  const banner = el(
    "section",
    { class: "search-banner", "aria-label": "Video inspirasi" },
    video,
    el("div", { class: "search-banner-timeline" }, time, progress),
  );
  banner.addEventListener("contextmenu", (event) => event.preventDefault());
  let seq = 0;
  let timer = 0;

  const loadRecent = async () => {
    try {
      const { items } = await api.call("GET", "/searches");
      recent.replaceChildren(
        ...items.map((item) => {
          const chip = el("button", { class: "chip", type: "button", text: item.term });
          chip.addEventListener("click", () => {
            input.value = item.term;
            run(item.term, false);
          });
          return chip;
        }),
      );
    } catch {
      recent.replaceChildren();
    }
  };

  const browse = async () => {
    const mine = ++seq;
    results.replaceChildren(loadingNode());
    try {
      const { items } = await api.call("GET", "/feed");
      if (mine !== seq) return;
      if (!items.length) {
        results.replaceChildren(
          emptyState("belum ada ide", "Belum ada yang bisa dijelajahi.", "Setelah ada foto yang diunggah, kategorinya akan muncul di sini.", {
            label: "Buat pin pertama",
            onClick: () => ctx.openCreate(),
          }),
        );
        return;
      }
      const order = [...new Set(items.map((pin) => pin.category))];
      const rows = order.map((name) => [name, items.filter((pin) => pin.category === name)]);
      results.replaceChildren(...rows.map(([name, list]) => catRow(name, list)));
      reveal(results);
    } catch (err) {
      if (mine === seq) results.replaceChildren(errorNode(err.message));
    }
  };

  const run = async (term, remember) => {
    const mine = ++seq;
    results.replaceChildren(loadingNode());
    try {
      const { items } = await api.call("GET", `/search?${new URLSearchParams({ q: term })}`);
      if (mine !== seq) return;
      results.replaceChildren(items.length ? masonry(items) : emptyState("belum ada hasil", "Tidak ada ide yang cocok.", "Coba kata lain atau pilih kategori lain."));
      reveal(results);
      if (remember) {
        api.call("POST", "/searches", { q: term }).then(loadRecent).catch(() => undefined);
      }
    } catch (err) {
      if (mine === seq) results.replaceChildren(errorNode(err.message));
    }
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const term = input.value.trim();
      if (term.length >= 2) run(term, false);
      else browse();
    }, 320);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    clearTimeout(timer);
    const term = input.value.trim();
    if (term.length >= 2) run(term, true);
  });

  loadRecent();
  const initial = input.value.trim();
  if (initial.length >= 2) run(initial, false);
  else browse();

  return el(
    "section",
    { class: "stack" },
    el("form", { class: "search", role: "search", onsubmit: (event) => event.preventDefault() }, icon("search"), input),
    recent,
    banner,
    results,
  );
}

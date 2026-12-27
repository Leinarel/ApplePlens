import { api } from "../api.js";
import { closeSheet, el, icon, openSheet, timeAgo, toast } from "../ui.js";
import { emptyState, segTabs } from "../widgets.js";

const KIND_ICON = { suka: "heart", simpan: "bookmark" };
const FILTERS = [
  ["semua", "Semua"],
  ["suka", "Suka"],
  ["simpan", "Simpan"],
];

let tab = "pembaruan";
let filter = "semua";

function updateNode(item) {
  const parts = [
    el("span", { class: "nic" }, icon(KIND_ICON[item.kind] || "bell")),
    el("p", { text: item.text }),
    el("time", { class: "mono", text: timeAgo(item.created_at) }),
  ];
  return item.pin_id ? el("a", { class: "nitem link reveal", href: `#/pin/${item.pin_id}` }, ...parts) : el("div", { class: "nitem reveal" }, ...parts);
}

function filterBody(ctx) {
  const rows = FILTERS.map(([key, label]) => {
    const row = el("button", { class: "pick-row", type: "button" }, el("span", { text: label }), filter === key ? icon("check") : null);
    row.addEventListener("click", () => {
      filter = key;
      closeSheet();
      ctx.refresh();
    });
    return row;
  });
  const markRow = el("button", { class: "pick-row", type: "button" }, el("span", { text: "Tandai semua dibaca" }), icon("check"));
  markRow.addEventListener("click", async () => {
    try {
      await api.call("POST", "/notifications/read");
      closeSheet();
      ctx.refresh();
    } catch (err) {
      toast(err.message);
    }
  });
  return el("div", { class: "pick" }, rows, markRow);
}

export async function viewInbox(ctx) {
  const filterBtn = el("button", { class: "icon-btn", type: "button", "aria-label": "Saring pembaruan" }, icon("filter"));
  filterBtn.addEventListener("click", () => openSheet("Saring pembaruan", filterBody(ctx)));
  const center = segTabs(
    [
      ["pembaruan", "Pembaruan"],
      ["kotak", "Kotak Masuk"],
    ],
    tab,
    (key) => {
      tab = key;
      ctx.refresh();
    },
    "top",
  );
  ctx.topbar({ center, actions: tab === "pembaruan" ? [filterBtn] : [] });

  if (tab === "kotak") {
    const { items } = await api.call("GET", "/searches");
    return el(
      "section",
      { class: "stack" },
      items.length
        ? el(
            "ul",
            { class: "nlist" },
            items.map((entry) =>
              el(
                "li",
                {},
                el(
                  "a",
                  { class: "nitem link reveal", href: `#/cari?q=${encodeURIComponent(entry.term)}` },
                  el("span", { class: "nic" }, icon("search")),
                  el("p", {}, "Mau cari lagi ide tentang ", el("b", { text: entry.term })),
                  icon("chevron"),
                ),
              ),
            ),
          )
        : emptyState("belum ada pencarian", "Kotak masuk masih kosong.", "Pencarian yang Anda kirim dengan Enter akan muncul di sini sebagai pengingat."),
    );
  }

  const { items, unread } = await api.call("GET", "/notifications");
  const list = items.filter((item) => filter === "semua" || item.kind === filter);
  return el(
    "section",
    { class: "stack" },
    el("p", { class: "meta mono", text: unread ? `${unread} belum dibaca` : "Semua sudah dibaca" }),
    list.length
      ? el("ul", { class: "nlist" }, list.map((item) => el("li", {}, updateNode(item))))
      : emptyState("belum ada kabar", "Belum ada pembaruan.", "Aktivitas seperti suka dan simpan dari pengguna lain akan muncul di sini."),
  );
}

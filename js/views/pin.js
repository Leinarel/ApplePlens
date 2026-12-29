import { api } from "../api.js";
import { dateLabel, el, fadeIn, masonry, reveal, safeHref } from "../ui.js";
import { openPinActions } from "./pin-actions.js";
import { avatarNode } from "../widgets.js";

export async function viewPin(ctx, route) {
  const id = route.params[0];
  const data = await api.call("GET", `/pins/${id}`);
  const pin = data.pin;
  ctx.topbar({ title: "Pin", left: ctx.back("#/") });
  const image = el("img", { src: pin.image_url, alt: pin.title });
  fadeIn(image);
  const more = el("button", { class: "pin-more", type: "button", "aria-label": "Opsi pin" }, "•••");
  more.addEventListener("click", () => openPinActions(pin, ctx, { showOpen: false }));
  const author = pin.author;
  const mine = Boolean(author && ctx.user && author.username === ctx.user.username);
  const authorLink = author
    ? el(
        "a",
        { class: "author-row", href: mine ? "#/profil" : `#/pengguna/${author.username}` },
        avatarNode(author),
        el(
          "span",
          { class: "author-text" },
          el("span", { class: "srow-label", text: author.name }),
          el("span", { class: "mono", text: `@${author.username}` }),
        ),
      )
    : null;
  const href = safeHref(pin.link);
  const similar = el("div", { class: "similar" });
  api
    .call("GET", `/feed?category=${encodeURIComponent(pin.category)}`)
    .then(({ items }) => {
      const related = items.filter((item) => item.id !== pin.id).slice(0, 8);
      similar.replaceChildren(
        el("p", { class: "group", text: "Pin serupa" }),
        related.length ? masonry(related) : el("p", { class: "meta mono", text: "Belum ada pin serupa." }),
      );
      reveal(similar);
    })
    .catch(() => undefined);
  return el(
    "article",
    { class: "pin-detail" },
    el("figure", { class: "pin-hero reveal" }, image, more),
    el("h2", { class: "pin-h", text: pin.title }),
    authorLink,
    pin.description ? el("p", { class: "pin-desc", text: pin.description }) : null,
    el("p", { class: "mono", text: `${dateLabel(pin.created_at)} · ${pin.category}` }),
    href ? el("a", { class: "ext", href, target: "_blank", rel: "noopener noreferrer", text: href }) : null,
    similar,
  );
}

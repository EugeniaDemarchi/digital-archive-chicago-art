// Gallery view model → DOM (plan §2, D7). Copies fields with `textContent` and attributes only, never
// HTML (Security NFR). Images load through image-loader.ts (retry, then placeholder; RF-26).
import type { CardView, GalleryView } from "../transform/view.ts";
import { gallery } from "./dom.ts";
import { loadImageWithRetry } from "./image-loader.ts";

/** Called with the artwork id when a card is clicked; the wiring opens the detail (T41). */
export type OpenCard = (id: number) => void;

function textElement(tag: "p" | "h2", className: string, text: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/** One card, with the same structure and classes as before the change (no visual changes). */
function renderCard(card: CardView, onOpen: OpenCard): HTMLElement {
  const element = document.createElement("div");
  element.className = "card";

  const img = document.createElement("img");
  img.className = "card-img";
  img.loading = "lazy";
  img.alt = card.alt; // RF-28, RF-29: same alt for image and placeholder
  if (card.hasImage) loadImageWithRetry(img, card.src);
  else img.src = card.src; // the placeholder: nothing to retry (RF-26)

  element.append(
    textElement("p", "category", card.type),
    img,
    textElement("h2", "work-title", card.title),
    textElement("p", "artist-title", card.artist),
  );
  element.addEventListener("click", () => onOpen(card.id));
  return element;
}

/**
 * Replaces the gallery content with the view: "Loading…" (RF-30), the cards (RF-38), or
 * "No works found" (RF-90). The message goes inside the gallery, so it never takes the place of the
 * failure message in #status.
 */
export function renderGallery(view: GalleryView, onOpen: OpenCard): void {
  const message = view.loading ?? view.empty;
  if (message !== null) {
    gallery.replaceChildren(textElement("p", "gallery-message", message));
    return;
  }
  gallery.replaceChildren(...view.cards.map((card) => renderCard(card, onOpen)));
}

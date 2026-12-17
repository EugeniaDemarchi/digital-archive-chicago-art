// Detail view model → modal (plan §2, D7). `textContent` and attributes only (Security NFR).
// Same structure, classes and open/close behavior as the old modal; no keyboard handling is added
// or removed. Close button and overlay clicks are wired in main.ts (T41).
import { detailSections } from "../transform/view.ts";
import type { DetailField, DetailView } from "../transform/view.ts";
import { closeModalButton, modalCard, modalOverlay, moreInfoButton } from "./dom.ts";
import { loadImageWithRetry } from "./image-loader.ts";

const MORE = "More info +";
const LESS = "More info -";

function textElement(tag: "p" | "h2" | "h3", className: string, text: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/** "Label: value", with the label in the old `.detail-label` span (RF-91). */
function fieldElement(field: DetailField, className: string): HTMLElement {
  const element = document.createElement("p");
  element.className = className;
  const label = document.createElement("span");
  label.className = "detail-label";
  label.textContent = `${field.label}: `;
  element.append(label, field.value);
  return element;
}

function close(): void {
  modalOverlay.classList.add("hidden");
  modalCard.classList.add("hidden");
  closeModalButton.classList.add("hidden");
  document.body.style.overflow = "";
  moreInfoButton.textContent = MORE;
}

/**
 * Opens the modal with the view, or closes it when the view is `null`. The card data is always shown
 * (RF-67, RF-71); below it: "Loading details…" (RF-68), the details (RF-69, RF-91, RF-92) with
 * Description behind "More info", or the detail message (RF-72).
 */
export function renderDetail(view: DetailView | null): void {
  if (view === null) {
    close();
    return;
  }
  const { card } = view;

  const img = document.createElement("img");
  img.className = "modal-img";
  img.loading = "lazy";
  img.alt = card.alt;
  if (card.hasImage) loadImageWithRetry(img, card.src);
  else img.src = card.src;

  const info = document.createElement("div");
  info.className = "modal-info";
  info.append(
    textElement("h2", "work-title-modal", card.title),
    textElement("h3", "category-modal", card.type),
    textElement("p", "artist-title", card.artist),
  );

  moreInfoButton.textContent = MORE;
  if (view.loading !== null) info.append(textElement("p", "detail-field", view.loading));
  if (view.message !== null) info.append(textElement("p", "detail-field", view.message));
  if (view.details !== null) {
    const { shown, more } = detailSections(view.details);
    info.append(...shown.map((field) => fieldElement(field, "detail-field")));
    if (more !== null) {
      const description = fieldElement(more, "longDesc");
      moreInfoButton.onclick = (): void => {
        const open = description.classList.toggle("show");
        moreInfoButton.textContent = open ? LESS : MORE;
      };
      info.append(moreInfoButton, description);
    }
  }

  modalCard.replaceChildren(img, info);
  modalCard.classList.remove("hidden");
  modalOverlay.classList.remove("hidden");
  closeModalButton.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

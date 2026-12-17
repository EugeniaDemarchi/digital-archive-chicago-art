// DOM handles (plan §2, D14). Every handle is queried once, at module load, and must exist in
// public/index.html (AGENTS.md; checked by tests/dom.test.ts). A missing or wrong element fails
// loudly here instead of later as `null`.
// menu.ts keeps its own handles: it was moved unchanged (T5).

type ElementClass<T extends HTMLElement> = { new (): T; readonly name: string };

function byId<T extends HTMLElement>(id: string, type: ElementClass<T>): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} is missing from index.html or is not a ${type.name}`);
  return element;
}

function byClass<T extends HTMLElement>(className: string, type: ElementClass<T>): T {
  const element = document.getElementsByClassName(className).item(0);
  if (!(element instanceof type)) throw new Error(`.${className} is missing from index.html or is not a ${type.name}`);
  return element;
}

/** Cards, "Loading…" and "No works found" (render-gallery.ts). */
export const gallery = byId("gallery", HTMLDivElement);

/** Gallery message and Retry (render-status.ts, D14). */
export const status = byId("status", HTMLParagraphElement);
export const retryButton = byId("retry-btn", HTMLButtonElement);

/** Search and category buttons (render-filters.ts). */
export const searchInput = byId("search", HTMLInputElement);
export const filters = byId("filters", HTMLDivElement);

/** Detail modal (render-detail.ts). */
export const modalCard = byId("modal-card", HTMLDivElement);
export const modalOverlay = byId("modal-overlay", HTMLDivElement);
export const closeModalButton = byClass("close-modal-btn", HTMLButtonElement);
export const moreInfoButton = byId("more-info-btn", HTMLButtonElement);

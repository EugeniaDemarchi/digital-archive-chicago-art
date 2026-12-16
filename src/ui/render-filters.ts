// Category buttons and search input → store events (plan §2, RF-38). `textContent` and attributes
// only (Security NFR). Behavior kept from the old main.ts: an "All" button first, the selected one
// marked "active", the mobile menu closes on a category click, and search waits 300 ms after typing.
import { ALL_CATEGORIES } from "../transform/collection.ts";
import type { AppEvent } from "../state/gallery-state.ts";
import { filters, searchInput } from "./dom.ts";
import { closeMobileMenu } from "./menu.ts";

export type Dispatch = (event: AppEvent) => void;

const SEARCH_DELAY_MS = 300;

/**
 * Replaces the category buttons: "All", then `categories` (from `getCategories`), with `selected`
 * marked active. The selection comes from the state, so a reset to "All" (RF-54) shows here too.
 */
export function renderFilters(categories: readonly string[], selected: string, dispatch: Dispatch): void {
  const buttons = [ALL_CATEGORIES, ...categories].map((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-cat";
    button.textContent = category;
    if (category === selected) button.classList.add("active");
    button.addEventListener("click", () => {
      dispatch({ type: "category-selected", category });
      closeMobileMenu();
    });
    return button;
  });
  filters.replaceChildren(...buttons);
}

/** Dispatches the search text 300 ms after the visitor stops typing. Call once. */
export function wireSearch(dispatch: Dispatch): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  searchInput.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => dispatch({ type: "search-changed", search: searchInput.value }), SEARCH_DELAY_MS);
  });
}

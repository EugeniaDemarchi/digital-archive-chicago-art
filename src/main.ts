// Entry point (plan §2): builds the real dependencies, creates the store and the controller, and wires
// store → renderers and the page's controls → controller. Each part of the page is re-rendered only when
// its view changes (T41).
import { createController } from "./app/controller.ts";
import { TIMEOUT_MS } from "./config.ts";
import { detail, gallery } from "./data/cma.ts";
import { loadFallback } from "./data/fallback.ts";
import type { RequestDeps } from "./data/request.ts";
import { createStore } from "./state/store.ts";
import { detailView, filtersView, galleryView, sameView, statusView } from "./transform/view.ts";
import type { DetailView, FiltersView, GalleryView } from "./transform/view.ts";
import { closeModalButton, modalOverlay, retryButton } from "./ui/dom.ts";
import { renderDetail } from "./ui/render-detail.ts";
import { renderFilters, wireSearch } from "./ui/render-filters.ts";
import { renderGallery } from "./ui/render-gallery.ts";
import { renderStatus } from "./ui/render-status.ts";

// Plan §6.4. `fetch` is bound to `window`: called unbound as `deps.fetch(...)`, browsers throw "Illegal invocation".
const requestDeps: RequestDeps = {
  fetch: window.fetch.bind(window),
  isOnline: () => navigator.onLine,
  timeoutMs: TIMEOUT_MS,
};

const store = createStore();
const controller = createController(store, {
  gallery: () => gallery(requestDeps),
  loadFallback: () => loadFallback(requestDeps),
  detail: (id) => detail(id, requestDeps),
});
const dispatch = store.dispatch;

/** D22: a card click carries the artwork id; the artwork comes from the list the gallery shows. */
function openCard(id: number): void {
  const state = store.getState().gallery;
  if (state.status !== "live" && state.status !== "fallback") return;
  const artwork = state.artworks.find((candidate) => candidate.id === id);
  if (artwork !== undefined) void controller.openDetail(artwork);
}

// The initial state: "Loading…" (RF-30), no message, no buttons, the modal closed as index.html has it.
let shownGallery: GalleryView = galleryView(store.getState());
let shownFilters: FiltersView | null = filtersView(store.getState());
let shownDetail: DetailView | null = detailView(store.getState());
renderGallery(shownGallery, openCard);
renderStatus(statusView(store.getState()));

store.subscribe((state) => {
  const nextGallery = galleryView(state);
  if (!sameView(shownGallery, nextGallery)) renderGallery(nextGallery, openCard); // else images would reload
  shownGallery = nextGallery;

  const nextFilters = filtersView(state);
  if (nextFilters !== null && !sameView(shownFilters, nextFilters)) {
    renderFilters(nextFilters.categories, nextFilters.selected, dispatch); // else buttons would lose focus
  }
  shownFilters = nextFilters;

  const nextDetail = detailView(state);
  if (!sameView(shownDetail, nextDetail)) renderDetail(nextDetail); // else "More info" would close
  shownDetail = nextDetail;

  renderStatus(statusView(state)); // only text and attributes: nothing is lost by re-applying it
});

wireSearch(dispatch);
retryButton.addEventListener("click", () => void controller.retry()); // RF-46
closeModalButton.addEventListener("click", () => controller.closeDetail());
modalOverlay.addEventListener("click", () => controller.closeDetail());

void controller.start();

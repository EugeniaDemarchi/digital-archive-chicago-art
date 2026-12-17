// Status view model → DOM (plan §2, D7): the gallery message and the Retry button (D14).
// `textContent` and attributes only (Security NFR). The click on Retry is wired in main.ts (T41).
// #status gets no class, so no status icon is shown (decision for T39, 2026-12-16).
import type { StatusView } from "../transform/view.ts";
import { retryButton, status } from "./dom.ts";

export function renderStatus(view: StatusView): void {
  status.textContent = view.message ?? ""; // RF-32, RF-58; empty once live (RF-51)

  if (view.retry === null) {
    retryButton.hidden = true; // RF-44
    return;
  }
  retryButton.hidden = false; // RF-43
  retryButton.textContent = view.retry.label; // "Retry" / "Retrying…" (RF-49)
  retryButton.disabled = view.retry.disabled; // RF-48
}

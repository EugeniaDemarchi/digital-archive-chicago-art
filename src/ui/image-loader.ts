// Image loading with retry and placeholder, moved unchanged from main.ts (T5).
// Changing this behavior is out of scope for spec 001. PLACEHOLDER now lives in config.ts (T8).
import { PLACEHOLDER } from "../config.ts";

export function loadImageWithRetry(
  img: HTMLImageElement,
  src: string,
  maxRetries = 2,
  delay = 800,
): void {
  let attempts = 0;

  const attemptLoad = (): void => {
    img.onerror = (): void => {
      attempts++;
      if (attempts <= maxRetries) {
        setTimeout(attemptLoad, delay * attempts);
      } else {
        img.onerror = null;
        img.src = PLACEHOLDER;
      }
    };
    img.src = src;
  };

  attemptLoad();
}

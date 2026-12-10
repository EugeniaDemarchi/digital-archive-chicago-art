// Image loading with retry and placeholder, moved unchanged from main.ts (T5).
// Changing this behavior is out of scope for spec 001.

export const PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='843' height='562' viewBox='0 0 843 562'%3E%3Crect width='843' height='562' fill='%23e8e8e8'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='24' fill='%23999'%3ENo image%3C/text%3E%3C/svg%3E";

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

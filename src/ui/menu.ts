// Mobile menu and scroll buttons, moved unchanged from main.ts (T5).

const hamburgerBtn = document.querySelector(
  ".hamburger-btn",
) as HTMLButtonElement;
const mobileMenu = document.getElementById("mobile-menu") as HTMLElement;
const closeMenuBtn = document.querySelector(
  ".close-menu-btn",
) as HTMLButtonElement;
const scrollBtn = document.getElementById("scroll-btn") as HTMLButtonElement;
const scrollToTop = document.getElementById("scroll-to-top") as HTMLElement;

function toggleMobileMenu(): void {
  const isOpening = !mobileMenu.classList.contains("open");
  mobileMenu.classList.toggle("open");
  hamburgerBtn.classList.toggle("active");
  document.body.style.overflow = isOpening ? "hidden" : "";
}
hamburgerBtn.addEventListener("click", toggleMobileMenu);

export function closeMobileMenu(): void {
  mobileMenu.classList.remove("open");
  hamburgerBtn.classList.remove("active");
  document.body.style.overflow = "";
}

closeMenuBtn.addEventListener("click", (): void => {
  closeMobileMenu();
});

scrollBtn.addEventListener("click", (): void => {
  toggleMobileMenu();
});

window.addEventListener("scroll", (): void => {
  if (window.scrollY > 1000) {
    scrollToTop.classList.remove("hidden");
  } else {
    scrollToTop.classList.add("hidden");
  }

  if (window.scrollY > 100) {
    scrollBtn.classList.add("show");
  } else {
    scrollBtn.classList.remove("show");
  }
});

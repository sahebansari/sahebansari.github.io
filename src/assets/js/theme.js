// Dark mode toggle functionality with Fluent 2
const themeToggle = document.getElementById('theme-toggle');
const sunIcon = document.getElementById('sun-icon');
const moonIcon = document.getElementById('moon-icon');
// The theme attribute lives on <html>: the inline bootstrap in <head> already
// set it before first paint, so there is no flash here — this only keeps the
// toggle icons in sync and handles the click.
const root = document.documentElement;

// Check for saved theme preference or default to system preference
const savedTheme = localStorage.getItem('theme');
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
    root.setAttribute('data-theme', 'dark');
    updateIcons(true);
} else {
    root.setAttribute('data-theme', 'light');
    updateIcons(false);
}

// Theme toggle event listener
themeToggle.addEventListener('click', () => {
    const currentTheme = root.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    updateIcons(newTheme === 'dark');
});

function updateIcons(isDark) {
    if (isDark) {
        sunIcon.classList.remove('fluent-icon-hidden');
        moonIcon.classList.add('fluent-icon-hidden');
    } else {
        sunIcon.classList.add('fluent-icon-hidden');
        moonIcon.classList.remove('fluent-icon-hidden');
    }
}

/* ────────────────────────────────────────────────────────────
   Scroll performance
   ──────────────────────────────────────────────────────────── */

/* The navbar's backdrop-filter has to re-sample and re-blur whatever is behind
   it on every scroll frame, which is the single biggest source of scroll jank
   on this site. Keep the frosted look while parked at the top, then swap to a
   solid bar the moment we start scrolling — so we never pay for the blur while
   it would actually cost us frames. */
(function navbarScrollState() {
    const nav = document.querySelector('.navbar');
    if (!nav) return;

    let ticking = false;
    const sync = () => {
        nav.classList.toggle('is-scrolled', window.scrollY > 8);
        ticking = false;
    };

    window.addEventListener('scroll', () => {
        if (!ticking) {
            window.requestAnimationFrame(sync);
            ticking = true;
        }
    }, { passive: true });

    sync();
})();

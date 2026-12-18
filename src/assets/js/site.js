// Modern layout behaviour: theme toggle, mobile menu, copy buttons.
// The inline bootstrap in <head> sets data-theme on <html> before first
// paint; this file only reacts to the visitor.
(function () {
    var root = document.documentElement;

    // ── Theme toggle ──
    var themeButton = document.getElementById('theme-toggle');
    var storedTheme = function () {
        try { return localStorage.getItem('theme'); } catch (e) { return null; }
    };
    var syncThemeLabel = function () {
        if (!themeButton) return;
        var dark = root.getAttribute('data-theme') === 'dark';
        themeButton.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    };
    if (themeButton) {
        themeButton.addEventListener('click', function () {
            var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            root.setAttribute('data-theme', next);
            try { localStorage.setItem('theme', next); } catch (e) {}
            syncThemeLabel();
        });
        var media = window.matchMedia('(prefers-color-scheme: dark)');
        if (media.addEventListener) {
            media.addEventListener('change', function (event) {
                if (storedTheme()) return;
                root.setAttribute('data-theme', event.matches ? 'dark' : 'light');
                syncThemeLabel();
            });
        }
        syncThemeLabel();
    }

    // ── Mobile menu ──
    var nav = document.querySelector('.site-nav');
    var menuButton = document.getElementById('menu-toggle');
    if (nav && menuButton) {
        var setOpen = function (open) {
            nav.classList.toggle('nav-open', open);
            menuButton.setAttribute('aria-expanded', String(open));
            menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        };
        menuButton.addEventListener('click', function () {
            setOpen(!nav.classList.contains('nav-open'));
        });
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && nav.classList.contains('nav-open')) {
                setOpen(false);
                menuButton.focus();
            }
        });
    }

    // ── Copy buttons: <button data-copy="text"> ──
    document.querySelectorAll('[data-copy]').forEach(function (button) {
        button.addEventListener('click', function () {
            var text = button.getAttribute('data-copy');
            var done = function () {
                button.classList.add('is-copied');
                setTimeout(function () { button.classList.remove('is-copied'); }, 1600);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(done).catch(function () {});
            }
        });
    });
})();

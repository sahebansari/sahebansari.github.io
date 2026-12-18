// Site behaviour: theme toggle, mobile menu, copy buttons, and code windows
// in articles.
// No animation or scroll work lives here: motion is CSS-only.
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
        window.addEventListener('resize', function () {
            if (window.matchMedia('(min-width: 56rem)').matches &&
                nav.classList.contains('nav-open')) {
                setOpen(false);
            }
        });
    }

    // ── Copy buttons: <button data-copy="text"> ──
    var copyText = function (text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text);
        }

        return new Promise(function (resolve, reject) {
            var textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.setAttribute('readonly', '');
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            var copied = false;
            try {
                copied = document.execCommand('copy');
            } catch (e) {
                copied = false;
            }
            document.body.removeChild(textarea);
            if (copied) resolve();
            else reject(new Error('Clipboard copy is unavailable'));
        });
    };

    document.querySelectorAll('[data-copy]').forEach(function (button) {
        button.addEventListener('click', function () {
            var text = button.getAttribute('data-copy');
            var done = function () {
                button.classList.add('is-copied');
                setTimeout(function () { button.classList.remove('is-copied'); }, 1600);
            };
            copyText(text).then(done).catch(function () {
                button.setAttribute('aria-label', 'Unable to copy link');
                setTimeout(function () {
                    button.setAttribute('aria-label', 'Copy link to this article');
                }, 1600);
            });
        });
    });

    // ── Code windows: each <pre> in an article gets a title bar with its
    //    language and a copy button ──
    var copyIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
    document.querySelectorAll('.prose pre').forEach(function (pre) {
        var code = pre.querySelector('code');
        if (!code || pre.closest('.code-block')) return;

        var lang = '';
        code.classList.forEach(function (name) {
            if (name.indexOf('language-') === 0) lang = name.slice(9);
        });

        var figure = document.createElement('figure');
        figure.className = 'code-block';
        var bar = document.createElement('figcaption');
        bar.className = 'code-block__bar';
        bar.innerHTML = '<span class="code-block__dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
            '<span class="code-block__lang"></span>' +
            '<button type="button" class="code-block__copy">' + copyIcon + '<span>Copy</span></button>';
        bar.querySelector('.code-block__lang').textContent = lang || 'code';

        pre.parentNode.insertBefore(figure, pre);
        figure.appendChild(bar);
        figure.appendChild(pre);

        var button = bar.querySelector('.code-block__copy');
        var label = button.querySelector('span');
        button.setAttribute('aria-label', 'Copy ' + (lang ? lang + ' ' : '') + 'code');
        button.addEventListener('click', function () {
            copyText(code.innerText).then(function () {
                button.classList.add('is-copied');
                label.textContent = 'Copied';
                setTimeout(function () {
                    button.classList.remove('is-copied');
                    label.textContent = 'Copy';
                }, 1600);
            }).catch(function () {
                label.textContent = 'Copy failed';
                setTimeout(function () {
                    label.textContent = 'Copy';
                }, 1600);
            });
        });
    });

    // ── Syntax highlighting: highlight.js is deferred, so it is ready by
    //    DOMContentLoaded (only pages with code load it) ──
    document.addEventListener('DOMContentLoaded', function () {
        if (!window.hljs) return;
        document.querySelectorAll('.prose pre code').forEach(function (block) {
            window.hljs.highlightElement(block);
        });
    });
})();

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

    // ── Random hero punch line on page refresh ──
    var heroTitle = document.querySelector('[data-punch-line]');
    var punchLineOne = document.querySelector('[data-punch-line-one]');
    var punchLineTwo = document.querySelector('[data-punch-line-two]');
    var punchLineData = document.getElementById('hero-punch-lines');
    if (heroTitle && punchLineOne && punchLineTwo && punchLineData) {
        try {
            var punchLines = JSON.parse(punchLineData.textContent);
            if (punchLines.length) {
                var punchLineIndex = Math.floor(Math.random() * punchLines.length);
                punchLineOne.textContent = punchLines[punchLineIndex].lineOne;
                punchLineTwo.textContent = punchLines[punchLineIndex].lineTwo;
            }
        } catch (e) {
            // Keep the default punch line if the embedded data cannot be parsed.
        }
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
            if (window.matchMedia('(min-width: 62rem)').matches &&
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

    // ── Blog search: progressively enhance the complete article list ──
    var searchPanel = document.querySelector('[data-post-search]');
    var searchInput = document.getElementById('post-search');
    var searchCount = document.getElementById('post-search-count');
    var searchEmpty = document.querySelector('[data-search-empty]');
    var searchClear = document.querySelector('[data-search-clear]');
    var searchError = document.querySelector('[data-search-error]');
    var pagination = document.querySelector('[data-post-pagination]');
    var paginationStatus = document.querySelector('[data-post-pagination-status]');
    var loadMoreButton = document.querySelector('[data-load-more]');
    var searchCards = Array.prototype.slice.call(
        document.querySelectorAll('#post-results > .card')
    );
    var pageSize = 9;
    var visibleCardCount = pageSize;
    var matchingCards = searchCards;
    var renderPostList = function () {
        var visibleCards = new Set(matchingCards.slice(0, visibleCardCount));
        searchCards.forEach(function (card) {
            card.hidden = !visibleCards.has(card);
        });

        if (pagination && paginationStatus && loadMoreButton) {
            var visibleCount = visibleCards.size;
            paginationStatus.textContent = 'Showing ' + visibleCount + ' of ' + matchingCards.length + ' articles';
            loadMoreButton.hidden = visibleCount >= matchingCards.length;
            pagination.hidden = searchCards.length <= pageSize || matchingCards.length === 0;
        }
    };

    if (pagination && paginationStatus && loadMoreButton && searchCards.length > pageSize) {
        pagination.hidden = false;
        loadMoreButton.hidden = false;
        loadMoreButton.addEventListener('click', function () {
            visibleCardCount += pageSize;
            renderPostList();
        });
        renderPostList();
    }

    if (searchPanel && searchInput && searchCount && searchEmpty && searchClear && searchError) {
        fetch('/search-index.json')
            .then(function (response) {
                if (!response.ok) throw new Error('Unable to load the article search index');
                return response.json();
            })
            .then(function (searchIndex) {
                var searchablePosts = searchIndex.map(function (post) {
                    return {
                        url: post.url,
                        text: [post.title, post.excerpt, post.category].join(' ').toLocaleLowerCase()
                    };
                });

                searchPanel.hidden = false;
                searchInput.addEventListener('input', function () {
                    var terms = searchInput.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
                    var matches = searchablePosts.filter(function (post) {
                        return terms.every(function (term) {
                            return post.text.indexOf(term) !== -1;
                        });
                    });
                    var matchingUrls = new Set(matches.map(function (post) { return post.url; }));
                    matchingCards = searchCards.filter(function (card) {
                        var link = card.querySelector('.card__title a');
                        return link && matchingUrls.has(link.getAttribute('href'));
                    });
                    visibleCardCount = pageSize;
                    renderPostList();
                    searchCount.textContent = terms.length ? matches.length + ' articles found' : '';
                    searchEmpty.hidden = matches.length !== 0;
                    searchClear.hidden = terms.length === 0;
                });
                searchClear.addEventListener('click', function () {
                    searchInput.value = '';
                    searchInput.dispatchEvent(new Event('input'));
                    searchInput.focus();
                });
            })
            .catch(function () {
                searchError.hidden = false;
            });
    }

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
        if (lang === 'mermaid') return;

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

    // ── Comments: giscus loads only when the reader gets near the end of an
    //    article, and follows the site's theme ──
    var comments = document.querySelector('[data-comments]');
    if (comments && 'IntersectionObserver' in window) {
        var giscusTheme = function () {
            return root.getAttribute('data-theme') === 'dark' ? 'transparent_dark' : 'light';
        };
        var commentsObserver = new IntersectionObserver(function (entries) {
            if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
            commentsObserver.disconnect();
            var script = document.createElement('script');
            var options = {
                'repo': comments.dataset.repo,
                'repo-id': comments.dataset.repoId,
                'category': comments.dataset.category,
                'category-id': comments.dataset.categoryId,
                'mapping': 'pathname',
                'strict': '1',
                'reactions-enabled': '1',
                'emit-metadata': '0',
                'input-position': 'top',
                'theme': giscusTheme(),
                'lang': 'en'
            };
            Object.keys(options).forEach(function (key) {
                script.setAttribute('data-' + key, options[key]);
            });
            script.src = 'https://giscus.app/client.js';
            script.crossOrigin = 'anonymous';
            script.async = true;
            comments.appendChild(script);
        }, { rootMargin: '600px 0px' });
        commentsObserver.observe(comments);

        new MutationObserver(function () {
            var frame = comments.querySelector('iframe.giscus-frame');
            if (!frame) return;
            frame.contentWindow.postMessage(
                { giscus: { setConfig: { theme: giscusTheme() } } },
                'https://giscus.app'
            );
        }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    }

    // ── Syntax highlighting: highlight.js is deferred, so it is ready by
    //    DOMContentLoaded (only pages with code load it) ──
    document.addEventListener('DOMContentLoaded', function () {
        if (window.mermaid) {
            var dark = root.getAttribute('data-theme') === 'dark';
            window.mermaid.initialize({
                startOnLoad: false,
                securityLevel: 'strict',
                theme: dark ? 'dark' : 'neutral'
            });

            var mermaidBlocks = Array.prototype.slice.call(
                document.querySelectorAll('.prose pre code.language-mermaid')
            );
            mermaidBlocks.forEach(function (code) {
                var pre = code.closest('pre');
                var diagram = document.createElement('div');
                diagram.className = 'mermaid';
                diagram.textContent = code.textContent;
                pre.replaceWith(diagram);
            });

            if (mermaidBlocks.length && window.mermaid.run) {
                window.mermaid.run({
                    nodes: document.querySelectorAll('.prose .mermaid')
                });
            } else if (mermaidBlocks.length && window.mermaid.init) {
                window.mermaid.init(undefined, document.querySelectorAll('.prose .mermaid'));
            }
        }

        if (!window.hljs) return;
        document.querySelectorAll('.prose pre code').forEach(function (block) {
            window.hljs.highlightElement(block);
        });
    });
})();

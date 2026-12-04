/**
 * PTA Knowledge Hub -- the phone page's copy buttons (PTK_Share_Page).
 *
 * Self-contained: no jQuery, no WordPress scripts are loaded on this page.
 *
 * DOM contract:
 *   [data-sp-channel]
 *     [data-sp-text]    the words to copy (plain text, pre-wrap)
 *     [data-sp-copy]    button
 *     [data-sp-status]  role=status line
 *
 * navigator.clipboard.writeText() needs a secure context and a real tap,
 * which a button press gives. Where it is missing or refused, fall back to
 * selecting the words (and trying the old execCommand copy); if even that
 * fails, leave the words selected and tell the volunteer to press and hold.
 */
(function () {
    'use strict';

    var CLEAR_AFTER = 4000;

    function say(status, message) {
        if (!status) {
            return;
        }
        status.textContent = message;
        if (status._ptkTimer) {
            window.clearTimeout(status._ptkTimer);
        }
        if (message) {
            status._ptkTimer = window.setTimeout(function () {
                status.textContent = '';
            }, CLEAR_AFTER);
        }
    }

    function selectNode(node) {
        try {
            var range = document.createRange();
            range.selectNodeContents(node);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            return true;
        } catch (e) {
            return false;
        }
    }

    function fallback(node, status) {
        var copied = false;
        if (selectNode(node)) {
            try {
                copied = document.execCommand && document.execCommand('copy');
            } catch (e) {
                copied = false;
            }
        }
        if (copied) {
            say(status, 'Copied. Now paste it into the app.');
        } else {
            // Leave the words selected so a press and hold finds them.
            if (status) {
                if (status._ptkTimer) {
                    window.clearTimeout(status._ptkTimer);
                }
                status.textContent = 'Press and hold the words above to copy them.';
            }
        }
    }

    function copy(node, status) {
        var text = node.textContent || '';
        if (navigator.clipboard && window.isSecureContext && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
                say(status, 'Copied. Now paste it into the app.');
            }, function () {
                fallback(node, status);
            });
            return;
        }
        fallback(node, status);
    }

    /**
     * 4.40.0: "Copy caption & share picture". A website can't open Instagram
     * with a post ready, but a phone's share menu can carry the picture
     * there. The picture is fetched up front so the tap can open the menu
     * at once (it must happen inside the tap), and the button only shows
     * where the phone says it can share a picture file.
     */
    function bindSharePicture(channel) {
        var button = channel.querySelector('[data-sp-share-picture]');
        var help = channel.querySelector('[data-sp-share-help]');
        var text = channel.querySelector('[data-sp-text]');
        var status = channel.querySelector('[data-sp-status]');
        if (!button || !text || !navigator.share || !navigator.canShare || !window.fetch || !window.File) {
            return;
        }
        var src = button.getAttribute('data-src');
        if (!src) {
            return;
        }
        window.fetch(src, { credentials: 'same-origin' }).then(function (res) {
            return res.ok ? res.blob() : null;
        }).then(function (blob) {
            if (!blob) {
                return;
            }
            var type = blob.type || 'image/png';
            var name = 'newsletter-picture.' + (type.indexOf('jpeg') !== -1 ? 'jpg' : 'png');
            var file = new File([blob], name, { type: type });
            if (!navigator.canShare({ files: [file] })) {
                return;
            }
            button.hidden = false;
            if (help) {
                help.hidden = false;
            }
            button.addEventListener('click', function () {
                var words = text.textContent || '';
                // Both start inside the tap: the copy first, then the menu.
                if (navigator.clipboard && window.isSecureContext && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(words).then(function () {}, function () {});
                }
                navigator.share({ files: [file] }).then(function () {
                    say(status, 'Now paste the caption in Instagram.');
                }, function (err) {
                    if (err && 'AbortError' === err.name) {
                        return; // they closed the menu
                    }
                    say(status, 'That didn’t work. Save the picture above and copy the caption instead.');
                });
            });
        }).catch(function () {
            // Leave the button hidden: saving the picture still works.
        });
    }

    function boot() {
        var channels = document.querySelectorAll('[data-sp-channel]');
        Array.prototype.forEach.call(channels, function (channel) {
            var button = channel.querySelector('[data-sp-copy]');
            var text = channel.querySelector('[data-sp-text]');
            var status = channel.querySelector('[data-sp-status]');
            if (!button || !text) {
                return;
            }
            button.addEventListener('click', function () {
                copy(text, status);
            });
            // 4.40.0: "Copy & open Facebook" copies, then the link opens Facebook.
            var open = channel.querySelector('[data-sp-copy-open]');
            if (open) {
                open.addEventListener('click', function () {
                    copy(text, status);
                });
            }
            bindSharePicture(channel);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
}());

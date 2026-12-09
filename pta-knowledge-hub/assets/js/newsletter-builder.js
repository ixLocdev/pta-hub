/**
 * PTA Knowledge Hub — Newsletter Builder
 *
 * Makes the guided newsletter form (rendered server-side by
 * class-newsletter-builder.php) interactive:
 *
 *   - Prefills the form from `ptkNlData.blocks` (edit mode; harmless no-op
 *     for a brand-new newsletter, whose blocks are already empty).
 *   - Lets volunteers add/remove repeatable rows (events, story cards,
 *     footer links) and pick images via the WP media library.
 *   - Builds step 4's arrange list from the live sections, so volunteers can
 *     drag (mouse, touch or pen — see bindArrangeDrag()) or use Arrow
 *     Up/Down on a row's handle (bindArrangeKeyboard()) to order the
 *     newsletter, take a section out without losing what they typed in it,
 *     and add it back — never touching the pinned header/footer.
 *   - Shows a quiet soft-length counter next to a field's help text once
 *     it's close to (or past) the length that reads best — never a hard
 *     limit (updateFieldCounter(), assets/js/newsletter-counter.js).
 *   - Keeps the hidden #ptk-nl-blocks-json field in sync with the DOM on
 *     every change, and once more on submit, so the PHP save handler
 *     always receives a current, well-formed blocks array. (PHP
 *     re-sanitizes everything server-side — this JS only needs to produce
 *     well-formed structure, not sanitize values.)
 *
 * DOM contract (see class-newsletter-builder.php render_page()):
 *   #ptk-nl-blocks > section.ptk-nl-block[data-type][data-pinned]
 *     - single-instance fields: [data-field] inputs/textareas directly in
 *       the section (not inside a repeatable rows container).
 *     - repeatable collections: div.ptk-nl-rows[data-rows][data-rows-for]
 *       + button.ptk-nl-add + template[data-row-template] (one row's
 *       markup, fields with no static id).
 *   #ptk-nl-blocks-json — hidden input the save handler reads.
 */
(function ($) {
    'use strict';

    // Unique ids handed out to cloned row fields so their <label for> can
    // point at them (accessibility). Template fields ship with no id to
    // avoid collisions between rows, so this file owns id assignment.
    var uidCounter = 0;

    // One reusable wp.media frame for the whole session (created lazily on
    // first use). Recreating it per click leaks detached frame views, so we
    // keep a single instance and just re-point it at whichever image field
    // was clicked via mediaTargetField.
    var mediaFrame = null;
    var mediaTargetField = null;

    // The step currently shown in the wizard (1-based). Kept in a
    // module-scoped var rather than read back from the DOM so showStep()
    // has a single source of truth for "where we're coming from" (e.g.
    // which sidebar button currently owns aria-current).
    var currentStep = 1;
    var FIRST_STEP = 1;
    // Round 3.1 (spec item 5): the old step 4 "Finish & publish" is now two
    // steps -- 4 "Finish editing" (order + the footer) and 5 "Publish &
    // share" (photo check, Save/Publish/Update, sharing).
    // 4.37.0: six steps -- 5 "Check it" (preview link) and 6 "Send it out".
    // The numbers come from PHP (PTK_Newsletter_Builder::STEP_*) so the two
    // sides can't disagree; the fallbacks match them.
    var LAST_STEP = (typeof ptkNlData !== 'undefined' && ptkNlData && parseInt(ptkNlData.lastStep, 10)) || 6;
    var ORDER_STEP = (typeof ptkNlData !== 'undefined' && ptkNlData && parseInt(ptkNlData.orderStep, 10)) || 4;

    // Live preview. The iframe is a REAL 840px-wide viewport — the width the
    // newsletter design is built for — so the design's clamp(..., Nvw, ...)
    // type resolves exactly as it will in a family's inbox/browser. It is
    // then scaled down to whatever width the preview column has. Injecting
    // the HTML into this page instead would resolve vw against the admin
    // window and quietly lie about the type.
    var PREVIEW_WIDTH = 840;
    var PREVIEW_DEBOUNCE = 400;
    var previewTimer = null;
    var resizeTimer = null;

    // Every request gets a number; only the newest one's reply is allowed to
    // touch the iframe. Without this, two edits in quick succession whose
    // replies land out of order would leave the older HTML on screen.
    var previewSeq = 0;

    // Block types currently outlined in the preview (the step you're on, or
    // the field you're in). Re-applied after every refresh because the iframe
    // document is rebuilt from scratch each time.
    var highlightTypes = [];

    // Injected into the preview document, not the newsletter HTML — the
    // outline is a builder affordance and never reaches what's published.
    // 4.38.0: the outline is the Hub's teal and settles onto the section
    // (180ms) instead of snapping. Blocks written with the class already on
    // get no transition, so a refresh never flashes it.
    var PREVIEW_STYLE =
        '[data-ptk-block]{outline:3px solid transparent;outline-offset:-6px;' +
        'transition:outline-color .18s ease,outline-offset .18s ease;}' +
        '.ptk-nl-hi{outline-color:#356F8A;outline-offset:-3px;}' +
        '@media (prefers-reduced-motion:reduce){[data-ptk-block]{transition:none;}}';

    /* ──────────────────────────────────────────
     * Motion (4.38.0, motion audit 2026-12-03)
     *
     * Motion here is for orientation only: what just appeared, what just
     * went away, where did I go. One curve family (the 4.36 date sort's),
     * everything under 300ms except the passive "here it is" tint.
     * Reduced motion: no movement or height change; at most a short fade.
     * Read live, so changing the system setting applies at once.
     * ────────────────────────────────────────── */

    var REDUCE_MQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var EASE_OUT = 'cubic-bezier(0.215, 0.61, 0.355, 1)';
    var EASE_OUT_STRONG = 'cubic-bezier(0.23, 1, 0.32, 1)';
    var TINT = 'rgba(53, 111, 138, 0.16)';

    function motionOK() {
        return !(REDUCE_MQ && REDUCE_MQ.matches);
    }

    function canAnimate(el) {
        return !!el && typeof el.animate === 'function';
    }

    /** Stop whatever motion this helper last started on el (rapid clicks). */
    function stopAnim(el) {
        if (el && el._ptkAnim) {
            var a = el._ptkAnim;
            el._ptkAnim = null;
            a.cancel();
        }
    }

    /**
     * Grow el open from nothing to its natural height, fading in and
     * settling `drift` px upward. el must already be visible.
     * @return {Animation|null}
     */
    function growIn(el, duration, drift) {
        if (!canAnimate(el)) {
            return null;
        }
        stopAnim(el);
        var a;
        if (!motionOK()) {
            a = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease' });
        } else {
            var h = el.getBoundingClientRect().height;
            el.style.overflow = 'hidden';
            a = el.animate([
                { height: '0px', opacity: 0, transform: 'translateY(' + (drift || 0) + 'px)' },
                { height: h + 'px', opacity: 1, transform: 'none' }
            ], { duration: duration || 240, easing: EASE_OUT_STRONG });
        }
        el._ptkAnim = a;
        var clear = function () {
            el.style.overflow = '';
            if (el._ptkAnim === a) {
                el._ptkAnim = null;
            }
        };
        a.onfinish = clear;
        a.oncancel = clear;
        return a;
    }

    /** Close el up to nothing, then call done(). Instant with reduced motion. */
    function shrinkOut(el, duration, done) {
        if (!canAnimate(el) || !motionOK()) {
            done();
            return;
        }
        stopAnim(el);
        var h = el.getBoundingClientRect().height;
        el.style.overflow = 'hidden';
        var a = el.animate([
            { height: h + 'px', opacity: 1 },
            { height: '0px', opacity: 0 }
        ], { duration: duration || 180, easing: EASE_OUT, fill: 'forwards' });
        el._ptkAnim = a;
        a.onfinish = function () {
            el.style.overflow = '';
            if (el._ptkAnim === a) {
                el._ptkAnim = null;
            }
            done();
            a.cancel(); // drop the held end frame; done() has hidden or removed el
        };
        a.oncancel = function () {
            el.style.overflow = '';
        };
    }

    /** A soft teal wash that fades away: "here's the thing that just changed". Colour only, so it stays under reduced motion (shorter). */
    function tintFlash(el) {
        if (!canAnimate(el)) {
            return;
        }
        var end = window.getComputedStyle(el).backgroundColor;
        el.animate([{ backgroundColor: TINT }, { backgroundColor: end }], {
            duration: motionOK() ? 1200 : 600,
            easing: 'ease-out'
        });
    }

    /** Run fn when animation a ends (or now, if there's none). */
    function afterAnim(a, fn) {
        if (a && a.finished && typeof a.finished.then === 'function') {
            a.finished.then(fn, fn);
        } else {
            fn();
        }
    }

    /** One polite live region for short "it worked" words (Copied, Removed). */
    function announce(text) {
        var $live = $('#ptk-nl-live');
        if (!$live.length) {
            $live = $('<div id="ptk-nl-live" class="screen-reader-text" role="status" aria-live="polite"></div>').appendTo('body');
        }
        $live.text('');
        setTimeout(function () {
            $live.text(text);
        }, 50);
    }

    /* ──────────────────────────────────────────
     * Boot
     * ────────────────────────────────────────── */

    $(function () {
        prefillFromData();
        bindAddRow();
        bindRemoveRow();
        bindImagePicker();
        bindSerializeTriggers();
        bindStepNav();
        bindArrangeList();
        bindArrangeDrag();
        bindArrangeKeyboard();
        bindPreviewTriggers();

        // An issue saved before dates sorted themselves may be out of order:
        // put it right quietly (no motion -- nothing "moved" from where the
        // volunteer is looking).
        sortEventRows(false);
        renderArrangeList();
        serialize();

        // Prefill first so step 1's fields are already populated before
        // anything is shown/hidden. No focus move on boot: focus belongs at
        // the top of the document, where the admin notices are (see
        // showStep()'s moveFocus param).
        // startStep arrives as the STRING "4" (wp_localize_script casts
        // scalars), hence parseInt. Guarded like hasData(): a missing
        // ptkNlData must never throw here and leave the wizard inert.
        showStep((typeof ptkNlData !== 'undefined' && ptkNlData && parseInt(ptkNlData.startStep, 10)) || FIRST_STEP, false);

        // Straight away, not debounced: the preview column must never sit
        // blank while a volunteer wonders whether it's broken.
        refreshPreview();

        // Added in 4.1.1. LAST, and each one fenced off on its own: a throw
        // above this line would leave the whole wizard inert, and a throw in
        // one of these must not take the others down with it.
        safeBoot(bindCopyButtons);
        safeBoot(bindPreviewLinks);
        safeBoot(bindUnsavedGuard);
        safeBoot(focusConsentIfRefused);
        // Round 3.1 (spec items 7 & 8): replaces the old native-validation
        // "reveal the step, then rely on the browser" approach, which is
        // exactly what made the first Publish click silently fail -- see
        // bindValidation()'s docblock.
        safeBoot(bindValidation);
        safeBoot(bindLinkStyle);
        safeBoot(bindEventSort);
        safeBoot(bindCollapsibleRows);
        safeBoot(bindAiHelp);
        safeBoot(bindFormatBar);
        // Added in 4.2.0, fenced off the same way.
        safeBoot(openFilledDisclosures);
        // Added in 4.4.0 (round 3): an existing "crop" photo shows its
        // picker immediately, with no click required.
        safeBoot(initFocalPickers);
        // Round 4: "Add from your calendar" on step 2.
        safeBoot(bindCalendarImport);
        // Round 5: "Bring in your recent posts" on step 3 (Stories), the
        // step 2/3 jump hints, and the action-bar primary/secondary state.
        safeBoot(bindPostImport);
        safeBoot(bindJumpHints);
        // Round 3.1 (fix 2): "Remove all dates" + its confirm/Undo.
        safeBoot(bindRemoveAllEvents);
        safeBoot(updateEventsActionState);
        safeBoot(updateStoriesActionState);
        // Round 5 (live-testing fix): auto-growing textareas -- bind input,
        // then measure everything once now that prefill has run.
        safeBoot(bindTextareaAutoGrow);
        safeBoot(function () { autoGrowTextareasIn(); });
        // Task 2: one open section at a time. A no-op when the new look is
        // off -- there are no .ptk-fold elements in the DOM to bind to.
        safeBoot(bindFoldAccordion);
    });

    /**
     * Task 2: open (and, if it wasn't already, mark as the remembered
     * section) the fold around a field. Used when a validation error lands
     * inside a closed section, so the error is never hidden. A no-op when
     * $field isn't inside a fold at all -- the new look is off, or the
     * field's block type doesn't fold (only the header doesn't).
     *
     * @param {jQuery} $field
     */
    function openFoldFor($field) {
        // 4.37.0: a field inside a collapsed date/story/note row opens that row too.
        var $collapsedRow = $field.closest('.ptk-nl-row.is-collapsed');
        if ($collapsedRow.length) {
            expandRow($collapsedRow, false);
        }
        var $fold = $field.closest('.ptk-fold');
        if ($fold.length && !$fold.prop('open')) {
            $fold.prop('open', true);
            $fold.trigger('ptk:foldopened');
        }
    }

    /**
     * Task 2: one section open at a time, inside a step. Each fold is
     * PTK_Hub_UI::section_fold()'s <details class="ptk-fold">, a direct
     * child of a .ptk-nl-block (which carries the step it belongs to).
     * Opening one closes every other fold in the SAME step; the open
     * one's block type is kept in the hidden #ptk-nl-open-section field
     * so PTK_Newsletter_Builder::handle_submission() can remember it
     * (user meta, per newsletter) for next time.
     *
     * Listens for both the native 'toggle' event (a person clicking the
     * summary row) and the synthetic 'ptk:foldopened' openFoldFor() fires
     * (opened by script, e.g. a validation error) -- 'toggle' doesn't fire
     * when .open is set programmatically.
     */
    function bindFoldAccordion() {
        var $folds = $('.ptk-nl-block > .ptk-fold');
        if (!$folds.length) {
            return;
        }

        function onFoldChanged(e) {
            var el = e.currentTarget;
            var $fold = $(el);
            var $section = $fold.closest('.ptk-nl-block');
            var step = $section.attr('data-step');
            var $openField = $('#ptk-nl-open-section');

            if (el.open) {
                $('.ptk-nl-block[data-step="' + step + '"] > .ptk-fold').not(el).each(function () {
                    this.open = false;
                });
                $openField.val($section.attr('data-type') || '');
            } else if ($openField.val() === $section.attr('data-type')) {
                // The one just closed was the remembered one -- don't keep
                // claiming it's open on the next save.
                $openField.val('');
            }
        }

        $folds.on('toggle ptk:foldopened', onFoldChanged);
    }

    /**
     * A closed "Add dates" disclosure hiding rows that were saved would look
     * like the dates had vanished. Open any disclosure that has rows in it.
     */
    function openFilledDisclosures() {
        $('[data-disclosure]').each(function () {
            if ($(this).find('[data-rows] > [data-row]').length) {
                this.open = true;
            }
        });
    }

    /* ──────────────────────────────────────────
     * Visible validation (round 3.1, spec items 7 & 8)
     *
     * ROOT CAUSE OF "the first Publish click doesn't work" (item 8,
     * reproduced in Playground before this fix): the form relied on the
     * BROWSER's own constraint validation (the issue number's `required`,
     * and `type="url"` on the featured/story-card/footer link fields). A
     * browser blocks submission when any field fails that check -- but it
     * can only show its native red-outline/tooltip on a field that is
     * VISIBLE, and every step but the current one is `display:none`. So
     * when an invalid field sat on a step the volunteer wasn't looking at
     * (a required issue number back on step 1, or a link typed without
     * https:// on step 3), clicking Publish on the last step:
     *   1. The browser silently refused to submit (no visible error --
     *      it cannot show a tooltip on a hidden element).
     *   2. The OLD `invalid` handler (removed here) switched to that
     *      field's step, but never resubmitted.
     * So the newsletter simply didn't save, with no visible reason, and
     * the volunteer had to click Publish a SECOND time -- now that the
     * field was on a visible step, the browser could finally do its job
     * (or the value turned out fine and nothing had actually been wrong
     * except its visibility). That exactly matches "first click doesn't
     * work, second one does."
     *
     * FIX: the form now carries `novalidate` (see class-newsletter-
     * builder.php), so the browser's own validation never runs at all.
     * This file owns validation completely instead: on submit, check every
     * `[data-validate]` field plus the required issue number, mark each
     * invalid one in place (red outline, inline message, its section's
     * heading flagged), jump to the FIRST invalid field's step and focus
     * it, and show a summary at the top of "Publish & share". Nothing here
     * blocks a valid submission, and a fixed field clears its own error the
     * moment it's fixed.
     * ────────────────────────────────────────── */

    var VALIDATE_MESSAGES = {
        required: 'Please enter the issue number for this newsletter.',
        link: 'This link needs to start with https:// — paste the full address.',
        'link-or-email': 'This needs to be a web address starting with https://, or an email address.'
    };

    /**
     * Whether one field is currently valid. Empty is always valid for an
     * optional (non-required) field -- only a field with something typed
     * into it that doesn't look right is flagged.
     *
     * @param {jQuery} $field
     * @return {boolean}
     */
    function fieldIsValid($field) {
        if ($field.is('[name="ptk_nl_issue"]')) {
            return !$field.prop('required') || '' !== $.trim($field.val());
        }
        var kind = $field.attr('data-validate');
        if (!kind) {
            return true;
        }
        var value = $.trim($field.val());
        if ('' === value) {
            return true; // Every data-validate field here is optional.
        }
        if (typeof window.ptkNlLooksLikeLinkOrEmail !== 'function') {
            return true; // Validator script failed to load -- never block on that.
        }
        return 'link-or-email' === kind
            ? window.ptkNlLooksLikeLinkOrEmail(value)
            : window.ptkNlLooksLikeUrl(value);
    }

    /** The plain-English message for one field's current problem. */
    function fieldMessage($field) {
        if ($field.is('[name="ptk_nl_issue"]')) {
            return VALIDATE_MESSAGES.required;
        }
        var kind = $field.attr('data-validate');
        return VALIDATE_MESSAGES[kind] || 'Please check this field.';
    }

    /** Give a field a stable id if it doesn't have one (for aria-describedby). */
    function ensureId($field) {
        var id = $field.attr('id');
        if (id) {
            return id;
        }
        uidCounter++;
        id = 'ptk-nl-dyn-' + uidCounter;
        $field.attr('id', id);
        return id;
    }

    /** Mark one field invalid: full red outline, inline message, heading flagged. */
    function markFieldInvalid($field) {
        var id = ensureId($field);
        var msgId = id + '-error';

        // Task 2: a validation error is one of the two things that force a
        // closed section open (the other being "empty and first in its
        // step", decided server-side) -- an error hidden inside a closed
        // fold would be exactly the invisible-validation problem this
        // whole mechanism exists to fix. No-op when the new look is off:
        // openFoldFor() finds no .ptk-fold and returns immediately.
        openFoldFor($field);

        $field.addClass('ptk-nl-field-invalid').attr('aria-invalid', 'true');
        addDescribedBy($field, msgId);

        var $msg = $field.nextAll('.ptk-nl-field-error-msg').first();
        if (!$msg.length || $msg.attr('id') !== msgId) {
            $msg = $('<p class="ptk-nl-field-error-msg" role="alert"></p>').attr('id', msgId);
            $field.after($msg);
            // Only when the message is new, never on each keystroke after.
            if (canAnimate($msg[0])) {
                $msg[0].animate(motionOK()
                    ? [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }]
                    : [{ opacity: 0 }, { opacity: 1 }],
                    { duration: motionOK() ? 180 : 100, easing: EASE_OUT });
            }
        }
        $msg.text(fieldMessage($field));

        var $section = $field.closest('.ptk-nl-block');
        $section.find('.ptk-nl-block-header h3').first().addClass('ptk-nl-heading-invalid');
    }

    /** Clear one field's invalid state, and its section heading's flag if nothing else in it is invalid. */
    function clearFieldInvalid($field) {
        var id = $field.attr('id');
        $field.removeClass('ptk-nl-field-invalid').removeAttr('aria-invalid');
        if (id) {
            $('#' + id + '-error').remove();
        }

        var $section = $field.closest('.ptk-nl-block');
        if (!$section.find('.ptk-nl-field-invalid').length) {
            $section.find('.ptk-nl-block-header h3').first().removeClass('ptk-nl-heading-invalid');
        }
    }

    /** Every field this page knows how to validate. */
    function validatableFields() {
        var $fields = $('[data-validate]');
        var $issue = $('[name="ptk_nl_issue"]');
        return $issue.length ? $fields.add($issue) : $fields;
    }

    /**
     * Run every validator, mark each invalid field, and return the list of
     * problems found (each: {$field, step, label}), in document order.
     * Fields inside an excluded (left-out) section are skipped -- they
     * aren't part of what gets saved.
     */
    function runValidation() {
        var problems = [];

        validatableFields().each(function () {
            var $field = $(this);
            if ($field.closest('[data-excluded]').length) {
                clearFieldInvalid($field);
                return;
            }
            if (fieldIsValid($field)) {
                clearFieldInvalid($field);
                return;
            }
            markFieldInvalid($field);
            var $section = $field.closest('[data-step]');
            var step = parseInt($section.attr('data-step'), 10);
            problems.push({
                $field: $field,
                step: isNaN(step) ? currentStep : step,
                label: sectionLabel($section.hasClass('ptk-nl-block') ? $section : $field.closest('.ptk-nl-block'))
            });
        });

        return problems;
    }

    /**
     * Round 3.1 fix (item 4): scroll a field to the vertical CENTER of the
     * viewport, then focus it without scrolling again. A validation jump
     * that only calls .focus() lets the browser pick where to scroll to --
     * usually just far enough to bring the field's own top edge into view,
     * which can leave the inline error message BELOW it (and, on this admin
     * screen, under the fixed WP admin bar) off-screen. Centering first
     * means both the field and its message underneath are visible; the
     * focus call afterward uses preventScroll so it can't undo that by
     * jumping the browser back to its own idea of "into view".
     *
     * @param {jQuery|HTMLElement} target
     */
    function scrollAndFocus(target) {
        var el = target && target.jquery ? target[0] : target;
        if (!el) {
            return;
        }
        if (typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ block: 'center' });
        }
        if (typeof el.focus === 'function') {
            el.focus({ preventScroll: true });
        }
    }

    /** Build/update/clear the "N things need fixing" summary atop "Publish & share". */
    function renderValidationSummary(problems) {
        var $box = $('#ptk-nl-validation-summary');
        if (!$box.length) {
            return;
        }
        if (!problems.length) {
            $box.attr('hidden', true).empty();
            return;
        }

        var count = problems.length;
        var $list = $('<ul></ul>');
        problems.forEach(function (problem, i) {
            var id = ensureId(problem.$field);
            var $li = $('<li></li>');
            var $link = $('<a href="#"></a>')
                .text(problem.label + ': ' + fieldMessage(problem.$field))
                .on('click', function (e) {
                    e.preventDefault();
                    showStep(problem.step, false);
                    scrollAndFocus(document.getElementById(id));
                });
            $li.append($link);
            $list.append($li);
            void i;
        });

        $box.empty()
            .append($('<p></p>').text(count === 1 ? '1 thing needs fixing:' : count + ' things need fixing:'))
            .append($list)
            .removeAttr('hidden');
    }

    /**
     * Own the form's validation completely (see the block comment above):
     * run on submit, block an invalid submission, jump to and focus the
     * first problem, and clear each field's own error the moment it's
     * fixed.
     */
    function bindValidation() {
        var $form = $('#ptk-nl-form');
        if (!$form.length) {
            return;
        }

        $form.on('submit', function (e) {
            serialize();
            var problems = runValidation();
            renderValidationSummary(problems);

            if (!problems.length) {
                return; // Let the real submit through.
            }

            e.preventDefault();
            showStep(problems[0].step, false);
            scrollAndFocus(problems[0].$field);
        });

        // Errors clear themselves the moment the field is fixed -- no need
        // to press Save/Publish again to find out.
        $(document).on('input change', '[data-validate], [name="ptk_nl_issue"]', function () {
            var $field = $(this);
            if (fieldIsValid($field)) {
                clearFieldInvalid($field);
            }
        });
    }

    /**
     * Publishing was turned into a draft because the photo check wasn't
     * ticked: move focus to that checkbox, where the explanation sits.
     */
    function focusConsentIfRefused() {
        if (typeof ptkNlData === 'undefined' || !ptkNlData || !parseInt(ptkNlData.focusConsent, 10)) {
            return;
        }
        var box = document.getElementById('ptk-nl-pii-ok');
        if (box && !box.closest('[hidden]')) {
            scrollAndFocus(box);
        }
    }

    // Round 3.1 fix (item 2): the set of story-image ids serialize() last
    // saw, so updatePhotoCheck() can tell "a photo was just added/changed"
    // (reset consent) apart from "nothing about the photos changed" (leave
    // the checkbox alone). Seeded on the very first call (page load) rather
    // than starting empty, so loading an already-published newsletter with
    // photos doesn't look like every one of them just got added. null means
    // "not seeded yet".
    var lastKnownImageIds = null;

    /**
     * Every image_id > 0 in these blocks, sorted -- mirrors
     * PTK_Newsletter_Data::blocks_image_ids() closely enough for an
     * equality check (order-independent, deduped is not required since
     * duplicates cancel out on both sides of the comparison).
     *
     * @param {Array} blocks
     * @return {number[]}
     */
    function collectImageIds(blocks) {
        var ids = [];
        for (var i = 0; i < blocks.length; i++) {
            var data = blocks[i].data || {};
            for (var key in data) {
                if (!Object.prototype.hasOwnProperty.call(data, key)) {
                    continue;
                }
                if (key === 'image_id' && parseInt(data[key], 10) > 0) {
                    ids.push(parseInt(data[key], 10));
                } else if (Array.isArray(data[key])) {
                    for (var j = 0; j < data[key].length; j++) {
                        if (data[key][j] && parseInt(data[key][j].image_id, 10) > 0) {
                            ids.push(parseInt(data[key][j].image_id, 10));
                        }
                    }
                }
            }
        }
        return ids.sort(function (a, b) { return a - b; });
    }

    /** Do these two already-sorted id lists hold the exact same ids? */
    function sameIds(a, b) {
        if (a.length !== b.length) {
            return false;
        }
        for (var i = 0; i < a.length; i++) {
            if (a[i] !== b[i]) {
                return false;
            }
        }
        return true;
    }

    /**
     * Show the photo check only while the newsletter has a photo in it --
     * the same rule the server uses (PTK_Newsletter_Data::blocks_have_images).
     * Uses the `hidden` attribute, not jQuery .toggle(), and the gate carries
     * no data-step, so showStep() and this never fight.
     *
     * Round 3.1 fix (item 2): also resets the consent checkbox (unticked,
     * "Confirmed on..." note hidden) the moment a story image is added,
     * removed, or swapped for a different one -- a checkbox left ticked
     * from BEFORE that change must never keep reading as consent for
     * photos it never actually covered. The Instagram square's own photo
     * is handled the same way, separately, in share-panel.js (it lives
     * outside this form's blocks entirely).
     */
    function updatePhotoCheck(blocks) {
        var ids = collectImageIds(blocks);
        var has = ids.length > 0;

        var gate = document.querySelector('[data-pii-gate]');
        if (gate) {
            gate.hidden = !has;
        }

        if (lastKnownImageIds === null) {
            lastKnownImageIds = ids; // First call (page load) -- nothing changed yet.
        } else if (!sameIds(lastKnownImageIds, ids)) {
            var $box = $('#ptk-nl-pii-ok');
            if ($box.length && $box.prop('checked')) {
                $box.prop('checked', false);
            }
            $('[data-pii-note]').remove();
            lastKnownImageIds = ids;
        }
    }

    /** Run one optional boot step; log a failure instead of throwing it. */
    function safeBoot(fn) {
        try {
            fn();
        } catch (err) {
            if (window.console && window.console.error) {
                window.console.error('Newsletter builder: part of the page failed to start:', err);
            }
        }
    }

    /* ──────────────────────────────────────────
     * Copy buttons: <button data-ptk-copy="#selector"> copies that field's
     * value (or, for a link, its href).
     * ────────────────────────────────────────── */

    function bindCopyButtons() {
        $(document).on('click', '[data-ptk-copy]', function (e) {
            e.preventDefault();
            var $button = $(this);
            var $source = $($button.attr('data-ptk-copy')).first();
            if (!$source.length) {
                return;
            }
            var text = $source.is('a') ? $source.attr('href') : $source.val();
            var label = $button.data('ptkCopyLabel') || $button.text();
            $button.data('ptkCopyLabel', label);

            function done(ok) {
                // Keep the button's width so the shorter word doesn't shift things.
                $button.css('min-width', $button.outerWidth() + 'px');
                $button.text(ok ? 'Copied \u2713' : 'Press Ctrl+C (or \u2318C) to copy')
                    .toggleClass('is-copied', !!ok);
                if (ok) {
                    announce('Copied');
                }
                clearTimeout($button.data('ptkCopyTimer'));
                $button.data('ptkCopyTimer', setTimeout(function () {
                    $button.text(label).removeClass('is-copied').css('min-width', '');
                }, 2000));
            }

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(function () {
                    done(true);
                }, function () {
                    done(fallbackCopy($source, text));
                });
            } else {
                done(fallbackCopy($source, text));
            }
        });
    }

    /** Older browsers / non-secure pages: select the text and copy that. */
    function fallbackCopy($source, text) {
        try {
            if ($source.is('input, textarea')) {
                $source.trigger('focus').trigger('select');
                return document.execCommand('copy');
            }
            var $tmp = $('<textarea readonly style="position:absolute;left:-9999px;"></textarea>').val(text).appendTo('body');
            $tmp.trigger('select');
            var ok = document.execCommand('copy');
            $tmp.remove();
            return ok;
        } catch (err) {
            return false;
        }
    }

    /* ──────────────────────────────────────────
     * Preview links, without reloading the page.
     *
     * The panel's Create / Stop sharing controls are real <form>s that post
     * to admin.php (they still work without JavaScript). Here they become
     * AJAX calls that swap the panel's body in place, so nothing typed into
     * the newsletter is lost and the volunteer stays on step 4.
     * ────────────────────────────────────────── */

    function bindPreviewLinks() {
        if (typeof ptkNlData === 'undefined' || !ptkNlData || !ptkNlData.ajaxUrl || !ptkNlData.previewLinkNonce) {
            return; // Leave the plain forms to do their job.
        }

        $(document).on('submit', '[data-preview-link-action]', function (e) {
            var $form = $(this);
            var $panel = $form.closest('[data-preview-link-panel]');
            var postId = parseInt($panel.attr('data-post-id'), 10) || 0;
            if (!postId) {
                return; // Let the form post normally.
            }
            e.preventDefault();

            var mode = $form.attr('data-preview-link-action');
            var $status = $panel.find('[data-preview-link-status]');
            var $button = $form.find('button[type="submit"]');

            $button.prop('disabled', true);
            $status.text(mode === 'generate' ? 'Making a link\u2026' : 'Stopping the link\u2026');

            $.post(ptkNlData.ajaxUrl, {
                action: 'ptk_nl_preview_link',
                nonce: ptkNlData.previewLinkNonce,
                post_id: postId,
                mode: mode
            }).done(function (response) {
                if (!response || !response.success || !response.data || typeof response.data.html !== 'string') {
                    $button.prop('disabled', false);
                    $status.text((response && response.data && response.data.message) || 'That didn\u2019t work. Please try again.');
                    return;
                }
                $panel.find('[data-preview-link-body]').html(response.data.html);
                $status.text(response.data.message || '');

                // Keep keyboard users where the action happened.
                var $focus = $panel.find('#ptk-nl-preview-url');
                if (!$focus.length) {
                    $focus = $panel.find('[data-preview-link-body] button').first();
                }
                $focus.trigger('focus');
            }).fail(function (xhr) {
                $button.prop('disabled', false);
                var msg = xhr && xhr.responseJSON && xhr.responseJSON.data && xhr.responseJSON.data.message;
                $status.text(msg || 'That didn\u2019t work \u2014 check your connection and try again. Nothing you typed was lost.');
            });
        });
    }

    /* ──────────────────────────────────────────
     * Unsaved-changes guard.
     *
     * The newsletter is only saved when a Save / Publish / Update button is
     * pressed, so leaving the page any other way throws edits away. Warn
     * first -- but only when something really changed. "Changed" means the
     * newsletter as it would be saved (blocks, issue, date) differs from how
     * it loaded, so typing something and deleting it again doesn't nag.
     * The share panel saves itself and is not part of this.
     * ────────────────────────────────────────── */

    function bindUnsavedGuard() {
        var $form = $('#ptk-nl-form');
        if (!$form.length) {
            return;
        }

        var baseline = formState();
        var submitting = false;
        var dirty = false;

        // A cheap flag on input; the snapshot comparison on leaving is what
        // decides.
        $form.on('input change', function () {
            dirty = true;
        });
        $(document).on('click', '.ptk-nl-add, .ptk-nl-remove-row, .ptk-nl-add-image, .ptk-nl-remove-image, .ptk-nl-arr-up, .ptk-nl-arr-down, .ptk-nl-arr-remove, .ptk-nl-arr-addback, ' +
            '[data-calendar-add], [data-calendar-add-all], [data-calendar-undo-add], [data-calendar-remove-existing], ' +
            '[data-post-add], [data-post-undo-add], ' +
            '[data-remove-all-confirm-yes], [data-events-undo-remove-all]', function () {
            dirty = true;
        });
        $(document).on('sortstop', '[data-arrange]', function () {
            dirty = true;
        });

        // A real save is leaving on purpose.
        $form.on('submit', function () {
            submitting = true;
        });

        window.addEventListener('beforeunload', function (e) {
            if (submitting || !dirty || formState() === baseline) {
                return undefined;
            }
            e.preventDefault();
            e.returnValue = '';
            return '';
        });
    }

    /** Everything a save would send, as one comparable string. */
    function formState() {
        serialize();
        return [
            $('#ptk-nl-blocks-json').val(),
            $('[name="ptk_nl_issue"]').val(),
            $('[name="ptk_nl_date"]').val()
        ].join('\u0000');
    }

    /* ──────────────────────────────────────────
     * Wizard step navigation
     * ────────────────────────────────────────── */

    /**
     * Show step `n` of the wizard and hide every other step, everywhere in
     * the wizard (sidebar current-step marker, step heading, block
     * sections, the arrange panel, the finish/publish step, and the
     * preview-link panel). The live preview column (`.ptk-nl-preview`) carries no
     * data-step and is therefore never touched here — it stays visible on
     * every step by construction.
     *
     * Visibility rule: an element is shown iff it is `[data-step="n"]`
     * AND is NOT also `[data-excluded]`. A section that was excluded from
     * this newsletter still carries its type's step (e.g. an excluded
     * Events block keeps data-step="2") so it can be re-included later —
     * without the exclusion check it would reappear, blank, on that step.
     *
     * @param {number} n Step to show (1-based).
     * @param {boolean} moveFocus Whether to pull focus to the new step's
     *   heading. True for real navigation (the volunteer asked to move, so
     *   they should land on what they asked for); false on first load,
     *   where focus belongs at the top of the document — moving it here
     *   scrolls past the WP admin notices, including the one explaining
     *   that an unchecked photo/privacy box downgraded a publish to a
     *   draft.
     */
    function showStep(n, moveFocus) {
        n = Math.min(LAST_STEP, Math.max(FIRST_STEP, n));
        var previousStep = currentStep;
        currentStep = n;

        var $wizard = $('.ptk-nl-wizard');

        $wizard.find('[data-step]').each(function () {
            var $el = $(this);
            var isCurrent = parseInt($el.attr('data-step'), 10) === n;
            var isExcluded = $el.is('[data-excluded]');
            $el.toggle(isCurrent && !isExcluded);
        });

        // Sidebar: move aria-current, don't duplicate it.
        var $stepLinks = $wizard.find('[data-goto-step]');
        $stepLinks.removeAttr('aria-current').removeClass('is-active');
        $stepLinks.filter('[data-goto-step="' + n + '"]')
            .attr('aria-current', 'step')
            .addClass('is-active');

        // Back/Next: hide the ends of the road rather than leaving a
        // control that can't do anything.
        $wizard.find('[data-step-nav="prev"]').toggle(n !== FIRST_STEP);
        $wizard.find('[data-step-nav="next"]').toggle(n !== LAST_STEP);

        // Arriving at the finish step: rebuild the arrange list so it shows
        // the order as it stands right now.
        if (n === ORDER_STEP) {
            renderArrangeList();
        }

        // Point the preview at what this step is about, so the connection
        // between "the form here" and "the newsletter there" is visible
        // rather than something the volunteer has to work out.
        setHighlight(typesForStep(n), !!moveFocus);

        // 4.38.0: the new step fades in, drifting 8px from the side you're
        // heading to (one step at a time; a longer jump just fades). Only
        // when the volunteer moved -- never on page load. The old step is
        // hidden at once so two tall steps never overlap.
        if (moveFocus && previousStep !== n) {
            var dx = Math.abs(n - previousStep) === 1 ? (n > previousStep ? 8 : -8) : 0;
            $wizard.find('[data-step="' + n + '"]').filter(':visible').each(function () {
                if (!canAnimate(this)) {
                    return;
                }
                this.animate(motionOK()
                    ? [{ opacity: 0, transform: 'translateX(' + dx + 'px)' }, { opacity: 1, transform: 'none' }]
                    : [{ opacity: 0 }, { opacity: 1 }],
                    { duration: motionOK() ? 200 : 120, easing: EASE_OUT });
            });
        }

        // Focus management: land keyboard/screen-reader users on the new
        // step's heading so they know where they ended up. Must stay after
        // the toggle loop above — focusing a hidden element no-ops.
        if (moveFocus) {
            $wizard.find('.ptk-nl-step-head[data-step="' + n + '"] h2').first().focus();
        }

        // Round 5 (live-testing fix): a step that was display:none measures
        // scrollHeight 0, so a textarea revealed by switching steps needs
        // re-measuring now that it's actually visible.
        if (typeof autoGrowTextareasIn === 'function') {
            autoGrowTextareasIn($wizard.find('[data-step="' + n + '"]'));
        }
    }

    /**
     * Wire the sidebar "jump to step" buttons and the Back/Next controls.
     * Steps are never locked — a weekly editor must be able to jump
     * straight to step 4 without walking through 2 and 3 first.
     */
    function bindStepNav() {
        $(document).on('click', '[data-goto-step]', function (e) {
            e.preventDefault();
            var target = parseInt($(this).attr('data-goto-step'), 10);
            if (!isNaN(target)) {
                showStep(target, true);
            }
        });

        $(document).on('click', '[data-step-nav]', function (e) {
            e.preventDefault();
            var dir = $(this).attr('data-step-nav') === 'prev' ? -1 : 1;
            showStep(currentStep + dir, true);
        });

        // Task 4: the "Preview" toggle at 782px and below (new look only --
        // the button only exists in the markup when the look is on, so this
        // binding is a harmless no-op with it off). Purely a class + aria
        // flip: newsletter-builder.css's task-4 rules do the showing/hiding
        // by height alone, never width, so scalePreview()'s own math (fixed
        // at boot) never needs recomputing here.
        $(document).on('click', '.ptk-nl-preview-toggle', function () {
            var $btn = $(this);
            var $preview = $('.ptk-nl-preview');
            var open = $preview.toggleClass('ptk-nl-preview-open').hasClass('ptk-nl-preview-open');
            $btn.attr('aria-expanded', open ? 'true' : 'false');
        });
    }

    /* ──────────────────────────────────────────
     * Live preview
     *
     * The newsletter builds itself beside the form: every edit re-renders
     * it through the REAL renderer server-side (see
     * PTK_Newsletter_Builder::handle_preview_ajax), so what's on screen is
     * what families will get — not a JS approximation that could disagree
     * with the saved article.
     * ────────────────────────────────────────── */

    /** The preview iframe element, or null if the page has no preview column. */
    function previewFrame() {
        return document.getElementById('ptk-nl-preview-frame');
    }

    /** The preview iframe's document, or null before it's writable. */
    function previewDoc() {
        var frame = previewFrame();
        if (!frame) {
            return null;
        }
        try {
            return frame.contentDocument || (frame.contentWindow && frame.contentWindow.document) || null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Wrap the iframe once in a box we're allowed to size. The iframe itself
     * has to stay a full 840px wide (that's the point — see PREVIEW_WIDTH);
     * `transform: scale()` shrinks how it LOOKS but not the space it claims,
     * so without this wrapper the scaled-down preview would leave a column of
     * dead space the size of the unscaled frame. The wrapper is the one that
     * gets the scaled-down height.
     *
     * Wraps ONCE, and any document reference must be taken AFTER it: .wrap()
     * detaches and re-inserts the iframe, and removing an iframe from the
     * document discards its browsing context — re-inserting it builds a fresh
     * one at about:blank. A `document` captured before the wrap is therefore
     * dead, and writing into it puts the newsletter in a document nobody can
     * see. Callers wrap first, then ask for the document.
     *
     * @return {jQuery} The wrapper, or an empty set if there's no iframe.
     */
    function previewWrap() {
        var frame = previewFrame();
        if (!frame) {
            return $();
        }

        var $frame = $(frame);
        var $wrap = $frame.parent('.ptk-nl-preview-scale');

        if (!$wrap.length) {
            $frame.wrap('<div class="ptk-nl-preview-scale" style="overflow:hidden;"></div>');
            $wrap = $frame.parent('.ptk-nl-preview-scale');
            $frame.css({
                width: PREVIEW_WIDTH + 'px',
                border: '0',
                display: 'block',
                transformOrigin: 'top left'
            });

            // Bound once, here, to the iframe ELEMENT rather than per-write to
            // its contentWindow: the element outlives every document we write,
            // so one handler covers them all instead of accumulating a dead
            // one per refresh (i.e. per keystroke-batch) all session.
            //
            // Fires when each written document finishes loading, which is when
            // its images have landed and made the newsletter taller — re-fit
            // then, or the bottom of the preview stays clipped.
            $frame.on('load', scalePreview);
        }

        return $wrap;
    }

    /**
     * Fit the 840px preview into however much room the column has, and give
     * the wrapper the height the scaled preview actually occupies.
     * Recomputed after every refresh (the content's height changes as the
     * newsletter grows) and whenever the column's width changes.
     */
    function scalePreview() {
        var frame = previewFrame();
        if (!frame) {
            return;
        }

        var $wrap = previewWrap();
        var $panel = $('.ptk-nl-preview');
        var panelWidth = $panel.width();

        if (!panelWidth || panelWidth <= 0) {
            return; // Column not laid out yet (or hidden) — nothing to fit to.
        }

        // Never scale UP past the design's own width: 840px is what the
        // newsletter is drawn for, and stretching it would just blur it.
        var scale = Math.min(1, panelWidth / PREVIEW_WIDTH);
        var height = previewContentHeight();

        frame.style.width = PREVIEW_WIDTH + 'px';
        frame.style.height = height + 'px';
        frame.style.transformOrigin = 'top left';
        frame.style.transform = 'scale(' + scale + ')';

        $wrap.css('height', Math.ceil(height * scale) + 'px');
    }

    /**
     * How tall the rendered newsletter is at 840px wide. The iframe is sized
     * to its whole content rather than scrolled internally, so the preview
     * reads as one continuous newsletter — a scrollbar inside a scaled-down
     * frame is a fiddly target and hides how long the newsletter got.
     */
    function previewContentHeight() {
        var doc = previewDoc();
        if (!doc || !doc.body) {
            return 600;
        }
        return Math.max(doc.body.scrollHeight, doc.body.offsetHeight, 1);
    }

    /**
     * Replace the preview document with freshly rendered newsletter HTML.
     *
     * The body is pinned to 840px so the render is measured against the
     * width the design targets, regardless of how small the column is.
     */
    function writePreview(html) {
        // Wrap FIRST, then read the document — never the other way round. The
        // first write is the one that matters: previewWrap() re-parents the
        // iframe, which throws away whatever document existed before it, so a
        // reference taken any earlier would be stale and this whole render
        // would land somewhere detached and invisible. See previewWrap().
        previewWrap();

        var frame = previewFrame();
        var doc = previewDoc();
        if (!frame || !doc) {
            return;
        }

        // 4.38.0: after the first write, swap only the body. Rebuilding the
        // whole document re-fetched the fonts on every edit, so the preview
        // blinked and could jump. The newsletter HTML carries no scripts,
        // so nothing is lost. The marker goes if previewWrap() ever gives
        // the iframe a fresh document, and then we write in full again.
        if (doc.body && doc.body.getAttribute('data-ptk-live') === '1') {
            var panel = $('.ptk-nl-preview')[0];
            var keep = panel ? panel.scrollTop : 0;
            doc.body.innerHTML = html;
            applyHighlight();
            scalePreview();
            if (panel) {
                panel.scrollTop = keep;
            }
            // No load event for a body swap: re-fit as each new image lands.
            var imgs = doc.body.querySelectorAll('img');
            for (var k = 0; k < imgs.length; k++) {
                if (!imgs[k].complete) {
                    imgs[k].addEventListener('load', scalePreview, { once: true });
                }
            }
            return;
        }

        doc.open();
        doc.write(
            '<!DOCTYPE html><html><head><meta charset="utf-8">' +
            // The house fonts: without them the preview shows Helvetica.
            '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,500;1,6..72,500&display=swap">' +
            // Hand-made's handwriting + rounded body fonts.
            '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Nunito:wght@400;500;700;800&display=swap">' +
            '<style>' + PREVIEW_STYLE + '</style></head>' +
            '<body data-ptk-live="1" style="margin:0;width:' + PREVIEW_WIDTH + 'px">' + html + '</body></html>'
        );
        doc.close();

        // The document was just rebuilt, so the outline went with it.
        applyHighlight();

        // First fit is from the text alone; the iframe's load handler (bound
        // once in previewWrap()) fits again once images are in.
        scalePreview();
    }

    /** Whether the preview endpoint is available (it's localized by PHP). */
    function previewConfigured() {
        return typeof ptkNlData !== 'undefined' && ptkNlData &&
            ptkNlData.ajaxUrl && ptkNlData.previewNonce && previewFrame();
    }

    /**
     * Re-render the preview from the form as it stands right now.
     *
     * Issue and date live OUTSIDE the blocks JSON (they sit in the header
     * card, but with no [data-field], so serialize() never sees them), so
     * they're posted separately. They're read by NAME (`ptk_nl_issue` /
     * `ptk_nl_date`) — the element ids are hyphenated (`ptk-nl-issue`), so an id selector
     * here would match nothing, post nothing, and let the endpoint's
     * fallbacks render a confident "issue 1, today" preview that lies about
     * the exact two fields step 1 exists to set.
     */
    function refreshPreview() {
        if (!previewConfigured()) {
            return;
        }

        // The hidden field is the request body — make sure it's current
        // before reading it, not one edit behind.
        serialize();

        var seq = ++previewSeq;

        $.post(ptkNlData.ajaxUrl, {
            action: 'ptk_nl_preview',
            nonce: ptkNlData.previewNonce,
            blocks: $('#ptk-nl-blocks-json').val(),
            issue: $('[name="ptk_nl_issue"]').val(),
            date: $('[name="ptk_nl_date"]').val(),
            edit_id: $('[name="ptk_nl_edit_id"]').val() || 0
        }).done(function (response) {
            if (seq !== previewSeq) {
                return; // A newer edit is already in flight — this reply is stale.
            }
            if (!response || !response.success || !response.data || typeof response.data.html !== 'string') {
                showPreviewNote(true);
                return;
            }
            showPreviewNote(false);
            writePreview(response.data.html);
        }).fail(function () {
            if (seq !== previewSeq) {
                return;
            }
            // Keep the last good preview on screen. Blanking it would read as
            // "your newsletter is gone", which is never what happened.
            showPreviewNote(true);
        });
    }

    /** Queue a refresh, collapsing a burst of typing into one request. */
    function schedulePreview() {
        if (previewTimer) {
            clearTimeout(previewTimer);
        }
        previewTimer = setTimeout(function () {
            previewTimer = null;
            refreshPreview();
        }, PREVIEW_DEBOUNCE);
    }

    /** Keep the hidden field current AND queue a preview refresh. */
    function serializeAndPreview() {
        serialize();
        schedulePreview();
    }

    /**
     * Say — quietly — that the preview is behind, without taking anything
     * away. The note sits beside a still-correct preview of the last render;
     * nothing the volunteer typed is lost, and the next edit retries.
     */
    function showPreviewNote(show) {
        var $panel = $('.ptk-nl-preview');
        if (!$panel.length) {
            return;
        }

        var $note = $panel.find('.ptk-nl-preview-note');

        if (!show) {
            $note.remove();
            return;
        }

        if (!$note.length) {
            $note = $('<p class="ptk-nl-preview-note" role="status"></p>')
                .css({ margin: '0 0 8px', fontSize: '12px' })
                .text('Preview couldn\'t update just now — this is your last version. Keep going; it\'ll catch up.');

            // Below the "Live preview" label, above the preview itself: the
            // note is about the preview, so it reads after the thing it's
            // qualifying and before the stale render it's warning about.
            // Prepending would put it above the label, orphaning it from
            // both. Falls back to prepend if the label ever goes away.
            var $label = $panel.find('.ptk-nl-preview-label').first();

            if ($label.length) {
                $label.after($note);
            } else {
                $panel.prepend($note);
            }
        }
    }

    /* ── Preview highlighting ── */

    /**
     * The block types a step owns, taken from the sections themselves
     * (PHP stamps each one with its step) rather than a second copy of the
     * mapping over here that could drift out of agreement with it. Excluded
     * sections are left out: they aren't in the newsletter, so there's
     * nothing of theirs in the preview to outline.
     */
    function typesForStep(n) {
        var types = [];
        $('#ptk-nl-blocks > .ptk-nl-block[data-step="' + n + '"]').not('[data-excluded]').each(function () {
            types.push($(this).attr('data-type'));
        });
        return types;
    }

    /**
     * Outline these block types in the preview (replacing any previous).
     * With follow, also bring that section into view in the preview column
     * (4.38.0) -- used when the volunteer changes step or moves into a
     * different section, never on a refresh.
     */
    function setHighlight(types, follow) {
        highlightTypes = types || [];
        applyHighlight();
        if (follow) {
            followHighlight();
        }
    }

    var lastFollowed = '';

    /** Scroll the preview column (not the page) so the outlined section shows. */
    function followHighlight() {
        var key = highlightTypes.join(',');
        if (!key || key === lastFollowed) {
            return;
        }
        lastFollowed = key;
        var doc = previewDoc();
        var frame = previewFrame();
        var panel = $('.ptk-nl-preview')[0];
        if (!doc || !frame || !panel || panel.scrollHeight <= panel.clientHeight + 1) {
            return; // On phones the preview doesn't scroll itself; leave the page alone.
        }
        var el = doc.querySelector('.ptk-nl-hi');
        if (!el) {
            return;
        }
        var scale = frame.getBoundingClientRect().width / PREVIEW_WIDTH || 1;
        var r = el.getBoundingClientRect();
        var frameTop = frame.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
        var top = frameTop + r.top * scale;
        var bottom = top + r.height * scale;
        if (top >= panel.scrollTop && bottom <= panel.scrollTop + panel.clientHeight) {
            return; // Already in view.
        }
        panel.scrollTo({ top: Math.max(0, top - 16), behavior: motionOK() ? 'smooth' : 'auto' });
    }

    /**
     * Paint the current highlight onto the preview document. Safe to call
     * before the first render — an empty document simply has nothing to
     * match, and writePreview() calls this again on every refresh.
     */
    function applyHighlight() {
        var doc = previewDoc();
        if (!doc || !doc.body) {
            return;
        }

        var all = doc.querySelectorAll('[data-ptk-block]');
        for (var i = 0; i < all.length; i++) {
            var type = all[i].getAttribute('data-ptk-block');
            var on = highlightTypes.indexOf(type) !== -1;
            // classList over a class attribute rewrite: the renderer may put
            // its own classes on a block, and they're not ours to drop.
            all[i].classList.toggle('ptk-nl-hi', on);
        }
    }

    /* ── Preview triggers ── */

    /**
     * Everything that can change what the newsletter looks like refreshes it.
     *
     * The issue/date inputs need their own binding. They sit at the foot of
     * the header card, but they deliberately carry NO [data-field] (they're
     * newsletter-level meta, not part of the header block's JSON), and
     * bindSerializeTriggers() only listens to `#ptk-nl-blocks [data-field]` —
     * so without this, changing the issue number or the date would show a
     * preview that never moves. Matched by NAME, which is the one thing
     * about these two inputs that must never change.
     *
     * Add/remove row, image pick/remove, reorder and include/skip refresh
     * from their own handlers via serializeAndPreview().
     */
    function bindPreviewTriggers() {
        $(document).on('input change', '[name="ptk_nl_issue"], [name="ptk_nl_date"]', function () {
            schedulePreview();
        });

        // Focusing a field points the preview at the matching section — a
        // finer-grained answer to "which bit is this?" than the step alone.
        $(document).on('focusin', '#ptk-nl-blocks [data-field]', function () {
            var type = $(this).closest('.ptk-nl-block').attr('data-type');
            setHighlight(type ? [type] : [], true);
        });

        // Leaving a field hands the highlight back to the step, so the
        // preview never keeps pointing at a section you've moved on from.
        $(document).on('focusout', '#ptk-nl-blocks [data-field]', function () {
            setHighlight(typesForStep(currentStep));
        });

        $(window).on('resize', function () {
            if (resizeTimer) {
                clearTimeout(resizeTimer);
            }
            resizeTimer = setTimeout(function () {
                resizeTimer = null;
                scalePreview();
            }, 150);
        });

        // The column's width can change without the window's doing so (the
        // wizard's own layout, an admin menu collapse). Watch the column
        // itself where the browser lets us; the resize handler above is the
        // floor for browsers that don't.
        if (typeof window.ResizeObserver === 'function') {
            var panel = document.querySelector('.ptk-nl-preview');
            if (panel) {
                var lastWidth = 0;
                new window.ResizeObserver(function () {
                    // Width only: scalePreview() sets the wrapper's HEIGHT,
                    // which changes this element's height, which would call
                    // us straight back. Width is the only thing we react to,
                    // and nothing here changes it.
                    var width = panel.clientWidth;
                    if (width !== lastWidth) {
                        lastWidth = width;
                        scalePreview();
                    }
                }).observe(panel);
            }
        }
    }

    /* ──────────────────────────────────────────
     * Prefill (edit mode)
     * ────────────────────────────────────────── */

    /**
     * Walk the server-rendered sections and fill them in from
     * ptkNlData.blocks (localized by PHP: the saved layout when editing an
     * existing newsletter, or the suggested default layout — already
     * blank — for a new one).
     */
    function prefillFromData() {
        if (typeof ptkNlData === 'undefined' || !ptkNlData || !Array.isArray(ptkNlData.blocks)) {
            return;
        }

        var blocksData = ptkNlData.blocks;

        $('#ptk-nl-blocks > .ptk-nl-block').each(function () {
            var $section = $(this);
            var block = findBlockByType(blocksData, $section.attr('data-type'));
            if (!block || !block.data) {
                return;
            }
            var data = block.data;

            // Single-instance fields (skip anything that lives inside a
            // repeatable rows container — those are handled below).
            $section.find('[data-field]').each(function () {
                var $field = $(this);
                if ($field.closest('[data-rows]').length) {
                    return;
                }
                var field = $field.attr('data-field');
                if (Object.prototype.hasOwnProperty.call(data, field)) {
                    setFieldValue($field, data[field]);
                }
            });

            // Repeatable collections: one row/card per saved item.
            $section.find('[data-rows]').each(function () {
                var $rowsContainer = $(this);
                var key = $rowsContainer.attr('data-rows-for');
                var items = data[key];
                if (!items || !items.length) {
                    return;
                }
                for (var i = 0; i < items.length; i++) {
                    addRow($rowsContainer, items[i]);
                }
            });
        });
    }

    /* ──────────────────────────────────────────
     * Soft length counters (round 6, spec item 1)
     *
     * Never hard limits: nothing here blocks typing, saving or publishing,
     * and no maxlength attribute is ever added. Piggybacks on the same
     * per-field walk serialize() already does on every keystroke, row
     * add/remove, prefill and calendar/post import, so this needs no
     * separate wiring for dynamically added rows or prefilled values.
     * ────────────────────────────────────────── */

    /**
     * Show, update, or hide a field's soft-length counter. A no-op for any
     * field with no entry in PTK_NL_COUNTER_LIMITS (most fields), and safe
     * to call every time serialize() walks a field — it only touches the
     * DOM when the message actually changes.
     *
     * @param {jQuery} $field jQuery-wrapped input/textarea with [data-field].
     * @param {string} sectionType The section's data-type, e.g. "events".
     */
    function updateFieldCounter($field, sectionType) {
        if (typeof ptkNlCounterLimitFor !== 'function') {
            return; // newsletter-counter.js didn't load; never break typing over it.
        }

        var field = $field.attr('data-field');
        var limit = ptkNlCounterLimitFor(sectionType, field);
        var $counter = fieldCounterEl($field, !!limit);

        if (!limit || !$counter || !$counter.length) {
            return;
        }

        var value = $field.val();
        var message = ptkNlCounterMessage(typeof value === 'string' ? value.length : 0, limit);

        if (!message) {
            $counter.prop('hidden', true).text('').removeClass('ptk-nl-field-counter-over');
            return;
        }

        var isOver = value.length > limit;
        $counter.text(message).prop('hidden', false).toggleClass('ptk-nl-field-counter-over', isOver);
    }

    /**
     * Find (or, when needed, create) the counter <span> for a field, living
     * INSIDE its "<p class="description">" help text so it reads on the
     * same line and reserves no extra space when hidden. Falls back to
     * appending its own paragraph if a field has no help text to join.
     *
     * @param {jQuery} $field
     * @param {boolean} create Create the element if it doesn't exist yet.
     * @return {jQuery|null}
     */
    function fieldCounterEl($field, create) {
        var $group = $field.closest('.ptk-nl-field-group');
        if (!$group.length) {
            return null;
        }

        var $counter = $group.find('[data-counter]').first();
        if ($counter.length || !create) {
            return $counter;
        }

        $counter = $('<span class="ptk-nl-field-counter" data-counter hidden></span>');

        var $help = $group.find('.description').first();
        if ($help.length) {
            // A leading space keeps it from running into the help text's
            // last word when both are visible.
            $help.append(document.createTextNode(' ')).append($counter);
        } else {
            $group.append($('<p class="description ptk-nl-field-counter-line"></p>').append($counter));
        }

        return $counter;
    }

    /**
     * Find a block by type in a blocks array (as localized from PHP).
     */
    function findBlockByType(blocksData, type) {
        for (var i = 0; i < blocksData.length; i++) {
            if (blocksData[i] && blocksData[i].type === type) {
                return blocksData[i];
            }
        }
        return null;
    }

    /* ──────────────────────────────────────────
     * Repeatable rows: add / remove
     * ────────────────────────────────────────── */

    function bindAddRow() {
        $(document).on('click', '.ptk-nl-add', function (e) {
            e.preventDefault();
            var $section = $(this).closest('.ptk-nl-block');
            var $rowsContainer = $section.find('[data-rows]').first();
            if (!$rowsContainer.length) {
                return;
            }
            var $newRow = addRow($rowsContainer, null);
            if ($newRow) {
                revealNewRow($newRow);
            }
            serializeAndPreview();
            updateEventsActionState();
            updateStoriesActionState();
        });
    }

    /* ──────────────────────────────────────────
     * "Get help from your AI" (4.39.0)
     *
     * A panel on the top story and on each story. The volunteer pastes a
     * messy email (or picks "a flyer"), copies a ready-made prompt into
     * their own ChatGPT / Claude / Grok, and pastes the answer back; we
     * read it (ptkNlAiParse, newsletter-ai-help.js) into the story's boxes.
     * Nothing is sent anywhere by this site. The panel's own boxes carry
     * no [data-field], so they're never saved with the newsletter.
     * ────────────────────────────────────────── */

    function aiScope($el) {
        var $row = $el.closest('[data-row]');
        return $row.length ? $row : $el.closest('.ptk-nl-block');
    }

    /** Parsed key -> this story's [data-field]. Cards call the headline "heading". */
    function aiFieldMap($scope) {
        return {
            eyebrow: 'eyebrow',
            headline: $scope.is('[data-row]') ? 'heading' : 'headline',
            body: 'body',
            link_text: 'link_text',
            link_url: 'link_url'
        };
    }

    function aiField($scope, name) {
        // Only this story's own boxes: never a field inside the AI panel,
        // and for the top story never one inside a nested row.
        return $scope.find('[data-field="' + name + '"]').filter(function () {
            return !$(this).closest('.ptk-nl-ai-panel').length &&
                ($scope.is('[data-row]') || !$(this).closest('[data-row]').length);
        }).first();
    }

    function buildAiPanel(id) {
        var name = id + '-kind';
        var $p = $('<div class="ptk-nl-ai-panel" hidden></div>').attr('id', id);
        $p.append(
            $('<fieldset class="ptk-nl-ai-kind"></fieldset>')
                .append('<legend>What do you have?</legend>')
                .append($('<label></label>').append($('<input type="radio" value="email" checked>').attr('name', name)).append(' A messy email or note'))
                .append($('<label></label>').append($('<input type="radio" value="flyer">').attr('name', name)).append(' A flyer'))
        );
        $p.append(
            $('<div class="ptk-nl-ai-step"></div>')
                .append($('<label class="ptk-nl-ai-src-label"></label>').attr('for', id + '-src').text('1. Paste it here'))
                .append($('<textarea class="ptk-nl-ai-src" rows="4"></textarea>').attr('id', id + '-src'))
                .append('<p class="description">Leave out children’s names.</p>')
        );
        $p.append(
            $('<div class="ptk-nl-ai-step"></div>')
                .append('<p class="ptk-nl-ai-step-title">2. Copy the prompt, then paste it into ChatGPT, Claude or Grok<span class="ptk-nl-ai-flyer-only" hidden> and attach the flyer picture</span>.</p>')
                .append('<button type="button" class="button ptk-nl-ai-copy">Copy prompt</button> ')
                .append('<span class="ptk-nl-ai-copy-msg" role="status"></span>')
                .append(
                    $('<details class="ptk-nl-ai-see"></details>')
                        .append('<summary>See the prompt</summary>')
                        .append($('<textarea class="ptk-nl-ai-prompt" rows="8" readonly></textarea>').attr('aria-label', 'The prompt'))
                )
        );
        $p.append(
            $('<div class="ptk-nl-ai-step"></div>')
                .append($('<label></label>').attr('for', id + '-answer').text('3. Paste the AI’s answer here'))
                .append($('<textarea class="ptk-nl-ai-answer" rows="5"></textarea>').attr('id', id + '-answer'))
                .append('<div class="ptk-nl-ai-actions"><button type="button" class="button button-primary ptk-nl-ai-fill">Fill in the story</button><button type="button" class="button-link ptk-nl-ai-close">Close</button></div>')
                .append('<div class="ptk-nl-ai-confirm" hidden><p>This story already has words in it. Replace them with the AI’s?</p><button type="button" class="button button-primary ptk-nl-ai-replace">Replace them</button><button type="button" class="button ptk-nl-ai-keep">Keep mine</button></div>')
                .append('<div class="ptk-nl-ai-result" role="status"></div>')
        );
        return $p;
    }

    function aiKind($panel) {
        return $panel.find('.ptk-nl-ai-kind input:checked').val() === 'flyer' ? 'flyer' : 'email';
    }

    function refreshAiPrompt($panel) {
        var kind = aiKind($panel);
        var flyer = 'flyer' === kind;
        $panel.find('.ptk-nl-ai-src-label').text(flyer ? '1. Anything to add? (optional)' : '1. Paste it here');
        $panel.find('.ptk-nl-ai-src').attr('placeholder', flyer ? 'This is the book fair flyer' : 'Paste the email or note');
        $panel.find('.ptk-nl-ai-flyer-only').prop('hidden', !flyer);
        $panel.find('.ptk-nl-ai-prompt').val(window.ptkNlAiPrompt(kind, $panel.find('.ptk-nl-ai-src').val()));
    }

    function aiApply($panel, parsed) {
        var $scope = aiScope($panel);
        var map = aiFieldMap($scope);
        Object.keys(map).forEach(function (key) {
            if (!parsed[key]) {
                return;
            }
            var $f = aiField($scope, map[key]);
            if ($f.length) {
                $f.val(parsed[key]).trigger('input');
                tintFlash($f[0]);
            }
        });

        var $result = $panel.find('.ptk-nl-ai-result').empty();
        $result.append($('<p></p>').text(parsed.ok
            ? 'Filled in. Read it over and change anything you like.'
            : 'Couldn’t sort this into parts, so it all went into the story box. Check it over.'));
        if (parsed.note) {
            // 4.40.1: the AI's warning (a date already passed, say) is for the
            // volunteer, never for the story.
            $result.append($('<p class="ptk-nl-ai-note"></p>')
                .append($('<strong></strong>').text('Your AI says: '))
                .append(document.createTextNode(parsed.note)));
        }

        var $events = $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"] [data-rows-for="rows"]').first();
        var eventName = parsed.event || parsed.headline;
        if (parsed.date && eventName && $events.length) {
            $result.append(
                $('<button type="button" class="button ptk-nl-ai-add-date"></button>')
                    .text('Also add ' + shortDate(parsed.date) + ' · ' + eventName + ' to Coming up')
                    .data('ptkAiEvent', { date: parsed.date, title: eventName })
            );
        }
        announce((parsed.ok ? 'Story filled in.' : 'Answer added to the story box.') +
            (parsed.note ? ' Your AI says: ' + parsed.note : ''));
    }

    /* ------------------------------------------------------------------
     * 4.40.0: Bold / Link / Bullets above the story boxes. The text work is
     * ptkNlFormat() (newsletter-format.js); this only wires it to the page.
     * ------------------------------------------------------------------ */

    function fmtBox($bar) {
        return $bar.nextAll('textarea').first();
    }

    /**
     * Put the new text in through the browser's own editing, so Ctrl+Z
     * still undoes a button press; fall back to setting the value.
     */
    function fmtApply($ta, res) {
        var ta = $ta[0];
        if (!res || !ta) {
            return;
        }
        ta.focus();
        var done = false;
        try {
            ta.setSelectionRange(0, ta.value.length);
            done = document.execCommand && document.execCommand('insertText', false, res.value);
        } catch (e) {
            done = false;
        }
        if (!done || ta.value !== res.value) {
            ta.value = res.value;
            $ta.trigger('input');
        }
        ta.setSelectionRange(res.start, res.end);
    }

    function fmtCloseLink($group, refocus) {
        var $box = $group.find('.ptk-nl-fmt-linkbox');
        if (!$box.length) {
            return;
        }
        var $ta = fmtBox($group.find('.ptk-nl-fmt'));
        $box.remove();
        $group.find('[data-fmt="link"]').attr('aria-expanded', 'false');
        if (refocus && $ta.length) {
            $ta[0].focus();
        }
    }

    function fmtOpenLink($bar) {
        var $group = $bar.parent();
        var $ta = fmtBox($bar);
        if (!$ta.length) {
            return;
        }
        fmtCloseLink($group, false);
        var ta = $ta[0];
        var sel = { start: ta.selectionStart, end: ta.selectionEnd };
        var id = 'ptk-nl-fmt-link-' + Date.now();
        var $box = $(
            '<div class="ptk-nl-fmt-linkbox">' +
                '<label></label>' +
                '<div class="ptk-nl-fmt-linkrow">' +
                    '<input type="text" inputmode="url" autocomplete="off" spellcheck="false">' +
                    '<button type="button" class="button button-primary ptk-nl-fmt-linkadd">Add link</button>' +
                    '<button type="button" class="button-link ptk-nl-fmt-linkcancel">Cancel</button>' +
                '</div>' +
                '<p class="ptk-nl-fmt-linkmsg" role="alert"></p>' +
            '</div>'
        );
        var words = ta.value.slice(sel.start, sel.end).trim();
        $box.find('label').attr('for', id).text(words
            ? 'Web or email address for “' + (words.length > 40 ? words.slice(0, 40) + '…' : words) + '”'
            : 'Web or email address');
        $box.find('input').attr('id', id);
        $box.data('ptkSel', sel);
        $bar.after($box);
        $bar.find('[data-fmt="link"]').attr('aria-expanded', 'true');
        $box.find('input')[0].focus();
    }

    function fmtAddLink($box) {
        var $group = $box.parent();
        var $ta = fmtBox($group.find('.ptk-nl-fmt'));
        var sel = $box.data('ptkSel') || { start: 0, end: 0 };
        var addr = $box.find('input').val();
        var res = window.ptkNlFormat('link', $ta.val(), sel.start, sel.end, addr);
        if (!res) {
            $box.find('.ptk-nl-fmt-linkmsg').text('That doesn’t look like a web or email address. Try one like www.example.org or name@example.org.');
            $box.find('input')[0].focus();
            return;
        }
        fmtCloseLink($group, false);
        fmtApply($ta, res);
        announce('Link added.');
    }

    function bindFormatBar() {
        if (typeof window.ptkNlFormat !== 'function') {
            $('.ptk-nl-fmt').remove();
            return;
        }

        // mousedown would move focus out of the box and lose the selection.
        $(document).on('mousedown', '.ptk-nl-fmt-btn', function (e) {
            e.preventDefault();
        });

        $(document).on('click', '.ptk-nl-fmt-btn', function () {
            var $bar = $(this).closest('.ptk-nl-fmt');
            var kind = $(this).data('fmt');
            var $ta = fmtBox($bar);
            if (!$ta.length) {
                return;
            }
            if ('link' === kind) {
                if ('true' === $(this).attr('aria-expanded')) {
                    fmtCloseLink($bar.parent(), true);
                } else {
                    fmtOpenLink($bar);
                }
                return;
            }
            var ta = $ta[0];
            fmtApply($ta, window.ptkNlFormat(kind, ta.value, ta.selectionStart, ta.selectionEnd));
        });

        $(document).on('click', '.ptk-nl-fmt-linkadd', function () {
            fmtAddLink($(this).closest('.ptk-nl-fmt-linkbox'));
        });
        $(document).on('click', '.ptk-nl-fmt-linkcancel', function () {
            fmtCloseLink($(this).closest('.ptk-nl-fmt-linkbox').parent(), true);
        });
        $(document).on('keydown', '.ptk-nl-fmt-linkbox input', function (e) {
            if ('Enter' === e.key) {
                e.preventDefault(); // never submit the whole newsletter form
                fmtAddLink($(this).closest('.ptk-nl-fmt-linkbox'));
            } else if ('Escape' === e.key) {
                e.preventDefault();
                fmtCloseLink($(this).closest('.ptk-nl-fmt-linkbox').parent(), true);
            }
        });

        // Ctrl/Cmd+B and Ctrl/Cmd+K in a box that has the buttons.
        $(document).on('keydown', '.ptk-nl-fmt ~ textarea', function (e) {
            if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) {
                return;
            }
            var key = String(e.key || '').toLowerCase();
            if ('b' !== key && 'k' !== key) {
                return;
            }
            e.preventDefault();
            var $bar = $(this).prevAll('.ptk-nl-fmt').first();
            $bar.find('[data-fmt="' + ('b' === key ? 'bold' : 'link') + '"]').trigger('click');
        });
    }

    function bindAiHelp() {
        $(document).on('click', '.ptk-nl-ai-open', function (e) {
            e.preventDefault();
            var $btn = $(this);
            var $wrap = $btn.closest('.ptk-nl-ai');
            var $panel = $wrap.children('.ptk-nl-ai-panel');
            if (!$panel.length) {
                uidCounter++;
                $panel = buildAiPanel('ptk-nl-ai-' + uidCounter);
                $wrap.append($panel);
                $btn.attr('aria-controls', $panel.attr('id'));
                refreshAiPrompt($panel);
            }
            var opening = $panel.prop('hidden');
            $btn.attr('aria-expanded', opening ? 'true' : 'false');
            if (opening) {
                $panel.prop('hidden', false);
                growIn($panel[0], 240, 0);
                $panel.find('.ptk-nl-ai-src')[0].focus({ preventScroll: true });
            } else {
                shrinkOut($panel[0], 160, function () {
                    $panel.prop('hidden', true);
                });
            }
        });

        $(document).on('input change', '.ptk-nl-ai-src, .ptk-nl-ai-kind input', function () {
            refreshAiPrompt($(this).closest('.ptk-nl-ai-panel'));
        });

        $(document).on('click', '.ptk-nl-ai-copy', function (e) {
            e.preventDefault();
            var $panel = $(this).closest('.ptk-nl-ai-panel');
            var $msg = $panel.find('.ptk-nl-ai-copy-msg');
            refreshAiPrompt($panel);
            if ('email' === aiKind($panel) && !$.trim($panel.find('.ptk-nl-ai-src').val())) {
                $msg.text('Paste the email in box 1 first.');
                $panel.find('.ptk-nl-ai-src').trigger('focus');
                return;
            }
            var prompt = $panel.find('.ptk-nl-ai-prompt').val();
            var $button = $(this);
            function fallback() {
                $panel.find('.ptk-nl-ai-see').prop('open', true);
                $panel.find('.ptk-nl-ai-prompt').trigger('focus').trigger('select');
                $msg.text('Press Ctrl+C (or ⌘C) to copy it.');
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(prompt).then(function () {
                    $button.addClass('is-copied').text('Copied ✓');
                    $msg.text('Now paste it into your AI.');
                    setTimeout(function () {
                        $button.removeClass('is-copied').text('Copy prompt');
                    }, 2000);
                }, fallback);
            } else {
                fallback();
            }
        });

        $(document).on('click', '.ptk-nl-ai-fill', function (e) {
            e.preventDefault();
            var $panel = $(this).closest('.ptk-nl-ai-panel');
            var answer = $panel.find('.ptk-nl-ai-answer').val();
            var parsed = window.ptkNlAiParse(answer);
            if (!parsed.body && !parsed.headline) {
                $panel.find('.ptk-nl-ai-result').empty().append('<p>Paste the AI’s answer in box 3 first.</p>');
                $panel.find('.ptk-nl-ai-answer').trigger('focus');
                return;
            }
            var $scope = aiScope($panel);
            var map = aiFieldMap($scope);
            var wouldReplace = Object.keys(map).some(function (key) {
                return parsed[key] && $.trim(aiField($scope, map[key]).val() || '') !== '';
            });
            $panel.data('ptkAiParsed', parsed);
            if (wouldReplace) {
                $panel.find('.ptk-nl-ai-confirm').prop('hidden', false).find('.ptk-nl-ai-replace').trigger('focus');
                return;
            }
            aiApply($panel, parsed);
        });

        $(document).on('click', '.ptk-nl-ai-replace, .ptk-nl-ai-keep', function (e) {
            e.preventDefault();
            var $panel = $(this).closest('.ptk-nl-ai-panel');
            $panel.find('.ptk-nl-ai-confirm').prop('hidden', true);
            if ($(this).hasClass('ptk-nl-ai-replace')) {
                aiApply($panel, $panel.data('ptkAiParsed') || {});
            } else {
                $panel.find('.ptk-nl-ai-fill').trigger('focus');
            }
        });

        $(document).on('click', '.ptk-nl-ai-add-date', function (e) {
            e.preventDefault();
            var $btn = $(this);
            var ev = $btn.data('ptkAiEvent');
            var $rows = $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"] [data-rows-for="rows"]').first();
            if (!ev || !$rows.length) {
                return;
            }
            var already = $rows.children('[data-row]').filter(function () {
                return $(this).find('[data-field="date"]').val() === ev.date &&
                    $.trim($(this).find('[data-field="title"]').val()).toLowerCase() === ev.title.toLowerCase();
            }).length > 0;
            if (!already) {
                addRow($rows, { date: ev.date, title: ev.title, desc: '' });
                sortEventRows(false);
                serializeAndPreview();
                updateEventsActionState();
            }
            $btn.prop('disabled', true).text(already ? 'Already in Coming up' : 'Added to Coming up ✓');
            announce(already ? 'That date is already in Coming up.' : 'Added to Coming up.');
        });

        $(document).on('click', '.ptk-nl-ai-close', function (e) {
            e.preventDefault();
            var $wrap = $(this).closest('.ptk-nl-ai');
            $wrap.find('.ptk-nl-ai-open').first().trigger('click').trigger('focus');
        });
    }

    /* ──────────────────────────────────────────
     * One-line rows (4.37.0, audit 2026-12-03)
     *
     * Every date, story and quick note used to be a tall, always-open form,
     * so four dates meant a page of scrolling. Now each is one line --
     * "Wed, Nov 18 · STEAM Night" -- that opens in place, one at a time per
     * list. The fields are only wrapped and hidden, never removed:
     * serialize() still reads every [data-field] in DOM order.
     * ────────────────────────────────────────── */

    var COLLAPSIBLE_ROWS = {
        events: { key: 'rows', blank: 'New date' },
        story_cards: { key: 'cards', blank: 'New story' },
        quick_notes: { key: 'items', blank: 'New note' }
    };

    var SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    /** "2026-11-18" -> "Wed, Nov 18" (or '' for anything else). */
    function shortDate(ymd) {
        var m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) {
            return '';
        }
        var d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
        return SHORT_DAYS[d.getDay()] + ', ' + SHORT_MONTHS[d.getMonth()] + ' ' + d.getDate();
    }

    function rowConfigFor($rowsContainer) {
        var type = $rowsContainer.closest('.ptk-nl-block').attr('data-type');
        var cfg = COLLAPSIBLE_ROWS[type];
        return cfg && cfg.key === $rowsContainer.attr('data-rows-for') ? { type: type, blank: cfg.blank } : null;
    }

    /** Wrap a fresh row's fields in a body under a one-line head button. */
    function makeRowCollapsible($rowsContainer, $row) {
        var cfg = rowConfigFor($rowsContainer);
        if (!cfg) {
            return;
        }
        uidCounter++;
        var bodyId = 'ptk-nl-rowbody-' + uidCounter;
        var $body = $('<div class="ptk-nl-row-body"></div>').attr('id', bodyId);
        $body.append($row.children());
        var $head = $('<button type="button" class="ptk-nl-row-head" aria-expanded="true"></button>')
            .attr('aria-controls', bodyId)
            .append('<span class="ptk-nl-row-head-text"></span>')
            .append('<span class="ptk-nl-row-head-action" aria-hidden="true">Close</span>');
        $row.addClass('ptk-nl-row--collapsible').attr('data-row-type', cfg.type).attr('data-row-blank', cfg.blank)
            .append($head).append($body);
    }

    /** The row's one line, from what's typed in it. */
    function refreshRowHead($row) {
        if (!$row.hasClass('ptk-nl-row--collapsible')) {
            return;
        }
        var type = $row.attr('data-row-type');
        var val = function (f) {
            return $.trim(String($row.find('[data-field="' + f + '"]').first().val() || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '));
        };
        var text;
        if ('events' === type) {
            var when = shortDate(val('date'));
            var title = val('title');
            text = when && title ? when + ' \u00b7 ' + title : (title || when);
        } else if ('story_cards' === type) {
            text = val('heading') || val('eyebrow') || val('body');
        } else {
            text = val('heading') || val('body');
        }
        if (window.ptkNlShorten) {
            text = window.ptkNlShorten(text, 70);
        }
        $row.find('> .ptk-nl-row-head .ptk-nl-row-head-text').text(text || $row.attr('data-row-blank'));
    }

    function collapseRow($row, animate) {
        $row.addClass('is-collapsed');
        $row.find('> .ptk-nl-row-head').attr('aria-expanded', 'false')
            .find('.ptk-nl-row-head-action').text('Edit');
        var $body = $row.find('> .ptk-nl-row-body');
        if (animate) {
            shrinkOut($body[0], 160, function () {
                if ($row.hasClass('is-collapsed')) {
                    $body.prop('hidden', true);
                }
            });
        } else {
            stopAnim($body[0]);
            $body.prop('hidden', true);
        }
    }

    /**
     * Open one row and close the others in its list. With focusFirst, put
     * the cursor in its first visible field (a row the volunteer just added).
     */
    function expandRow($row, focusFirst, animate) {
        $row.siblings('.ptk-nl-row--collapsible').not('.is-collapsed').each(function () {
            collapseRow($(this), animate);
        });
        $row.removeClass('is-collapsed');
        $row.find('> .ptk-nl-row-head').attr('aria-expanded', 'true')
            .find('.ptk-nl-row-head-action').text('Close');
        var $body = $row.find('> .ptk-nl-row-body');
        stopAnim($body[0]);
        $body.prop('hidden', false);
        if (animate) {
            growIn($body[0], 220, 0);
        }
        if (focusFirst) {
            var $first = $row.find('> .ptk-nl-row-body').find('input:not([type="hidden"]), textarea').first();
            if ($first.length) {
                $first.trigger('focus');
                if ($first[0].scrollIntoView) {
                    $first[0].scrollIntoView({ block: 'center' });
                }
            }
        }
    }

    function bindCollapsibleRows() {
        $(document).on('click', '.ptk-nl-row-head', function (e) {
            e.preventDefault();
            var $row = $(this).closest('.ptk-nl-row');
            if ($row.hasClass('is-collapsed')) {
                expandRow($row, false, true);
            } else {
                collapseRow($row, true);
            }
        });
        $(document).on('input change', '.ptk-nl-row--collapsible [data-field]', function () {
            refreshRowHead($(this).closest('.ptk-nl-row--collapsible'));
        });
    }

    /**
     * A row the volunteer just asked for (4.38.0): it opens, grows into
     * place, scrolls into view once it's full size, gets a brief teal wash,
     * and the cursor lands in its first box.
     */
    function revealNewRow($row) {
        var row = $row[0];
        if ($row.hasClass('ptk-nl-row--collapsible')) {
            expandRow($row, false, false);
        }
        var a = growIn(row, 240, 6);
        tintFlash(row);
        var $first = $row.find('input:not([type="hidden"]), textarea').filter(':visible').first();
        if ($first.length) {
            $first[0].focus({ preventScroll: true });
        }
        afterAnim(a, function () {
            if (row.scrollIntoView) {
                row.scrollIntoView({ block: 'nearest', behavior: motionOK() ? 'smooth' : 'auto' });
            }
        });
    }

    function bindRemoveRow() {
        // Delegated: covers every row, including ones added after page
        // load, without needing to wire each clone individually.
        $(document).on('click', '.ptk-nl-remove-row', function (e) {
            e.preventDefault();
            removeRowWithUndo($(this).closest('[data-row]'));
        });
    }

    /**
     * Remove a row, with a way back (4.38.0). The row leaves the newsletter
     * at once (the data stays honest), and in its place a small note says
     * what went, with an Undo button, for 8 seconds. The note shrinks from
     * the row's height to its own, so nothing below jumps.
     */
    function removeRowWithUndo($row) {
        if (!$row.length) {
            return;
        }
        var row = $row[0];
        stopAnim(row);
        var name = $row.hasClass('ptk-nl-row--collapsible')
            ? $.trim($row.find('> .ptk-nl-row-head .ptk-nl-row-head-text').text())
            : '';
        var said = name && name !== $row.attr('data-row-blank')
            ? '\u201c' + name + '\u201d removed.'
            : 'Removed.';
        var $chip = $('<div class="ptk-nl-undo-chip"></div>')
            .append($('<span class="ptk-nl-undo-text"></span>').text(said))
            .append($('<button type="button" class="button-link ptk-nl-undo-btn">Undo</button>')
                .attr('aria-label', 'Undo: ' + said));
        var rowHeight = row.getBoundingClientRect().height;

        $row.after($chip);
        $row.detach();
        serializeAndPreview();
        updateEventsActionState();
        updateStoriesActionState();
        announce(said + ' Undo is available for a few seconds.');

        var chip = $chip[0];
        if (motionOK() && canAnimate(chip)) {
            var h = chip.getBoundingClientRect().height;
            chip.animate([{ height: rowHeight + 'px', opacity: 0.4 }, { height: h + 'px', opacity: 1 }],
                { duration: 180, easing: EASE_OUT });
        }
        $chip.find('.ptk-nl-undo-btn').trigger('focus');

        var timer = setTimeout(function () {
            var hadFocus = $.contains(chip, document.activeElement);
            shrinkOut(chip, 160, function () {
                var $add = $chip.closest('.ptk-nl-block').find('.ptk-nl-add').first();
                $chip.remove();
                if (hadFocus && $add.length) {
                    $add.trigger('focus');
                }
            });
        }, 8000);

        $chip.on('click', '.ptk-nl-undo-btn', function (e) {
            e.preventDefault();
            clearTimeout(timer);
            stopAnim(chip);
            $chip.replaceWith($row);
            serializeAndPreview();
            updateEventsActionState();
            updateStoriesActionState();
            refreshRowHead($row);
            growIn(row, 220, 0);
            tintFlash(row);
            announce('Put back.');
            var $head = $row.find('> .ptk-nl-row-head');
            var $target = $head.length ? $head : $row.find('input:not([type="hidden"]), textarea').filter(':visible').first();
            if ($target.length) {
                $target[0].focus({ preventScroll: true });
            }
        });
    }

    /**
     * Clone the section's row template into $rowsContainer, optionally
     * filling it from `values` ({field: value, ...}), assign unique ids +
     * wire labels for accessibility, and return the new row.
     *
     * @param {jQuery} $rowsContainer The .ptk-nl-rows[data-rows] element.
     * @param {Object|null} values Field values to prefill, or null to add
     *   a blank row.
     * @return {jQuery|null} The new row, or null if no template was found.
     */
    function addRow($rowsContainer, values) {
        var $section = $rowsContainer.closest('.ptk-nl-block');
        var templateEl = $section.find('template[data-row-template]')[0];
        if (!templateEl) {
            return null;
        }

        // Clone the <template> content (inert markup, invisible to normal
        // DOM queries) into a real element we can wire up and insert.
        var frag = document.importNode(templateEl.content, true);
        var $row = $(frag.firstElementChild);

        assignRowIds($row);
        makeRowCollapsible($rowsContainer, $row);

        if (values) {
            $row.find('[data-field]').each(function () {
                var $field = $(this);
                var field = $field.attr('data-field');
                if (Object.prototype.hasOwnProperty.call(values, field)) {
                    setFieldValue($field, values[field]);
                }
            });
        }

        // A story saved before "Show it as" existed has no link_style: it was
        // a text link, so it stays one. Only a brand-new blank story (values
        // null) keeps the template's default, Button.
        var $linkStyle = $row.find('[data-field="link_style"]').first();
        if ($linkStyle.length && values && !Object.prototype.hasOwnProperty.call(values, 'link_style')) {
            $linkStyle.val('link');
        }
        syncLinkStyleButtons($row);
        refreshRowHead($row);
        // Saved, imported and calendar rows arrive closed (a one-line list);
        // a blank row the volunteer just asked for arrives open -- see bindAddRow().
        if (values) {
            collapseRow($row);
        }

        $rowsContainer.append($row);

        // Image-add/remove buttons and the Remove-row button inside the
        // clone are handled by the delegated handlers bound in
        // bindRemoveRow()/bindImagePicker() — no per-clone wiring needed.

        // Round 5 (live-testing fix): a prefilled textarea (imported story
        // body, a saved note) must not start clipped behind a scrollbar.
        autoGrowTextareasIn($row);

        return $row;
    }

    /**
     * Give every [data-field] in a cloned row a unique id and point its
     * label's `for` at it, so screen readers announce the right label per
     * row instead of every row sharing (or lacking) one. Also gives that
     * field's hint (the `<p class="description">` a sighted volunteer reads
     * under it) a unique id and wires it up with aria-describedby, so a
     * screen-reader user hears the same explanation.
     */
    function assignRowIds($row) {
        $row.find('.ptk-nl-field-group').each(function () {
            var $group = $(this);
            var $field = $group.find('> [data-field]').first();
            if (!$field.length) {
                return;
            }

            uidCounter++;
            var id = 'ptk-nl-dyn-' + uidCounter;
            $field.attr('id', id);

            var $label = $group.find('> label').first();
            if ($label.length) {
                $label.attr('for', id);
            }

            var $hint = $group.find('> p.description').first();
            if (!$hint.length) {
                return;
            }

            var hintId = id + '-hint';
            $hint.attr('id', hintId);

            // The hint usually describes the [data-field] control itself. A
            // hidden image_id input is the one exception — it's never exposed
            // to assistive tech, so the hint belongs on the "Add image"
            // button beside it, the only real control in that group (mirrors
            // the static featured-image field in class-newsletter-builder.php).
            var $describedTarget = ('hidden' === ($field.attr('type') || '').toLowerCase())
                ? $group.find('> button.ptk-nl-add-image').first()
                : $field;

            if ($describedTarget.length) {
                addDescribedBy($describedTarget, hintId);
            }
        });
    }

    /**
     * Add a hint id to an element's aria-describedby, keeping any id that's
     * already there rather than overwriting it.
     */
    function addDescribedBy($el, hintId) {
        var existing = ($el.attr('aria-describedby') || '').split(/\s+/).filter(Boolean);
        if (existing.indexOf(hintId) === -1) {
            existing.push(hintId);
        }
        $el.attr('aria-describedby', existing.join(' '));
    }

    /* ──────────────────────────────────────────
     * Step 4: the arrange list (order, remove, add back)
     *
     * The rows here are a VIEW of the real sections in #ptk-nl-blocks —
     * they're rebuilt from that container on every change, so the list can
     * never drift from the order the newsletter will actually save in. A
     * row's only link back to its section is its block type (data-type):
     * the row is nowhere near the section in the DOM, so nothing here may
     * resolve a section by ancestry.
     * ────────────────────────────────────────── */

    /**
     * The section for a block type. `.first()` because a type is
     * single-instance by construction, and because a duplicate would
     * otherwise silently move/exclude two sections at once.
     */
    function sectionByType(type) {
        return $('#ptk-nl-blocks > .ptk-nl-block[data-type="' + type + '"]').first();
    }

    /** The block type a clicked arrange-row control belongs to. */
    function rowType(el) {
        return $(el).closest('[data-type]').attr('data-type');
    }

    /**
     * A section's plain-English name, reusing the heading the volunteer
     * already reads on its own step so the two never disagree.
     */
    function sectionLabel($section) {
        var text = $.trim($section.find('.ptk-nl-block-header h3').first().text());
        return text || $section.attr('data-type');
    }

    /**
     * Rebuild step 4's arrange list and "Not included" list from the live
     * sections in #ptk-nl-blocks, in DOM order (= newsletter order). The
     * pinned header/footer are never listed — they can't move and can't be
     * removed, so PHP renders them as static rows around this list.
     */
    function renderArrangeList() {
        var $list = $('[data-arrange]');
        if (!$list.length) {
            return;
        }

        var $excludedPanel = $('[data-excluded-list]');
        var $excludedList = $excludedPanel.find('ul').first();

        $list.empty();
        $excludedList.empty();

        // Whatever the status line last said is about an order that no
        // longer exists. Clear it here; moveSection() re-fills it straight
        // after this returns, so a move still gets announced.
        $('[data-arrange-status]').empty();

        var $movable = $('#ptk-nl-blocks > .ptk-nl-block').not('[data-pinned]');
        var $included = $movable.not('[data-excluded]');
        var $excluded = $movable.filter('[data-excluded]');

        $included.each(function (index) {
            $list.append(buildArrangeRow($(this)));
        });

        if (!$included.length) {
            $list.append(
                $('<li class="ptk-nl-arrange-empty"></li>')
                    .text('Nothing between the header and footer right now.')
            );
        }

        $excluded.each(function () {
            $excludedList.append(buildExcludedRow($(this)));
        });

        // Nothing left out: don't leave an empty "Not included" heading
        // sitting there implying something is missing. (No data-step on this
        // panel, so toggling it here doesn't fight showStep().)
        $excludedPanel.toggle($excluded.length > 0);
    }

    /**
     * One row of the arrange list: drag handle, name, and the actions that
     * aren't reordering -- Edit (jump straight to the section's own step)
     * and Remove. Round 3.1 (spec item 5): dragging is now the ONLY way to
     * reorder -- the Move up/down buttons are gone, and Edit is the
     * keyboard/no-mouse path to a section instead.
     *
     * @param {jQuery} $section The section this row stands for.
     */
    function buildArrangeRow($section) {
        var label = sectionLabel($section);

        var $row = $('<li class="ptk-nl-arrange-row"></li>')
            .attr('data-type', $section.attr('data-type'));

        // Round 6 (spec item 2): a real, focusable button -- both the
        // pointer drag handle (bindArrangeDrag()) AND the keyboard control
        // (Arrow Up/Down, bindArrangeKeyboard()). Its aria-label is the
        // section's actual name, e.g. "Move Stories", not a generic "Move".
        $row.append(
            $('<button type="button" class="ptk-nl-arrange-handle">&#9776;</button>')
                .attr('aria-label', 'Move ' + label)
        );
        $row.append(arrangeLabel($section, label));

        var $actions = $('<span class="ptk-nl-arrange-actions"></span>');

        $actions.append(
            $('<button type="button" class="button button-small ptk-nl-arr-edit">Edit</button>')
                .attr('aria-label', 'Edit ' + label)
        );
        $actions.append(
            $('<button type="button" class="button button-small ptk-nl-arr-remove">Remove</button>')
                .attr('aria-label', 'Remove ' + label)
        );

        $row.append($actions);

        return $row;
    }

    /**
     * A row's words: the section's name, and under it what's in it --
     * "Top story" / "STEAM Night is Nov 18" -- so two sections are never
     * just two generic names to tell apart. The second line is kept current
     * by updateSectionSummary() as the volunteer edits.
     */
    function arrangeLabel($section, label) {
        var $label = $('<span class="ptk-nl-arrange-label"></span>');
        $label.append($('<span class="ptk-nl-arrange-name"></span>').text(label));
        $label.append($('<span class="ptk-nl-arrange-gist"></span>').text($section.attr('data-summary') || ''));
        return $label;
    }

    /** One row of the "Not included" list: a section's name and a way back. */
    function buildExcludedRow($section) {
        var label = sectionLabel($section);

        var $row = $('<li class="ptk-nl-excluded-row"></li>')
            .attr('data-type', $section.attr('data-type'));

        $row.append(arrangeLabel($section, label));
        $row.append(
            $('<button type="button" class="button button-small ptk-nl-arr-addback">Add back</button>')
                .attr('aria-label', 'Add back ' + label)
        );

        return $row;
    }

    /** The arrange-list row standing for a block type, if it's listed. */
    function arrangeRowByType(type) {
        return $('[data-arrange] > .ptk-nl-arrange-row[data-type="' + type + '"]').first();
    }

    /**
     * Round 3.1 (spec item 5): open a section from its "Finish editing" row
     * -- jump to the step that owns it and focus its first real field, the
     * same job the removed Move up/down buttons used to help with from the
     * keyboard, now done by going straight to where the volunteer can type.
     *
     * @param {string} type Block type to edit.
     */
    function editSection(type) {
        var $section = sectionByType(type);
        if (!$section.length) {
            return;
        }
        var step = parseInt($section.attr('data-step'), 10);
        if (isNaN(step)) {
            return;
        }
        showStep(step, false);

        // The section's own heading is a safe fallback focus target if it
        // turns out to have no field (shouldn't happen, but never worse
        // than landing nowhere); prefer the first real field.
        var $target = $section.find('[data-field]').not('[type="hidden"]').first();
        if (!$target.length) {
            $target = $section.find('h3').first();
        }
        scrollAndFocus($target);
    }

    /**
     * Wire the arrange list's buttons. Delegated on document because the
     * rows are rebuilt on every change — and each handler finds its section
     * by TYPE, never by walking up from the row.
     */
    function bindArrangeList() {
        $(document).on('click', '.ptk-nl-arr-edit', function (e) {
            e.preventDefault();
            editSection(rowType(this));
        });

        $(document).on('click', '.ptk-nl-arr-remove', function (e) {
            e.preventDefault();

            var $section = sectionByType(rowType(this));
            if (!$section.length || $section.is('[data-pinned]')) {
                return; // Header/footer are always in the newsletter.
            }

            var label = sectionLabel($section);
            if (!window.confirm('Remove the ' + label + '? Anything you typed in it won\'t be published.')) {
                return;
            }

            // Mark it, never remove it: the section keeps everything typed
            // into it so Add back can hand it straight back.
            $section.attr('data-excluded', '1');
            afterInclusionChange();
        });

        $(document).on('click', '.ptk-nl-arr-addback', function (e) {
            e.preventDefault();

            var $section = sectionByType(rowType(this));
            if (!$section.length) {
                return;
            }

            $section.removeAttr('data-excluded');
            afterInclusionChange();
        });
    }

    /**
     * Re-sync everything after a section is removed from or added back to
     * the newsletter.
     *
     * showStep() — not this — owns section visibility. Add back happens on
     * step 4, so showing the section here would drop (say) the
     * announcement's fields into the middle of the finish step; handing the
     * decision back to showStep() puts them where they belong, on step 2.
     */
    function afterInclusionChange() {
        renderArrangeList();
        showStep(currentStep, false);
        serializeAndPreview();
    }

    /**
     * Drag-to-reorder for the arrange list (round 6, spec item 2).
     *
     * A small, in-house Pointer Events implementation -- one event family
     * covers mouse, touch and pen, so this replaces jQuery UI sortable
     * (which never supported touch at all). Bound once on the <ul>, which
     * survives every re-render (only its rows are replaced), via delegation
     * on the handle so newly rendered rows are covered automatically.
     *
     * The keyboard path (Arrow Up/Down on the same handle button) is
     * bindArrangeKeyboard(), just below.
     */
    function bindArrangeDrag() {
        var $list = $('[data-arrange]');
        if (!$list.length) {
            return;
        }

        // Distance from the top/bottom of the viewport, in pixels, that
        // starts auto-scrolling while dragging near the edge.
        var EDGE = 56;
        var SCROLL_SPEED = 14;

        // Pointer has to move at least this many pixels before it counts as
        // a drag. Below it, a pointerdown+pointerup is a plain click/tap on
        // the button -- it must focus the handle like any button does and
        // do NOTHING else (no reorder, no re-render, no "Order updated."),
        // since a re-render would rebuild the button out from under the
        // browser's own focus and break "click the handle, then use Arrow
        // keys" as one motion.
        var DRAG_THRESHOLD = 4;

        var state = null; // Set from pointerdown to pointerup; null otherwise.

        function onPointerDown(e) {
            // Ignore a secondary mouse button; touch/pen report button 0 or
            // -1 on down, both fine.
            if (e.button > 0) {
                return;
            }

            var handleEl = e.currentTarget;
            var $handle = $(handleEl);
            var $row = $handle.closest('.ptk-nl-arrange-row');
            if (!$row.length) {
                return;
            }

            state = {
                pointerId: e.pointerId,
                handleEl: handleEl,
                $row: $row,
                $placeholder: null,
                $list: $list,
                startClientY: e.clientY,
                startRect: $row[0].getBoundingClientRect(),
                rowHeight: 0,
                moved: false,
                scrollRaf: null,
                scrollDelta: 0
            };

            try {
                handleEl.setPointerCapture(e.pointerId);
            } catch (err) {
                // Some browsers throw for a pointerId that's already gone;
                // the drag still works without capture, just less robustly.
            }

            handleEl.addEventListener('pointermove', onPointerMove);
            handleEl.addEventListener('pointerup', onPointerEnd);
            handleEl.addEventListener('pointercancel', onPointerEnd);
        }

        /** Turn a pending pointerdown into an actual drag, once, on the first move past the threshold. */
        function beginDrag() {
            var rect = state.startRect;

            var $placeholder = $('<li class="ptk-nl-arrange-placeholder" aria-hidden="true"></li>')
                .css('height', rect.height + 'px');
            state.$row.before($placeholder);

            state.$row.addClass('ptk-nl-arrange-row--dragging').css({
                position: 'fixed',
                left: rect.left + 'px',
                top: rect.top + 'px',
                width: rect.width + 'px',
                zIndex: 1000
            });

            state.$placeholder = $placeholder;
            state.startTop = rect.top;
            state.rowHeight = rect.height;
            state.moved = true;
        }

        function onPointerMove(e) {
            if (!state || e.pointerId !== state.pointerId) {
                return;
            }

            var deltaY = e.clientY - state.startClientY;

            if (!state.moved) {
                if (Math.abs(deltaY) < DRAG_THRESHOLD) {
                    return;
                }
                beginDrag();
                // Only now, once this is a real drag: a plain click must
                // never preventDefault a button (that can suppress its
                // focus), but a drag must stop the page/text from doing
                // anything else with this pointer.
                e.preventDefault();
                deltaY = e.clientY - state.startClientY;
            }

            var newTop = state.startTop + deltaY;
            state.$row.css('top', newTop + 'px');

            repositionPlaceholder(newTop + state.rowHeight / 2);
            updateAutoScroll(e.clientY);
        }

        function repositionPlaceholder(centerY) {
            var $siblings = state.$list.children('.ptk-nl-arrange-row').not(state.$row);
            var $before = null;

            $siblings.each(function () {
                var sibRect = this.getBoundingClientRect();
                var sibMiddle = sibRect.top + sibRect.height / 2;
                if (centerY < sibMiddle) {
                    $before = $(this);
                    return false;
                }
            });

            if ($before && $before.length) {
                if ($before[0] !== state.$placeholder.next()[0]) {
                    state.$placeholder.insertBefore($before);
                }
            } else if (state.$placeholder.next().length) {
                state.$list.append(state.$placeholder);
            }
        }

        function updateAutoScroll(clientY) {
            var viewportHeight = window.innerHeight;
            var delta = 0;

            if (clientY < EDGE) {
                delta = -SCROLL_SPEED;
            } else if (clientY > viewportHeight - EDGE) {
                delta = SCROLL_SPEED;
            }

            state.scrollDelta = delta;

            if (delta && !state.scrollRaf) {
                var step = function () {
                    if (!state || !state.scrollDelta) {
                        state.scrollRaf = null;
                        return;
                    }
                    window.scrollBy(0, state.scrollDelta);
                    // Dragging is position:fixed (viewport-relative), so it
                    // needs no adjustment as the page scrolls under it.
                    state.scrollRaf = window.requestAnimationFrame(step);
                };
                state.scrollRaf = window.requestAnimationFrame(step);
            }
        }

        function onPointerEnd(e) {
            if (!state || e.pointerId !== state.pointerId) {
                return;
            }

            var handleEl = state.handleEl;
            handleEl.removeEventListener('pointermove', onPointerMove);
            handleEl.removeEventListener('pointerup', onPointerEnd);
            handleEl.removeEventListener('pointercancel', onPointerEnd);
            try {
                handleEl.releasePointerCapture(state.pointerId);
            } catch (err) {
                // Already released/gone -- nothing to clean up.
            }

            if (state.scrollRaf) {
                window.cancelAnimationFrame(state.scrollRaf);
            }

            if (!state.moved) {
                // Never became a drag -- a plain click/tap on the handle.
                // Leave the row and the DOM exactly alone so the browser's
                // own focus (and any nothing-changed state) stands: no
                // reorder, no re-render, no dirty flag, no announcement.
                state = null;
                return;
            }

            state.$row.removeClass('ptk-nl-arrange-row--dragging').css({
                position: '',
                left: '',
                top: '',
                width: '',
                zIndex: ''
            });
            state.$placeholder.replaceWith(state.$row);

            state = null;

            applyRowOrderToSections();
            renderArrangeList();
            serializeAndPreview();
            // The unsaved-changes guard listens for this on [data-arrange]
            // (bindUnsavedGuard()); keeping the event name means that
            // listener needed no change when jQuery UI sortable left.
            $list.trigger('sortstop');
            // renderArrangeList() clears the status line right above this
            // -- a screen reader user dragging a row gets the same
            // "something changed" confirmation a sighted volunteer sees
            // (the row visibly moving), where before there was nothing.
            $('[data-arrange-status]').text('Order updated.');
        }

        // Delegated on the <ul>: rows are rebuilt on every change, but the
        // handle's class never changes, so this needs no re-binding.
        $list.on('pointerdown', '.ptk-nl-arrange-handle', onPointerDown);
    }

    /**
     * Keyboard alternative to dragging (round 6, spec item 2): Arrow
     * Up/Down on a row's (focusable) handle button moves that row one place
     * and keeps focus on it, announcing the new position via the same
     * aria-live region a drag uses.
     */
    function bindArrangeKeyboard() {
        $(document).on('keydown', '.ptk-nl-arrange-handle', function (e) {
            if ('ArrowUp' !== e.key && 'ArrowDown' !== e.key) {
                return;
            }
            e.preventDefault();
            moveArrangeRowByKeyboard($(this), 'ArrowUp' === e.key ? 'up' : 'down');
        });
    }

    /**
     * @param {jQuery} $handle The pressed row's handle button.
     * @param {string} direction 'up' or 'down'.
     */
    function moveArrangeRowByKeyboard($handle, direction) {
        var $row = $handle.closest('.ptk-nl-arrange-row');
        var $list = $row.closest('[data-arrange]');
        var type = $row.attr('data-type');
        var label = $row.find('.ptk-nl-arrange-name').text();

        var $rows = $list.children('.ptk-nl-arrange-row');
        var types = $rows.map(function () { return $(this).attr('data-type'); }).get();
        var currentIndex = types.indexOf(type);
        if (-1 === currentIndex) {
            return;
        }

        var newIndex = 'up' === direction
            ? ptkNlMoveUpIndex(currentIndex)
            : ptkNlMoveDownIndex(currentIndex, types.length);

        if (newIndex === currentIndex) {
            return; // Already first/last -- nothing moves, nothing to announce.
        }

        // Move the actual <li> in the DOM so applyRowOrderToSections()
        // (which reads DOM order) sees the new order -- exactly what a
        // finished drag leaves behind.
        var $target = $rows.eq(newIndex);
        if (newIndex < currentIndex) {
            $row.insertBefore($target);
        } else {
            $row.insertAfter($target);
        }

        applyRowOrderToSections();
        renderArrangeList();
        serializeAndPreview();
        $list.trigger('sortstop');

        $('[data-arrange-status]').text(ptkNlReorderAnnouncement(label, newIndex, types.length));

        // renderArrangeList() rebuilds every row from scratch -- refocus the
        // moved section's handle by type so the volunteer's keyboard focus
        // stays on the row they just moved, ready for another Arrow press.
        arrangeRowByType(type).find('.ptk-nl-arrange-handle').trigger('focus');
    }

    /**
     * Push the arrange rows' order onto the real sections after a drag.
     *
     * Each included section is re-inserted immediately before the pinned
     * footer in row order, which keeps the header first and the footer last
     * by construction — the sections never leave #ptk-nl-blocks, and never
     * cross the pinned rows.
     */
    function applyRowOrderToSections() {
        var $blocks = $('#ptk-nl-blocks');
        var $footer = $blocks.children('.ptk-nl-block[data-type="footer"]').first();

        $('[data-arrange] > .ptk-nl-arrange-row').each(function () {
            var $section = sectionByType($(this).attr('data-type'));
            if (!$section.length) {
                return;
            }
            if ($footer.length) {
                $section.insertBefore($footer);
            } else {
                $blocks.append($section);
            }
        });
    }

    /* ──────────────────────────────────────────
     * Image picker (wp.media)
     * ────────────────────────────────────────── */

    function bindImagePicker() {
        $(document).on('click', '.ptk-nl-add-image', function (e) {
            e.preventDefault();
            var $group = $(this).closest('.ptk-nl-field-group');
            var $hidden = $group.find('[data-field="image_id"]').first();
            if ($hidden.length) {
                openImagePicker($hidden);
            }
        });

        $(document).on('click', '.ptk-nl-remove-image', function (e) {
            e.preventDefault();
            var $group = $(this).closest('.ptk-nl-field-group');
            var $hidden = $group.find('[data-field="image_id"]').first();
            if ($hidden.length) {
                $hidden.val(0);
                resetImageCrop($group);
                refreshImageChip($hidden);
                refreshFocalPicker($group);
                serializeAndPreview();
            }
        });

        // Fit-mode changes (fired by the hidden field, either from the
        // segmented buttons below or programmatically): show/hide/(re)build
        // the focal-point picker surface. Delegated alongside the existing
        // bindSerializeTriggers() listener on the same element (it also
        // re-serializes/re-previews on this change; the two listeners
        // don't conflict).
        $(document).on('change', '.ptk-nl-image-fit', function () {
            refreshFocalPicker($(this).closest('.ptk-nl-field-group'));
        });

        // Round 3.1 (spec item 2): the visible "Whole photo" / "Crop to fit"
        // segmented buttons replacing the old <select>. They only flip the
        // hidden image_fit field's value and dispatch 'change' -- the
        // listener above (and refreshFocalPicker()) does the rest, so there
        // is exactly one place that knows how to react to a fit change.
        $(document).on('click', '.ptk-nl-fit-btn', function (e) {
            e.preventDefault();
            var $btn = $(this);
            var $group = $btn.closest('.ptk-nl-field-group');
            var value = 'crop' === $btn.attr('data-fit-value') ? 'crop' : 'whole';
            var $fitField = $group.find('[data-field="image_fit"]').first();
            if (!$fitField.length || $fitField.val() === value) {
                return;
            }
            $fitField.val(value);
            $fitField[0].dispatchEvent(new Event('change', { bubbles: true }));
            // Keyboard/screen-reader users: land back on the button they
            // just used to confirm the choice, rather than losing focus
            // when the picker surface updates.
            $btn.trigger('focus');
        });
    }

    /* ──────────────────────────────────────────
     * Coming up: dates keep themselves in order
     *
     * Sorted when the volunteer LEAVES a date box, never while typing in it:
     * a date input reports a new value on every digit of the year, and a row
     * that jumped away mid-keystroke would be maddening. Picking from the
     * date picker and then moving on to the title is the natural moment.
     * The server sorts the same way on save (PTK_Newsletter_Data::
     * sort_event_rows()), so the order holds even if this script never runs.
     * ────────────────────────────────────────── */

    /** The date that orders a row: its value, or a far-future key for "no date yet". */
    function eventSortKey($row) {
        var v = $row.find('[data-field="date"]').first().val() || '';
        return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '9999-99-99';
    }

    /**
     * Put Coming up's rows in date order (stable; undated rows last).
     *
     * @param {boolean} animate Slide moved rows to their new places.
     * @return {boolean} Whether anything moved.
     */
    function sortEventRows(animate, editedRow) {
        var $container = $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"] [data-rows-for="rows"]').first();
        if (!$container.length) {
            return false;
        }
        var rows = $container.children('[data-row]').get();
        if (rows.length < 2) {
            return false;
        }
        var sorted = rows.map(function (el, i) {
            return { el: el, i: i, key: eventSortKey($(el)) };
        }).sort(function (a, b) {
            if (a.key === b.key) {
                return a.i - b.i;
            }
            return a.key < b.key ? -1 : 1;
        }).map(function (x) {
            return x.el;
        });
        var changed = sorted.some(function (el, i) {
            return el !== rows[i];
        });
        if (!changed) {
            return false;
        }

        // FLIP: remember where every row was, move them, then start each one
        // back at its old spot and let it glide to the new one. Moving a node
        // can drop focus from a field inside it, so put focus back after.
        var active = document.activeElement;
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var before = animate && !reduce ? rows.map(function (el) { return el.getBoundingClientRect().top; }) : null;

        sorted.forEach(function (el) {
            $container[0].appendChild(el);
        });

        if (active && active !== document.body && document.activeElement !== active && document.contains(active)) {
            active.focus({ preventScroll: true });
        }

        if (before) {
            rows.forEach(function (el, i) {
                var dy = before[i] - el.getBoundingClientRect().top;
                if (Math.abs(dy) < 1 || typeof el.animate !== 'function') {
                    return;
                }
                el.animate(
                    [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }],
                    { duration: 280, easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)' }
                );
            });
        }
        // 4.38.0: a brief teal wash on the row whose date was just changed,
        // so the eye can find where it landed.
        if (animate && editedRow && document.contains(editedRow)) {
            tintFlash(editedRow);
        }
        return true;
    }

    /** Say, briefly and politely, that a row moved -- so it never just vanishes from under the cursor. */
    function announceEventSort() {
        var $msg = $('[data-events-sort-msg]').first();
        if (!$msg.length) {
            return;
        }
        $msg.text('Moved to keep the dates in order, soonest first.');
        clearTimeout(announceEventSort.timer);
        announceEventSort.timer = setTimeout(function () {
            $msg.text('');
        }, 4000);
    }

    function bindEventSort() {
        // A date typed by hand is a one-day date: drop the last day the
        // calendar import gave the old date, or the row would stay
        // "This week" for an event that is not running any more.
        $(document).on('change', '#ptk-nl-blocks > .ptk-nl-block[data-type="events"] [data-rows-for="rows"] [data-field="date"]', function () {
            $(this).closest('[data-row]').find('[data-field="end"]').val('');
        });
        $(document).on('focusout', '#ptk-nl-blocks > .ptk-nl-block[data-type="events"] [data-rows-for="rows"] [data-field="date"]', function () {
            var editedRow = $(this).closest('[data-row]')[0];
            // Next tick: let focus land on whatever the volunteer moved to
            // first, so sortEventRows() can keep it there.
            setTimeout(function () {
                if (sortEventRows(true, editedRow)) {
                    serializeAndPreview();
                    announceEventSort();
                }
            }, 0);
        });
    }

    /**
     * "Show it as: Button / Text link" on the top story and every story.
     * Flips the hidden link_style field and dispatches 'change', so the
     * ordinary #ptk-nl-blocks [data-field] listener serializes and refreshes
     * the preview -- nothing else needs to know about this control.
     */
    function bindLinkStyle() {
        $(document).on('click', '.ptk-nl-link-style-btn', function (e) {
            e.preventDefault();
            var $btn = $(this);
            var $group = $btn.closest('.ptk-nl-link-style-group');
            var value = 'link' === $btn.attr('data-link-style-value') ? 'link' : 'button';
            var $field = $group.find('[data-field="link_style"]').first();
            if (!$field.length || $field.val() === value) {
                return;
            }
            $field.val(value);
            syncLinkStyleButtons($group);
            $field[0].dispatchEvent(new Event('change', { bubbles: true }));
            $btn.trigger('focus');
        });
        syncLinkStyleButtons($('#ptk-nl-blocks'));
    }

    /** Mark the pressed half of every Button / Text link toggle inside $scope. */
    function syncLinkStyleButtons($scope) {
        $scope.find('.ptk-nl-link-style-group').each(function () {
            var $group = $(this);
            var current = 'link' === $group.find('[data-field="link_style"]').first().val() ? 'link' : 'button';
            $group.find('.ptk-nl-link-style-btn').each(function () {
                var $b = $(this);
                var active = $b.attr('data-link-style-value') === current;
                $b.toggleClass('is-active', active).attr('aria-pressed', active ? 'true' : 'false');
            });
        });
    }

    /** Reflect `fit` ('whole'|'crop') on a fit-toggle's two buttons. */
    function syncFitButtons($toggle, fit) {
        $toggle.find('.ptk-nl-fit-btn').each(function () {
            var $b = $(this);
            var active = $b.attr('data-fit-value') === fit;
            $b.toggleClass('is-active', active).attr('aria-pressed', active ? 'true' : 'false');
        });
    }

    /**
     * A fresh photo starts at "Show whole" -- it may not even contain the
     * subject the PREVIOUS photo in this slot was framed for, so a crop
     * chosen for the old photo must never carry over silently.
     */
    function resetImageCrop($group) {
        $group.find('[data-field="image_fit"]').val('whole');
        $group.find('[data-field="image_focal_x"]').val(50);
        $group.find('[data-field="image_focal_y"]').val(50);
        $group.find('[data-field="image_zoom"]').val(0);
    }

    /**
     * Round 3.1 (spec item 2): show the "Whole photo" / "Crop to fit"
     * segmented toggle once an image is chosen, and always keep the inline
     * focal-point preview mounted (in both fit modes -- see
     * assets/js/focal-point-picker.js's whole/crop mode). Runs on page load
     * (once per image group, via initFocalPickers()) and after every image
     * pick/remove/fit change.
     */
    function refreshFocalPicker($group) {
        var $idField = $group.find('[data-field="image_id"]').first();
        var $fitField = $group.find('[data-field="image_fit"]').first();
        var $toggle = $group.find('[data-fit-toggle]').first();
        var id = parseInt($idField.val(), 10) || 0;

        if (id <= 0) {
            $toggle.hide();
            $group.removeData('ptkFocalImageId');
            if (window.ptkDestroyFocalPicker) {
                window.ptkDestroyFocalPicker($group);
            }
            return;
        }

        var fit = 'crop' === $fitField.val() ? 'crop' : 'whole';
        $toggle.show();
        syncFitButtons($toggle, fit);

        // The same image is already mounted: just flip its mode in place
        // rather than rebuilding (a rebuild would refetch the src and drop
        // scroll/keyboard focus for no reason).
        if ($group.data('ptkFocalPicker') && $group.data('ptkFocalImageId') === id) {
            if (window.ptkSetFocalMode) {
                window.ptkSetFocalMode($group, fit);
            }
            return;
        }

        if (typeof wp === 'undefined' || !wp.media || !wp.media.attachment) {
            return; // media API unavailable -- nothing to fetch a src from.
        }

        fetchAttachment(id).done(function (attachment) {
            if (!attachment) {
                return;
            }
            var src = ( attachment.sizes && attachment.sizes.large && attachment.sizes.large.url )
                || attachment.url;
            if (src && window.ptkInitFocalPicker) {
                window.ptkInitFocalPicker($group, { aspect: '16:9', src: src, mode: fit });
                $group.data('ptkFocalImageId', id);
            }
        });
    }

    /** Every image group on the page, on load -- an existing "crop" photo
     * shows its picker immediately, with no click required. Called via
     * safeBoot(): a throw here must not take the rest of the wizard down.
     */
    function initFocalPickers() {
        $('[data-image-group]').each(function () {
            refreshFocalPicker($(this));
        });
    }

    /**
     * Open the WP media library for a single image and write the chosen
     * attachment id into the hidden [data-field="image_id"] input that was
     * clicked. The frame is created once and reused across the whole
     * session (recreating it per click leaks detached frame views) — we
     * just re-point mediaTargetField at whichever field triggered it, and
     * the single select handler reads that.
     */
    /**
     * Apply a chosen picture to the field that asked for it: the same five
     * steps the wp.media select handler runs, so both choosers leave the
     * Builder in exactly the same state.
     */
    function applyChosenImage($hidden, id) {
        if (!$hidden || !$hidden.length || !id) {
            return;
        }
        var $group = $hidden.closest('.ptk-nl-field-group');
        var previousId = parseInt($hidden.val(), 10) || 0;
        $hidden.val(id);
        if (id !== previousId) {
            resetImageCrop($group);
        }
        refreshImageChip($hidden);
        refreshFocalPicker($group);
        serializeAndPreview();
    }

    function openImagePicker($hidden) {
        // The Hub's own picker when it is there: one question, the pictures
        // this PTA has actually used, and no share squares in the way. It
        // hands back { id, url, alt }; everything after that is identical
        // to the wp.media path below, which stays for the old look.
        if (document.body.classList.contains('ptk-hub-look') && window.ptkPicturePicker) {
            window.ptkPicturePicker.open({
                onChoose: function (picture) {
                    applyChosenImage($hidden, picture && picture.id);
                }
            });
            return;
        }

        if (typeof wp === 'undefined' || !wp.media) {
            return; // media-upload script not loaded — nothing we can do.
        }

        mediaTargetField = $hidden;

        if (!mediaFrame) {
            mediaFrame = wp.media({
                title: 'Choose image',
                button: { text: 'Use this image' },
                library: { type: 'image' },
                multiple: false
            });

            mediaFrame.on('select', function () {
                if (!mediaTargetField || !mediaTargetField.length) {
                    return;
                }
                var attachment = mediaFrame.state().get('selection').first().toJSON();
                applyChosenImage(mediaTargetField, attachment.id);
            });
        }

        mediaFrame.open();
    }

    // One shared attachment fetch/cache, id -> wp.media attachment JSON (a
    // jQuery-style promise). Used by BOTH refreshImageChip() (thumbnail)
    // and the focal-point picker (photo src), so an image already fetched
    // for one purpose is never fetched twice.
    var attachmentCache = {};
    function fetchAttachment(id) {
        if (attachmentCache[id]) {
            return attachmentCache[id];
        }
        if (typeof wp === 'undefined' || !wp.media || !wp.media.attachment) {
            var $none = $.Deferred();
            attachmentCache[id] = $none.promise();
            return attachmentCache[id];
        }
        var attachment = wp.media.attachment(id);
        attachmentCache[id] = attachment.fetch().then(function () {
            return attachment.toJSON();
        });
        return attachmentCache[id];
    }

    /**
     * Show/replace/remove the image chip next to an image_id hidden field,
     * based on its current value: a placeholder text chip immediately (no
     * flash of nothing), upgraded to a real thumbnail + filename once
     * wp.media resolves the attachment.
     *
     * Round 3.1 fix (item 5): also flips the picker button's own label --
     * "Add image" before a picture is chosen, "Change image" once one is,
     * back to "Add image" the moment Remove image clears it. One place, so
     * every image picker in the Builder (the top story's, each story
     * card's) stays in sync automatically -- this already runs on every
     * add/change/remove/prefill via openImagePicker(), the Remove image
     * handler, and setFieldValue().
     */
    function refreshImageChip($hidden) {
        var $group = $hidden.closest('.ptk-nl-field-group');
        var id = parseInt($hidden.val(), 10) || 0;

        $group.find('.ptk-nl-image-chip').remove();
        $group.find('> button.ptk-nl-add-image').first().text(id > 0 ? 'Change image' : 'Add image');

        if (id <= 0) {
            return;
        }

        var $chip = $(
            '<span class="ptk-nl-image-chip"><span class="ptk-nl-image-thumb"></span>' +
            '<span class="ptk-nl-image-name">Image #' + id + '</span> ' +
            '<button type="button" class="button button-small ptk-nl-remove-image">Remove image</button></span>'
        );
        $group.append($chip);

        fetchAttachment(id).done(function (attachment) {
            if (!attachment) {
                return;
            }
            var thumbUrl = attachment.sizes && attachment.sizes.thumbnail && attachment.sizes.thumbnail.url;
            if (thumbUrl) {
                $chip.find('.ptk-nl-image-thumb').html('<img src="' + thumbUrl + '" alt="" width="48" height="48">');
            }
            if (attachment.filename) {
                $chip.find('.ptk-nl-image-name').text(attachment.filename);
            }
        });
    }

    /* ──────────────────────────────────────────
     * Field value get/set (single source of truth for the image_id
     * string-vs-integer distinction).
     * ────────────────────────────────────────── */

    function setFieldValue($field, value) {
        var field = $field.attr('data-field');
        if (field === 'image_id') {
            var id = parseInt(value, 10) || 0;
            $field.val(id);
            refreshImageChip($field);
            return;
        }
        $field.val(value === null || typeof value === 'undefined' ? '' : value);
    }

    function getFieldValue($field) {
        var field = $field.attr('data-field');
        if (field === 'image_id') {
            var id = parseInt($field.val(), 10);
            return isNaN(id) ? 0 : id;
        }
        var val = $field.val();
        return val === null || typeof val === 'undefined' ? '' : val;
    }

    /* ──────────────────────────────────────────
     * Serialize → hidden field
     * ────────────────────────────────────────── */

    /**
     * Re-sync on any field change, and once more right before submit so
     * the hidden field is guaranteed current even if a change event was
     * somehow missed.
     */
    function bindSerializeTriggers() {
        $(document).on('input change', '#ptk-nl-blocks [data-field]', function () {
            serializeAndPreview();
        });

        $('#ptk-nl-form').on('submit', function () {
            serialize();
        });
    }

    /**
     * Keep a section's closed-row line (and its row in step 4's order list)
     * saying what is actually in it right now. PHP prints the same words on
     * load (PTK_Builder_Copy::section_summary()); this keeps them current.
     * A missing summary script must never break serialize(), so it's guarded.
     */
    function updateSectionSummary($section, data) {
        if (typeof window.ptkNlSectionSummary !== 'function') {
            return;
        }
        var text = window.ptkNlSectionSummary($section.attr('data-type'), data);
        if (!text) {
            return;
        }
        $section.attr('data-summary', text);
        var $meta = $section.find('.ptk-fold-summary-meta').first();
        if ($meta.length && $meta.text() !== text) {
            $meta.text(text);
        }
        var $arrangeGist = arrangeRowByType($section.attr('data-type')).find('.ptk-nl-arrange-gist');
        if ($arrangeGist.length && $arrangeGist.text() !== text) {
            $arrangeGist.text(text);
        }
    }

    /**
     * Walk #ptk-nl-blocks in DOM order and build the blocks array the PHP
     * save handler expects: [{ type, data }, ...], where `data` holds the
     * single-instance fields plus one array per repeatable collection
     * (keyed by data-rows-for, e.g. events -> data.rows, story_cards ->
     * data.cards, footer -> data.links). Writes the result into
     * #ptk-nl-blocks-json as JSON.
     *
     * Sections the volunteer left out ([data-excluded]) are skipped: they
     * stay in the DOM, holding whatever was typed into them so step 4's
     * "Add back" can return it, but they're not part of the newsletter and
     * must not be saved into it.
     */
    function serialize() {
        var blocks = [];

        $('#ptk-nl-blocks > .ptk-nl-block').not('[data-excluded]').each(function () {
            var $section = $(this);
            var data = {};

            // Repeatable collections first, so the "is this field part of
            // a row" exclusion below is well defined.
            $section.find('[data-rows]').each(function () {
                var $rowsContainer = $(this);
                var key = $rowsContainer.attr('data-rows-for');
                var rows = [];

                $rowsContainer.children('[data-row]').each(function () {
                    var rowData = {};
                    $(this).find('[data-field]').each(function () {
                        var $field = $(this);
                        rowData[$field.attr('data-field')] = getFieldValue($field);
                        updateFieldCounter($field, $section.attr('data-type'));
                    });
                    rows.push(rowData);
                });

                data[key] = rows;
            });

            // Single-instance fields: everything with [data-field] that
            // isn't nested inside a repeatable rows container.
            $section.find('[data-field]').each(function () {
                var $field = $(this);
                if ($field.closest('[data-rows]').length) {
                    return;
                }
                data[$field.attr('data-field')] = getFieldValue($field);
                updateFieldCounter($field, $section.attr('data-type'));
            });

            blocks.push({
                type: $section.attr('data-type'),
                data: data
            });

            updateSectionSummary($section, data);
        });

        var $hidden = $('#ptk-nl-blocks-json');
        if ($hidden.length) {
            $hidden.val(JSON.stringify(blocks));
        }

        // Fenced off: serialize() runs inside the boot block.
        try {
            updatePhotoCheck(blocks);
        } catch (err) {
            // The server still enforces the photo check; nothing is lost.
        }
    }

    /* --------------------------------------------------------------
     * Round 4: "Add from your calendar" -- step 2's events section.
     *
     * Mount point is rendered server-side by
     * PTK_Newsletter_Builder::render_calendar_import() (only when a
     * calendar is configured): a toggle button and an empty
     * [data-calendar-panel]. Everything else -- range chips, the
     * day-grouped checkbox list, fetching, "Already added" detection,
     * and appending rows -- is built here from JSON the ptk_calendar_events
     * AJAX action returns (server: includes/class-ics-events-ajax.php).
     * ------------------------------------------------------------ */

    var CAL_RANGES = [
        { key: 'this_week', label: 'This week' },
        { key: 'next_week', label: 'Next week' },
        { key: 'next_2_weeks', label: 'Next 2 weeks' },
        { key: 'this_month', label: 'This month' },
        { key: 'next_3_months', label: 'Next 3 months' }
    ];

    // lastAdded (Round 3.1, fix 2): { count, rows: [jQuery row, ...] } for
    // the most recent "Add selected"/"Add all", so the inline "Added N
    // dates. Undo" banner can remove exactly those rows -- real DOM node
    // references, not a date/title match, so Undo is exact even if two
    // rows happen to share a key. Cleared on the next add or when the
    // panel is closed (see bindCalendarImport()).
    var calState = { range: 'this_week', events: [], loading: false, error: '', lastAdded: null };

    /** Strip emoji/pictographic characters a pasted calendar title often carries. */
    function stripEmoji(str) {
        str = String(str || '');
        try {
            // A space, not '', so an emoji sitting flush against text
            // (real feed titles do this) doesn't fuse the words on either
            // side of it; the \s+ collapse below cleans up the rest.
            return str.replace(/\p{Extended_Pictographic}/gu, ' ').replace(/\s+/g, ' ').trim();
        } catch (err) {
            // Older engines without Unicode property escapes: leave as-is
            // rather than throw.
            return str.trim();
        }
    }

    /** date + lowercased/trimmed title, the same identity the spec uses for "already added." */
    function calEventKey(date, title) {
        return date + '|' + String(title || '').trim().toLowerCase();
    }

    /** Every {date,title} already in the events repeater, as a lookup keyed by calEventKey(). */
    function existingEventKeys() {
        var keys = {};
        $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"] [data-rows-for="rows"] [data-row]').each(function () {
            var $row = $(this);
            var date = $row.find('[data-field="date"]').val() || '';
            var title = $row.find('[data-field="title"]').val() || '';
            if (date && title) {
                keys[calEventKey(date, title)] = true;
            }
        });
        return keys;
    }

    /**
     * Round 3.1 (fix 2): remove every row in the events repeater whose
     * date+title matches the given key (same identity calEventKey() uses
     * for "already added") -- backs the calendar panel's per-row "Remove"
     * link on an already-added event.
     */
    function removeEventsRowsByKey(date, title) {
        var key = calEventKey(date, title);
        $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"] [data-rows-for="rows"] [data-row]').each(function () {
            var $row = $(this);
            var rDate = $row.find('[data-field="date"]').val() || '';
            var rTitle = $row.find('[data-field="title"]').val() || '';
            if (calEventKey(rDate, rTitle) === key) {
                $row.remove();
            }
        });
    }

    function parseYmd(dateStr) {
        var m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) {
            return null;
        }
        return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
    }

    function formatDayHeading(dateStr) {
        var d = parseYmd(dateStr);
        if (!d) {
            return dateStr;
        }
        return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    }

    function formatShortDate(dateStr) {
        var d = parseYmd(dateStr);
        if (!d) {
            return dateStr;
        }
        return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    }

    /** "9am · Gym", "All day", "9am -- through Fri, Oct 3" -- the events row's plain-English "detail". */
    function calEventDetail(ev) {
        var when = ev.all_day ? 'All day' : (ev.time || '');
        var parts = [];
        if (when) {
            parts.push(when);
        }
        if (ev.location) {
            parts.push(ev.location.split('\n')[0]);
        }
        var detail = parts.join(' · ');
        if (ev.end && ev.end !== ev.start) {
            detail += (detail ? ' -- ' : '') + 'through ' + formatShortDate(ev.end);
        }
        return detail || 'All day';
    }

    function calNonceReady() {
        return typeof ptkNlData !== 'undefined' && ptkNlData && ptkNlData.ajaxUrl && ptkNlData.calendarNonce;
    }

    function fetchCalendarEvents(range, refresh) {
        if (!calNonceReady()) {
            return;
        }
        var $panel = $('[data-calendar-panel]');
        calState.loading = true;
        renderCalendarPanel($panel);

        $.post(ptkNlData.ajaxUrl, {
            action: 'ptk_calendar_events',
            nonce: ptkNlData.calendarNonce,
            range: range,
            issue_date: $('[name="ptk_nl_date"]').val() || '',
            refresh: refresh ? 1 : 0
        }).done(function (response) {
            calState.loading = false;
            if (response && response.success) {
                calState.events = (response.data && response.data.events) || [];
                calState.error = '';
            } else {
                calState.events = [];
                calState.error = (response && response.data && response.data.message) || 'Couldn’t reach your calendar. Try again in a minute.';
            }
            renderCalendarPanel($panel);
        }).fail(function () {
            calState.loading = false;
            calState.events = [];
            calState.error = 'Couldn’t reach your calendar. Try again in a minute.';
            renderCalendarPanel($panel);
        });
    }

    function calEscapeHtml(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function renderCalendarPanel($panel) {
        if (!$panel || !$panel.length) {
            return;
        }

        var html = '<div class="ptk-nl-cal-chips" role="group" aria-label="Date range">';
        CAL_RANGES.forEach(function (r) {
            html += '<button type="button" class="button ptk-nl-cal-chip' + (r.key === calState.range ? ' is-active' : '') +
                '" data-calendar-range="' + r.key + '" aria-pressed="' + (r.key === calState.range ? 'true' : 'false') + '">' + r.label + '</button>';
        });
        html += '</div>';

        // Round 3.1 (fix 2): "Added N dates. Undo" -- shown right where the
        // add happened, and kept up until the next add or the panel closes
        // (see bindCalendarImport()), never a fleeting toast.
        if (calState.lastAdded && calState.lastAdded.count > 0) {
            var calAddedWord = 1 === calState.lastAdded.count ? 'date' : 'dates';
            html += '<p class="ptk-nl-cal-added-msg" data-calendar-added-msg>Added ' + calState.lastAdded.count + ' ' + calAddedWord + '. <a href="#" data-calendar-undo-add>Undo</a></p>';
        }

        if (calState.loading) {
            html += '<p class="ptk-nl-cal-status">Loading your calendar…</p>';
        } else if (calState.error) {
            html += '<p class="ptk-nl-cal-status ptk-nl-cal-error">' + calEscapeHtml(calState.error) + '</p>';
        } else if (!calState.events.length) {
            html += '<p class="ptk-nl-cal-status">No events found in this range.</p>';
        } else {
            // Round 5 (live-testing fix): "Select all" / "Clear" above the
            // list -- a longer range (Next 3 months) can be dozens of
            // events, and ticking each one by hand doesn't scale.
            html += '<div class="ptk-nl-cal-select-all">' +
                '<a href="#" class="ptk-nl-select-all-link" data-calendar-select-all>Select all</a>' +
                '<a href="#" class="ptk-nl-select-all-link" data-calendar-clear>Clear</a>' +
                '</div>';

            var existing = existingEventKeys();
            var byDay = {};
            var order = [];
            calState.events.forEach(function (ev) {
                if (!byDay[ev.start]) {
                    byDay[ev.start] = [];
                    order.push(ev.start);
                }
                byDay[ev.start].push(ev);
            });

            html += '<div class="ptk-nl-cal-list">';
            order.forEach(function (day) {
                html += '<div class="ptk-nl-cal-day"><h4>' + calEscapeHtml(formatDayHeading(day)) + '</h4>';
                byDay[day].forEach(function (ev) {
                    var strippedTitle = stripEmoji(ev.title);
                    // Match on the SAME (stripped) title a row actually stores
                    // (addCalendarEventChecks() saves stripEmoji(ev.title)) so
                    // an emoji-bearing calendar title still detects as added.
                    var already = !!existing[calEventKey(ev.start, strippedTitle)];
                    uidCounter++;
                    var id = 'ptk-nl-cal-ev-' + uidCounter;
                    var payload = calEscapeHtml(JSON.stringify(ev));
                    html += '<label class="ptk-nl-cal-event' + (already ? ' is-added' : '') + '" for="' + id + '">' +
                        '<input type="checkbox" id="' + id + '" data-calendar-check value="' + payload + '"' +
                        (already ? ' disabled' : '') + '>' +
                        '<span class="ptk-nl-cal-event-body">' +
                        '<span class="ptk-nl-cal-event-title">' + calEscapeHtml(strippedTitle) + '</span>' +
                        '<span class="ptk-nl-cal-event-meta">' + calEscapeHtml(calEventDetail(ev)) +
                        (ev.tag ? ' <span class="ptk-nl-cal-tag">' + calEscapeHtml(ev.tag) + '</span>' : '') +
                        (already ? ' <span class="ptk-nl-cal-already">Already added ' +
                            '<a href="#" class="ptk-nl-cal-remove-existing" data-calendar-remove-existing ' +
                            'data-date="' + calEscapeHtml(ev.start) + '" data-title="' + calEscapeHtml(strippedTitle) + '">Remove</a></span>' : '') +
                        '</span></span></label>';
                });
                html += '</div>';
            });
            html += '</div>';
        }

        html += '<div class="ptk-nl-cal-actions">' +
            '<a href="#" class="ptk-nl-cal-refresh" data-calendar-refresh>Refresh</a>' +
            '<span class="ptk-nl-post-actions-buttons">' +
            '<button type="button" class="button" data-calendar-add-all>Add all (0)</button>' +
            '<button type="button" class="button button-primary" data-calendar-add disabled>Add selected (0)</button>' +
            '</span></div>';

        $panel.html(html);
        updateAddSelectedCount($panel);
    }

    function updateAddSelectedCount($panel) {
        var n = $panel.find('[data-calendar-check]:checked').length;
        var total = $panel.find('[data-calendar-check]:not(:disabled)').length;
        $panel.find('[data-calendar-add]').prop('disabled', n === 0).text('Add selected (' + n + ')');
        $panel.find('[data-calendar-add-all]').prop('disabled', total === 0).text('Add all (' + total + ')');
    }

    /**
     * Add the given calendar-event checkboxes (jQuery collection of
     * [data-calendar-check]) to the events repeater and clean up the panel
     * afterward. Shared by "Add selected" and "Add all".
     */
    function addCalendarEventChecks($checked, $panel) {
        if (!$checked.length) {
            return;
        }

        var $section = $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"]');
        var $rowsContainer = $section.find('[data-rows-for="rows"]').first();
        if (!$rowsContainer.length) {
            return;
        }

        var addedRows = [];
        $checked.each(function () {
            var ev;
            try {
                ev = JSON.parse($(this).val());
            } catch (err) {
                return;
            }
            var $row = addRow($rowsContainer, {
                date: ev.start,
                end: ev.end && ev.end !== ev.start ? ev.end : '',
                title: stripEmoji(ev.title),
                desc: calEventDetail(ev)
            });
            if ($row) {
                addedRows.push($row);
            }
        });

        if (!addedRows.length) {
            return;
        }

        // Round 3.1 (fix 2): the panel stays open with an "Added N dates.
        // Undo" banner instead of closing -- Undo needs somewhere to live,
        // and re-rendering also refreshes "Already added" for the rows just
        // added.
        calState.lastAdded = { count: addedRows.length, rows: addedRows };
        sortEventRows(true);
        serializeAndPreview();
        updateEventsActionState();
        renderCalendarPanel($panel);
    }

    function bindCalendarImport() {
        $(document).on('click', '[data-calendar-toggle]', function (e) {
            e.preventDefault();
            var $wrap = $(this).closest('[data-calendar-import]');
            var $panel = $wrap.find('[data-calendar-panel]');
            if ($panel.attr('hidden') !== undefined) {
                $panel.removeAttr('hidden');
                fetchCalendarEvents(calState.range, false);
            } else {
                $panel.attr('hidden', 'hidden');
                // Round 3.1 (fix 2): "Undo" only stays live while the panel
                // is open -- closing it is the other way the banner goes away.
                calState.lastAdded = null;
            }
        });

        $(document).on('click', '[data-calendar-range]', function (e) {
            e.preventDefault();
            calState.range = $(this).attr('data-calendar-range');
            fetchCalendarEvents(calState.range, false);
        });

        $(document).on('click', '[data-calendar-refresh]', function (e) {
            e.preventDefault();
            fetchCalendarEvents(calState.range, true);
        });

        $(document).on('change', '[data-calendar-check]', function () {
            updateAddSelectedCount($(this).closest('[data-calendar-panel]'));
        });

        $(document).on('click', '[data-calendar-select-all]', function (e) {
            e.preventDefault();
            var $panel = $(this).closest('[data-calendar-panel]');
            $panel.find('[data-calendar-check]:not(:disabled)').prop('checked', true);
            updateAddSelectedCount($panel);
        });

        $(document).on('click', '[data-calendar-clear]', function (e) {
            e.preventDefault();
            var $panel = $(this).closest('[data-calendar-panel]');
            $panel.find('[data-calendar-check]').prop('checked', false);
            updateAddSelectedCount($panel);
        });

        $(document).on('click', '[data-calendar-add]', function (e) {
            e.preventDefault();
            var $panel = $(this).closest('[data-calendar-panel]');
            addCalendarEventChecks($panel.find('[data-calendar-check]:checked'), $panel);
        });

        $(document).on('click', '[data-calendar-add-all]', function (e) {
            e.preventDefault();
            var $panel = $(this).closest('[data-calendar-panel]');
            addCalendarEventChecks($panel.find('[data-calendar-check]:not(:disabled)'), $panel);
        });

        // Round 3.1 (fix 2): "Added N dates. Undo" -- removes exactly the
        // rows that add just created (tracked by DOM reference).
        $(document).on('click', '[data-calendar-undo-add]', function (e) {
            e.preventDefault();
            if (!calState.lastAdded) {
                return;
            }
            calState.lastAdded.rows.forEach(function ($row) {
                $row.remove();
            });
            calState.lastAdded = null;
            serializeAndPreview();
            updateEventsActionState();
            renderCalendarPanel($(this).closest('[data-calendar-panel]'));
        });

        // Round 3.1 (fix 2): the calendar panel's per-row "Remove" link on an
        // already-added event -- pulls that one row back out of Coming up.
        $(document).on('click', '[data-calendar-remove-existing]', function (e) {
            e.preventDefault();
            removeEventsRowsByKey($(this).attr('data-date'), $(this).attr('data-title'));
            serializeAndPreview();
            updateEventsActionState();
            renderCalendarPanel($(this).closest('[data-calendar-panel]'));
        });
    }

    /* --------------------------------------------------------------
     * Round 5: "Bring in your recent posts" -- step 3 (Stories) only.
     *
     * Round 3.1 (fix 1): used to also mount on step 2 (Coming up), which
     * made Coming up read as two different tools merged together -- the
     * calendar is for dates, recent posts are for stories. Coming up is
     * calendar-only now; a ticked post here can still be added as an Event,
     * which still lands in Coming up (see POST_TYPE_LABELS' "goes to Coming
     * up" wording and the eventCount note in the [data-post-add] handler),
     * it's just chosen from this one panel. $context is kept generic
     * (postState[context]) in case a second mount point returns later.
     * ------------------------------------------------------------ */

    var POST_RANGES = [
        { key: 'two_weeks', label: 'Last 2 weeks' },
        { key: 'month', label: 'Last month' }
    ];

    // Round 3.1 (fix 1): "Bring in your recent posts" now mounts only on
    // step 3 (context 'stories') -- Coming up (step 2) is calendar-only.
    // comingUpNotice: { eventCount } set by the [data-post-add] handler
    // when any imported item went to Coming up as a Date, so the panel can
    // say so with a jump link -- see the note on POST_TYPE_LABELS.event.
    // lastAdded (fix 2) mirrors calState.lastAdded: the rows the most
    // recent add just created, for the "Added N. Undo" banner.
    var postState = {
        stories: { range: 'two_weeks', search: '', posts: [], loading: false, error: '', comingUpNotice: null, lastAdded: null }
    };

    /** Every source_post id already in ANY of the three repeaters (events rows, story cards, quick notes). */
    function existingSourcePostIds() {
        var ids = {};
        $('#ptk-nl-blocks [data-field="source_post"]').each(function () {
            var id = parseInt($(this).val(), 10);
            if (id > 0) {
                ids[id] = true;
            }
        });
        return ids;
    }

    function postNonceReady() {
        return typeof ptkNlData !== 'undefined' && ptkNlData && ptkNlData.ajaxUrl && ptkNlData.postsNonce;
    }

    function fetchImportablePosts(context, refresh) {
        if (!postNonceReady()) {
            return;
        }
        var state = postState[context];
        var $panel = $('[data-post-import="' + context + '"] [data-post-import-panel]');
        state.loading = true;
        renderPostImportPanel(context, $panel);

        $.post(ptkNlData.ajaxUrl, {
            action: 'ptk_import_posts',
            nonce: ptkNlData.postsNonce,
            range: state.range,
            search: state.search,
            issue_date: $('[name="ptk_nl_date"]').val() || '',
            refresh: refresh ? 1 : 0
        }).done(function (response) {
            state.loading = false;
            if (response && response.success) {
                state.posts = (response.data && response.data.posts) || [];
                state.error = '';
            } else {
                state.posts = [];
                state.error = (response && response.data && response.data.message) || 'Couldn’t load your posts. Try again in a minute.';
            }
            renderPostImportPanel(context, $panel);
        }).fail(function () {
            state.loading = false;
            state.posts = [];
            state.error = 'Couldn’t load your posts. Try again in a minute.';
            renderPostImportPanel(context, $panel);
        });
    }

    /**
     * "Story" / "Date (goes to Coming up)" / "Quick note" wording for a
     * suggestion's type value. Round 3.1 (fix 1): the Event choice is
     * relabelled so it's no surprise that ticking it sends the item to
     * Coming up (step 2) rather than Stories (step 3), where this panel
     * now lives.
     */
    var POST_TYPE_LABELS = { story: 'Story', event: 'Date (goes to Coming up)', quick_note: 'Quick note' };

    function renderPostImportPanel(context, $panel) {
        if (!$panel || !$panel.length) {
            return;
        }
        var state = postState[context];

        var html = '<div class="ptk-nl-post-chips" role="group" aria-label="Date range">';
        POST_RANGES.forEach(function (r) {
            html += '<button type="button" class="button ptk-nl-post-chip' + (r.key === state.range ? ' is-active' : '') +
                '" data-post-range="' + r.key + '" data-post-context="' + context + '" aria-pressed="' + (r.key === state.range ? 'true' : 'false') + '">' + r.label + '</button>';
        });
        html += '</div>';

        html += '<input type="search" class="ptk-nl-post-search" data-post-search data-post-context="' + context +
            '" placeholder="Search your posts" value="' + calEscapeHtml(state.search) + '">';

        // Round 3.1 (fix 2): "Added N. Undo", same pattern as the calendar
        // panel.
        if (state.lastAdded && state.lastAdded.count > 0) {
            var postAddedWord = 1 === state.lastAdded.count ? 'item' : 'items';
            html += '<p class="ptk-nl-post-added-msg" data-post-added-msg>Added ' + state.lastAdded.count + ' ' + postAddedWord + '. ' +
                '<a href="#" data-post-undo-add data-post-context="' + context + '">Undo</a></p>';
        }

        // Round 3.1 (fix 1): an imported Date still lands in Coming up (step
        // 2) even though this panel is on step 3 -- say so, with a link that
        // jumps straight there, so it's never a surprise where it went.
        if (state.comingUpNotice && state.comingUpNotice.eventCount > 0) {
            var comingUpWord = 1 === state.comingUpNotice.eventCount ? 'date was' : 'dates were';
            html += '<p class="ptk-nl-post-added-msg ptk-nl-post-added-events" data-post-added-events-msg>' +
                state.comingUpNotice.eventCount + ' ' + comingUpWord + ' added to Coming up (step 2). ' +
                '<a href="#" data-goto-step="2">Jump there</a></p>';
        }

        if (state.loading) {
            html += '<p class="ptk-nl-post-status">Loading your posts…</p>';
        } else if (state.error) {
            html += '<p class="ptk-nl-post-status ptk-nl-post-error">' + calEscapeHtml(state.error) + '</p>';
        } else if (!state.posts.length) {
            html += '<p class="ptk-nl-post-status">No posts found. Try a longer range or a different search.</p>';
        } else {
            var existing = existingSourcePostIds();

            html += '<div class="ptk-nl-post-select-all">' +
                '<a href="#" class="ptk-nl-select-all-link" data-post-select-all data-post-context="' + context + '">Select all</a>' +
                '<a href="#" class="ptk-nl-select-all-link" data-post-clear data-post-context="' + context + '">Clear</a>' +
                '</div>';

            html += '<div class="ptk-nl-post-list">';
            state.posts.forEach(function (post) {
                var already = !!existing[post.source_post];
                uidCounter++;
                var id = 'ptk-nl-post-imp-' + uidCounter;
                var payload = calEscapeHtml(JSON.stringify(post));

                html += '<div class="ptk-nl-post-row' + (already ? ' is-added' : '') + '">';
                html += '<div class="ptk-nl-post-row-top">';
                html += '<input type="checkbox" id="' + id + '" data-post-check value="' + payload + '"' + (already ? ' disabled' : '') + '>';
                if (post.thumb_url) {
                    html += '<span class="ptk-nl-post-thumb"><img src="' + calEscapeHtml(post.thumb_url) + '" alt=""></span>';
                } else {
                    html += '<span class="ptk-nl-post-thumb" aria-hidden="true"></span>';
                }
                html += '<label class="ptk-nl-post-row-body" for="' + id + '">' +
                    '<span class="ptk-nl-post-row-title">' + calEscapeHtml(stripEmoji(post.post_title)) +
                    (already ? ' <span class="ptk-nl-post-already">Already added</span>' : '') + '</span>' +
                    '<span class="ptk-nl-post-row-meta">' + calEscapeHtml(formatShortDate(post.post_date)) + '</span>' +
                    (post.excerpt ? '<span class="ptk-nl-post-row-excerpt">' + calEscapeHtml(post.excerpt) + '</span>' : '') +
                    '</label>';
                html += '</div>'; // .ptk-nl-post-row-top

                if (!already) {
                    html += '<div class="ptk-nl-post-row-extra">';
                    html += '<span class="ptk-nl-post-type-choice" role="group" aria-label="Add as">';
                    ['story', 'event', 'quick_note'].forEach(function (typeKey) {
                        var radioId = id + '-' + typeKey;
                        html += '<label for="' + radioId + '"><input type="radio" id="' + radioId + '" name="' + id + '-type" data-post-type-choice value="' + typeKey + '"' +
                            (typeKey === post.type ? ' checked' : '') + '> ' + POST_TYPE_LABELS[typeKey] + '</label>';
                    });
                    html += '</span>';

                    if (post.can_split) {
                        html += '<label class="ptk-nl-post-split"><input type="checkbox" data-post-split> Split into separate items</label>';
                    }

                    html += '</div>'; // .ptk-nl-post-row-extra
                }
                html += '</div>'; // .ptk-nl-post-row
            });
            html += '</div>';
        }

        html += '<div class="ptk-nl-post-actions">' +
            '<a href="#" class="ptk-nl-post-refresh" data-post-refresh data-post-context="' + context + '">Refresh</a>' +
            '<button type="button" class="button button-primary" data-post-add data-post-context="' + context + '" disabled>Add selected (0)</button>' +
            '</div>';

        $panel.html(html);
        updatePostAddSelectedCount(context, $panel);
    }

    function updatePostAddSelectedCount(context, $panel) {
        var n = $panel.find('[data-post-check]:checked').length;
        $panel.find('[data-post-add]').prop('disabled', n === 0).text('Add selected (' + n + ')');
    }

    /**
     * Insert one already-classified suggestion (a whole post, or one
     * pre-built split section -- see build_section_suggestion() server
     * side) into the right repeater for its `type`.
     *
     * @return {jQuery|null} the new row, or null if nothing was added.
     */
    function addPostSuggestionToBuilder(suggestion) {
        var type = suggestion.type;
        var title = stripEmoji(suggestion.title || '');

        if ('event' === type) {
            var $eventsSection = $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"]');
            var $eventsRows = $eventsSection.find('[data-rows-for="rows"]').first();
            if (!$eventsRows.length) {
                return null;
            }
            return addRow($eventsRows, {
                date: suggestion.date || '',
                title: title,
                desc: suggestion.detail || '',
                source_post: suggestion.source_post || 0
            });
        }

        if ('story' === type) {
            var $storiesSection = $('#ptk-nl-blocks > .ptk-nl-block[data-type="story_cards"]');
            var $storiesRows = $storiesSection.find('[data-rows-for="cards"]').first();
            if (!$storiesRows.length) {
                return null;
            }
            var $row = addRow($storiesRows, {
                eyebrow: '',
                heading: title,
                body: suggestion.body || '',
                image_id: suggestion.image_id || 0,
                link_url: suggestion.link_url || '',
                link_text: suggestion.link_text || 'Read more',
                link_style: 'button',
                source_post: suggestion.source_post || 0
            });
            if ($row) {
                var $imageGroup = $row.find('[data-image-group]').first();
                if ($imageGroup.length) {
                    refreshFocalPicker($imageGroup);
                }
            }
            return $row;
        }

        // 'quick_note'
        var $notesSection = $('#ptk-nl-blocks > .ptk-nl-block[data-type="quick_notes"]');
        var $notesRows = $notesSection.find('[data-rows-for="items"]').first();
        if (!$notesRows.length) {
            return null;
        }
        return addRow($notesRows, {
            heading: title,
            body: suggestion.body || '',
            link_url: suggestion.link_url || '',
            link_text: suggestion.link_text || 'Read more',
            source_post: suggestion.source_post || 0
        });
    }

    function bindPostImport() {
        $(document).on('click', '[data-post-import-toggle]', function (e) {
            e.preventDefault();
            var $wrap = $(this).closest('[data-post-import]');
            var context = $wrap.attr('data-post-import');
            var $panel = $wrap.find('[data-post-import-panel]');
            if ($panel.attr('hidden') !== undefined) {
                $panel.removeAttr('hidden');
                fetchImportablePosts(context, false);
            } else {
                $panel.attr('hidden', 'hidden');
                // Round 3.1: the "went to Coming up" notice (fix 1) and the
                // "Added N. Undo" banner (fix 2) only stay live while the
                // panel is open.
                if (postState[context]) {
                    postState[context].comingUpNotice = null;
                    postState[context].lastAdded = null;
                }
            }
        });

        $(document).on('click', '[data-post-range]', function (e) {
            e.preventDefault();
            var context = $(this).attr('data-post-context');
            postState[context].range = $(this).attr('data-post-range');
            fetchImportablePosts(context, false);
        });

        var searchTimer = null;
        $(document).on('input', '[data-post-search]', function () {
            var $field = $(this);
            var context = $field.attr('data-post-context');
            postState[context].search = $field.val();
            clearTimeout(searchTimer);
            searchTimer = setTimeout(function () {
                fetchImportablePosts(context, false);
            }, 400);
        });

        $(document).on('click', '[data-post-refresh]', function (e) {
            e.preventDefault();
            fetchImportablePosts($(this).attr('data-post-context'), true);
        });

        $(document).on('change', '[data-post-check]', function () {
            var $panel = $(this).closest('[data-post-import-panel]');
            // The Story/Event/Quick note choice only appears once a post is
            // ticked -- a list of every post with every choice open is a wall.
            $panel.find('[data-post-check]').each(function () {
                $(this).closest('.ptk-nl-post-row').toggleClass('is-checked', this.checked);
            });
            updatePostAddSelectedCount($panel.closest('[data-post-import]').attr('data-post-import'), $panel);
        });

        $(document).on('click', '[data-post-select-all]', function (e) {
            e.preventDefault();
            var context = $(this).attr('data-post-context');
            var $panel = $(this).closest('[data-post-import-panel]');
            $panel.find('[data-post-check]:not(:disabled)').prop('checked', true).first().trigger('change');
            updatePostAddSelectedCount(context, $panel);
        });

        $(document).on('click', '[data-post-clear]', function (e) {
            e.preventDefault();
            var context = $(this).attr('data-post-context');
            var $panel = $(this).closest('[data-post-import-panel]');
            $panel.find('[data-post-check]').prop('checked', false).first().trigger('change');
            updatePostAddSelectedCount(context, $panel);
        });

        $(document).on('click', '[data-post-add]', function (e) {
            e.preventDefault();
            var context = $(this).attr('data-post-context');
            var $panel = $(this).closest('[data-post-import-panel]');
            var $checked = $panel.find('[data-post-check]:checked');
            if (!$checked.length) {
                return;
            }

            var addedRows = [];
            var eventCount = 0;
            $checked.each(function () {
                var post;
                try {
                    post = JSON.parse($(this).val());
                } catch (err) {
                    return;
                }
                var $row = $(this).closest('.ptk-nl-post-row');
                var chosenType = $row.find('[data-post-type-choice]:checked').val() || post.type;
                var split = $row.find('[data-post-split]').is(':checked');

                var itemsToAdd;
                if (split && post.can_split && post.split_items && post.split_items.length) {
                    itemsToAdd = post.split_items;
                } else {
                    post.type = chosenType;
                    itemsToAdd = [post];
                }

                itemsToAdd.forEach(function (item) {
                    var $newRow = addPostSuggestionToBuilder(item);
                    if ($newRow) {
                        addedRows.push($newRow);
                        // Round 3.1 (fix 1): an Event still lands in Coming up
                        // (step 2), even though this panel is on step 3 --
                        // count those so the confirmation can say so.
                        if ('event' === item.type) {
                            eventCount++;
                        }
                    }
                });
            });

            sortEventRows(true);
            if (!addedRows.length) {
                return;
            }

            // Round 3.1 (fix 2): stay open with "Added N. Undo" (and, per
            // fix 1, a note about anything that went to Coming up) instead
            // of closing -- same pattern as the calendar panel.
            postState[context].lastAdded = { count: addedRows.length, rows: addedRows };
            if (eventCount > 0) {
                postState[context].comingUpNotice = { eventCount: eventCount };
            }
            serializeAndPreview();
            updateEventsActionState();
            updateStoriesActionState();
            renderPostImportPanel(context, $panel);
        });

        // Round 3.1 (fix 2): "Added N. Undo" -- removes exactly the rows that
        // add just created (tracked by DOM reference).
        $(document).on('click', '[data-post-undo-add]', function (e) {
            e.preventDefault();
            var context = $(this).attr('data-post-context');
            var state = postState[context];
            if (!state || !state.lastAdded) {
                return;
            }
            state.lastAdded.rows.forEach(function ($row) {
                $row.remove();
            });
            state.lastAdded = null;
            state.comingUpNotice = null;
            serializeAndPreview();
            updateEventsActionState();
            updateStoriesActionState();
            renderPostImportPanel(context, $(this).closest('[data-post-import-panel]'));
        });
    }

    /* --------------------------------------------------------------
     * Round 5 (live-testing fix): Coming up / Stories action bars --
     * "Add from your calendar" and "Bring in your recent posts" are the
     * PRIMARY (filled) buttons while their list is empty (they're the
     * fastest way to fill a mostly-empty section); once rows exist they
     * become equal-weight outline buttons alongside "+ Add event"/"+ Add
     * story", which never itself becomes primary.
     * ------------------------------------------------------------ */

    function updateEventsActionState() {
        var $section = $('#ptk-nl-blocks > .ptk-nl-block[data-type="events"]');
        if (!$section.length) {
            return;
        }
        var rowCount = $section.find('[data-rows-for="rows"] [data-row]').length;
        var hasRows = rowCount > 0;
        $section.find('[data-events-actions] [data-calendar-toggle]').toggleClass('button-primary', !hasRows);

        // Round 3.1 (fix 2): "Remove all dates" only makes sense once
        // there's a real list -- one row is just as fast to remove with its
        // own Remove button.
        $section.find('[data-remove-all-events]').attr('hidden', rowCount >= 2 ? null : 'hidden');
    }

    function updateStoriesActionState() {
        var $section = $('#ptk-nl-blocks > .ptk-nl-block[data-type="story_cards"]');
        if (!$section.length) {
            return;
        }
        var hasRows = $section.find('[data-rows-for="cards"] [data-row]').length > 0;
        $section.find('[data-stories-actions] [data-post-import-toggle]').toggleClass('button-primary', !hasRows);
    }

    /* --------------------------------------------------------------
     * Round 3.1 (fix 2): "Remove all dates" in Coming up -- an inline
     * confirm (never window.confirm()), then a "Removed N dates. Undo"
     * message. Rows are detach()ed rather than remove()d so Undo can put
     * the SAME elements (values, image pickers, everything) back exactly
     * where they were, in the same order -- re-adding via addRow() from
     * scratch would lose anything the row's own JS state carried.
     * ------------------------------------------------------------ */

    var eventsRemoveAllState = { removed: null };

    /**
     * Re-render the calendar panel if it's open, so "Already added" reflects
     * whatever just changed in Coming up (Remove all / its Undo). A no-op
     * when the panel is closed -- it recomputes "Already added" fresh from
     * the live rows the next time it opens anyway.
     */
    function refreshOpenCalendarPanel() {
        var $panel = $('[data-calendar-import] [data-calendar-panel]').first();
        if ($panel.length && $panel.attr('hidden') === undefined) {
            renderCalendarPanel($panel);
        }
    }

    function bindRemoveAllEvents() {
        $(document).on('click', '[data-remove-all-events]', function (e) {
            e.preventDefault();
            var $section = $(this).closest('.ptk-nl-block[data-type="events"]');
            var rowCount = $section.find('[data-rows-for="rows"] [data-row]').length;
            if (rowCount < 2) {
                return;
            }
            var word = 1 === rowCount ? 'date' : 'dates';
            var $confirm = $section.find('[data-remove-all-confirm]');
            $confirm.find('[data-remove-all-confirm-text]').text('Remove all ' + rowCount + ' ' + word + '?');
            $confirm.removeAttr('hidden');
        });

        $(document).on('click', '[data-remove-all-confirm-cancel]', function (e) {
            e.preventDefault();
            $(this).closest('[data-remove-all-confirm]').attr('hidden', 'hidden');
        });

        $(document).on('click', '[data-remove-all-confirm-yes]', function (e) {
            e.preventDefault();
            var $section = $(this).closest('.ptk-nl-block[data-type="events"]');
            var $rows = $section.find('[data-rows-for="rows"] [data-row]');
            var count = $rows.length;
            if (!count) {
                return;
            }

            var removedRows = [];
            $rows.each(function () {
                removedRows.push($(this).detach());
            });
            eventsRemoveAllState.removed = removedRows;
            // Any earlier "Added N. Undo" from the calendar panel now points
            // at rows this just removed -- drop it so a stale Undo can't
            // fight with this one.
            calState.lastAdded = null;

            $section.find('[data-remove-all-confirm]').attr('hidden', 'hidden');
            var word = 1 === count ? 'date' : 'dates';
            $section.find('[data-events-removed-msg]')
                .html('Removed ' + count + ' ' + word + '. <a href="#" data-events-undo-remove-all>Undo</a>')
                .removeAttr('hidden');

            serializeAndPreview();
            updateEventsActionState();
            refreshOpenCalendarPanel();
        });

        $(document).on('click', '[data-events-undo-remove-all]', function (e) {
            e.preventDefault();
            if (!eventsRemoveAllState.removed) {
                return;
            }
            var $section = $(this).closest('.ptk-nl-block[data-type="events"]');
            var $rowsContainer = $section.find('[data-rows-for="rows"]').first();
            eventsRemoveAllState.removed.forEach(function ($row) {
                $rowsContainer.append($row);
            });
            eventsRemoveAllState.removed = null;

            $section.find('[data-events-removed-msg]').attr('hidden', 'hidden').empty();
            serializeAndPreview();
            updateEventsActionState();
            refreshOpenCalendarPanel();
        });
    }

    /* --------------------------------------------------------------
     * Round 5 (live-testing fix): step 2's "Add dates from your calendar /
     * Bring in recent posts" jump line. Scrolls to Coming up, opens the
     * matching panel if it's closed, and focuses its first control.
     * ------------------------------------------------------------ */

    function bindJumpHints() {
        $(document).on('click', '[data-jump-hint]', function (e) {
            e.preventDefault();
            var target = $(this).attr('data-jump-target');
            var $toggle, $panel;

            if ('calendar-events' === target) {
                $toggle = $('[data-calendar-import] [data-calendar-toggle]').first();
                $panel = $('[data-calendar-import] [data-calendar-panel]').first();
            } else if ('posts-stories' === target) {
                $toggle = $('[data-post-import="stories"] [data-post-import-toggle]').first();
                $panel = $('[data-post-import="stories"] [data-post-import-panel]').first();
            } else {
                return;
            }
            if (!$toggle.length) {
                return;
            }

            var $target = $toggle.closest('[data-calendar-import], [data-post-import]');
            if ($target.length && $target[0].scrollIntoView) {
                $target[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
            }

            if ($panel.attr('hidden') !== undefined) {
                $toggle.trigger('click');
            }
            setTimeout(function () {
                var $focusable = $panel.find('input, button, [tabindex]').first();
                if ($focusable.length) {
                    $focusable.trigger('focus');
                } else {
                    $toggle.trigger('focus');
                }
            }, 150);
        });
    }

    /* --------------------------------------------------------------
     * Round 5 (live-testing fix): textareas grow to fit their content
     * instead of clipping text behind a scrollbar (e.g. step 5's sign-off
     * showing only its first line). Runs on load, after prefill/import,
     * on input, and whenever a hidden step becomes visible (a
     * display:none textarea measures scrollHeight 0, so re-measuring only
     * on load/input would leave a step that starts hidden looking wrong
     * the first time you open it).
     * ------------------------------------------------------------ */

    var TEXTAREA_MIN_HEIGHT = 60;  // ~3 rows
    var TEXTAREA_MAX_HEIGHT = 320; // ~12 rows, matches the CSS cap

    function autoGrowTextarea(el) {
        if (!el || !el.style) {
            return;
        }
        el.style.height = 'auto';
        var next = Math.max(TEXTAREA_MIN_HEIGHT, Math.min(el.scrollHeight, TEXTAREA_MAX_HEIGHT));
        el.style.height = next + 'px';
        el.style.overflowY = (el.scrollHeight > TEXTAREA_MAX_HEIGHT) ? 'auto' : 'hidden';
    }

    function autoGrowTextareasIn($scope) {
        ($scope && $scope.length ? $scope : $(document)).find('textarea').each(function () {
            autoGrowTextarea(this);
        });
    }

    function bindTextareaAutoGrow() {
        $(document).on('input', '#ptk-nl-form textarea', function () {
            autoGrowTextarea(this);
        });
    }

})(jQuery);

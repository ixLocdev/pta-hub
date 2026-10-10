# Newsletter themes: Editorial and Hand-made

**Date:** 2026-10-06. **Status:** design approved section by section with Lucas in a
visual brainstorm. Milestone A from the Newsletter Builder handoff.

Mockups (brainstorm fragments; they were shown inside the brainstorm frame, so
they look rougher when opened on their own):
`specs/mockups/2026-10-06-themes-1-fun-direction.html` (the four directions),
`-2-colors.html`, `-3-full-issue.html`, `-4-email-share.html`.

---

## 1. What this is

A school picks how its newsletter looks. There are two looks:

- **Editorial**, today's look and the default for every school: Libre
  Franklin + Newsreader, lots of white, and today's navy, which becomes the
  **school's own color** (navy remains the default). Theme key `harbor-navy`
  (the key every issue already carries).
- **Hand-made**, new, theme key `hand-made`. It looks like a note sent home in a
  backpack: handwritten headings (Caveat), notes taped to cream paper, circled
  dates, Polaroid photos. Reading text stays in a plain sans (Nunito).

Lucas chose Hand-made from four directions (Editorial, Playful & round, Bright &
bold, Hand-made).

The Builder's questions and fields do not change. A theme changes only how an
issue is drawn.

## 2. Decisions

| Question | Decision |
|---|---|
| Which "fun"? | Hand-made (C). |
| What does a theme change? | The newsletter page and the share picture fully. The email stays a plain, sturdy email that borrows as much of the look as email programs can handle (B, plus). |
| Where do Hand-made's colors come from? | The **school's own color** is the ink (B), and schools can change it. Paper, note, tape and text colors are fixed. |
| Does Editorial take the school's color too? | **Yes** (Lucas, after reading the first draft). Everywhere Editorial uses navy today it uses the school's color instead, contrast-guarded. Navy stays the default, so a school that never changed its color sees no difference. |
| Where does the school color live? | Its own setting, `ptk_school_color` (2026-10-10). The share background was tried first, but schools may invert their square (Northeast: white with navy text), which would have turned Northeast's newsletter grey. |
| Does an old issue keep its color as well as its look? | Yes. Each issue remembers the color it went out in, like its theme. |
| What happens to issues already sent? | **They keep their look** (B). The school's choice applies to new issues only. |
| How is it built? | One drawing engine, with each theme described as data plus a few named touches (approach 1). Rejected: a second copy of the renderer (it drifts), and stylesheet theming (email drops stylesheets, school themes interfere). |

## 3. What a school sees

**Newsletter settings** gets a new card at the top: **"How should your newsletter
look?"** Two picture choices side by side, *Editorial* and *Hand-made*, each a
small preview of the example newsletter drawn in that look with this school's
color. One is chosen; saving keeps it. Under the choices:
"New issues use this look. Issues already sent keep theirs."

**The school's color.** A new field, **"Your school's color"**, sits directly
under the look choices. It is its own setting (`ptk_school_color`, navy by
default), separate from the share picture. The share picture's two colors
(background and text, card "Colors on the Instagram square") are left exactly
as they were. A line under the field says what it colors: Editorial's headline
band, dates and buttons, or Hand-made's handwriting and circled dates, and, if
the color has to be darkened to be read, what it becomes.

**Newsletter Builder.** Nothing new to answer. The live preview draws the issue
in its look. The last step (Publish & share) shows one quiet line,
"This issue will look Hand-made." (or Editorial), linking to Newsletter
settings.

**Reopening an old issue** in the Builder draws it in the look it went out in,
even after the school has switched.

**Nothing changes for any school** until it picks Hand-made or sets a school
color: the color starts as navy everywhere, whatever its share picture colors
are.

## 4a. Editorial in the school's color

Editorial keeps every layout, font and size it has today. Only the navy-family
colors become derived from the school's color (`ptk_school_color`, default
`#1a2f5c`). From today's `PALETTE`:

| Today | Becomes |
|---|---|
| `primary` `#1a2f5c` (announcement band, masthead school name, Join link, event numerals, § marks, buttons, links, event pills on `chip`) | **band** = `readable_pair( school, '#f0eee7' )`: the school color, darkened only if it does not reach 4.5:1 against `chip`, the darkest light background `primary` sits on. Anything readable on `chip` is also readable on white, and white text on it reads too (contrast is symmetric). Navy passes unchanged. Output normalized to lowercase `#rrggbb`. |
| `on_navy` `#cfd8e3` (the band's softer body text) | If band is exactly `#1a2f5c`: the literal `#cfd8e3` (today's value; it is not an exact tint of navy, so no formula reproduces it). Otherwise: start at the band mixed 75% toward white (each channel `c + 0.75 × (255 − c)`, rounded), and while its contrast against the band is under 4.5:1, move a further 5% toward white; white is the limit. |
| `accent` `#ffd166` (the band's yellow date) | kept, if it reads at 4.5:1 against the band; otherwise white. |
| `emphasis`, `bg`, `surface`, `text`, `muted`, `hairline`, `small`, `chip` | unchanged. |

The email's `COLOR_NAVY` / `COLOR_ON_NAVY` / `COLOR_YELLOW` follow the same rules.
With the default navy every derived value equals today's, so the byte-identical
check (section 8) still applies to Editorial with navy.

## 4. Hand-made, block by block (the newsletter page)

The ink is the school's color made readable against the paper (section 6).
Everything else is fixed:

| Token | Value |
|---|---|
| paper (page background) | `#f4f1ea` |
| note (taped cards) | `#ffffff`, soft shadow |
| text | `#2a2a2a` |
| muted text | `#5f5f5f` |
| hand-label grey | `#8a7f6a` |
| hairline | `#e4ded2` |
| tape | `#ffd23f` at about 80% |
| hand font | Caveat 700 |
| reading font | Nunito 500/700/800 |

| Block | Hand-made treatment |
|---|---|
| Masthead | School name handwritten in ink; Join link in ink; "Newsletter No. 041 · 2026–2027" handwritten in hand-label grey; the week as a big handwritten headline; date + summary in Nunito; a slightly tilted hand-drawn rule (full width, never a side bar). |
| Announcement (Editorial's navy band) | A white note, tilted about −1°, with a strip of tape on top. Handwritten date in ink, headline in Nunito 800, body in Nunito. A timeline's dates are handwritten in ink. The button is a round ink pill. |
| What's coming up | Handwritten heading. Each date circled in ink (month small, day large), each circle tilted a little differently. "This week" / "Next week" labels become a yellow tape chip with handwriting. |
| Top story | The photo as a taped Polaroid (white frame on all four sides, tilted about 1.5°). The story's existing small label (`eyebrow`, e.g. "Top story") is handwritten on the Polaroid's bottom margin; with no label the margin stays blank. The photo's alt text is never shown as a caption. Headline Nunito 800, body Nunito, link in ink. With no photo, the label is a handwritten line above the headline. |
| More stories | Small taped notes, alternating tilt. Two side by side on wide screens, stacked on phones. |
| Quick notes | Handwritten heading; a handwritten ink check mark beside each note. |
| "Got news?" | A dashed ink box on all four sides (a cut-out coupon), handwritten heading, round ink button. |
| Footer | Hand-drawn rule, handwritten sign-off "See you around {short school name}!", then the existing contact lines in Nunito. |

The § section marks in Editorial have no Hand-made equivalent; Hand-made uses
handwritten headings instead. The "Inside this issue" anchors and recorded
sections (`last_sections()`) must stay identical between themes, because the
email links to them.

Tilts and shadows are decoration. If a block renders where transforms are
unsupported, it is still a white note on cream paper, which is fine.

## 5. Hand-made email and share picture

**Email** (`PTK_Newsletter_Email`). Same teaser shape as today: masthead, greeting,
the announcement as the one callout, "Inside this issue" rows, one button, no
images. Hand-made changes only what email programs tolerate:

- Body and outer background cream paper; the callout a white note with a
  centered yellow tape bar above its text (a filled cell, not a border).
- Headings (issue number, the week, the callout's date, "Inside this issue") use
  `Caveat, Georgia, 'Times New Roman', serif` with italic as the fallback style.
  Today the email head's Google Fonts `<link>` (`doc_open()`) requests only
  Libre Franklin and Newsreader; for Hand-made it must request Caveat and Nunito
  instead (Editorial's link stays byte-identical). Apple Mail and iPhone then
  load Caveat; Gmail and Outlook fall back to Georgia italic. Both must look
  intentional.
- Ink color for the issue number, dates, row titles and the button. The button
  is rounded (Outlook squares it, which is acceptable).
- "Inside this issue" rows keep their full-width hairline separators.

**Share picture** (`PTK_Share_Image`, GD). Both variants:

- **No photo:** cream paper fill; a tilted strip of tape across the top edge;
  "Newsletter" handwritten in ink; the issue number very large, handwritten in
  ink; "Week of October 12" in Nunito 800; the school name handwritten at the
  foot.
- **With a photo:** cream paper; the photo as a taped Polaroid (white frame,
  slight tilt) with "No. 041 · Week of Oct 12" handwritten under the photo;
  the school name handwritten at the foot, clear of the Polaroid.

GD needs TTF files: `Caveat-Bold.ttf` and `Nunito-ExtraBold.ttf`, bundled in
`assets/fonts/` with their OFL licence files, like the existing four.
If FreeType cannot draw text on a host, the existing capability fallback
applies unchanged.

## 6. How it is built

**`PTK_Newsletter_Theme`** (new, pure, no WordPress): the registry of themes.

- `get( $key, $ink = null )` returns a theme array: the color tokens, the font
  stacks, the Google Fonts families to load, and `key`. An unknown or empty key
  returns Editorial. A blank or invalid `$ink` means the default navy.
- Editorial's fixed values are exactly today's `PTK_Newsletter_Renderer::PALETTE`,
  `FONT_SANS`, `FONT_SERIF` and the email's color constants; its navy-family
  values are derived from `$ink` as in section 4a. They move here; the old
  constants stay as aliases so nothing outside breaks.
- Hand-made's ink is `$ink` passed through the existing contrast maths
  (`PTK_Share_Color::readable_pair( $ink, paper )`), falling back to navy.
- `keys()` and `label( $key )` ("Editorial", "Hand-made") for the settings card.

**Renderer** (`PTK_Newsletter_Renderer::render()`): `$opts['theme']` (a key)
selects the theme; default `harbor-navy`. Each block method reads colors and
fonts from the theme instead of the constants. Hand-made's touches are small
private helpers chosen by theme key: `note_open()/note_close()` (tape),
`date_mark()` (circled date vs serif numeral), `photo_frame()` (Polaroid vs
plain), `rule()` (wobbly vs straight), `heading()` (handwritten vs sans 800).
With Editorial each helper returns exactly today's markup.

**Fonts on the page.** `PTK_Newsletter_Post_Type` enqueues the Google Fonts URL
for the issue's own theme (the one stored on the post), so a Hand-made issue
loads Caveat + Nunito and an Editorial one loads only what it loads today.
The Builder preview loads both, added beside the Builder's existing
`wp_enqueue_style()` calls (about line 847 of `class-newsletter-builder.php`).

**Saving and remembering.**

- New blog option `ptk_nl_theme_default`, `harbor-navy` when absent, set by the
  settings card (validated against `PTK_Newsletter_Theme::keys()`).
- `persist_newsletter()`: a **new** issue gets `ptk_nl_theme` =
  the school's current default; an **existing** issue keeps its stored
  `ptk_nl_theme` (blank or unknown is read as `harbor-navy`). Today the meta is
  written unconditionally as `DEFAULT_THEME`; that line changes.
- The color is remembered the same way, in new post meta `ptk_nl_ink`: a new
  issue stores the school's current color; an existing issue keeps its stored
  value; an issue with no `ptk_nl_ink` (everything sent before this change) is
  read as the default navy, which is what it was sent in. A blank or malformed
  `ptk_nl_ink` resolves the same way. Every newsletter-page render and email
  for an issue passes that issue's own ink, never the school's current color
  (the email's internal `last_sections()` render passes the same theme and ink).
  The example newsletter writes `ptk_nl_ink` from the school's current color,
  beside its `ptk_nl_theme` line.
- **The share square's colors are untouched:** Editorial's square keeps using
  the share picture's own background and text colors, as now, and an uploaded
  custom square is untouched. The theme comes from the issue. Hand-made's
  square draws in the issue's stored ink (`ptk_nl_ink`), falling back to the
  square's background only if no ink is passed.
- Every render call site passes the issue's theme:
  `class-newsletter-builder.php` (preview, about line 428, and save via
  `render_opts()`, which today hard-codes the theme), `class-newsletter-email.php`
  (about line 81), `class-newsletter-linked-post.php` (about line 199) and
  `class-example-newsletter.php` (about line 226). The example newsletter takes
  the school's default, and the line that writes its `ptk_nl_theme` from
  `DEFAULT_THEME` (about line 253) writes the school's default instead, so the
  settings previews and the example show the chosen look.
- Published issues already store their rendered HTML in `post_content`, so a
  sent issue's page never changes when the school switches.

**Email.** `PTK_Newsletter_Email::generate( $blocks, $opts )` takes
`$opts['theme']` and reads its colors and fonts from the theme, with the
Hand-made treatments in section 5. `doc_open()` builds its Google Fonts link
from the theme's font families. The email's own internal
`PTK_Newsletter_Renderer::render()` call (made only to collect
`last_sections()`) passes the same theme, so the two can never disagree.

**Share picture.** `PTK_Share_Image::render_png()` takes `theme` in `$args`;
`font_files()` gains the two new TTFs. Hand-made draws its own layouts (section
5) through new private helpers; Editorial's code path is untouched. Its caller
`ensure_square( $post_id, $args )` reads the issue's theme from the post's
`ptk_nl_theme` and passes it on. The square is cached by an inputs hash
(`PTK_Share_Data::square_inputs_hash()` plus the photo pair). The hash already
includes the background color. The theme key and the issue's ink are appended at the
`ensure_square()` call site, the same way the photo pair is (the unit-tested
`square_inputs_hash()` signature does not change), and only when the theme is
not `harbor-navy`. So a Hand-made issue never reuses an Editorial square, and
existing Editorial hashes do not change, so no existing square is regenerated.

## 7. Error handling

- Unknown, blank or tampered theme keys (option, post meta, request) resolve to
  Editorial. Never an error on screen.
- A school color that cannot be read on cream paper is darkened by the existing
  contrast guard. The "Your school's color" field already says what it changed ("In your newsletter it is darkened to ...").
- A font that fails to load leaves the fallback stack, which must look deliberate
  (Georgia italic for handwriting, system sans for Nunito).
- A missing TTF on the server falls back to Editorial's square for that render,
  and leaves a debug log line.

## 8. Testing

1. **Editorial with the default navy must not change by a single byte.** Before any refactor, record
   SHA-256 fingerprints of: the renderer's output for a set of fixture issues
   (every block type, with and without photos, events in every date bucket),
   all with the default navy;
   the email for the same fixtures; and the share PNGs (flat and photo) drawn
   with the Mac's own PHP + GD. They are recorded **before** the refactor and
   committed as a test fixture under `tests/` with a script that re-checks them.
   After each stage, Editorial output must match. Normalize nothing that could
   hide a real difference. After stage 2b, record a second set for one non-navy
   color (red `#b3262e`) and one pale color (`#f2d64b`) to freeze the derived
   colors from then on.
2. **Unit tests** (plain PHP, `tests/`): theme registry (unknown key gives
   Editorial; Hand-made ink is contrast-guarded; Editorial with navy equals the
   old constants exactly; Editorial with a pale school color gives a band that
   reads under white, a softer line and date that read on the band); new vs
   existing issue keeps its theme *and* its ink; new vs existing issue theme selection; `last_sections()` anchors
   are identical between themes for the same blocks.
3. **Clicking through Playground like a person:** set a red school color and
   build an Editorial issue (band, dates, buttons red; email red); set a pale
   yellow and check the band darkens and stays readable; choose Hand-made in Newsletter
   settings and see both previews; build an issue and watch the live preview;
   publish; copy the email and open it in a browser; confirm an older Editorial
   issue still looks Editorial, including after reopening and re-saving it in
   the Builder; switch back to Editorial and confirm the Hand-made issue keeps
   its look.
4. **Share pictures** rendered with the Mac's own PHP (Playground cannot draw
   text) and looked at, both variants, with a long school name and a pale school
   color.
5. No one-sided borders anywhere (grep the new markup and CSS).

## 9. Build order

Each stage is committed on its own, with the Editorial fingerprint check passing:

1. Fingerprints of today's output (before touching anything).
2. `PTK_Newsletter_Theme` + tests; renderer and email read Editorial from it
   (no visible change with navy).
2b. Editorial in the school's color: `ptk_nl_ink`, issue ink passed to every
   render/email/square call, section 4a's derived colors.
3. Hand-made on the newsletter page.
4. Hand-made email.
5. Hand-made share picture (+ bundled fonts).
6. Settings card, saving the default, per-issue theme on save, Builder line,
   page font loading.

## 10. Out of scope

- More themes (the registry makes a third mostly data, but none is planned).
- Choosing a theme per issue.
- Changing the Builder's questions, or the Hub's own admin look.
- Converting old issues to a new look.

# Newsletter Themes (Editorial in the school's color + Hand-made) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each school draw its newsletter in Editorial (today's look, now in the school's own color) or the new Hand-made look, with every issue keeping the look and color it went out in.

**Architecture:** One new pure class, `PTK_Newsletter_Theme`, describes each look as data (colors, fonts, font URLs) and derives Editorial's navy-family colors from the school's color. The renderer, the email and the share square read colors and fonts from it instead of constants; Hand-made's markup lives in its own pure class, `PTK_Newsletter_Handmade`, called by the renderer after the existing data parsing. A thin WordPress class, `PTK_Newsletter_Look`, decides which theme and ink an issue uses (stored per issue in post meta). Editorial with the default navy must stay byte-identical, proved by fingerprints recorded before any change.

**Tech Stack:** WordPress plugin, PHP 7.4+, plain-PHP tests (`tests/bootstrap.php`, `ptk_test_ok()`), jQuery builder JS, GD + FreeType for the share square, WordPress Playground for click-through checks.

**Spec:** `docs/superpowers/specs/2026-10-06-newsletter-themes-design.md` (read it first).

---

## Ground rules for every task

- Plugin root: `/Users/lucas/apps/PTA/PTA HUB/pta-knowledge-hub`. Repo root: `/Users/lucas/apps/PTA/PTA HUB`. Paths contain spaces: always quote.
- Work on `main` (Lucas's working branch; nothing is uploaded until he says).
- **Lucas has uncommitted edits you must never commit, stash or revert:** `AGENTS.md`, five plan docs under `docs/superpowers/plans/2026-07-*`, `docs/superpowers/plans/2026-07-16-newsletter-wizard-live-preview.md`, `pta-knowledge-hub.zip`, and a one-line comment change in `pta-knowledge-hub/assets/js/newsletter-relabel.js` (line 22, a path inside a comment). `git add` only your own paths. Task 5 edits `newsletter-relabel.js`; see that task for how to commit without his line.
- Run the whole suite, silently, before every commit:
  ```bash
  cd "/Users/lucas/apps/PTA/PTA HUB/pta-knowledge-hub" && for f in tests/test-*.php; do php "$f" >/dev/null || echo FAIL $f; done && for f in tests/*.mjs; do node "$f" >/dev/null || echo FAIL $f; done; echo done
  ```
  Expected: only `done`.
- **No one-sided borders** (`border-left`/`border-right` accent bars) anywhere. Full four-sided borders and full-width horizontal hairlines are fine.
- Plain English, US spelling, no `__()` wrappers on new strings, no WordPress jargon on screen.
- Never add a `require_once` for a file a later task creates.
- Commit messages end with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## File structure

| File | Status | Responsibility |
|---|---|---|
| `includes/class-newsletter-theme.php` | create | Pure. Theme registry; Editorial fixed values; derived band/soft/accent from the school ink; Hand-made tokens; font stacks and Google Fonts URLs. |
| `includes/class-newsletter-handmade.php` | create | Pure. Hand-made markup for each block, given already-parsed data and the theme array. |
| `includes/class-newsletter-look.php` | create | WordPress-coupled. The school's default theme option, the school ink, an issue's stored theme + ink, and the pure `resolve()` rule. |
| `includes/class-newsletter-renderer.php` | modify | Read colors/fonts from the theme (`self::$t`); hand off to `PTK_Newsletter_Handmade` for Hand-made; emit relabel color data attributes when not default. |
| `includes/class-newsletter-email.php` | modify | Read colors/fonts from the theme; Hand-made treatments; font link from the theme. |
| `includes/class-share-image.php` | modify | Hand-made square (flat + Polaroid); new fonts. |
| `includes/class-newsletter-builder.php` | modify | Issue look on save/preview; preview gets the edit id; "This issue will look …" line. |
| `includes/class-share-panel.php` | modify | Pass the issue's theme + ink to the email and theme to the square; hash suffix. |
| `includes/class-share-settings.php` | modify | "How should your newsletter look?" card; rename the background color to "Your school's color". |
| `includes/class-newsletter-post-type.php`, `class-share-page.php`, `class-newsletter-linked-post.php`, `class-example-newsletter.php` | modify | Pass the issue's look; load the theme's fonts. |
| `assets/js/newsletter-relabel.js` | modify | Read the numeral/tag colors from the newsletter wrapper's data attributes, falling back to today's navy values. |
| `assets/js/newsletter-builder.js` | modify | Send `edit_id` with the preview; load Hand-made fonts in the preview iframe. |
| `assets/fonts/Caveat-Bold.ttf`, `Nunito-ExtraBold.ttf`, `OFL-Caveat.txt`, `OFL-Nunito.txt` | add | Fonts for the share square. |
| `pta-knowledge-hub.php` | modify | `require_once` the three new classes (in the task that creates each); version bump in the last task. |
| `tests/test-newsletter-fingerprints.php`, `tests/fixtures/newsletter-all-blocks.json`, `tests/fixtures/editorial-fingerprints.json` | create | The byte-identical proof. |
| `tests/test-newsletter-theme.php`, `tests/test-newsletter-look.php`, `tests/test-newsletter-handmade.php` | create | Unit tests. |

---

### Task 1: Record Editorial fingerprints before touching anything

**Files:**
- Create: `tests/fixtures/newsletter-all-blocks.json`
- Create: `tests/test-newsletter-fingerprints.php`
- Create (generated): `tests/fixtures/editorial-fingerprints.json`

- [ ] **Step 1: Write the all-blocks fixture**

Create `tests/fixtures/newsletter-all-blocks.json` with every block type and the tricky cases: announcement with timeline (one past row, one deadline) and a button; events in every bucket relative to `today` 2026-10-14 (2026-10-05 past, 2026-10-15 this week, 2026-10-20 next week, 2026-11-12 upcoming); featured with eyebrow, body containing a link and bold, an image (whole); story cards (labeled, unlabeled, unlabeled with a cropped zoomed image); quick notes with a link; footer with links.

```json
[
  {"type":"header","data":{"school_name":"Northeast Elementary PTA","headline":"","summary":"Spirit Week, the Book Fair, and a new crossing guard.","greeting":"Hi families"}},
  {"type":"announcement","data":{"when":"Monday, October 12","headline":"Spirit Week starts Monday","text":"Five days, five themes. <strong>Wear it</strong>, snap it, <a href=\"https://example.org/spirit\">send it</a>.","timeline":[{"date":"2026-10-12","time":"All day","what":"Pajama Day"},{"date":"2026-10-14","time":"","what":"Crazy Hair Day"},{"date":"2026-10-16","time":"8:00","what":"Blue & Gold Day"}],"button_text":"See all five days","button_url":"https://example.org/spirit"}},
  {"type":"events","data":{"rows":[{"date":"2026-10-05","title":"Picture Day","desc":"Gym"},{"date":"2026-10-15","title":"PTA General Meeting","desc":"Library · 7:00 pm"},{"date":"2026-10-20","title":"Fall Book Fair","desc":"Library · <a href=\"https://example.org/fair\">volunteer</a>"},{"date":"2026-11-12","title":"Fall Fest","desc":"Back field"}]}},
  {"type":"featured","data":{"eyebrow":"Top story","headline":"Meet our new crossing guard","body":"Mr. Ortiz joins us at <strong>Grove & Elm</strong>. <a href=\"https://example.org/ortiz\">Read more</a>.","image_id":101,"image_fit":"whole","link_url":"https://example.org/ortiz","link_text":"Read more →"}},
  {"type":"story_cards","data":{"cards":[{"eyebrow":"Fundraising","heading":"Box Tops are back","body":"Scan your receipts.","image_id":0,"link_url":"https://example.org/box","link_text":"How it works →"},{"eyebrow":"","heading":"Lost & found overflows","body":"Everything left goes to donation on Oct 30.","image_id":102,"image_fit":"crop","image_focal_x":30,"image_focal_y":40,"image_zoom":25,"link_url":"","link_text":""},{"eyebrow":"","heading":"Library hours","body":"Open until 4 on Thursdays.","image_id":0,"link_url":"","link_text":""}]}},
  {"type":"quick_notes","data":{"label":"","items":[{"heading":"Picture day retakes","body":"Thursday, Nov 5.","link_url":"https://example.org/retakes","link_text":"Order form"},{"heading":"Room parents wanted","body":"Two kindergarten classes still need one.","link_url":"","link_text":""}]}},
  {"type":"footer","data":{"signoff":"See you around <strong>Northeast</strong>!","links":[{"label":"Facebook group","url":"https://facebook.com/groups/nepta"},{"label":"Join the PTA","url":"https://example.org/join"}]}}
]
```

Before writing the harness, open `includes/class-newsletter-data.php` and confirm each key used above is a real field of its block (`sanitize_blocks()` keeps only known keys). If a key is named differently, use the real name; the point is to exercise every branch.

- [ ] **Step 2: Write the fingerprint harness**

Create `tests/test-newsletter-fingerprints.php`:

```php
<?php
/**
 * The byte-identical proof for Editorial.
 *
 *   php tests/test-newsletter-fingerprints.php           # check
 *   php tests/test-newsletter-fingerprints.php --record  # write the fixture
 *
 * Fingerprints are SHA-256 of: the page HTML and the email HTML for two
 * fixture issues, and the flat + photo share squares (only when this PHP can
 * draw type; the square fingerprints are recorded on Lucas's Mac and are
 * skipped, not failed, elsewhere). Record ONCE, before any theme work, and
 * never re-record to make a failure go away.
 */
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/../includes/class-focal-point.php';
require __DIR__ . '/../includes/class-share-color.php';
require __DIR__ . '/../includes/class-share-text.php';
require __DIR__ . '/../includes/class-share-data.php';
require __DIR__ . '/../includes/class-newsletter-data.php';
require __DIR__ . '/../includes/class-newsletter-renderer.php';
require __DIR__ . '/../includes/class-newsletter-email.php';
require __DIR__ . '/../includes/class-share-image.php';
// Later tasks add require lines here for the new classes, in the task that
// creates each file. Never add one for a file that does not exist yet.

// render_png() resolves a photo id through get_attached_file(); point it at
// a photo drawn here, deterministically, so the photo square is testable.
if ( ! function_exists( 'get_attached_file' ) ) {
    function get_attached_file( $id ) {
        $path = sys_get_temp_dir() . '/ptk-fp-photo.png';
        if ( ! file_exists( $path ) && function_exists( 'imagecreatetruecolor' ) ) {
            $im = imagecreatetruecolor( 1200, 800 );
            for ( $y = 0; $y < 800; $y++ ) {
                $c = imagecolorallocate( $im, 60 + (int) ( $y / 8 ), 120, 90 + (int) ( $y / 10 ) );
                imageline( $im, 0, $y, 1199, $y, $c );
            }
            imagepng( $im, $path );
        }
        return $path;
    }
}

$fixtures = array(
    '040'        => json_decode( file_get_contents( __DIR__ . '/fixtures/newsletter-040-blocks.json' ), true ),
    'all-blocks' => json_decode( file_get_contents( __DIR__ . '/fixtures/newsletter-all-blocks.json' ), true ),
);

$page_opts = array(
    'issue'         => 41,
    'date'          => '2026-10-09',
    'today'         => '2026-10-14',
    'theme'         => 'harbor-navy',
    'logo_url'      => 'https://example.org/logo.png',
    'school_name'   => 'Northeast Elementary PTA',
    'join_url'      => 'https://example.org/join',
    'calendar_url'  => 'https://example.org/calendar',
    'news_url'      => 'mailto:news@example.org',
    'contact_email' => 'NortheastPTA@northeastpta.org',
    'image_url_cb'  => function ( $id ) {
        return 'https://example.org/photo-' . (int) $id . '.jpg';
    },
);

$email_opts = array(
    'issue'         => 41,
    'date'          => '2026-10-09',
    'today'         => '2026-10-14',
    'school_name'   => 'Northeast Elementary PTA',
    'permalink'     => 'https://northeastpta.org/newsletter/041/',
    'site_url'      => 'https://northeastpta.org/',
    'news_url'      => 'mailto:news@example.org',
    'contact_email' => 'NortheastPTA@northeastpta.org',
);

/**
 * The extra opts a stage adds (theme + ink). Empty while recording, so the
 * recorded fingerprints are today's code with today's inputs. Tasks that add
 * theme support pass the default Editorial look here, which must reproduce
 * the same bytes.
 */
function ptk_fp_look() {
    return isset( $GLOBALS['ptk_fp_look'] ) ? $GLOBALS['ptk_fp_look'] : array();
}

$prints = array();
foreach ( $fixtures as $name => $blocks ) {
    $blocks = PTK_Newsletter_Data::sanitize_blocks( $blocks );
    $prints[ "page:$name" ]  = hash( 'sha256', PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, ptk_fp_look() ) ) );
    $prints[ "email:$name" ] = hash( 'sha256', PTK_Newsletter_Email::generate( $blocks, array_merge( $email_opts, ptk_fp_look() ) ) );
}

$caps = PTK_Share_Image::capabilities();
$can_draw = ! empty( $caps['gd'] ) && ! empty( $caps['freetype'] );
if ( $can_draw ) {
    $square = array(
        'issue'       => '041',
        'date'        => '2026-10-09',
        'school_name' => 'Northeast Elementary School PTA',
        'background'  => '#1a2f5c',
        'text'        => '#ffffff',
    );
    $prints['square:flat']  = hash( 'sha256', (string) PTK_Share_Image::render_png( array_merge( $square, ptk_fp_look() ) ) );
    $prints['square:photo'] = hash( 'sha256', (string) PTK_Share_Image::render_png( array_merge( $square, array( 'photo_id' => 7, 'photo_focal_x' => 40, 'photo_focal_y' => 45, 'photo_zoom' => 10 ), ptk_fp_look() ) ) );
}

$file = __DIR__ . '/fixtures/editorial-fingerprints.json';

if ( in_array( '--record', $argv, true ) ) {
    file_put_contents( $file, json_encode( $prints, JSON_PRETTY_PRINT ) . "\n" );
    echo "Recorded " . count( $prints ) . " fingerprints.\n";
    exit( 0 );
}

$want = json_decode( (string) @file_get_contents( $file ), true );
ptk_test_ok( is_array( $want ) && count( $want ) > 0, 'editorial-fingerprints.json exists' );
foreach ( (array) $want as $key => $hash ) {
    if ( 0 === strpos( $key, 'square:' ) && ! $can_draw ) {
        echo "  skip- $key (this PHP cannot draw type)\n";
        continue;
    }
    ptk_test_ok( isset( $prints[ $key ] ) && $prints[ $key ] === $hash, "Editorial unchanged: $key" );
}
ptk_test_done();
```

- [ ] **Step 3: Record, then confirm the check passes on unchanged code**

```bash
cd "/Users/lucas/apps/PTA/PTA HUB/pta-knowledge-hub"
php tests/test-newsletter-fingerprints.php --record
php tests/test-newsletter-fingerprints.php
```
Expected: `Recorded 6 fingerprints.` (4 page/email + 2 squares), then every line `ok` and `PASSED`. On this Mac `square:` lines must be `ok`, not `skip`; if they skip, stop and find out why (the memory notes say local PHP GD draws text).

- [ ] **Step 4: Prove it is sensitive**

Temporarily change `'#1a2f5c'` to `'#1a2f5d'` in `PALETTE['primary']` of `class-newsletter-renderer.php`, run the check, expect `FAIL- Editorial unchanged: page:…`, then undo the change with the Edit tool (not git checkout) and confirm `PASSED`.

- [ ] **Step 5: Commit**

```bash
cd "/Users/lucas/apps/PTA/PTA HUB"
git add pta-knowledge-hub/tests/test-newsletter-fingerprints.php pta-knowledge-hub/tests/fixtures/newsletter-all-blocks.json pta-knowledge-hub/tests/fixtures/editorial-fingerprints.json
git commit -m "Themes: record Editorial fingerprints before any change

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: `PTK_Newsletter_Theme`, the theme registry

**Files:**
- Create: `includes/class-newsletter-theme.php`
- Create: `tests/test-newsletter-theme.php`
- Modify: `pta-knowledge-hub.php` (require the new file next to the other newsletter classes)

- [ ] **Step 1: Write the failing test**

Create `tests/test-newsletter-theme.php`:

```php
<?php
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/../includes/class-share-color.php';
require __DIR__ . '/../includes/class-newsletter-theme.php';

$T = 'PTK_Newsletter_Theme';

// Registry.
ptk_test_ok( array( 'harbor-navy', 'hand-made' ) === $T::keys(), 'two themes, Editorial first' );
ptk_test_ok( 'Editorial' === $T::label( 'harbor-navy' ) && 'Hand-made' === $T::label( 'hand-made' ), 'labels' );
foreach ( array( '', 'nope', null, array(), 'HAND-MADE' ) as $bad ) {
    ptk_test_ok( 'harbor-navy' === $T::normalize_key( $bad ), 'unknown key is Editorial: ' . var_export( $bad, true ) );
}
foreach ( array( '', 'blue', null, '#12', array() ) as $bad ) {
    ptk_test_ok( '#1a2f5c' === $T::normalize_ink( $bad ), 'bad ink is navy: ' . var_export( $bad, true ) );
}
ptk_test_ok( '#b3262e' === $T::normalize_ink( 'B3262E' ), 'ink normalized to lowercase #rrggbb' );

// Editorial with navy is exactly today's constants.
$e = $T::get( 'harbor-navy' );
ptk_test_ok( 'harbor-navy' === $e['key'] && '#1a2f5c' === $e['ink'], 'default Editorial look' );
$today = array(
    'primary' => '#1a2f5c', 'accent' => '#ffd166', 'emphasis' => '#a51d23', 'bg' => '#efece6',
    'surface' => '#ffffff', 'text' => '#111111', 'muted' => '#4a4a4a', 'hairline' => '#e6e3dc',
    'on_navy' => '#cfd8e3', 'small' => '#6b6b6b', 'chip' => '#f0eee7',
);
ptk_test_ok( $today === $e['palette'], 'Editorial palette with navy equals the old PALETTE exactly' );
ptk_test_ok( "'Libre Franklin',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif" === $e['font_sans'], 'page sans unchanged' );
ptk_test_ok( 'Newsreader,Georgia,serif' === $e['font_serif'], 'page serif unchanged' );
ptk_test_ok( array(
    'navy' => '#1a2f5c', 'ink' => '#111111', 'body' => '#4a4a4a', 'muted' => '#6b6b6b',
    'hairline' => '#e6e3dc', 'yellow' => '#ffd166', 'on_navy' => '#cfd8e3',
) === $e['email'], 'Editorial email colors with navy equal the old constants' );
ptk_test_ok( "'Libre Franklin', Helvetica, Arial, sans-serif" === $e['email_sans'] && "Newsreader, Georgia, 'Times New Roman', serif" === $e['email_serif'], 'email fonts unchanged' );
ptk_test_ok( 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,500;1,6..72,500&display=swap' === $e['fonts_url_page'], 'page font url unchanged' );
ptk_test_ok( 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,500;1,6..72,500&display=swap' === $e['fonts_url_email'], 'email font url unchanged' );

// Editorial in a school color.
$red = $T::get( 'harbor-navy', '#b3262e' );
ptk_test_ok( '#b3262e' === $red['palette']['primary'], 'a dark enough red is used as is' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( '#ffffff', $red['palette']['primary'] ) >= 4.5, 'white reads on the red band' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( $red['palette']['on_navy'], $red['palette']['primary'] ) >= 4.5, 'the softer line reads on the red band' );
ptk_test_ok( '#cfd8e3' !== $red['palette']['on_navy'], 'the softer line is derived, not the navy literal' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( $red['palette']['accent'], $red['palette']['primary'] ) >= 4.5, 'the date reads on the red band' );
ptk_test_ok( $red['palette']['primary'] === $red['email']['navy'] && $red['palette']['on_navy'] === $red['email']['on_navy'] && $red['palette']['accent'] === $red['email']['yellow'], 'email follows the same three colors' );

$pale = $T::get( 'harbor-navy', '#f2d64b' );
ptk_test_ok( '#f2d64b' !== $pale['palette']['primary'], 'a pale yellow is darkened' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( $pale['palette']['primary'], '#f0eee7' ) >= 4.5, 'the darkened band reads on the event pill background' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( '#ffffff', $pale['palette']['primary'] ) >= 4.5, 'and white reads on it' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( $pale['palette']['on_navy'], $pale['palette']['primary'] ) >= 4.5, 'pale: softer line readable' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( $pale['palette']['accent'], $pale['palette']['primary'] ) >= 4.5, 'pale: date readable' );

// The softer line's rule: 75% toward white, then 5% steps.
ptk_test_ok( $T::soft_on( '#1a2f5c' ) === '#cfd8e3', 'navy keeps its literal softer line' );
ptk_test_ok( $T::soft_on( '#000000' ) === '#bfbfbf', 'black: 75% toward white is #bfbfbf and already reads' );

// Hand-made.
$h = $T::get( 'hand-made', '#1a2f5c' );
ptk_test_ok( 'hand-made' === $h['key'], 'Hand-made key' );
ptk_test_ok( '#f4f1ea' === $h['hand']['paper'] && '#ffffff' === $h['hand']['note'], 'paper and note' );
ptk_test_ok( '#1a2f5c' === $h['hand']['ink'], 'navy ink is readable on paper as is' );
$hp = $T::get( 'hand-made', '#f2d64b' );
ptk_test_ok( PTK_Share_Color::contrast_ratio( $hp['hand']['ink'], '#f4f1ea' ) >= 4.5, 'a pale school color is darkened to read on the paper' );
ptk_test_ok( false !== strpos( $h['font_hand'], 'Caveat' ) && false !== strpos( $h['font_sans'], 'Nunito' ), 'Hand-made fonts' );
ptk_test_ok( false !== strpos( $h['fonts_url_page'], 'Caveat' ) && false !== strpos( $h['fonts_url_page'], 'Nunito' ), 'Hand-made page font url' );
ptk_test_ok( false !== strpos( $h['email_hand'], 'Georgia' ), 'Hand-made email handwriting falls back to Georgia' );
ptk_test_ok( false !== strpos( $h['fonts_url_email'], 'Caveat' ), 'Hand-made email loads Caveat' );

ptk_test_done();
```

- [ ] **Step 2: Run it, expect failure**

Run: `php tests/test-newsletter-theme.php`
Expected: fatal "Failed opening required … class-newsletter-theme.php".

- [ ] **Step 3: Implement**

Create `includes/class-newsletter-theme.php`:

```php
<?php
/**
 * How a newsletter looks: the two themes, as data.
 *
 * Pure PHP (no WordPress), so plain-php tests call it directly. The only
 * dependency is PTK_Share_Color's contrast maths, which is pure too.
 *
 * Editorial (key "harbor-navy", the key every issue already carries) keeps
 * every value it had, except the navy family, which comes from the school's
 * own color. With the default navy every derived value equals the old
 * constant, so Editorial with navy draws byte for byte as before.
 *
 * Hand-made (key "hand-made") is handwritten headings on cream paper; its
 * ink is the school's color made readable on the paper.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Newsletter_Theme {

    const EDITORIAL = 'harbor-navy';
    const HANDMADE  = 'hand-made';
    const NAVY      = '#1a2f5c';

    /** The darkest light background Editorial's primary sits on: the event pill. */
    const CHIP = '#f0eee7';

    /** Today's Editorial palette, exactly. */
    const EDITORIAL_PALETTE = array(
        'primary'  => '#1a2f5c',
        'accent'   => '#ffd166',
        'emphasis' => '#a51d23',
        'bg'       => '#efece6',
        'surface'  => '#ffffff',
        'text'     => '#111111',
        'muted'    => '#4a4a4a',
        'hairline' => '#e6e3dc',
        'on_navy'  => '#cfd8e3',
        'small'    => '#6b6b6b',
        'chip'     => '#f0eee7',
    );

    const HAND = array(
        'paper'    => '#f4f1ea',
        'note'     => '#ffffff',
        'text'     => '#2a2a2a',
        'muted'    => '#5f5f5f',
        'label'    => '#8a7f6a',
        'hairline' => '#e4ded2',
        'tape'     => 'rgba(255,210,63,0.8)',
        'tape_hex' => '#ffd23f',
    );

    public static function keys() {
        return array( self::EDITORIAL, self::HANDMADE );
    }

    public static function label( $key ) {
        return self::HANDMADE === self::normalize_key( $key ) ? 'Hand-made' : 'Editorial';
    }

    /** Anything that is not exactly a known key is Editorial. */
    public static function normalize_key( $key ) {
        return ( is_string( $key ) && in_array( $key, self::keys(), true ) ) ? $key : self::EDITORIAL;
    }

    /** A valid hex color as lowercase #rrggbb; anything else is navy. */
    public static function normalize_ink( $ink ) {
        if ( ! is_string( $ink ) || ! PTK_Share_Color::is_hex( $ink ) ) {
            return self::NAVY;
        }
        return strtolower( PTK_Share_Color::normalize_hex( $ink ) );
    }

    /** Editorial's band: the school color, darkened only if it can't be read on the pill. */
    public static function band( $ink ) {
        $ink = self::normalize_ink( $ink );
        return self::NAVY === $ink ? self::NAVY : strtolower( PTK_Share_Color::readable_pair( $ink, self::CHIP ) );
    }

    /**
     * The band's softer body text. Navy keeps today's literal (it is not an
     * exact tint of navy). Otherwise: 75% toward white, then 5% more at a
     * time until it reads at 4.5:1 on the band; white is the limit.
     */
    public static function soft_on( $band ) {
        $band = self::normalize_ink( $band );
        if ( self::NAVY === $band ) {
            return self::EDITORIAL_PALETTE['on_navy'];
        }
        list( $r, $g, $b ) = PTK_Share_Color::to_rgb( $band );
        for ( $f = 0.75; $f < 1.0; $f += 0.05 ) {
            $c = strtolower( PTK_Share_Color::from_rgb(
                (int) round( $r + $f * ( 255 - $r ) ),
                (int) round( $g + $f * ( 255 - $g ) ),
                (int) round( $b + $f * ( 255 - $b ) )
            ) );
            if ( PTK_Share_Color::contrast_ratio( $c, $band ) >= PTK_Share_Color::MIN_CONTRAST ) {
                return $c;
            }
        }
        return '#ffffff';
    }

    /** The band's yellow date, or white where yellow can't be read. */
    public static function accent_on( $band ) {
        $yellow = self::EDITORIAL_PALETTE['accent'];
        return PTK_Share_Color::contrast_ratio( $yellow, $band ) >= PTK_Share_Color::MIN_CONTRAST ? $yellow : '#ffffff';
    }

    /**
     * Everything a renderer needs for one look.
     *
     * @param mixed $key Theme key; unknown means Editorial.
     * @param mixed $ink The school color; invalid means navy.
     * @return array
     */
    public static function get( $key, $ink = null ) {
        $key = self::normalize_key( $key );
        $ink = self::normalize_ink( $ink );

        if ( self::HANDMADE === $key ) {
            return self::handmade( $ink );
        }

        $band   = self::band( $ink );
        $soft   = self::soft_on( $band );
        $accent = self::accent_on( $band );

        $palette            = self::EDITORIAL_PALETTE;
        $palette['primary'] = $band;
        $palette['on_navy'] = $soft;
        $palette['accent']  = $accent;

        return array(
            'key'             => $key,
            'ink'             => $ink,
            'palette'         => $palette,
            'email'           => array(
                'navy'     => $band,
                'ink'      => '#111111',
                'body'     => '#4a4a4a',
                'muted'    => '#6b6b6b',
                'hairline' => '#e6e3dc',
                'yellow'   => $accent,
                'on_navy'  => $soft,
            ),
            'font_sans'       => "'Libre Franklin',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif",
            'font_serif'      => 'Newsreader,Georgia,serif',
            'font_hand'       => '',
            'email_sans'      => "'Libre Franklin', Helvetica, Arial, sans-serif",
            'email_serif'     => "Newsreader, Georgia, 'Times New Roman', serif",
            'email_hand'      => '',
            'fonts_url_page'  => 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,500;1,6..72,500&display=swap',
            'fonts_url_email' => 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,500;1,6..72,500&display=swap',
            'hand'            => array(),
        );
    }

    private static function handmade( $ink ) {
        $hand        = self::HAND;
        $hand['ink'] = strtolower( PTK_Share_Color::readable_pair( $ink, $hand['paper'] ) );

        // The renderer's shared palette keys still exist for any code that is
        // not theme-aware, mapped to the nearest Hand-made value.
        $palette = array(
            'primary'  => $hand['ink'],
            'accent'   => $hand['ink'],
            'emphasis' => self::EDITORIAL_PALETTE['emphasis'],
            'bg'       => $hand['paper'],
            'surface'  => $hand['paper'],
            'text'     => $hand['text'],
            'muted'    => $hand['muted'],
            'hairline' => $hand['hairline'],
            'on_navy'  => $hand['muted'],
            'small'    => $hand['label'],
            'chip'     => $hand['tape_hex'],
        );

        return array(
            'key'             => self::HANDMADE,
            'ink'             => $ink,
            'palette'         => $palette,
            'email'           => array(
                'navy'     => $hand['ink'],
                'ink'      => $hand['text'],
                'body'     => '#444444',
                'muted'    => $hand['muted'],
                'hairline' => $hand['hairline'],
                'yellow'   => $hand['tape_hex'],
                'on_navy'  => '#444444',
            ),
            'font_sans'       => "Nunito,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif",
            'font_serif'      => "Caveat,'Bradley Hand','Segoe Print',cursive",
            'font_hand'       => "Caveat,'Bradley Hand','Segoe Print',cursive",
            'email_sans'      => 'Nunito, Helvetica, Arial, sans-serif',
            'email_serif'     => "Caveat, Georgia, 'Times New Roman', serif",
            'email_hand'      => "Caveat, Georgia, 'Times New Roman', serif",
            'fonts_url_page'  => 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Nunito:wght@400;500;700;800&display=swap',
            'fonts_url_email' => 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Nunito:wght@400;700;800&display=swap',
            'hand'            => $hand,
        );
    }
}
```

Check before running: `PTK_Share_Color::to_rgb()`, `from_rgb()` and `MIN_CONTRAST` must be public. If `from_rgb()` returns uppercase or `MIN_CONTRAST` is private, keep the `strtolower()` calls and, for a private constant, use the literal `4.5` with a comment. The test asserts `soft_on('#000000') === '#bfbfbf'`; 0 + 0.75 × 255 = 191.25, rounded to 191 = `bf`. If `to_rgb()` returns floats, the `(int) round()` already handles it.

Add to `pta-knowledge-hub.php`, directly above the line that requires `class-newsletter-renderer.php`:

```php
require_once PTK_PLUGIN_DIR . 'includes/class-newsletter-theme.php';
```

- [ ] **Step 4: Run the test, expect PASS; run the suite**

Run: `php tests/test-newsletter-theme.php` → `PASSED`; then the full suite → `done` only.

- [ ] **Step 5: Commit**

```bash
cd "/Users/lucas/apps/PTA/PTA HUB"
git add pta-knowledge-hub/includes/class-newsletter-theme.php pta-knowledge-hub/tests/test-newsletter-theme.php pta-knowledge-hub/pta-knowledge-hub.php
git commit -m "Themes: PTK_Newsletter_Theme registry (Editorial from the school color, Hand-made)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Renderer and email read Editorial from the theme (no visible change)

**Files:**
- Modify: `includes/class-newsletter-renderer.php`
- Modify: `includes/class-newsletter-email.php`
- Modify: `tests/test-newsletter-fingerprints.php` (add the theme require + a look pass)
- Modify: `tests/test-newsletter-renderer.php`, `tests/test-newsletter-email.php` (add the theme require at the top, since the classes now need it)

- [ ] **Step 1: Make the fingerprint test also run with an explicit default look**

In `tests/test-newsletter-fingerprints.php`, add under the other requires:

```php
require __DIR__ . '/../includes/class-newsletter-theme.php';
```

and, just before `$file = …`, a second pass that must produce the same hashes:

```php
// Passing the default look explicitly must change nothing.
$GLOBALS['ptk_fp_look'] = array( 'theme' => 'harbor-navy', 'ink' => '#1a2f5c' );
foreach ( $fixtures as $name => $blocks ) {
    $blocks = PTK_Newsletter_Data::sanitize_blocks( $blocks );
    ptk_test_ok( hash( 'sha256', PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, ptk_fp_look() ) ) ) === $prints[ "page:$name" ], "explicit Editorial+navy page equals default: $name" );
    ptk_test_ok( hash( 'sha256', PTK_Newsletter_Email::generate( $blocks, array_merge( $email_opts, ptk_fp_look() ) ) ) === $prints[ "email:$name" ], "explicit Editorial+navy email equals default: $name" );
}
unset( $GLOBALS['ptk_fp_look'] );
```

Add `require __DIR__ . '/../includes/class-newsletter-theme.php';` after the `class-share-color.php` require in `tests/test-newsletter-renderer.php` and `tests/test-newsletter-email.php` (add `class-share-color.php` too if missing). Do the same in any other test that requires the renderer or email: find them with `grep -l "class-newsletter-renderer.php\|class-newsletter-email.php" tests/*.php`.

- [ ] **Step 2: Renderer: hold the current theme**

In `class-newsletter-renderer.php`:

1. Add a `require_once __DIR__ . '/class-newsletter-theme.php';` beside the existing `require_once __DIR__ . '/class-share-text.php';`, plus `require_once __DIR__ . '/class-share-color.php';` above it (the theme needs it; `require_once` makes a second load harmless).
2. Add the property under `$sections`:
   ```php
   /** The look for the current render() call (PTK_Newsletter_Theme::get()). */
   private static $t = array();
   ```
3. At the top of `render()`, after the two resets:
   ```php
   self::$t = PTK_Newsletter_Theme::get(
       isset( $opts['theme'] ) ? $opts['theme'] : '',
       isset( $opts['ink'] ) ? $opts['ink'] : ''
   );
   ```
4. Replace every `self::PALETTE['x']` with `self::$t['palette']['x']` (48 places: `sed -i '' "s/self::PALETTE\[/self::\$t['palette'][/g"` and then check the result reads `self::$t['palette']['primary']`). Replace every `self::FONT_SANS` with `self::$t['font_sans']` and `self::FONT_SERIF` with `self::$t['font_serif']` (20 places). Keep the constants themselves (other code may reference them); update the `PALETTE` docblock to say it is Editorial-with-navy and that rendering reads `PTK_Newsletter_Theme`.
5. `link_style()`, `rich()` and `section_rule()` use the same replacements; nothing else.

- [ ] **Step 3: Email: hold the current theme**

In `class-newsletter-email.php`:

1. Add `require_once __DIR__ . '/class-newsletter-theme.php';` after the existing requires.
2. Add `private static $t = array();`.
3. At the top of `generate()` (after the permalink guard):
   ```php
   self::$t = PTK_Newsletter_Theme::get(
       isset( $opts['theme'] ) ? $opts['theme'] : '',
       isset( $opts['ink'] ) ? $opts['ink'] : ''
   );
   ```
4. The internal render call passes the same look: add `'theme' => self::$t['key'], 'ink' => self::$t['ink'],` to its opts array.
5. Replace: `self::COLOR_NAVY` → `self::$t['email']['navy']`, `COLOR_INK` → `['ink']`, `COLOR_BODY` → `['body']`, `COLOR_MUTED` → `['muted']`, `COLOR_HAIRLINE` → `['hairline']`, `COLOR_YELLOW` → `['yellow']`, `COLOR_ON_NAVY` → `['on_navy']`, `self::FONT_SANS` → `self::$t['email_sans']`, `self::FONT_SERIF` → `self::$t['email_serif']`. Keep the constants.
6. `doc_open()`: replace the hard-coded font `<link …>` URL with `esc_url( self::$t['fonts_url_email'] )`. **Careful:** today's string has a raw `&` in the URL. `esc_url()` turns `&` into `&#038;`, which would change Editorial's bytes. Use `str_replace( '"', '', self::$t['fonts_url_email'] )` (the URL is a constant from our own class, never user input) so the output is byte-identical; comment why.
7. `rich()` uses the replaced constants already.
8. `subject()` does not call `generate()`; leave it alone.

- [ ] **Step 4: Run the fingerprints and the suite**

Run: `php tests/test-newsletter-fingerprints.php` → every line `ok`, `PASSED`. Then the full suite → `done`.
If a page or email fingerprint fails, diff the old and new HTML: render the fixture with `git stash`-free means (copy the old file from `git show HEAD:pta-knowledge-hub/includes/class-newsletter-renderer.php > /tmp/old.php`, rename the class in the copy, render both, `diff`). Never re-record.

- [ ] **Step 5: Commit**

```bash
cd "/Users/lucas/apps/PTA/PTA HUB"
git add pta-knowledge-hub/includes/class-newsletter-renderer.php pta-knowledge-hub/includes/class-newsletter-email.php pta-knowledge-hub/tests/
git commit -m "Themes: renderer and email read their colors and fonts from the theme (Editorial byte-identical)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
(`git add pta-knowledge-hub/tests/` is safe: Lucas has no uncommitted files under `tests/`. Check `git status --short` first anyway.)

---

### Task 4: `PTK_Newsletter_Look`, which look an issue uses

**Files:**
- Create: `includes/class-newsletter-look.php`
- Create: `tests/test-newsletter-look.php`
- Modify: `pta-knowledge-hub.php`

- [ ] **Step 1: Write the failing test**

```php
<?php
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/../includes/class-share-color.php';
require __DIR__ . '/../includes/class-newsletter-theme.php';
require __DIR__ . '/../includes/class-newsletter-look.php';

$L = 'PTK_Newsletter_Look';

// A new issue takes the school's current choice.
ptk_test_ok( array( 'theme' => 'hand-made', 'ink' => '#b3262e' ) === $L::resolve( false, '', '', 'hand-made', '#B3262E' ), 'new issue: school theme and ink' );
// An existing issue keeps what it was sent in.
ptk_test_ok( array( 'theme' => 'harbor-navy', 'ink' => '#1a2f5c' ) === $L::resolve( true, 'harbor-navy', '#1a2f5c', 'hand-made', '#b3262e' ), 'existing issue keeps Editorial navy after the school switched' );
ptk_test_ok( array( 'theme' => 'hand-made', 'ink' => '#2f7d5b' ) === $L::resolve( true, 'hand-made', '#2f7d5b', 'harbor-navy', '#1a2f5c' ), 'existing Hand-made issue keeps its look and color' );
// Issues from before this change: theme harbor-navy, no ink.
ptk_test_ok( array( 'theme' => 'harbor-navy', 'ink' => '#1a2f5c' ) === $L::resolve( true, 'harbor-navy', '', 'hand-made', '#b3262e' ), 'an issue with no stored ink is navy' );
ptk_test_ok( array( 'theme' => 'harbor-navy', 'ink' => '#1a2f5c' ) === $L::resolve( true, 'garbage', 'garbage', 'hand-made', '#b3262e' ), 'tampered meta resolves to Editorial navy' );
// A school with nothing set.
ptk_test_ok( array( 'theme' => 'harbor-navy', 'ink' => '#1a2f5c' ) === $L::resolve( false, '', '', '', '' ), 'no settings at all: Editorial navy' );

ptk_test_done();
```

- [ ] **Step 2: Run, expect failure** (`php tests/test-newsletter-look.php` → missing file).

- [ ] **Step 3: Implement**

```php
<?php
/**
 * Which look a newsletter issue is drawn in.
 *
 * A school picks a default look (Newsletter settings) and has one color
 * ("Your school's color", the share square's background option). A NEW
 * issue takes both at the moment it is first saved; an EXISTING issue keeps
 * the theme and ink stored on it, so sent issues never change. Issues saved
 * before themes existed carry theme "harbor-navy" and no ink: navy.
 *
 * resolve() is pure and unit-tested; the rest is thin WordPress access.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Newsletter_Look {

    const DEFAULT_OPTION = 'ptk_nl_theme_default';
    const META_THEME     = 'ptk_nl_theme';
    const META_INK       = 'ptk_nl_ink';

    /**
     * @return array{theme:string,ink:string}
     */
    public static function resolve( $is_existing, $stored_theme, $stored_ink, $school_theme, $school_ink ) {
        if ( $is_existing ) {
            return array(
                'theme' => PTK_Newsletter_Theme::normalize_key( $stored_theme ),
                'ink'   => PTK_Newsletter_Theme::normalize_ink( $stored_ink ),
            );
        }
        return array(
            'theme' => PTK_Newsletter_Theme::normalize_key( $school_theme ),
            'ink'   => PTK_Newsletter_Theme::normalize_ink( $school_ink ),
        );
    }

    public static function school_theme() {
        return PTK_Newsletter_Theme::normalize_key( get_option( self::DEFAULT_OPTION, PTK_Newsletter_Theme::EDITORIAL ) );
    }

    public static function school_ink() {
        return PTK_Newsletter_Theme::normalize_ink( PTK_Share_Color::square_background_color() );
    }

    /** The look for a brand-new issue. */
    public static function for_new() {
        return self::resolve( false, '', '', self::school_theme(), self::school_ink() );
    }

    /** The look an existing issue was saved in; a post that isn't a newsletter gets for_new(). */
    public static function for_issue( $post_id ) {
        $post_id = absint( $post_id );
        if ( ! $post_id || 'pta_newsletter' !== get_post_type( $post_id ) ) {
            return self::for_new();
        }
        return self::resolve(
            true,
            (string) get_post_meta( $post_id, self::META_THEME, true ),
            (string) get_post_meta( $post_id, self::META_INK, true ),
            self::school_theme(),
            self::school_ink()
        );
    }

    /** Store a look on an issue. */
    public static function store( $post_id, array $look ) {
        update_post_meta( $post_id, self::META_THEME, PTK_Newsletter_Theme::normalize_key( $look['theme'] ) );
        update_post_meta( $post_id, self::META_INK, PTK_Newsletter_Theme::normalize_ink( $look['ink'] ) );
    }
}
```

Add to `pta-knowledge-hub.php` right after the `class-newsletter-theme.php` require:
```php
require_once PTK_PLUGIN_DIR . 'includes/class-newsletter-look.php';
```

- [ ] **Step 4: Test PASS, suite `done`.**
- [ ] **Step 5: Commit** (`includes/class-newsletter-look.php`, `tests/test-newsletter-look.php`, `pta-knowledge-hub.php`): "Themes: PTK_Newsletter_Look (issues keep their look and color)".

---

### Task 5: Editorial in the school's color, end to end

Every place that renders or emails an issue passes that issue's look; new issues store it; the relabel script stops forcing navy.

**Files:**
- Modify: `includes/class-newsletter-builder.php` (save, preview, `render_opts()`)
- Modify: `assets/js/newsletter-builder.js` (preview sends `edit_id`)
- Modify: `includes/class-share-panel.php` (`context()`, `email_opts()`)
- Modify: `includes/class-newsletter-linked-post.php`, `includes/class-example-newsletter.php`
- Modify: `includes/class-newsletter-renderer.php` (wrapper data attributes)
- Modify: `assets/js/newsletter-relabel.js`
- Modify: `tests/test-newsletter-renderer.php`, `tests/test-relabel-js.mjs`

- [ ] **Step 1: Failing renderer test for the school color + wrapper attributes**

Append to `tests/test-newsletter-renderer.php` (before `ptk_test_done()`):

```php
// --- Editorial in a school color ------------------------------------------
$red_opts = array( 'issue' => 39, 'date' => '2026-06-22', 'today' => '2026-06-22', 'theme' => 'harbor-navy', 'ink' => '#b3262e', 'logo_url' => '', 'school_name' => 'Northeast PTA' );
$red_html = PTK_Newsletter_Renderer::render( $blocks, $red_opts );
ptk_test_ok( false !== strpos( $red_html, '#b3262e' ), 'Editorial draws in the school color' );
ptk_test_ok( false === strpos( $red_html, '#1a2f5c' ), 'and no navy is left' );
ptk_test_ok( false !== strpos( $red_html, 'data-ptk-numeral="#b3262e"' ), 'the wrapper tells the relabel script the date color' );
$navy_html = PTK_Newsletter_Renderer::render( $blocks, array( 'issue' => 39, 'date' => '2026-06-22', 'today' => '2026-06-22', 'theme' => 'harbor-navy', 'logo_url' => '', 'school_name' => 'Northeast PTA' ) );
ptk_test_ok( false === strpos( $navy_html, 'data-ptk-numeral' ), 'navy Editorial carries no new attributes (byte-identical)' );
```

Run: expect the three new color/attribute checks to FAIL (`data-ptk-numeral` missing).

- [ ] **Step 2: Renderer wrapper attributes**

In `render()`, replace the opening `$out = '<div style="background:' …` line with:

```php
// The relabel script recolors event rows for the reader's own day. It used
// to hard-code navy; it now reads these, falling back to navy when absent,
// so Editorial with navy keeps its exact old markup.
$relabel = '';
$p       = self::$t['palette'];
if ( PTK_Newsletter_Theme::EDITORIAL !== self::$t['key'] || PTK_Newsletter_Theme::NAVY !== self::$t['ink'] ) {
    $relabel = ' data-ptk-numeral="' . esc_attr( $p['primary'] ) . '"'
        . ' data-ptk-tag-bg="' . esc_attr( $p['chip'] ) . '"'
        . ' data-ptk-tag-color="' . esc_attr( $p['primary'] ) . '"'
        . ' data-ptk-past-numeral="' . esc_attr( $p['small'] ) . '"';
}
$out = '<div' . $relabel . ' style="background:' . esc_attr( $p['bg'] ) . ';">';
```

Run the renderer test → PASS; fingerprints → PASS.

- [ ] **Step 3: Relabel script reads the colors**

In `assets/js/newsletter-relabel.js`, find `PTK_ROW_PAST` / `PTK_ROW_NORMAL` (around line 158) and the function that applies them (around 180-190). Change the apply step so the numeral/tag colors come from the closest ancestor carrying `data-ptk-numeral`, falling back to the existing constants:

```js
function ptkRowLook(row, past) {
    var base = past ? PTK_ROW_PAST : PTK_ROW_NORMAL;
    var wrap = row.closest ? row.closest('[data-ptk-numeral]') : null;
    if (!wrap) {
        return base;
    }
    return {
        opacity: base.opacity,
        numeral: past ? (wrap.getAttribute('data-ptk-past-numeral') || base.numeral) : wrap.getAttribute('data-ptk-numeral'),
        tagBg: past ? base.tagBg : (wrap.getAttribute('data-ptk-tag-bg') || base.tagBg),
        tagColor: past ? base.tagColor : (wrap.getAttribute('data-ptk-tag-color') || base.tagColor)
    };
}
```

and use `ptkRowLook(row, isPast)` where the code currently picks `PTK_ROW_PAST`/`PTK_ROW_NORMAL`. Read the file first; keep its existing names and style. Add `ptkRowLook` to the file's existing `module.exports` line (the `.mjs` test currently destructures only `ptkRelabelForDate`), so the test can call it. Extend `tests/test-relabel-js.mjs` with a case: a row inside `<div data-ptk-numeral="#b3262e" …>` that is not past gets numeral color `#b3262e`; the same row without the wrapper gets `#1a2f5c`. (Follow how that test already builds its fake DOM; if it has no DOM, test `ptkRowLook` with a minimal object exposing `closest()` and `getAttribute()`.)

**Commit without Lucas's line.** His uncommitted change in this file is the comment path on line 22. Stage only your hunks:
```bash
cd "/Users/lucas/apps/PTA/PTA HUB"
git diff pta-knowledge-hub/assets/js/newsletter-relabel.js > /tmp/relabel-all.diff
# Build a patch with every hunk EXCEPT the one touching the "design, /Users/lucas/apps" comment line:
python3 - <<'PY'
import re
d = open('/tmp/relabel-all.diff').read()
head, *hunks = re.split(r'(?m)^(?=@@ )', d)
keep = [h for h in hunks if 'design, /Users/lucas/apps' not in h]
open('/tmp/relabel-ours.diff', 'w').write(head + ''.join(keep))
PY
git apply --cached /tmp/relabel-ours.diff
git diff --cached --stat
```
Expected: the staged diff contains your function and not the comment path; `git diff` (unstaged) still shows Lucas's one line. If your edit landed in the same hunk as his line, stop and ask Lucas whether his one-line comment fix may be committed with it.

- [ ] **Step 4: Builder: save, preview and render opts take the issue's look**

In `class-newsletter-builder.php`:

1. `render_opts( array $blocks, $issue, $date, array $extra = array() )` → add a `array $look` parameter before `$extra`, and in the array replace `'theme' => self::DEFAULT_THEME,` with:
   ```php
   'theme'         => $look['theme'],
   'ink'           => $look['ink'],
   ```
2. `persist_newsletter()`: first line becomes
   ```php
   $look     = $edit_id ? PTK_Newsletter_Look::for_issue( $edit_id ) : PTK_Newsletter_Look::for_new();
   $rendered = PTK_Newsletter_Renderer::render( $blocks, self::render_opts( $blocks, $issue, $date, $look ) );
   ```
   and replace `update_post_meta( $post_id, 'ptk_nl_theme', self::DEFAULT_THEME );` with `PTK_Newsletter_Look::store( $post_id, $look );`.
3. `handle_preview_ajax()`: after the date handling, read and check the edit id, then pass the look:
   ```php
   $edit_id = isset( $_POST['edit_id'] ) ? absint( $_POST['edit_id'] ) : 0;
   if ( $edit_id && ( 'pta_newsletter' !== get_post_type( $edit_id ) || ! current_user_can( 'edit_post', $edit_id ) ) ) {
       $edit_id = 0;
   }
   $look = $edit_id ? PTK_Newsletter_Look::for_issue( $edit_id ) : PTK_Newsletter_Look::for_new();
   ```
   and call `self::render_opts( $blocks, $issue, $date, $look, array( 'preview_placeholders' => true ) )`.
4. Find every other caller of `render_opts(` in the file (`grep -n "render_opts(" includes/class-newsletter-builder.php`) and give each the right look (`for_issue( $edit_id )` when an id is in scope, else `for_new()`).

In `assets/js/newsletter-builder.js`, in the `$.post(ptkNlData.ajaxUrl, { action: 'ptk_nl_preview', … })` object, add:
```js
edit_id: $('[name="ptk_nl_edit_id"]').val() || 0,
```

- [ ] **Step 5: Email, linked post, example newsletter, share page**

1. `class-share-panel.php` `context()`: add to `$opts`
   ```php
   'look'          => PTK_Newsletter_Look::for_issue( $post_id ),
   ```
   and in `email_opts()` add `'theme' => $o['look']['theme'], 'ink' => $o['look']['ink'],`.
2. `class-newsletter-linked-post.php` `linked_content()`: it only collects `last_sections()`. Anchors do not depend on the look, so leave it unchanged and add a one-line comment saying so.
3. `class-example-newsletter.php` `save_example()`: replace the `$theme = …DEFAULT_THEME…` line with `$look = PTK_Newsletter_Look::for_new();`, pass `'theme' => $look['theme'], 'ink' => $look['ink'],` in the render opts, and replace `update_post_meta( $post_id, 'ptk_nl_theme', $theme );` with `PTK_Newsletter_Look::store( $post_id, $look );`.
4. `class-newsletter-post-type.php`, the `wp_enqueue_style( 'ptk-newsletter-fonts', … )` line: replace the URL with
   ```php
   PTK_Newsletter_Theme::get( PTK_Newsletter_Look::for_issue( get_queried_object_id() )['theme'] )['fonts_url_page']
   ```
   (Editorial's URL is identical to today's.) The font `<link>` in `class-share-page.php` (around line 182) is the **email** variant (`wght@400;600;700;800`), so there use `fonts_url_email` of the issue's theme, keeping that line's existing `&amp;` escaping (`esc_attr()` gives `&amp;`; `esc_url()` would give `&#038;`). That page is not fingerprinted, but keep Editorial's output the same anyway.

- [ ] **Step 6: Second fingerprint set for school colors**

Add to `tests/test-newsletter-fingerprints.php` a `colors` section, recorded now and checked from then on:

```php
$color_file = __DIR__ . '/fixtures/editorial-color-fingerprints.json';
$color_prints = array();
foreach ( array( 'red' => '#b3262e', 'pale' => '#f2d64b' ) as $cname => $ink ) {
    foreach ( $fixtures as $name => $blocks ) {
        $blocks = PTK_Newsletter_Data::sanitize_blocks( $blocks );
        $look   = array( 'theme' => 'harbor-navy', 'ink' => $ink );
        $color_prints[ "page:$name:$cname" ]  = hash( 'sha256', PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, $look ) ) );
        $color_prints[ "email:$name:$cname" ] = hash( 'sha256', PTK_Newsletter_Email::generate( $blocks, array_merge( $email_opts, $look ) ) );
    }
}
if ( in_array( '--record-colors', $argv, true ) ) {
    file_put_contents( $color_file, json_encode( $color_prints, JSON_PRETTY_PRINT ) . "\n" );
    echo "Recorded " . count( $color_prints ) . " color fingerprints.\n";
    exit( 0 );
}
$want_c = json_decode( (string) @file_get_contents( $color_file ), true );
foreach ( (array) $want_c as $key => $hash ) {
    ptk_test_ok( isset( $color_prints[ $key ] ) && $color_prints[ $key ] === $hash, "Editorial school color unchanged: $key" );
}
```

(Place it before the `--record` handling, and make sure `--record` still writes only the navy file.) Render the red and pale fixtures to `/tmp/red.html` and `/tmp/pale.html`, open them in the Browser pane, and look: band red / darkened yellow, white headline readable, softer line and date readable, dates and buttons in the color. Only then run `php tests/test-newsletter-fingerprints.php --record-colors`.

- [ ] **Step 7: Suite `done`; Playground check**

Start Playground (`preview_start` name `pta-hub-main`, use `http://127.0.0.1:9406`). Log in with a throwaway `zz-login.php` in the plugin folder (`<?php require '/wordpress/wp-load.php'; wp_set_auth_cookie(1,true); wp_safe_redirect(admin_url()); exit;`). In Newsletter settings set the background (school) color to `#b3262e`; build a new issue in the Newsletter Builder (click, type); watch the preview turn red; publish; open the published page; confirm dates are red after the relabel script runs (`getComputedStyle` on `[data-event-numeral]`). Reopen an issue that was published before this change and confirm it re-saves navy (`ptk_nl_ink` absent → navy). **Delete every `zz-*` file.**

- [ ] **Step 8: Commit** (renderer, builder, builder JS, share panel, linked post, example newsletter, post type, share page, tests, relabel.js via the cached patch from Step 3): "Themes: Editorial in the school's color; each issue keeps its color".

---

### Task 6: Hand-made on the newsletter page

**Files:**
- Create: `includes/class-newsletter-handmade.php`
- Create: `tests/test-newsletter-handmade.php`
- Modify: `includes/class-newsletter-renderer.php` (hand off per block)
- Modify: `pta-knowledge-hub.php`, `tests/test-newsletter-fingerprints.php` (require)

**Design reference:** spec section 4 and `docs/superpowers/specs/mockups/2026-10-06-themes-3-full-issue.html`. Match it.

**How the hand-off works.** Each `render_<block>()` keeps its parsing, placeholder and `record_section()` exactly as now. Right before it starts building `$html`, add:

```php
if ( self::hand() ) {
    return PTK_Newsletter_Handmade::<block>( <parsed values>, self::$t );
}
```

with `private static function hand() { return PTK_Newsletter_Theme::HANDMADE === self::$t['key']; }`. Anything the hand-made markup needs that the renderer computes privately (rich text, image HTML, formatted dates, anchor id, timeline states, relabel bucket/label) is computed in the renderer and passed in as plain values, so `PTK_Newsletter_Handmade` stays pure and never calls back into the renderer. For `rich()`: pass `self::rich( $text )` output (Hand-made links/bold use the ink; make `link_style()` and `rich()` read `self::$t['palette']['primary']`/`['text']`, which in Hand-made are the ink and text: already true after Task 3).

`maybe_image()` returns an `<img>` (whole) or a clipped 16:9 frame (crop). Hand-made wraps whichever it gets in the Polaroid frame; do not re-implement cropping.

- [ ] **Step 1: Write the failing test**

`tests/test-newsletter-handmade.php` renders `tests/fixtures/newsletter-all-blocks.json` with `'theme' => 'hand-made', 'ink' => '#1a2f5c'` (same `$page_opts` as the fingerprint harness: copy them) and asserts:

```php
ptk_test_ok( false !== strpos( $html, 'Caveat' ), 'handwriting font used' );
ptk_test_ok( false !== strpos( $html, '#f4f1ea' ), 'cream paper' );
ptk_test_ok( false === strpos( $html, 'Libre Franklin' ), 'no Editorial sans' );
ptk_test_ok( false === strpos( $html, '§' ), 'no § marks in Hand-made' );
ptk_test_ok( 0 === preg_match( '/border-(left|right)\s*:/i', $html ), 'no one-sided borders' );
foreach ( array( 'header', 'announcement', 'events', 'featured', 'story_cards', 'quick_notes', 'footer' ) as $b ) {
    ptk_test_ok( false !== strpos( $html, 'data-ptk-block="' . $b . '"' ), "Builder highlight hook kept: $b" );
}
ptk_test_ok( substr_count( $html, 'data-event-numeral' ) === 4 && substr_count( $html, 'data-event-date=' ) === 4, 'relabel hooks on every event' );
ptk_test_ok( false !== strpos( $html, 'data-timeline-date="2026-10-12"' ), 'timeline relabel hooks kept' );
ptk_test_ok( false !== strpos( $html, 'data-ptk-numeral=' ), 'relabel colors passed for Hand-made' );
// Anchors and the email's section list do not depend on the look.
PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, array( 'theme' => 'harbor-navy' ) ) );
$editorial_sections = PTK_Newsletter_Renderer::last_sections();
PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c' ) ) );
ptk_test_ok( $editorial_sections === PTK_Newsletter_Renderer::last_sections(), 'last_sections() identical between themes' );
foreach ( $editorial_sections as $s ) {
    ptk_test_ok( false !== strpos( $html, 'id="' . $s['id'] . '"' ), 'anchor present in Hand-made: ' . $s['id'] );
}
ptk_test_ok( false !== strpos( $html, 'Top story' ), 'the featured label is on the Polaroid' );
ptk_test_ok( false === strpos( $html, '>' . 'Meet our new crossing guard' . '</figcaption>' ), 'alt text is never a caption' );
```

Run → fails (no class).

- [ ] **Step 2: Implement `PTK_Newsletter_Handmade`**

Create `includes/class-newsletter-handmade.php`. Pure: only `esc_html`, `esc_attr`, `esc_url`. Every method takes plain values plus `$t` (the theme array) and returns HTML with inline styles. Shared pieces:

```php
<?php
/**
 * Hand-made: the newsletter as a note sent home in a backpack.
 *
 * Markup only. PTK_Newsletter_Renderer parses every block, records its
 * sections and computes rich text, images and dates; it then hands the plain
 * values here when the theme is Hand-made. Every data-* hook the Builder
 * preview and the relabel script rely on is kept exactly.
 *
 * Decoration (tilts, shadows) is optional: where a client ignores
 * transform/box-shadow, a note is still a white card on cream paper.
 * No one-sided borders anywhere.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Newsletter_Handmade {

    /** One section on the paper. */
    private static function section( $t, $inner, $attrs = '', $padding = '30px 20px' ) {
        return '<div' . $attrs . ' style="font-family:' . $t['font_sans'] . ';color:' . esc_attr( $t['hand']['text'] ) . ';background:' . esc_attr( $t['hand']['paper'] ) . ';padding:' . $padding . ';box-sizing:border-box;">'
            . '<div style="max-width:760px;margin:0 auto;">' . $inner . '</div></div>';
    }

    /** A handwritten heading. */
    private static function hand_heading( $t, $text, $size = 40, $tag = 'h2', $color = '' ) {
        $color = '' !== $color ? $color : $t['hand']['text'];
        return '<' . $tag . ' style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:' . (int) $size . 'px;line-height:0.95;margin:0 0 16px;color:' . esc_attr( $color ) . ';">' . esc_html( $text ) . '</' . $tag . '>';
    }

    /** A strip of tape across the top edge of a note. */
    private static function tape( $t, $width = 70, $rotate = 2 ) {
        return '<div aria-hidden="true" style="position:absolute;top:-10px;left:50%;width:' . (int) $width . 'px;height:20px;background:' . esc_attr( $t['hand']['tape'] ) . ';transform:translateX(-50%) rotate(' . (float) $rotate . 'deg);"></div>';
    }

    /** A white note, taped, slightly tilted. */
    private static function note( $t, $inner, $rotate = -1, $padding = '26px 22px 20px' ) {
        return '<div style="position:relative;background:' . esc_attr( $t['hand']['note'] ) . ';box-shadow:0 2px 8px rgba(0,0,0,0.08);padding:' . $padding . ';transform:rotate(' . (float) $rotate . 'deg);">'
            . self::tape( $t ) . $inner . '</div>';
    }

    /** A slightly tilted hand-drawn rule, full width. */
    private static function rule( $t, $rotate = -0.4 ) {
        return '<div aria-hidden="true" style="height:2px;background:' . esc_attr( $t['hand']['ink'] ) . ';opacity:0.25;border-radius:2px;transform:rotate(' . (float) $rotate . 'deg);"></div>';
    }

    /** The round ink button. */
    public static function button( $t, $url, $text ) {
        return '<a href="' . esc_url( $url ) . '" style="display:inline-block;background:' . esc_attr( $t['hand']['ink'] ) . ';color:#ffffff;font-family:' . $t['font_sans'] . ';font-weight:800;font-size:15px;padding:12px 22px;border-radius:999px;text-decoration:none;">' . esc_html( $text ) . '</a>';
    }

    /** A text link in ink. */
    private static function link( $t, $url, $text, $size = 15 ) {
        return '<a href="' . esc_url( $url ) . '" style="color:' . esc_attr( $t['hand']['ink'] ) . ';font-weight:800;font-size:' . (int) $size . 'px;text-decoration:underline;text-underline-offset:3px;">' . esc_html( $text ) . '</a>';
    }
```

Then one public method per block. Exact signatures (the renderer calls these):

- `header( $t, $school_name, $join_html_url, $join_text, $issue_label_line, $headline, $date_display, $summary, $logo_url )`
  - Row: school name handwritten 22px in ink (logo `<img>` 32×32 before it if `$logo_url`), and the Join link (`self::link`) on the right, wrapping on phones (`display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center`).
  - `$issue_label_line` ("Newsletter No. 041 · 2026–2027", built in the renderer from the same pieces Editorial uses, with "No." instead of "№" because Caveat lacks the glyph) handwritten 18px in `hand.label`.
  - `$headline` handwritten `clamp(40px,9vw,58px)` as `<h1>`.
  - `$date_display` bold + `$summary`, Nunito 14px muted, joined with " · ".
  - `self::rule()` with 18px top margin. Wrapper `data-ptk-block="header"`.
- `announcement( $t, $when, $headline, $text_html, $rows, $states, $btn_url, $btn_text, $timeline_dates )`
  - `$rows` as parsed; `$states` from `PTK_Newsletter_Data::timeline_states()`; `$timeline_dates[$i]` the formatted date string. A `self::note()` holding: `$when` handwritten 22px ink; `$headline` Nunito 800 `clamp(26px,5vw,34px)`; `$text_html` Nunito 16px `#444`; each row `<div data-timeline-date="…"[ data-timeline-deadline] style="display:flex;flex-wrap:wrap;gap:4px 16px;align-items:baseline;padding:6px 0;…[opacity:0.45 if past]">` with the date handwritten 22px ink (min-width 110px) and time/what in Nunito; the deadline row's date gets the tape color as a background chip; then the button (`self::button`) 18px below. Outer section `data-ptk-block="announcement"`, padding `34px 20px`.
- `events( $t, $anchor_id, $calendar_url, $rows )` where each row is `array( 'date' =>, 'title' =>, 'desc_html' =>, 'month' => 'Oct', 'day' => '14', 'weekday' =>, 'label' =>, 'past' => bool )`.
  - Handwritten "What's coming up" 40px; "See full calendar →" link beside it when `$calendar_url`.
  - Each row `<div data-event-row style="display:flex;gap:16px;align-items:center;padding:10px 0;[opacity:0.45;]">`: a circle `<div data-event-numeral style="font-family:hand;font-weight:700;color:INK;border:2px solid currentColor;border-radius:50%;width:60px;height:60px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:0.85;flex:0 0 auto;transform:rotate(Xdeg);">` holding month 15px and day 30px (X cycles −5, 4, −2, 3). `border` uses `currentColor` so the relabel script's numeral color recolors the circle too. Past rows: numeral color `palette.small`.
  - Beside it: the label as `<span data-event-date="DATE" data-default="LABEL" style="display:inline-block;font-family:hand;font-weight:700;font-size:18px;color:INK;background:TAPE_HEX;padding:0 8px;transform:rotate(-2deg);">LABEL</span>` (past: background `hand.hairline`, color `hand.muted`), then the title Nunito 800 17px and the desc 14px muted with the weekday.
  - Wrapper `id="ANCHOR" data-ptk-block="events"`.
- `featured( $t, $anchor_id, $label, $headline, $body_html, $image_html, $link_url, $link_text )`
  - If `$image_html`: a Polaroid `<figure style="position:relative;background:#ffffff;padding:10px 10px 12px;box-shadow:0 2px 8px rgba(0,0,0,0.1);transform:rotate(1.5deg);max-width:460px;margin:0 auto 24px;">` + `self::tape()` + `$image_html` + (if `$label`) a handwritten `<div>` 22px muted centered under the photo. Never use the image alt as a caption.
  - Without an image: `$label` handwritten 22px ink above the headline.
  - Headline Nunito 800 `clamp(24px,5vw,30px)`, body 16px `#444` max 620px, link via `self::link`.
  - Wrapper `id="ANCHOR" data-ptk-block="featured"`.
- `story_cards( $t, $cards )`: each card `array( 'anchor_id', 'label', 'heading', 'body_html', 'image_html', 'link_url', 'link_text' )`. Grid `display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:26px 18px;` (stacks on phones on its own). Each card is a `self::note()` with alternating rotate (−1.2, 1, −0.6), padding `18px`, smaller tape; inside: `$label` handwritten 18px ink if set, heading Nunito 800 17px, body 14px `#555`, image (if any) inside the note with 10px top margin, link 14px. Each card's own `id="ANCHOR"` stays on the note. Outer wrapper `data-ptk-block="story_cards"`.
- `quick_notes( $t, $anchor_id, $label, $items )`: items `array( 'heading', 'body_html', 'link_url', 'link_text' )`. Handwritten label 34px; each item a flex row: a handwritten ✓ 26px in ink, then heading Nunito 800 16px, body 14px muted, link. Wrapper `id="ANCHOR" data-ptk-block="quick_notes"`.
- `news_cta( $t, $anchor_id, $news_url, $news_label, $email )`: a box with `border:2px dashed INK;border-radius:14px;padding:22px;text-align:center;` (four-sided), handwritten "Got news? Put it in the newsletter." 32px, "Send it our way and we'll get it in the next issue." 14px muted, the round button with `$news_label`, and the "Questions? Email …" line when `$email` (same skip rule as Editorial, decided in the renderer). Wrapper `id="ANCHOR"` (no data-ptk-block, matching Editorial).
- `footer( $t, $signoff_html, $links, $short_name )`: `self::rule()` then, when `$signoff_html` is set, the signoff handwritten 26px in ink (rich HTML inside is fine). The spec mentions a default "See you around {short name}!"; use it **only** when the signoff is empty and there are links, so a school's own signoff always wins. Links Nunito 13px in a wrapping flex row. Wrapper `data-ptk-block="footer"`.
- `placeholder` stays the renderer's (it already reads `self::$t`).

In the renderer, compute the extra values each call needs right where the Editorial code computes them now (e.g. for events: month via `$dt->format('M')`, day via `format('j')`), and add the `hand()` branch. For `story_cards`, collect all cards first, then hand off once (the Editorial loop builds one div per card; the Hand-made grid needs them together). `record_section()` and `anchor_id()` must be called in the same order as today so anchors match.

Add `require_once PTK_PLUGIN_DIR . 'includes/class-newsletter-handmade.php';` to `pta-knowledge-hub.php` (after the theme/look requires), `require_once __DIR__ . '/class-newsletter-handmade.php';` at the top of the renderer, and require it in `tests/test-newsletter-fingerprints.php` and every test that requires the renderer.

- [ ] **Step 3: Look at it before trusting the tests**

Render the all-blocks fixture in Hand-made to `/tmp/hm.html` with a tiny script, wrap it in `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="FONTS_URL"></head><body style="margin:0">…</body></html>`, open it in the Browser pane at desktop and at `resize_window` mobile, and compare with the mockup: masthead, taped announcement with timeline, circled dates, Polaroid with "Top story", story notes (stacked on mobile), check marks, dashed coupon, footer. No horizontal scroll at 375px (`document.documentElement.scrollWidth === innerWidth`). Fix anything that doesn't match before moving on.

- [ ] **Step 4: Tests**

`php tests/test-newsletter-handmade.php` → PASSED. Fingerprints (navy + colors) → PASSED (Editorial untouched). Suite `done`.

- [ ] **Step 5: Commit**: "Themes: Hand-made newsletter page".

---

### Task 7: Hand-made email

**Files:**
- Modify: `includes/class-newsletter-email.php`
- Modify: `tests/test-newsletter-email.php`

**Design reference:** spec section 5, mockup `-4-email-share.html`.

- [ ] **Step 1: Failing tests** (append to `tests/test-newsletter-email.php`, using its existing `$blocks`/`$opts`; add `'theme' => 'hand-made', 'ink' => '#1a2f5c'`):

```php
$hm = PTK_Newsletter_Email::generate( $blocks, array_merge( $opts, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c' ) ) );
ptk_test_ok( false !== strpos( $hm, 'family=Caveat' ), 'Hand-made email loads Caveat' );
ptk_test_ok( false === strpos( $hm, 'Libre+Franklin' ), 'and not the Editorial fonts' );
ptk_test_ok( false !== strpos( $hm, "Caveat, Georgia, 'Times New Roman', serif" ), 'handwriting falls back to Georgia' );
ptk_test_ok( false !== strpos( $hm, 'background-color:#f4f1ea' ), 'cream paper background' );
ptk_test_ok( false !== strpos( $hm, 'background-color:#ffd23f' ), 'tape on the callout' );
ptk_test_ok( false !== strpos( $hm, 'border-radius:999px' ), 'round button' );
ptk_test_ok( 0 === preg_match( '/<img/i', $hm ), 'still no images' );
ptk_test_ok( 0 === preg_match( '/border-(left|right)\s*:/i', $hm ), 'no one-sided borders' );
$ed = PTK_Newsletter_Email::generate( $blocks, $opts );
ptk_test_ok( substr_count( $hm, 'href=' ) === substr_count( $ed, 'href=' ), 'same links in both themes' );
```

- [ ] **Step 2: Implement.** Branch inside the existing helpers on `PTK_Newsletter_Theme::HANDMADE === self::$t['key']`, changing only:
  - `doc_open()`: body and `body {}` CSS background `#f4f1ea` (use `self::$t['hand']['paper']`), font link already from the theme (Task 3).
  - The outer table background in `generate()`: paper.
  - `masthead()`: issue line in `email_hand` 22px bold, not italic serif; `font-style:italic` on the hand stack (Caveat ignores it visually; Georgia shows it).
  - `headline_block()`: dateline in `email_hand` 20px ink; `<h1>` in `email_hand` 40px/40px (the `.h1` mobile rule stays).
  - `callout()`: the `<td>` becomes `background-color:#ffffff; border-radius:4px;` with, as the first thing inside, a centered tape cell: `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:-34px auto 14px;"><tr><td style="width:64px;height:16px;line-height:16px;font-size:1px;background-color:#ffd23f;">&nbsp;</td></tr></table>`; `when` in `email_hand` 20px ink (not uppercase, no letter-spacing); headline Nunito 800 22px `#2a2a2a`; text `#444`; button text link in ink. Add `padding-top:34px` to the cell so the tape sits on the edge.
  - `inside_this_issue()`: the label "Inside this issue" in `email_hand` 26px (no "§"), no rule line beside it; row titles in ink.
  - `button()`: `border-radius:999px` on both the cell and the link; color ink.
  - `footer()`: "Warmly," stays; school name in `email_hand` 22px ink.
  - Editorial branches unchanged (fingerprints prove it).

- [ ] **Step 3: Look at it.** Write the Hand-made email for the all-blocks fixture to `/tmp/hm-email.html`, open it in the Browser pane. Then make a copy with every `Caveat` replaced by `nonexistentfont` (simulating Gmail/Outlook) and open that: the headings must fall back to Georgia italic and still look intentional.

- [ ] **Step 4: Tests + fingerprints + suite.**
- [ ] **Step 5: Commit**: "Themes: Hand-made email".

---

### Task 8: Hand-made share square

**Files:**
- Add: `assets/fonts/Caveat-Bold.ttf`, `assets/fonts/Nunito-ExtraBold.ttf`, `assets/fonts/OFL-Caveat.txt`, `assets/fonts/OFL-Nunito.txt`
- Modify: `assets/fonts/README.txt` (list them)
- Modify: `includes/class-share-image.php`
- Modify: `includes/class-share-panel.php` (two `ensure_square` callers) or `ensure_square()` itself
- Modify: `tests/test-share-image.php`

- [ ] **Step 1: Get the fonts.** Static TTFs from the Google Fonts repo (OFL), downloaded once by you, never at runtime:
  - `https://github.com/google/fonts/raw/main/ofl/caveat/Caveat%5Bwght%5D.ttf` is variable; GD needs a static instance. Prefer a static `Caveat-Bold.ttf` from the upstream release (`https://github.com/googlefonts/caveat` → `fonts/ttf/Caveat-Bold.ttf`). Same for Nunito (`https://github.com/googlefonts/nunito` → `fonts/ttf/Nunito-ExtraBold.ttf`). Copy each project's `OFL.txt` as `OFL-Caveat.txt` / `OFL-Nunito.txt`.
  - Verify each with `php -r 'var_dump(imagettfbbox(40,0,"assets/fonts/Caveat-Bold.ttf","041"));'` → an array.
  - **Ask Lucas before downloading** (the session rules require permission for downloads); state the two URLs and sizes.

- [ ] **Step 2: Failing tests** (append to `tests/test-share-image.php`, guarded the way that file guards drawing tests on `capabilities()`):

```php
$fonts = $t::font_files();
ptk_test_ok( is_readable( $fonts['hand'] ) && is_readable( $fonts['hand_sans'] ), 'Hand-made fonts are bundled' );
if ( $caps['gd'] && $caps['freetype'] ) {
    $flat = $t::render_png( array_merge( $args, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c' ) ) );
    ptk_test_ok( is_string( $flat ) && '' !== $flat, 'Hand-made flat square draws' );
    $im = imagecreatefromstring( $flat );
    $c  = imagecolorsforindex( $im, imagecolorat( $im, 20, 1060 ) );
    ptk_test_ok( 0xf4 === $c['red'] && 0xf1 === $c['green'] && 0xea === $c['blue'], 'cream paper at the corner' );
    ptk_test_ok( $flat !== $t::render_png( $args ), 'differs from the Editorial square' );
}
```

- [ ] **Step 3: Implement.**
  - **Do not add the new fonts to `font_files()`**: `render_png()` returns false if any font in it is unreadable, which would break Editorial squares on a host missing the new files. Add a separate `public static function hand_font_files()` returning `array( 'hand' => $dir . 'Caveat-Bold.ttf', 'hand_sans' => $dir . 'Nunito-ExtraBold.ttf' )`, checked only on the Hand-made path. If either is unreadable there, fall back to drawing the Editorial square (spec section 7) and `error_log()` one line when `WP_DEBUG` is on. Update the Step 2 test to read `$t::hand_font_files()` instead of `font_files()['hand']`.
  - In `render_png()`, right after the "Nothing to say" guard and before `imagecreatetruecolor`, branch:
    ```php
    if ( isset( $args['theme'] ) && PTK_Newsletter_Theme::HANDMADE === PTK_Newsletter_Theme::normalize_key( $args['theme'] ) ) {
        return self::render_handmade_png( $args, $fonts, $issue, $date, $school );
    }
    ```
    (add `require_once __DIR__ . '/class-newsletter-theme.php';` at the top of the file, plus `class-share-color.php` if not already loaded).
  - `render_handmade_png()` (private): 1080×1080 canvas filled with paper `#f4f1ea`; ink = `PTK_Newsletter_Theme::get( 'hand-made', $args['ink'] )['hand']['ink']`, falling back to `$args['background']` when no `ink` is given (the share panel passes the school color as `background`).
    - **Flat:** a tape rectangle `#ffd23f` at 85% (alpha 20 of 127) ~260×70 rotated −3° centered across the top edge (draw it on a separate truecolor image with alpha, rotate with `imagerotate`, copy with `imagecopy`); "Newsletter" handwritten 72px ink at (PAD, 230); the issue number (`PTK_Share_Text::issue_label`) handwritten as large as fits (`fit_text( $issue, $fonts['hand'], 420, 160, SIZE - 2*PAD )`) ink at baseline 640; the dateline (`self::dateline( $date )`) in `hand_sans` 52px `#2a2a2a` at baseline 760; the school name handwritten, fit to width (max 64px, min 34px, two lines allowed using the same wrapping helper Editorial uses for the school name) ink, bottom-aligned at SIZE − PAD.
    - **With a photo.** Getting the photo: create a temporary `imagecreatetruecolor( self::SIZE, self::SIZE )`, call the existing `self::draw_square_photo( $tmp, $photo_id, $args )` on it (it crops by focal point/zoom into the top `SIZE × PHOTO_BAND_TOP` region and then darkens a band below it; you only use the top region, so the band does not matter). If it returns false, draw the flat Hand-made square instead. Otherwise `imagecopyresampled( $polaroid_photo, $tmp, 0, 0, 0, 0, 820, 462, self::SIZE, self::PHOTO_BAND_TOP )` into a new 820×462 image (both 1080:608 and 820:462 are ≈1.776, so nothing stretches), then free `$tmp`. Then: a white Polaroid frame 860×600 at (110, 80) rotated −2°, the photo inside it with a 20px margin, tape across its top edge, "No. 041 · Week of Oct 12" handwritten 48px ink centered in the frame's bottom margin, and the school name handwritten centered at the bottom of the square, clear of the frame (assert in a test that the frame's bottom y < the name's top y).
    - Encode with the same code path Editorial uses at the end of `render_png()` (extract that tail into a small private `encode_png( $im )` used by both, without changing what Editorial outputs; the fingerprint proves it).
  - **Who passes the theme.** In `ensure_square( $post_id, $args )`: read `$look = PTK_Newsletter_Look::for_issue( $post_id );`. Pass `'theme' => $look['theme']` into `render_png()`. **Leave `background` as the caller gave it** (the school's current color, spec decision). Append the theme to the cache hash at the call site, only when not Editorial:
    ```php
    $current_hash = PTK_Share_Data::square_inputs_hash( … ) . '|' . $photo_text . $photo_bar
        . ( PTK_Newsletter_Theme::EDITORIAL !== $look['theme'] ? '|' . $look['theme'] : '' );
    ```

- [ ] **Step 4: Look at both squares.** Write them to `/tmp/hm-flat.png` and `/tmp/hm-photo.png` with this Mac's PHP (Playground can't draw type) and look at them with the Read tool. Also draw one with school name "The Parent Teacher Association of Northeast Elementary School, Montclair" and one with ink `#f2d64b` (must darken). Compare with the mockup. Fix before moving on.

- [ ] **Step 5: Tests + fingerprints (squares must still match) + suite. Commit**: "Themes: Hand-made share square + bundled Caveat and Nunito".

---

### Task 9: Settings card, school color wording, Builder line

**Files:**
- Modify: `includes/class-share-settings.php`
- Modify: `assets/css/share-settings.css` (or whichever stylesheet that page enqueues; find it with `grep -n "wp_enqueue_style" includes/class-share-settings.php`)
- Modify: `includes/class-newsletter-builder.php` (the Publish & share line)
- Modify: `assets/js/newsletter-builder.js` (preview iframe fonts)
- Modify: `tests/test-share-settings.php`

- [ ] **Step 1: Failing tests** for a pure helper you add to `PTK_Share_Settings`: `look_choice( $submitted )` returns a valid key, Editorial for anything else:

```php
ptk_test_ok( 'hand-made' === PTK_Share_Settings::look_choice( 'hand-made' ), 'Hand-made accepted' );
ptk_test_ok( 'harbor-navy' === PTK_Share_Settings::look_choice( '<script>' ), 'junk becomes Editorial' );
```

- [ ] **Step 2: The card.** At the top of the form (before "Colors on the Instagram square"), add:
  - `<h2>How should your newsletter look?</h2>` and two radio cards (`name="ptk_nl_theme_default"`, values `harbor-navy` / `hand-made`), each a `<label>` with a full four-sided border, a small preview and the theme's label. The preview is the example newsletter's masthead + announcement rendered by `PTK_Newsletter_Renderer::render()` in that theme with `PTK_Newsletter_Look::school_ink()`, placed in an `<iframe srcdoc="…">` 300px tall, `pointer-events:none`, scaled with `transform:scale(0.5)` inside a clipped box (srcdoc keeps the newsletter's own styles away from the admin page). Load the theme's `fonts_url_page` inside each srcdoc.
  - Under the cards: "New issues use this look. Issues already sent keep theirs."
  - Selected card: `background: var(--ptk-primary-soft)` and border `var(--ptk-primary)` if the page uses the Hub tokens; otherwise the page's existing accent. Keyboard: the radio is focusable; `:focus-visible` outline on the label.
  - `handle_save()`: `update_option( PTK_Newsletter_Look::DEFAULT_OPTION, self::look_choice( … ) )`, with an `ok` message "Saved. New newsletters will look Hand-made." / "… Editorial." only when it changed.
- [ ] **Step 3: Rename the school color.** The "Colors on the Instagram square" section heading becomes "Your school's color". The Background field label becomes `<strong>Your school's color</strong> -- default navy (#1a2f5c)`, followed by `<p class="description">Used for your share pictures and your newsletter: Editorial's headline band, dates and buttons, or Hand-made's handwriting and circled dates.</p>`. The Text field label becomes `<strong>Text on your share picture</strong> -- default white (#ffffff)`. The intro paragraph at the top of the page loses "the two colors on the Instagram square" in favor of "how your newsletter looks, your school's color". Keep every field name, id and option unchanged.
- [ ] **Step 4: Builder line.** On the Publish & share step (find the step 5 markup in `class-newsletter-builder.php`; search for "Publish"), add one quiet line:
  ```php
  $look = $edit_id ? PTK_Newsletter_Look::for_issue( $edit_id ) : PTK_Newsletter_Look::for_new();
  echo '<p class="ptk-nl-look-line">This issue will look ' . esc_html( PTK_Newsletter_Theme::label( $look['theme'] ) ) . '. <a href="' . esc_url( PTK_Share_Settings::url() ) . '">Change how new issues look</a></p>';
  ```
  (Use the settings page's real url helper; find it with `grep -n "function url" includes/class-share-settings.php`. If there is none, use `admin_url( 'edit.php?post_type=pta_knowledge&page=' . PTK_Share_Settings::PAGE_SLUG )` with the real slug constant.)
- [ ] **Step 5: Preview fonts.** In `newsletter-builder.js` `writePreview()`, add a second `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Nunito:wght@400;500;700;800&display=swap">` after the existing one.
- [ ] **Step 6: Tests + suite. Commit**: "Themes: choose your newsletter's look; your school's color".

---

### Task 10: Click through it all, then release

- [ ] **Step 1: Playground, like a person** (Playground `pta-hub-main`, `http://127.0.0.1:9406`, throwaway `zz-login.php`):
  1. Newsletter settings: both preview cards show; pick Hand-made; save; message says so.
  2. Newsletter Builder: start a new issue; the live preview is Hand-made; type in every block; the Publish step says "This issue will look Hand-made."
  3. Publish; open the page: cream paper, handwriting loads (check `document.fonts.check('700 20px Caveat')`), circled dates recolored correctly for today by the relabel script, no horizontal scroll at 375px.
  4. Share panel: copy the email; paste into a file; open it; looks like the mockup. Make the share square (Playground cannot draw type: confirm the panel says so plainly, then draw the same inputs locally per Task 8 Step 4).
  5. Open an older issue (published before the switch) in the Builder: preview is Editorial; re-save; still Editorial navy.
  6. Switch settings back to Editorial; the Hand-made issue keeps its look when reopened and re-saved.
  7. Set the school color to `#b3262e`; a new Editorial issue is red; the Hand-made issue's ink stays what it was saved with.
  8. As a contributor-role user (create one; log in as them via a second `zz-` script), save a Hand-made issue: the page keeps its inline styles (the save path bypasses kses only for this trusted write; check it still does).
  9. Delete every `zz-*` file.
- [ ] **Step 2: Check the eleven schools' colors.** In Lucas's Chrome (ask which browser), open Newsletter settings on each of the eleven sites (Council + ten schools) and note any "Your school's color" that is not `#1a2f5c`. Report the list to Lucas: those schools' next Editorial issue will be in that color.
- [ ] **Step 3: Release 4.34.0.** Bump `Version:` and `PTK_VERSION` in `pta-knowledge-hub.php` to `4.34.0`; prepend a plain-English changelog entry to `update-info.json` (same style as 4.33.x: what families and volunteers see, then "Fixed, and older than this:" items if any); run the suite; build the zip from the repo root:
  ```bash
  cd "/Users/lucas/apps/PTA/PTA HUB" && rm -f pta-knowledge-hub.zip && zip -rq pta-knowledge-hub.zip pta-knowledge-hub -x "pta-knowledge-hub/tests/*" -x "*.DS_Store" -x "*/node_modules/*" -x "pta-knowledge-hub/.omc/*" -x "pta-knowledge-hub/.impeccable/*" -x "*/zz-*" -x "pta-knowledge-hub/docs/*" && unzip -l pta-knowledge-hub.zip | grep -c "tests/\|/docs/\|zz-\|impeccable"
  ```
  Expected: `0`. Confirm the four new font files are inside the zip. Commit (`pta-knowledge-hub.php`, `update-info.json`), hand Lucas the zip with `SendUserFile`. **Do not upload or push**; both are Lucas's call.

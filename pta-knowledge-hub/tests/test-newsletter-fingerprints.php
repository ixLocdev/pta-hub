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
require __DIR__ . '/../includes/class-newsletter-theme.php';
require __DIR__ . '/../includes/class-newsletter-handmade.php';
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

// Passing the default look explicitly must change nothing.
$GLOBALS['ptk_fp_look'] = array( 'theme' => 'harbor-navy', 'ink' => '#1a2f5c' );
foreach ( $fixtures as $name => $blocks ) {
    $blocks = PTK_Newsletter_Data::sanitize_blocks( $blocks );
    ptk_test_ok( hash( 'sha256', PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, ptk_fp_look() ) ) ) === $prints[ "page:$name" ], "explicit Editorial+navy page equals default: $name" );
    ptk_test_ok( hash( 'sha256', PTK_Newsletter_Email::generate( $blocks, array_merge( $email_opts, ptk_fp_look() ) ) ) === $prints[ "email:$name" ], "explicit Editorial+navy email equals default: $name" );
}
unset( $GLOBALS['ptk_fp_look'] );

// School-color fingerprints (Editorial in red and in pale yellow). Recorded
// by --record-colors once the renders have been looked at; until the file
// exists this loop has nothing to check. Written to /tmp for a visual check.
$color_file   = __DIR__ . '/fixtures/editorial-color-fingerprints.json';
$color_prints = array();
$color_pages  = array();
foreach ( array( 'red' => '#b3262e', 'pale' => '#f2d64b' ) as $cname => $ink ) {
    foreach ( $fixtures as $name => $blocks ) {
        $blocks = PTK_Newsletter_Data::sanitize_blocks( $blocks );
        $look   = array( 'theme' => 'harbor-navy', 'ink' => $ink );
        $page   = PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, $look ) );
        $color_prints[ "page:$name:$cname" ]  = hash( 'sha256', $page );
        $color_prints[ "email:$name:$cname" ] = hash( 'sha256', PTK_Newsletter_Email::generate( $blocks, array_merge( $email_opts, $look ) ) );
        if ( 'all-blocks' === $name ) {
            $color_pages[ $cname ] = $page;
        }
    }
}
$fonts_page = PTK_Newsletter_Theme::get( 'harbor-navy' )['fonts_url_page'];
foreach ( $color_pages as $cname => $page ) {
    file_put_contents( "/tmp/ptk-$cname.html", '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="' . htmlspecialchars( $fonts_page ) . '"></head><body style="margin:0">' . $page . '</body></html>' );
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

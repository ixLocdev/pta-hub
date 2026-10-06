<?php
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/../includes/class-focal-point.php';
require __DIR__ . '/../includes/class-share-color.php';
require __DIR__ . '/../includes/class-share-text.php';
require __DIR__ . '/../includes/class-newsletter-theme.php';
require __DIR__ . '/../includes/class-newsletter-handmade.php';
require __DIR__ . '/../includes/class-newsletter-data.php';
require __DIR__ . '/../includes/class-newsletter-renderer.php';

$blocks = PTK_Newsletter_Data::sanitize_blocks( json_decode( file_get_contents( __DIR__ . '/fixtures/newsletter-all-blocks.json' ), true ) );

// Same opts as the fingerprint harness.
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

$html = PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c' ) ) );

ptk_test_ok( false !== strpos( $html, 'Caveat' ), 'handwriting font used' );
ptk_test_ok( false !== strpos( $html, '#f4f1ea' ), 'cream paper' );
ptk_test_ok( false === strpos( $html, 'Libre Franklin' ), 'no Editorial sans' );
ptk_test_ok( false === strpos( $html, '§' ), 'no § marks in Hand-made' );
ptk_test_ok( false === strpos( $html, '&#8470;' ) && false === strpos( $html, '№' ), 'no numero sign (Caveat has no glyph)' );
ptk_test_ok( false !== strpos( $html, 'Newsletter No. 041' ), 'issue line says No.' );
ptk_test_ok( 0 === preg_match( '/border-(left|right)\s*:/i', $html ), 'no one-sided borders' );
foreach ( array( 'header', 'announcement', 'events', 'featured', 'story_cards', 'quick_notes', 'footer' ) as $b ) {
    ptk_test_ok( false !== strpos( $html, 'data-ptk-block="' . $b . '"' ), "Builder highlight hook kept: $b" );
}
ptk_test_ok( substr_count( $html, 'data-event-numeral' ) === 4 && substr_count( $html, 'data-event-date=' ) === 4, 'relabel hooks on every event' );
ptk_test_ok( false !== strpos( $html, 'border:2px solid currentColor' ), 'circle ring follows the numeral color' );
ptk_test_ok( false !== strpos( $html, 'data-timeline-date="2026-10-12"' ), 'timeline relabel hooks kept' );
ptk_test_ok( false !== strpos( $html, 'data-ptk-numeral=' ), 'relabel colors passed for Hand-made' );

// Anchors and the email's section list do not depend on the look.
PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, array( 'theme' => 'harbor-navy' ) ) );
$editorial_sections = PTK_Newsletter_Renderer::last_sections();
PTK_Newsletter_Renderer::render( $blocks, array_merge( $page_opts, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c' ) ) );
ptk_test_ok( $editorial_sections === PTK_Newsletter_Renderer::last_sections(), 'last_sections() identical between themes' );
ptk_test_ok( count( $editorial_sections ) > 0, 'there are sections to compare' );
foreach ( $editorial_sections as $s ) {
    ptk_test_ok( false !== strpos( $html, 'id="' . $s['id'] . '"' ), 'anchor present in Hand-made: ' . $s['id'] );
}
ptk_test_ok( false !== strpos( $html, 'Top story' ), 'the featured label is on the Polaroid' );
ptk_test_ok( false === strpos( $html, '>' . 'Meet our new crossing guard' . '</figcaption>' ), 'alt text is never a caption' );
ptk_test_done();

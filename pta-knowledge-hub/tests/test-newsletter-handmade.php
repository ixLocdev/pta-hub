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

// Long unbroken words wrap instead of clipping.
$long   = str_repeat( 'W', 40 );
$long_h = PTK_Newsletter_Renderer::render( array(
    array( 'type' => 'announcement', 'data' => array( 'headline' => $long ) ),
    array( 'type' => 'events', 'data' => array( 'rows' => array( array( 'date' => '2026-10-20', 'title' => $long, 'desc' => '' ), array( 'date' => '', 'title' => 'No date', 'desc' => '' ) ) ) ),
), array_merge( $page_opts, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c' ) ) );
ptk_test_ok( false !== strpos( $long_h, $long ), 'long text rendered' );
ptk_test_ok( false !== strpos( $long_h, 'overflow-wrap:anywhere;word-break:break-word;' ), 'sections wrap long words' );
ptk_test_ok( false !== strpos( $long_h, '<div style="min-width:0;"><span data-event-date' ), 'event text column can shrink' );
ptk_test_ok( 1 === substr_count( $long_h, '>?</span>' ), 'undated event shows ? in the circle' );
ptk_test_ok( false !== strpos( $long_h, 'color:#111111;background:#ffd23f' ) || false !== strpos( $long_h, 'color:#2a2a2a;background:#ffd23f' ), 'text on tape uses the dark text color' );

// Past chips match what the relabel script paints.
ptk_test_ok( false !== strpos( $html, 'color:#4a4a4a;background:#e6e3dc;' ), 'past chip uses relabel colors' );

// A card with only a half link renders nothing; greeting is not a <p>.
$mixed = PTK_Newsletter_Renderer::render( array(
    array( 'type' => 'header', 'data' => array( 'school_name' => 'X PTA', 'greeting' => 'Hi families' ) ),
    array( 'type' => 'story_cards', 'data' => array( 'cards' => array(
        array( 'link_url' => 'https://example.org/x' ),
        array( 'heading' => 'Real card' ),
    ) ) ),
), array_merge( $page_opts, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c' ) ) );
ptk_test_ok( 1 === substr_count( $mixed, 'Real card' ) && 1 === substr_count( $mixed, 'box-shadow:0 2px 8px rgba(0,0,0,0.08)' ), 'empty story card skipped' );
ptk_test_ok( false === strpos( $mixed, '<p' ), 'no <p> in the Hand-made greeting' );
$hand_multi = PTK_Newsletter_Renderer::render(
    PTK_Newsletter_Data::sanitize_blocks( array( array( 'type' => 'events', 'data' => array( 'rows' => array(
        array( 'date' => '2026-11-16', 'end' => '2026-11-18', 'title' => 'Book Fair', 'desc' => '' ),
    ) ) ) ) ),
    array_merge( $page_opts, array( 'theme' => 'hand-made', 'ink' => '#1a2f5c', 'today' => '2026-11-17' ) )
);
ptk_test_ok( strpos( $hand_multi, 'data-event-end="2026-11-18"' ) !== false && strpos( $hand_multi, '>Past<' ) === false, 'hand-made: an event still running carries its last day and is not Past' );

ptk_test_done();

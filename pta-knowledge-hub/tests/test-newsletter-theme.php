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


// Short school name for the Hand-made sign-off.
foreach ( array(
    'Northeast Elementary PTA'     => 'Northeast',
    'PTA of Lincoln Elementary'    => 'Lincoln',
    "Lincoln PTA's"                => 'Lincoln',
    'Lincoln School District PTA'  => 'Lincoln District',
    'School of the Arts'           => 'Arts',
    'The Grove Elementary School PTO' => 'Grove',
    '  Oak   Park  PTSA '          => 'Oak Park',
    'PTA'                          => 'PTA',
    'Parent Teacher Association'   => 'Parent Teacher Association',
    ''                             => '',
) as $in => $want ) {
    ptk_test_ok( PTK_Newsletter_Theme::short_school_name( $in ) === $want, "short_school_name('$in') = '$want'" );
}
ptk_test_done();

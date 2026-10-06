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

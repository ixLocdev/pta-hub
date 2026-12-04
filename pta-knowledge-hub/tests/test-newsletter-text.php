<?php
// Story text typed as plain words: paragraphs, bullets and links (4.39.1).
// Run: php pta-knowledge-hub/tests/test-newsletter-text.php
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/../includes/class-newsletter-text.php';

function eqt( $got, $want, $name ) {
    ptk_test_ok( $got === $want, $name . ( $got === $want ? '' : "\n      want: $want\n      got:  $got" ) );
}
$T = 'PTK_Newsletter_Text';

// Unchanged cases (old issues must render byte-for-byte as before).
eqt( $T::to_html( 'Come find a book in the gym.' ), 'Come find a book in the gym.', 'one plain line is unchanged' );
eqt( $T::to_html( 'Read <strong>this</strong> and <a href="https://x.org">that</a>.' ), 'Read <strong>this</strong> and <a href="https://x.org">that</a>.', 'inline HTML already typed is unchanged' );
eqt( $T::to_html( "<p>One</p>\n\n<p>Two</p>" ), "<p>One</p>\n\n<p>Two</p>", 'block HTML already typed is left exactly as it is' );
eqt( $T::to_html( '' ), '', 'empty stays empty' );

// Paragraphs and line breaks.
eqt( $T::to_html( "First paragraph.\n\nSecond paragraph." ),
    '<p style="margin:0 0 12px;">First paragraph.</p><p style="margin:0;">Second paragraph.</p>',
    'a blank line starts a new paragraph; the last has no bottom gap' );
eqt( $T::to_html( "Line one\nLine two" ), 'Line one<br>Line two', 'a single line break stays a break' );
eqt( $T::to_html( "One.\r\n\r\n\r\nTwo." ), '<p style="margin:0 0 12px;">One.</p><p style="margin:0;">Two.</p>', 'Windows line ends and extra blank lines are fine' );

// Bullets.
eqt( $T::to_html( "What to bring:\n- a water bottle\n* sneakers\n• a snack" ),
    '<p style="margin:0 0 12px;">What to bring:</p><ul style="margin:0;padding-left:22px;"><li style="margin:0 0 4px;">a water bottle</li><li style="margin:0 0 4px;">sneakers</li><li style="margin:0 0 4px;">a snack</li></ul>',
    '"- ", "* " and "• " lines become one bulleted list' );
eqt( $T::to_html( "-5 degrees tomorrow" ), '-5 degrees tomorrow', 'a dash with no space is not a bullet' );
eqt( $T::to_html( "**Bold start** of a line" ), '<strong>Bold start</strong> of a line', '**words** is bold, not a bullet' );

// Links.
eqt( $T::to_html( 'Sign up at https://example.org/fair.' ), 'Sign up at <a href="https://example.org/fair">https://example.org/fair</a>.', 'a web address becomes a link; the full stop stays outside' );
eqt( $T::to_html( 'See www.example.org today' ), 'See <a href="https://www.example.org">www.example.org</a> today', 'www. addresses get https://' );
eqt( $T::to_html( 'Email office@school.org with questions' ), 'Email <a href="mailto:office@school.org">office@school.org</a> with questions', 'an email address becomes a mailto link' );
eqt( $T::to_html( 'Fill out [the form](https://forms.example.org/a?b=1) by Friday' ), 'Fill out <a href="https://forms.example.org/a?b=1">the form</a> by Friday', '[words](link) shows only the words' );
eqt( $T::to_html( 'Write to [the office](office@school.org)' ), 'Write to <a href="mailto:office@school.org">the office</a>', '[words](email) becomes a mailto link' );
eqt( $T::to_html( 'Bad [link](javascript:alert(1))' ), 'Bad [link](javascript:alert(1))', 'a script link is not made into a link' );
eqt( $T::to_html( 'Already <a href="https://x.org">https://x.org</a> linked' ), 'Already <a href="https://x.org">https://x.org</a> linked', 'an address inside an existing link is not linked twice' );
eqt( $T::to_html( '(see https://x.org/a)' ), '(see <a href="https://x.org/a">https://x.org/a</a>)', 'a closing bracket after an address stays outside' );

// Inline mode (text inside a <p>).
eqt( $T::to_html( "Hi families,\n\nWelcome back!\n- not a list", false ), 'Hi families,<br><br>Welcome back!<br>- not a list', 'inline mode: breaks only, no paragraphs or lists' );
eqt( $T::to_html( 'Call office@school.org', false ), 'Call <a href="mailto:office@school.org">office@school.org</a>', 'inline mode still links addresses' );

// Teaser words.
eqt( $T::to_plain( 'Fill out [the form](https://x.org) **now**' ), 'Fill out the form now', 'teasers keep only the words' );

// Everything mixed, the way an AI answer or a pasted email arrives.
$mixed = "The book fair is back!\n\nYou can help:\n- set up on Monday\n- run a register (sign up at https://x.org/s)\n\nQuestions? Email bookfair@school.org.";
$h = $T::to_html( $mixed );
ptk_test_ok( 3 === substr_count( $h, '<p ' ) && 1 === substr_count( $h, '<ul ' ) && 2 === substr_count( $h, '<li ' ), 'mixed text: paragraphs around one list' );
ptk_test_ok( false !== strpos( $h, '<a href="https://x.org/s">https://x.org/s</a>)' ) && false !== strpos( $h, '<a href="mailto:bookfair@school.org">bookfair@school.org</a>.' ), 'mixed text: both addresses linked' );

ptk_test_done();

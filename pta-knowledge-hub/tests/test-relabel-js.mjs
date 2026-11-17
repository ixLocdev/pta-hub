// Node unit test for assets/js/newsletter-relabel.js's pure ptkRelabelForDate().
//
// Asserts the SAME cases as tests/test-newsletter-dates.php (the PHP port
// this file mirrors), including the Monday today=2026-06-22 cases and the
// Sunday today=2026-06-28 cases, so the JS relabel logic is proven to agree
// with PTK_Newsletter_Data::relabel_for_date() bucket-for-bucket.
//
// Run: node pta-knowledge-hub/tests/test-relabel-js.mjs

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire( import.meta.url );
const __dirname = path.dirname( fileURLToPath( import.meta.url ) );

const { ptkRelabelForDate } = require( path.join( __dirname, '..', 'assets', 'js', 'newsletter-relabel.js' ) );

let failed = false;

function ok( cond, label ) {
    if ( cond ) {
        console.log( '  ok  - ' + label );
    } else {
        console.log( '  FAIL- ' + label );
        failed = true;
    }
}

// today = 2026-06-22 is a Monday.
const today = '2026-06-22';
ok( ptkRelabelForDate( '2026-06-20', today ) === 'past', 'past date' );
ok( ptkRelabelForDate( '2026-06-25', today ) === 'this-week', 'this week' );
ok( ptkRelabelForDate( '2026-06-30', today ) === 'next-week', 'next week' );
ok( ptkRelabelForDate( '2026-07-20', today ) === 'upcoming', 'further out' );

// Non-Monday today exercises the Monday-offset math. 2026-06-28 is a
// Sunday, so its week is Mon 2026-06-22 .. Sun 2026-06-28.
const sunday = '2026-06-28';
ok( ptkRelabelForDate( '2026-06-27', sunday ) === 'past', 'sunday today: same-week earlier day is past' );
ok( ptkRelabelForDate( '2026-06-28', sunday ) === 'this-week', 'sunday today: itself is this-week' );
ok( ptkRelabelForDate( '2026-06-29', sunday ) === 'next-week', 'sunday today: next monday is next-week' );

// Mid-week today (2026-06-24 is a Wednesday), week Mon 06-22 .. Sun 06-28.
const wednesday = '2026-06-24';
ok( ptkRelabelForDate( '2026-06-28', wednesday ) === 'this-week', 'wednesday today: sunday end of week is this-week' );
ok( ptkRelabelForDate( '2026-06-29', wednesday ) === 'next-week', 'wednesday today: next monday is next-week' );

// Extra: malformed / non-string input degrades to 'upcoming', matching the
// PHP parse_date() -> null -> 'upcoming' fallback.
ok( ptkRelabelForDate( '', today ) === 'upcoming', 'blank event date -> upcoming' );
ok( ptkRelabelForDate( 'not-a-date', today ) === 'upcoming', 'garbage event date -> upcoming' );
ok( ptkRelabelForDate( '2026-06-25', 'garbage' ) === 'upcoming', 'garbage today -> upcoming' );

// ptkIsPast(): the timeline and event-row fade rule -- past by whole day,
// the same bucket rule as the pills, so the two can never disagree.
const { ptkIsPast } = require( path.join( __dirname, '..', 'assets', 'js', 'newsletter-relabel.js' ) );
ok( ptkIsPast( '2026-09-14', '2026-09-15' ) === true,  'yesterday is past' );
ok( ptkIsPast( '2026-09-15', '2026-09-15' ) === false, 'today is not past' );
ok( ptkIsPast( '2026-09-16', '2026-09-15' ) === false, 'tomorrow is not past' );
ok( ptkIsPast( '', '2026-09-15' ) === false,           'no date is never past' );
ok( ptkIsPast( 'nope', '2026-09-15' ) === false,       'garbage date is never past' );

// ptkRowLook(): a school-colored wrapper's colors win; no wrapper means navy.
const { ptkRowLook } = require( path.join( __dirname, '..', 'assets', 'js', 'newsletter-relabel.js' ) );
const wrapAttrs = { 'data-ptk-numeral': '#b3262e', 'data-ptk-tag-bg': '#f7e3e4', 'data-ptk-tag-color': '#b3262e', 'data-ptk-past-numeral': '#6b6b6b' };
const wrappedRow = { closest: ( sel ) => ( sel === '[data-ptk-numeral]' ? { getAttribute: ( k ) => wrapAttrs[ k ] || null } : null ) };
const bareRow = { closest: () => null };
ok( ptkRowLook( wrappedRow, false ).numeral === '#b3262e', 'wrapper color: a normal row takes the school color' );
ok( ptkRowLook( wrappedRow, false ).tagBg === '#f7e3e4', 'wrapper color: tag background too' );
ok( ptkRowLook( bareRow, false ).numeral === '#1a2f5c', 'no wrapper: normal row stays navy' );
ok( ptkRowLook( bareRow, true ).numeral === '#6b6b6b', 'no wrapper: past row stays grey' );

// An event over several days: the same cases as test-newsletter-dates.php.
ok( ptkRelabelForDate( '2026-11-16', '2026-11-17', '2026-11-18' ) === 'this-week', 'several days: running, not past' );
ok( ptkRelabelForDate( '2026-11-16', '2026-11-18', '2026-11-18' ) === 'this-week', 'several days: the last day is not past' );
ok( ptkRelabelForDate( '2026-11-16', '2026-11-19', '2026-11-18' ) === 'past', 'several days: past the day after' );
ok( ptkRelabelForDate( '2026-11-16', '2026-11-17', null ) === 'past', 'no last day: past as before' );
ok( ptkRelabelForDate( '2026-11-16', '2026-11-17', 'nope' ) === 'past', 'garbage last day is ignored' );
ok( ptkRelabelForDate( '2026-11-23', '2026-11-17', '2026-11-25' ) === 'next-week', 'several days, not started: by its first day' );
ok( ptkIsPast( '2026-11-16', '2026-11-17', '2026-11-18' ) === false, 'several days: a running row does not fade' );

if ( failed ) {
    console.log( 'FAILED' );
    process.exit( 1 );
} else {
    console.log( 'PASSED' );
    process.exit( 0 );
}

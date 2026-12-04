// Node test for assets/js/newsletter-format.js: what the Bold / Link /
// Bullets buttons do to a story box's text and selection.
// Run: node pta-knowledge-hub/tests/test-newsletter-format.mjs

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire( import.meta.url );
const __dirname = path.dirname( fileURLToPath( import.meta.url ) );
const { ptkNlFormat, ptkNlFormatAddress } = require( path.join( __dirname, '..', 'assets', 'js', 'newsletter-format.js' ) );

let failed = false;
function eq( got, want, name ) {
    const pass = JSON.stringify( got ) === JSON.stringify( want );
    console.log( ( pass ? '  ok  - ' : '  FAIL- ' ) + name + ( pass ? '' : ' -- want ' + JSON.stringify( want ) + ', got ' + JSON.stringify( got ) ) );
    if ( ! pass ) {
        failed = true;
    }
}
// Select a word in a text: [start, end] of its first appearance.
const at = ( text, word ) => [ text.indexOf( word ), text.indexOf( word ) + word.length ];

// ── Bold ──
let t = 'Bring a snack please';
eq( ptkNlFormat( 'bold', t, ...at( t, 'snack' ) ), { value: 'Bring a **snack** please', start: 10, end: 15 }, 'bold wraps the selection and keeps it selected' );
eq( ptkNlFormat( 'bold', 'Bring a **snack** please', 10, 15 ), { value: 'Bring a snack please', start: 8, end: 13 }, 'bold again takes the marks off' );
eq( ptkNlFormat( 'bold', 'Bring a **snack** please', 8, 17 ), { value: 'Bring a snack please', start: 8, end: 13 }, 'bold on a selection that includes the marks takes them off' );
eq( ptkNlFormat( 'bold', t, 8, 14 ), { value: 'Bring a **snack** please', start: 10, end: 15 }, 'a trailing space stays outside the marks' );
eq( ptkNlFormat( 'bold', 'Hi ', 3, 3 ), { value: 'Hi ****', start: 5, end: 5 }, 'nothing selected: cursor lands between the marks' );

// ── Bullets ──
t = 'What to bring:\nwater\nsneakers';
eq( ptkNlFormat( 'bullets', t, t.indexOf( 'water' ), t.length ).value, 'What to bring:\n- water\n- sneakers', 'bullets on two selected lines' );
eq( ptkNlFormat( 'bullets', 'What to bring:\n- water\n- sneakers', 16, 33 ).value, 'What to bring:\nwater\nsneakers', 'bullets again takes them off' );
eq( ptkNlFormat( 'bullets', 'water', 2, 2 ), { value: '- water', start: 4, end: 4 }, 'a cursor bullets its own line and stays on its word' );
eq( ptkNlFormat( 'bullets', 'One\n\nTwo', 0, 8 ).value, '- One\n\n- Two', 'a blank line between lines stays blank' );
eq( ptkNlFormat( 'bullets', 'a\n- b', 0, 5 ).value, '- a\n- b', 'a mix becomes all bullets, no double dashes' );

// ── Link ──
t = 'Fill out the form by Friday';
eq( ptkNlFormat( 'link', t, ...at( t, 'the form' ), 'https://x.org/f' ).value, 'Fill out [the form](https://x.org/f) by Friday', 'link wraps the words' );
eq( ptkNlFormat( 'link', t, ...at( t, 'the form' ), 'office@school.org' ).value, 'Fill out [the form](office@school.org) by Friday', 'an email address works' );
eq( ptkNlFormat( 'link', 'Email ', 6, 6, 'mailto:office@school.org' ).value, 'Email [office@school.org](office@school.org)', 'nothing selected: the address is the words' );
eq( ptkNlFormat( 'link', t, 0, 4, 'not a link' ), null, 'something that is not an address is refused' );
eq( [ ptkNlFormatAddress( 'www.x.org' ), ptkNlFormatAddress( 'x.org/fair' ), ptkNlFormatAddress( 'javascript:alert(1)' ) ], [ 'https://www.x.org', 'https://x.org/fair', '' ], 'www. and bare domains get https://, scripts are refused' );

console.log( failed ? 'FAILED' : 'PASSED' );
process.exit( failed ? 1 : 0 );

// Node test for assets/js/newsletter-summary.js: the SAME cases as the PHP
// side (tests/test-builder-copy.php), from one shared fixture, so the live
// summary in the browser and the one PHP prints on load always agree.
//
// Run: node pta-knowledge-hub/tests/test-newsletter-summary.mjs

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { readFileSync } from 'fs';
import path from 'path';

const require = createRequire( import.meta.url );
const __dirname = path.dirname( fileURLToPath( import.meta.url ) );
const { ptkNlSectionSummary } = require( path.join( __dirname, '..', 'assets', 'js', 'newsletter-summary.js' ) );
const cases = JSON.parse( readFileSync( path.join( __dirname, 'fixtures', 'section-summaries.json' ), 'utf8' ) );

let failed = false;
for ( const [ type, data, want ] of cases ) {
    const got = ptkNlSectionSummary( type, data );
    if ( got === want ) {
        console.log( '  ok  - summary ' + type + ': "' + want + '"' );
    } else {
        console.log( '  FAIL- summary ' + type + ': want "' + want + '", got "' + got + '"' );
        failed = true;
    }
}
console.log( failed ? 'FAILED' : 'PASSED' );
process.exit( failed ? 1 : 0 );

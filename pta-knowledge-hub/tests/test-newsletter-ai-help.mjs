// Node test for assets/js/newsletter-ai-help.js: the prompt we hand the
// volunteer, and reading the AI's answer back into story fields. Answers
// below are shaped like what ChatGPT, Claude and Grok really send back:
// bold keys, bullets, code fences, "blank" placeholders, or no format at all.
//
// Run: node pta-knowledge-hub/tests/test-newsletter-ai-help.mjs

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire( import.meta.url );
const __dirname = path.dirname( fileURLToPath( import.meta.url ) );
const { ptkNlAiPrompt, ptkNlAiParse } = require( path.join( __dirname, '..', 'assets', 'js', 'newsletter-ai-help.js' ) );

let failed = false;
function ok( cond, name ) {
    console.log( ( cond ? '  ok  - ' : '  FAIL- ' ) + name );
    if ( ! cond ) {
        failed = true;
    }
}
function eq( got, want, name ) {
    const pass = JSON.stringify( got ) === JSON.stringify( want );
    ok( pass, name + ( pass ? '' : ' -- want ' + JSON.stringify( want ) + ', got ' + JSON.stringify( got ) ) );
}

// ── Prompt ──
const today = new Date( 2026, 11, 3 );
const p1 = ptkNlAiPrompt( 'email', 'hi all!! book fair next thurs in the gym', today );
ok( p1.includes( 'hi all!! book fair next thurs in the gym' ), 'email prompt carries the pasted text' );
ok( /child's name/i.test( p1 ), 'prompt asks to leave out children\'s names' );
ok( p1.includes( 'HEADLINE:' ) && p1.includes( 'STORY:' ) && p1.includes( 'DATE:' ), 'prompt spells out the reply format' );
ok( p1.includes( 'December 3, 2026' ), 'prompt says today\'s date so "next Thursday" resolves' );
const p2 = ptkNlAiPrompt( 'flyer', '', today );
ok( /attached/i.test( p2 ) && /flyer/i.test( p2 ), 'flyer prompt points at the attached picture' );
ok( ! p2.includes( '<<<' ), 'flyer prompt with no note has no empty quote block' );
const p3 = ptkNlAiPrompt( 'flyer', 'Book fair flyer', today );
ok( p3.includes( 'Book fair flyer' ), 'flyer prompt carries the volunteer\'s note' );

// ── Parse: the clean case ──
const clean = [
    'LABEL: Book fair',
    'HEADLINE: The book fair is back on Thursday, Dec 10.',
    'STORY: Come find a new favorite in the gym from 3 to 6 PM.',
    '',
    'Every purchase helps our classroom libraries.',
    'BUTTON WORDS: Volunteer at the fair',
    'BUTTON LINK: https://example.org/fair',
    'DATE: 2026-12-10',
    'EVENT NAME: Book Fair'
].join( '\n' );
eq( ptkNlAiParse( clean ), {
    ok: true,
    eyebrow: 'Book fair',
    headline: 'The book fair is back on Thursday, Dec 10.',
    body: 'Come find a new favorite in the gym from 3 to 6 PM.\n\nEvery purchase helps our classroom libraries.',
    link_text: 'Volunteer at the fair',
    link_url: 'https://example.org/fair',
    date: '2026-12-10',
    event: 'Book Fair',
    note: ''
}, 'clean answer fills every part, story keeps its paragraph break' );

// ── Parse: markdown-ish answers ──
const fancy = [
    'Here you go!',
    '```',
    '**LABEL:** Picture day',
    '**HEADLINE:** "Smile! Picture day is Tuesday."',
    '- **STORY:** Wear your best grin.',
    '**BUTTON WORDS:** (blank)',
    '**BUTTON LINK:** [order online](https://photos.example.com/order)',
    '**DATE:** none',
    '**EVENT NAME:** N/A',
    '```'
].join( '\n' );
const f = ptkNlAiParse( fancy );
eq( [ f.ok, f.eyebrow, f.headline, f.body ], [ true, 'Picture day', 'Smile! Picture day is Tuesday.', 'Wear your best grin.' ], 'bold keys, bullets, quotes and code fences are ignored' );
eq( [ f.link_text, f.link_url, f.date, f.event ], [ '', 'https://photos.example.com/order', '', '' ], '"(blank)", "none", "N/A" mean empty; a markdown link gives its address' );

// ── Parse: lower-case keys and a mailto ──
const lower = 'headline: Lost and found closes Friday\nstory: Check the bins by the office.\nbutton link: mailto:office@school.org\ndate: Friday';
const l = ptkNlAiParse( lower );
eq( [ l.ok, l.headline, l.link_url, l.date ], [ true, 'Lost and found closes Friday', 'office@school.org', '' ], 'lower-case keys work, mailto: is shown as the address, a non-ISO date is dropped' );

// ── Parse: no format at all ──
const loose = 'The book fair is next week! Come by the gym.\n\nThanks, PTA';
eq( ptkNlAiParse( loose ), {
    ok: false,
    eyebrow: '', headline: '', body: 'The book fair is next week! Come by the gym.\n\nThanks, PTA',
    link_text: '', link_url: '', date: '', event: '', note: ''
}, 'an answer with no format goes whole into the story, flagged' );

eq( ptkNlAiParse( '   ' ).ok, false, 'an empty answer is not ok' );
eq( ptkNlAiParse( '   ' ).body, '', 'an empty answer fills nothing' );

// ── 4.39.1: story formatting survives the trip ──
ok( p1.includes( '[words](' ) && p1.includes( 'start each line with "- "' ), 'prompt asks for "- " bullets and [words](link) links' );
const listy = [
    'LABEL: Book fair',
    'HEADLINE: The book fair is back',
    'STORY: Here is what to know:',
    '- Date: Thursday at 3',
    '- Where: the gym',
    '',
    'Questions? Write to [the fair team](fair@school.org).',
    'BUTTON WORDS: Sign up',
    'BUTTON LINK: https://example.org/s',
    'DATE: 2026-12-10',
    'EVENT NAME: Book Fair'
].join( '\n' );
const ly = ptkNlAiParse( listy );
eq( ly.body, 'Here is what to know:\n- Date: Thursday at 3\n- Where: the gym\n\nQuestions? Write to [the fair team](fair@school.org).', 'bullets, a "- Date:" story line and a [words](link) stay in the story' );
eq( [ ly.date, ly.link_url ], [ '2026-12-10', 'https://example.org/s' ], 'the real DATE and BUTTON LINK lines still fill their boxes' );

// ── 4.40.1: stale dates, tracker links, deadlines ──
// A real paste: the order deadline had passed, and the form link was wrapped
// in an email tracker. ChatGPT quietly rewrote it as a recap and dropped both.
const tracked = 'Order here:\nhttps://tcrwjf7m.r.us-east-1.awstrack.me/L0/https:%2F%2Fforms.gle%2FEQbDiPMGumXPr4cV6/2/010001a1ccaf06bb-b5ad6c3f/hX1IWhZ4AIDWww7ovpNyN8ET5hA=473';
const pt = ptkNlAiPrompt( 'email', tracked, new Date( 2026, 11, 8 ) );
ok( pt.includes( 'https://forms.gle/EQbDiPMGumXPr4cV6' ), 'an awstrack.me tracker link reaches the AI as the real address' );
ok( ! /awstrack/.test( pt ), 'the tracker address is gone from the prompt' );
ok( /NOTE:/.test( pt ) && /already passed/i.test( pt ), 'prompt asks for a NOTE when a date has already passed' );
ok( /still write/i.test( pt ), 'prompt says to still write the story as given, not turn it into a recap' );
ok( /last day to (sign up|order)/i.test( pt ), 'DATE line covers a last day to sign up or order' );

const unwrap = [
    [ 'https://www.google.com/url?q=https://example.org/fair%3Fa%3D1&sa=D&ust=1', 'https://example.org/fair?a=1', 'Google redirect' ],
    [ 'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.org%2Fpies&data=05%7C01', 'https://example.org/pies', 'Outlook safe link' ],
    [ 'https://urldefense.com/v3/__https://example.org/signup__;!!abc$', 'https://example.org/signup', 'urldefense' ]
];
unwrap.forEach( ( [ wrapped, real, name ] ) => {
    const pw = ptkNlAiPrompt( 'email', 'See ' + wrapped + ' today', new Date( 2026, 11, 8 ) );
    ok( pw.includes( 'See ' + real + ' today' ), name + ' is unwrapped to the real address' );
} );
const plainLink = ptkNlAiPrompt( 'email', 'See https://example.org/a?b=c, thanks', new Date( 2026, 11, 8 ) );
ok( plainLink.includes( 'See https://example.org/a?b=c, thanks' ), 'an ordinary link is left exactly as it was' );

const stale = [
    'LABEL: Fifth grade fundraiser',
    'HEADLINE: Order a pie for the fifth grade',
    'STORY: Order fresh pies from Treelicious Orchards.',
    'BUTTON WORDS: Order a pie',
    'BUTTON LINK: https://tcrwjf7m.r.us-east-1.awstrack.me/L0/https:%2F%2Fforms.gle%2FEQbDiPMGumXPr4cV6/2/0100',
    'DATE: 2026-11-19',
    'EVENT NAME: Pie orders due',
    'NOTE: The last day to order, November 19, has already passed.',
    'Check with the fifth grade team.'
].join( '\n' );
const st = ptkNlAiParse( stale );
eq( st.note, 'The last day to order, November 19, has already passed. Check with the fifth grade team.', 'the NOTE comes back whole, and stays out of the story' );
eq( st.body, 'Order fresh pies from Treelicious Orchards.', 'the story has no NOTE in it' );
eq( st.link_url, 'https://forms.gle/EQbDiPMGumXPr4cV6', 'a tracker link the AI copied anyway is unwrapped in the link box' );
eq( ptkNlAiParse( clean.replace( 'EVENT NAME: Book Fair', 'EVENT NAME: Book Fair\nNOTE: blank' ) ).note, '', 'NOTE: blank means no note' );

console.log( failed ? 'FAILED' : 'PASSED' );
process.exit( failed ? 1 : 0 );

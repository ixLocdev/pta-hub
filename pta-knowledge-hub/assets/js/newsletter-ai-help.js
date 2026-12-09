/**
 * "Get help from your AI" (4.39.0; story formatting 4.39.1): the two pure pieces.
 *
 *   ptkNlAiPrompt(kind, text, today) -- the prompt the volunteer copies into
 *     their own ChatGPT / Claude / Grok. kind is 'email' or 'flyer'.
 *   ptkNlAiParse(reply) -- reads the AI's answer back into story fields.
 *
 * Nothing here talks to any AI: the plugin never sends anything anywhere.
 * The volunteer carries the prompt over and the answer back. See
 * docs/superpowers/specs/2026-12-03-newsletter-ai-help-design.md.
 *
 * Plain functions on window (and module.exports for the Node test,
 * tests/test-newsletter-ai-help.mjs), like newsletter-summary.js.
 */

/**
 * 4.40.1: email trackers wrap links ("awstrack.me/L0/https:%2F%2Fforms.gle..."),
 * so a pasted email hands the AI -- and then families -- a tracker address.
 * Give back the real address for the wrappers we know; leave anything else
 * exactly as it was.
 */
function ptkNlAiUnwrapUrl( url ) {
    var m, inner = '';
    try {
        if ( ( m = url.match( /^https?:\/\/[^\/\s]*awstrack\.me\/L\d+\/(https?:[^\/\s]+)/i ) ) ) {
            inner = decodeURIComponent( m[ 1 ] );
        } else if ( ( m = url.match( /^https?:\/\/(?:www\.)?google\.[a-z.]+\/url\?(?:[^#\s]*&)?q=([^&#\s]+)/i ) ) ) {
            inner = decodeURIComponent( m[ 1 ] );
        } else if ( ( m = url.match( /^https?:\/\/[^\/\s]*safelinks\.protection\.outlook\.com\/?\?(?:[^#\s]*&)?url=([^&#\s]+)/i ) ) ) {
            inner = decodeURIComponent( m[ 1 ] );
        } else if ( ( m = url.match( /^https?:\/\/urldefense\.com\/v3\/__(.+?)__;/i ) ) ) {
            inner = m[ 1 ];
        }
    } catch ( e ) {
        inner = '';
    }
    return /^(https?:\/\/|mailto:)\S+$/i.test( inner ) ? inner : url;
}

function ptkNlAiUnwrapLinks( text ) {
    return String( text || '' ).replace( /https?:\/\/[^\s<>"]+/g, function ( url ) {
        // Keep sentence punctuation that trails a link outside of it.
        var tail = url.match( /[.,;:!?)\]]+$/ );
        tail = tail ? tail[ 0 ] : '';
        var core = tail ? url.slice( 0, -tail.length ) : url;
        var real = ptkNlAiUnwrapUrl( core );
        return real === core ? url : real + tail;
    } );
}

var PTK_NL_AI_MONTHS = [ 'January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December' ];

function ptkNlAiPrompt( kind, text, today ) {
    var d = today instanceof Date ? today : new Date();
    var dateWords = PTK_NL_AI_MONTHS[ d.getMonth() ] + ' ' + d.getDate() + ', ' + d.getFullYear();
    var note = ptkNlAiUnwrapLinks( text ).trim();
    var isFlyer = 'flyer' === kind;

    var lines = [
        'You are helping a parent volunteer write one story for our school PTA newsletter. Families read it on their phones.',
        '',
        isFlyer
            ? 'I have attached a picture of a flyer. Turn it into a newsletter story.'
            : 'Turn what I have pasted below into a newsletter story.',
        '',
        'How to write it:',
        '- Warm, plain and short. No hype, no emojis.',
        '- Never include a child\'s name, even if it is in what I gave you. Say "a student" or name the class instead.',
        '- Keep every date, time, place and link exactly as given. Do not make anything up. If something is not there, leave that line blank.',
        '- Today is ' + dateWords + '. If a date in it has already passed, still write the story as given (not as a look back), and say so on the NOTE line.',
        '',
        'Reply with exactly these lines and nothing else:',
        'LABEL: two or three words naming the kind of news (for example: Book fair)',
        'HEADLINE: one sentence that says the news, about 40 characters',
        'STORY: one or two short paragraphs, starting on this line. Put a blank line between paragraphs. For a list, start each line with "- ". Write a link as [words](web or email address).',
        'BUTTON WORDS: what a button to find out more should say, or blank',
        'BUTTON LINK: the web address or email address to find out more, sign up or order, or blank',
        'DATE: the date of the event, or the last day to sign up or order, as YYYY-MM-DD, or blank',
        'EVENT NAME: a short name for the event or deadline, for a list of dates, or blank',
        'NOTE: anything I should check before this goes out, such as a date that has already passed, or blank'
    ];

    if ( note ) {
        lines.push( '', isFlyer ? 'A note from me about the flyer:' : 'Here is what I have:', '<<<', note, '>>>' );
    }
    return lines.join( '\n' );
}

var PTK_NL_AI_KEYS = {
    'label': 'eyebrow',
    'headline': 'headline',
    'story': 'body',
    'button words': 'link_text',
    'button link': 'link_url',
    'date': 'date',
    'event name': 'event',
    'note': 'note'
};

/** "(blank)", "none", "N/A", "-" and friends mean "nothing here". */
function ptkNlAiIsBlank( v ) {
    return /^[\s(\[]*(blank|none|n\/?a|nothing|empty|-+|—|tbd)?[\s)\].]*$/i.test( v );
}

/** Strip the decoration AIs like to add around a value. */
function ptkNlAiClean( v ) {
    v = String( v ).replace( /\*\*|__/g, '' ).trim();
    v = v.replace( /^["“”'‘’]+|["“”'‘’]+$/g, '' ).trim();
    return ptkNlAiIsBlank( v ) ? '' : v;
}

function ptkNlAiParse( reply ) {
    var out = { ok: false, eyebrow: '', headline: '', body: '', link_text: '', link_url: '', date: '', event: '', note: '' };
    var raw = String( reply || '' ).replace( /\r\n?/g, '\n' );
    if ( '' === raw.trim() ) {
        return out;
    }

    var keyRe = /^[\s>*#_-]*\**\s*(label|headline|story|button words|button link|date|event name|note)\s*\**\s*:\s*(.*)$/i;
    // When the AI wrote the keys in capitals (as asked), a story line like
    // "- Date: Friday at 3" is part of the story, not the DATE line.
    var capsOnly = raw.split( '\n' ).some( function ( line ) {
        var k = line.match( keyRe );
        return k && k[ 1 ] === k[ 1 ].toUpperCase();
    } );
    var parts = {};
    var current = null;
    raw.split( '\n' ).forEach( function ( line ) {
        if ( /^\s*```/.test( line ) ) {
            return; // code fences
        }
        var m = line.match( keyRe );
        if ( m && capsOnly && m[ 1 ] !== m[ 1 ].toUpperCase() ) {
            m = null;
        }
        if ( m ) {
            current = PTK_NL_AI_KEYS[ m[ 1 ].toLowerCase() ];
            parts[ current ] = [ m[ 2 ] ];
        } else if ( current ) {
            parts[ current ].push( line );
        }
    } );

    if ( ! parts.headline && ! parts.body ) {
        // The AI ignored the format: keep every word, in the story box.
        out.body = raw.replace( /^\s*```.*$/gm, '' ).replace( /\n{3,}/g, '\n\n' ).trim();
        return out;
    }

    Object.keys( parts ).forEach( function ( field ) {
        var value;
        if ( 'body' === field ) {
            value = parts.body.map( function ( l ) {
                return l.replace( /^\s*>\s?/, '' ).replace( /\*\*|__/g, '' );
            } ).join( '\n' ).replace( /\n{3,}/g, '\n\n' ).trim();
            value = ptkNlAiIsBlank( value ) ? '' : value;
        } else if ( 'note' === field ) {
            // A note may run over a few lines: keep all of it, as one.
            value = ptkNlAiClean( parts.note.map( function ( l ) {
                return l.trim();
            } ).filter( Boolean ).join( ' ' ) );
        } else {
            // One-line fields: the first non-empty line is the value.
            var first = parts[ field ].filter( function ( l ) {
                return '' !== l.trim();
            } )[ 0 ] || '';
            value = ptkNlAiClean( first );
        }
        out[ field ] = value;
    } );

    // A markdown link gives its address; mailto: shows as the plain address
    // (the link box takes a bare email and adds mailto: itself).
    var md = out.link_url.match( /\]\(([^)\s]+)\)/ );
    if ( md ) {
        out.link_url = md[ 1 ];
    }
    out.link_url = ptkNlAiUnwrapUrl( out.link_url.replace( /^<|>$/g, '' ) ).replace( /^mailto:/i, '' );

    if ( ! /^\d{4}-\d{2}-\d{2}$/.test( out.date ) ) {
        out.date = '';
    }

    out.ok = true;
    return out;
}

if ( typeof module !== 'undefined' && module.exports ) {
    module.exports = { ptkNlAiPrompt: ptkNlAiPrompt, ptkNlAiParse: ptkNlAiParse, ptkNlAiUnwrapLinks: ptkNlAiUnwrapLinks };
}

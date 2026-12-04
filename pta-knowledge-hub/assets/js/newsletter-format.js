/**
 * Bold / Link / Bullets buttons for the story boxes (4.40.0): the pure part.
 *
 *   ptkNlFormat(kind, value, start, end, address)
 *     kind    'bold' | 'bullets' | 'link'
 *     value   the box's whole text; start/end the selection
 *     address for 'link' only: a web or email address
 *   -> { value, start, end }  the new text and what to select after
 *
 * The buttons only write the plain marks that 4.39.1's
 * PTK_Newsletter_Text understands (**bold**, "- " bullets, [words](link)),
 * so typing the marks by hand, the AI helper's pasted answers and these
 * buttons all end up the same. Pressing Bold or Bullets again takes them off.
 *
 * Plain functions on window (and module.exports for the Node test,
 * tests/test-newsletter-format.mjs), like newsletter-ai-help.js.
 */

function ptkNlFormatBold( value, start, end ) {
    var before = value.slice( 0, start );
    var sel = value.slice( start, end );
    var after = value.slice( end );

    // Already bold: the marks sit just outside, or inside, the selection.
    if ( '**' === before.slice( -2 ) && '**' === after.slice( 0, 2 ) ) {
        return { value: before.slice( 0, -2 ) + sel + after.slice( 2 ), start: start - 2, end: end - 2 };
    }
    if ( sel.length >= 4 && /^\*\*[\s\S]*\*\*$/.test( sel ) ) {
        var inner = sel.slice( 2, -2 );
        return { value: before + inner + after, start: start, end: start + inner.length };
    }

    // Keep spaces outside the marks: "**word** " not "**word **".
    var lead = sel.match( /^\s*/ )[ 0 ];
    var trail = sel.match( /\s*$/ )[ 0 ];
    var words = sel.slice( lead.length, sel.length - trail.length );
    if ( '' === words ) {
        // Nothing selected: leave the cursor between the marks.
        return { value: before + sel + '****' + after, start: end + 2, end: end + 2 };
    }
    var s = start + lead.length + 2;
    return {
        value: before + lead + '**' + words + '**' + trail + after,
        start: s,
        end: s + words.length
    };
}

function ptkNlFormatBullets( value, start, end ) {
    // Whole lines the selection touches.
    var from = value.lastIndexOf( '\n', start - 1 ) + 1;
    var stop = value.indexOf( '\n', end > start && '\n' === value.charAt( end - 1 ) ? end - 1 : end );
    if ( -1 === stop ) {
        stop = value.length;
    }
    var lines = value.slice( from, stop ).split( '\n' );
    var bullet = /^\s*[-*•]\s+/;
    var filled = lines.filter( function ( l ) {
        return '' !== l.trim();
    } );
    var allBullets = filled.length > 0 && filled.every( function ( l ) {
        return bullet.test( l );
    } );

    var out = lines.map( function ( l ) {
        if ( allBullets ) {
            return l.replace( bullet, '' );
        }
        if ( '' === l.trim() && lines.length > 1 ) {
            return l; // a blank line between paragraphs stays blank
        }
        return bullet.test( l ) ? l : '- ' + l.replace( /^\s+/, '' );
    } ).join( '\n' );

    var newValue = value.slice( 0, from ) + out + value.slice( stop );
    if ( start === end && 1 === lines.length ) {
        // A cursor: keep it on the same words.
        var moved = Math.max( from, start + ( out.length - lines[ 0 ].length ) );
        return { value: newValue, start: moved, end: moved };
    }
    return { value: newValue, start: from, end: from + out.length };
}

/** A typed address made ready for [words](address); '' when it isn't one. */
function ptkNlFormatAddress( address ) {
    var a = String( address || '' ).trim().replace( /^<|>$/g, '' );
    if ( /^mailto:/i.test( a ) ) {
        a = a.slice( 7 );
    }
    if ( /^[^\s@\/:]+@[^\s@\/]+\.[A-Za-z]{2,}$/.test( a ) ) {
        return a; // the renderer adds mailto: itself
    }
    if ( /^www\./i.test( a ) ) {
        return 'https://' + a;
    }
    if ( /^https?:\/\/[^\s]+$/i.test( a ) ) {
        return a;
    }
    if ( /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/[^\s]*)?$/i.test( a ) ) {
        return 'https://' + a; // "example.org/fair"
    }
    return '';
}

function ptkNlFormatLink( value, start, end, address ) {
    var href = ptkNlFormatAddress( address );
    if ( '' === href ) {
        return null;
    }
    var before = value.slice( 0, start );
    var sel = value.slice( start, end );
    var after = value.slice( end );
    var lead = sel.match( /^\s*/ )[ 0 ];
    var trail = sel.match( /\s*$/ )[ 0 ];
    var words = sel.slice( lead.length, sel.length - trail.length ).replace( /[\[\]]/g, '' );
    if ( '' === words ) {
        words = String( address ).trim().replace( /^mailto:/i, '' );
    }
    var link = '[' + words + '](' + href + ')';
    var s = start + lead.length;
    return { value: before + lead + link + trail + after, start: s, end: s + link.length };
}

function ptkNlFormat( kind, value, start, end, address ) {
    value = String( value || '' );
    start = Math.max( 0, Math.min( start, value.length ) );
    end = Math.max( start, Math.min( end, value.length ) );
    if ( 'bold' === kind ) {
        return ptkNlFormatBold( value, start, end );
    }
    if ( 'bullets' === kind ) {
        return ptkNlFormatBullets( value, start, end );
    }
    if ( 'link' === kind ) {
        return ptkNlFormatLink( value, start, end, address );
    }
    return { value: value, start: start, end: end };
}

if ( typeof module !== 'undefined' && module.exports ) {
    module.exports = { ptkNlFormat: ptkNlFormat, ptkNlFormatAddress: ptkNlFormatAddress };
}

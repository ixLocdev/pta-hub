// Newsletter Builder -- the one-line summary a closed section shows (4.36.0).
//
// The browser's copy of PTK_Builder_Copy::section_summary() (PHP): it says
// what is IN a section -- "Ann Kim Ha Visits Bradford! + 1 more", "5th grade
// events · 2 notes", "No stories yet" -- and newsletter-builder.js calls it on
// every serialize(), so the line keeps up with typing instead of saying
// whatever was true when the page loaded.
//
// Same pattern as newsletter-validate.js: plain globals for the browser, and
// module.exports for node. tests/test-newsletter-summary.mjs runs the SAME
// cases as tests/test-builder-copy.php (tests/fixtures/section-summaries.json).

function ptkNlGist( text ) {
    if ( typeof text !== 'string' && typeof text !== 'number' ) {
        return '';
    }
    return String( text ).replace( /<[^>]*>/g, '' ).replace( /\s+/g, ' ' ).trim();
}

function ptkNlShorten( text, len ) {
    text = String( text || '' ).trim();
    var chars = Array.from( text );
    if ( '' === text || chars.length <= len ) {
        return text;
    }
    var cut = chars.slice( 0, len ).join( '' );
    var at = cut.lastIndexOf( ' ' );
    if ( at > 0 ) {
        cut = cut.slice( 0, at );
    }
    return cut.replace( /\s+$/, '' ) + '…';
}

function ptkNlFirstGist( data, keys ) {
    if ( !data || typeof data !== 'object' ) {
        return '';
    }
    for ( var i = 0; i < keys.length; i++ ) {
        var g = ptkNlGist( data[ keys[ i ] ] );
        if ( '' !== g ) {
            return g;
        }
    }
    return '';
}

function ptkNlRowsOf( data, key ) {
    return data && Array.isArray( data[ key ] ) ? data[ key ] : [];
}

function ptkNlListSummary( rows, keys, one, many, empty ) {
    var n = rows.length;
    if ( 0 === n ) {
        return empty;
    }
    var first = '';
    for ( var i = 0; i < n && '' === first; i++ ) {
        first = ptkNlFirstGist( rows[ i ], keys );
    }
    if ( '' === first ) {
        return 1 === n ? '1 ' + one : n + ' ' + many;
    }
    return 1 === n ? ptkNlShorten( first, 60 ) : ptkNlShorten( first, 48 ) + ' + ' + ( n - 1 ) + ' more';
}

function ptkNlSectionSummary( type, data ) {
    data = data || {};
    var gist;
    switch ( type ) {
        case 'announcement':
            gist = ptkNlFirstGist( data, [ 'headline', 'when', 'text' ] );
            return '' !== gist ? ptkNlShorten( gist, 70 ) : 'No announcement yet';
        case 'featured':
            gist = ptkNlFirstGist( data, [ 'headline', 'eyebrow', 'body' ] );
            if ( '' !== gist ) {
                return ptkNlShorten( gist, 70 );
            }
            return parseInt( data.image_id, 10 ) > 0 ? 'A photo, no words yet' : 'No top story yet';
        case 'events':
            return ptkNlListSummary( ptkNlRowsOf( data, 'rows' ), [ 'title', 'desc' ], 'date', 'dates', 'No dates yet' );
        case 'story_cards':
            return ptkNlListSummary( ptkNlRowsOf( data, 'cards' ), [ 'heading', 'eyebrow', 'body' ], 'story', 'stories', 'No stories yet' );
        case 'quick_notes':
            var label = ptkNlGist( data.label );
            var items = ptkNlRowsOf( data, 'items' );
            if ( '' === label ) {
                return ptkNlListSummary( items, [ 'heading', 'body' ], 'note', 'notes', 'No notes yet' );
            }
            var n = items.length;
            return ptkNlShorten( label, 40 ) + ' · ' + ( 0 === n ? 'no notes yet' : ( 1 === n ? '1 note' : n + ' notes' ) );
        case 'footer':
            var signoff = ptkNlGist( data.signoff );
            if ( '' !== signoff ) {
                return ptkNlShorten( signoff, 60 );
            }
            var links = ptkNlRowsOf( data, 'links' ).length;
            if ( links > 0 ) {
                return 1 === links ? '1 link' : links + ' links';
            }
            return 'No sign-off yet';
    }
    return '';
}

if ( typeof module !== 'undefined' && module.exports ) {
    module.exports = { ptkNlSectionSummary: ptkNlSectionSummary, ptkNlShorten: ptkNlShorten };
}

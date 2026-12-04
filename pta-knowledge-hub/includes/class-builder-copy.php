<?php
/**
 * The Newsletter Builder's words — Phase 3, task 1.
 *
 * A pure map, no WordPress calls, no state: PTK_Builder_Copy::label() picks
 * a field's question (new look on) or its current label (new look off) from
 * labels() below. PTK_Newsletter_Builder renders every field label through
 * this instead of a hardcoded string, so with the new look off the output is
 * byte-for-byte what it always was — the 'off' string in every entry below
 * IS today's literal label text.
 *
 * Kept in its own file, with zero WordPress dependency, so it can be
 * unit-tested with plain php and no plugin bootstrap (see
 * tests/test-builder-copy.php).
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Builder_Copy {

    /**
     * Words the spec (§6) says the redesigned Hub never shows a volunteer.
     * Checked against every 'on' string in labels()/step_titles() by the
     * test suite.
     */
    const BANNED_WORDS = array(
        'Add New',
        'Edit',
        'Publish',
        'Status',
        'Metadata',
        'Category',
        'Taxonomy',
        'Template',
        'Permalink',
        'Slug',
        'Featured Image',
        'Excerpt',
        'Visibility',
        'Author',
        'Draft',
        'Trash',
        'Revision',
        'Custom Fields',
        'Screen Options',
    );

    /**
     * The field label map: array( type => array( field => array( 'off' =>
     * today's literal label, 'on' => the new-look question ) ) ).
     *
     * Only fields whose wording actually changes are listed — a field with
     * no entry here keeps printing its original hardcoded label untouched
     * (e.g. "School name", the announcement's per-date rows, "Group label").
     * 'story_cards' isn't in the spec's own table (it only names "Top
     * story"), but its fields are structurally identical to 'featured' --
     * same eyebrow/heading/body/image/link shape -- so it reuses the same
     * questions rather than leaving half the Stories step untranslated.
     * Likewise the generic "Link address"/"Link wording" question pair is
     * reused everywhere that literal pair of labels appears today (top
     * story, stories, quick notes, footer links) — the spec's table gives
     * it once, not once per block.
     *
     * @return array
     */
    public static function labels() {
        return array(
            'header'       => array(
                'headline' => array( 'off' => 'Headline', 'on' => "What's the big news this week?" ),
                'summary'  => array( 'off' => 'One-line summary', 'on' => 'If families read one line, what should it say?' ),
                'greeting' => array( 'off' => 'Greeting', 'on' => 'How do you want to say hello?' ),
            ),
            'announcement' => array(
                'when'        => array( 'off' => 'When', 'on' => 'When does it happen, or close?' ),
                'headline'    => array( 'off' => 'Headline', 'on' => "What's the one thing families must not miss?" ),
                'text'        => array( 'off' => 'Text', 'on' => 'What should families know about it?' ),
                'button_text' => array( 'off' => 'Button words', 'on' => 'What should the button say?' ),
                'button_url'  => array( 'off' => 'Button link', 'on' => 'Where should it take them?' ),
            ),
            'events'       => array(
                'date'  => array( 'off' => 'Date', 'on' => 'When is it?' ),
                'title' => array( 'off' => 'Title', 'on' => "What's it called?" ),
                'desc'  => array( 'off' => 'Description', 'on' => 'One short line about it' ),
            ),
            'featured'     => array(
                'eyebrow'  => array( 'off' => 'Short label', 'on' => 'What kind of story is this?' ),
                'headline' => array( 'off' => 'Headline', 'on' => "What's the news?" ),
                'body'     => array( 'off' => 'Story', 'on' => 'Tell it in a paragraph or two' ),
                'image'    => array( 'off' => 'Image', 'on' => 'Would a photo help?' ),
                'link_url' => array( 'off' => 'Link address', 'on' => 'Where should families go for more?' ),
                'link_text' => array( 'off' => 'Link wording', 'on' => 'What should it say?' ),
            ),
            'story_cards'  => array(
                'eyebrow'   => array( 'off' => 'Short label', 'on' => 'What kind of story is this?' ),
                'heading'   => array( 'off' => 'Heading', 'on' => "What's the news?" ),
                'body'      => array( 'off' => 'Story', 'on' => 'Tell it in a paragraph or two' ),
                'image'     => array( 'off' => 'Image', 'on' => 'Would a photo help?' ),
                'link_url'  => array( 'off' => 'Link address', 'on' => 'Where should families go for more?' ),
                'link_text' => array( 'off' => 'Link wording', 'on' => 'What should it say?' ),
            ),
            'quick_notes'  => array(
                'body'      => array( 'off' => 'Text', 'on' => 'Anything else families should know?' ),
                'link_url'  => array( 'off' => 'Link address', 'on' => 'Where should families go for more?' ),
                'link_text' => array( 'off' => 'Link wording', 'on' => 'What should the link say?' ),
            ),
            'footer'       => array(
                'signoff'    => array( 'off' => 'Sign-off', 'on' => 'How do you want to sign off?' ),
                'link_label' => array( 'off' => 'Link wording', 'on' => 'What should the link say?' ),
                'link_url'   => array( 'off' => 'Link address', 'on' => 'Where should families go for more?' ),
            ),
        );
    }

    /**
     * A field's label: the new-look question when $on is true, else today's
     * literal label. Falls back to $default (or '') when the field has no
     * entry in labels() — i.e. its wording never changes.
     *
     * @param bool   $on      PTK_Hub_Look::on().
     * @param string $type    Block type slug (header, announcement, events, …).
     * @param string $field   Field key.
     * @param string $default What to return when this field has no entry.
     * @return string
     */
    public static function label( $on, $type, $field, $default = '' ) {
        $map = self::labels();
        if ( ! isset( $map[ $type ][ $field ] ) ) {
            return $default;
        }
        return $on ? $map[ $type ][ $field ]['on'] : $map[ $type ][ $field ]['off'];
    }

    /**
     * Step 4 and 5's plainer names (spec: "Put it in order" / "Send it
     * out"). Steps 1-3 already read the same in both looks, so they aren't
     * listed here — steps() keeps their literal titles untouched.
     *
     * @return array
     */
    public static function step_titles() {
        return array(
            4 => array( 'off' => 'Finish editing', 'on' => 'Put it in order' ),
            5 => array( 'off' => 'Check it', 'on' => 'Check it' ),
            6 => array( 'off' => 'Publish & share', 'on' => 'Send it out' ),
        );
    }

    /**
     * A step's title: the new-look name when $on is true, else today's
     * literal title.
     *
     * @param bool $on          PTK_Hub_Look::on().
     * @param int  $step_number Step number.
     * @param string $default   What to return when this step has no entry.
     * @return string
     */
    public static function step_title( $on, $step_number, $default = '' ) {
        $map = self::step_titles();
        if ( ! isset( $map[ $step_number ] ) ) {
            return $default;
        }
        return $on ? $map[ $step_number ]['on'] : $map[ $step_number ]['off'];
    }

    /**
     * Task 3: the redirect-notice text (?ptk_nl_msg=) after a save/publish.
     * 'off' is today's literal text; 'on' is the plainer wording a volunteer
     * reads instead. Only 'saved', 'published' and 'updated' have new-look
     * wording -- 'pii' has no message here on purpose (see
     * PTK_Newsletter_Builder::render_notice()'s own comment).
     *
     * @return array
     */
    public static function notices() {
        return array(
            'saved'     => array( 'off' => 'Draft saved.', 'on' => 'Saved. Nobody sees it yet.' ),
            'linkready' => array( 'off' => 'Draft saved. Your preview link is ready.', 'on' => 'Saved. Your preview link is ready to copy.' ),
            'published' => array( 'off' => 'Newsletter published.', 'on' => "You're all set. Families can read it here." ),
            'updated'   => array( 'off' => 'Newsletter updated.', 'on' => 'Updated. Families see the new version now.' ),
        );
    }

    /**
     * A redirect-message's text: the new-look wording when $on is true, else
     * today's literal text. Falls back to $default when $msg has no entry.
     *
     * @param bool   $on      PTK_Hub_Look::on().
     * @param string $msg     The ?ptk_nl_msg= value.
     * @param string $default What to return when this message has no entry.
     * @return string
     */
    public static function notice_text( $on, $msg, $default = '' ) {
        $map = self::notices();
        if ( ! isset( $map[ $msg ] ) ) {
            return $default;
        }
        return $on ? $map[ $msg ]['on'] : $map[ $msg ]['off'];
    }

    /**
     * Block types that fold on the new look (task 2). Header stays out of
     * this list on purpose -- it's the only thing on step 1, so a fold
     * around it would just be a wrapper. Everything else the spec names
     * (Announcement, Coming up, Top story, Stories, Quick notes, Footer)
     * folds inside its step.
     *
     * @return string[]
     */
    public static function foldable_types() {
        return array( 'announcement', 'events', 'featured', 'story_cards', 'quick_notes', 'footer' );
    }

    /**
     * Trim to $len chars on a word boundary, with a trailing "…" when cut.
     *
     * @param string $text
     * @param int    $len
     * @return string
     */
    private static function shorten( $text, $len ) {
        $text = trim( (string) $text );
        if ( '' === $text || mb_strlen( $text ) <= $len ) {
            return $text;
        }
        $cut = mb_substr( $text, 0, $len );
        $at  = mb_strrpos( $cut, ' ' );
        if ( false !== $at && $at > 0 ) {
            $cut = mb_substr( $cut, 0, $at );
        }
        return rtrim( $cut ) . '…';
    }

    /**
     * The one-line summary a closed section shows: what is actually in it,
     * so a volunteer can tell sections apart without opening them --
     * "Ann Kim Ha Visits Bradford! + 1 more", "5th grade events · 2 notes",
     * "No stories yet". Pure: takes exactly the block's sanitized 'data'
     * array, no WordPress calls, no escaping (the caller escapes).
     *
     * assets/js/newsletter-summary.js says the same thing in the browser
     * (ptkNlSectionSummary), so the line updates as the volunteer types.
     * Change one, change the other: tests/test-newsletter-summary.mjs and
     * tests/test-builder-copy.php pin the same cases.
     *
     * @param string $type Block type slug (see foldable_types()).
     * @param array  $data Sanitized block data.
     * @return string
     */
    public static function section_summary( $type, array $data ) {
        switch ( $type ) {

            case 'announcement':
                $gist = self::first_gist( $data, array( 'headline', 'when', 'text' ) );
                return '' !== $gist ? self::shorten( $gist, 70 ) : 'No announcement yet';

            case 'featured':
                $gist = self::first_gist( $data, array( 'headline', 'eyebrow', 'body' ) );
                if ( '' !== $gist ) {
                    return self::shorten( $gist, 70 );
                }
                return ! empty( $data['image_id'] ) ? 'A photo, no words yet' : 'No top story yet';

            case 'events':
                return self::list_summary( self::rows_of( $data, 'rows' ), array( 'title', 'desc' ), 'date', 'dates', 'No dates yet' );

            case 'story_cards':
                return self::list_summary( self::rows_of( $data, 'cards' ), array( 'heading', 'eyebrow', 'body' ), 'story', 'stories', 'No stories yet' );

            case 'quick_notes':
                $label = self::gist( isset( $data['label'] ) ? $data['label'] : '' );
                $items = self::rows_of( $data, 'items' );
                if ( '' === $label ) {
                    return self::list_summary( $items, array( 'heading', 'body' ), 'note', 'notes', 'No notes yet' );
                }
                $n = count( $items );
                return self::shorten( $label, 40 ) . ' · ' . ( 0 === $n ? 'no notes yet' : ( 1 === $n ? '1 note' : $n . ' notes' ) );

            case 'footer':
                $signoff = self::gist( isset( $data['signoff'] ) ? $data['signoff'] : '' );
                if ( '' !== $signoff ) {
                    return self::shorten( $signoff, 60 );
                }
                $links = count( self::rows_of( $data, 'links' ) );
                if ( $links > 0 ) {
                    return 1 === $links ? '1 link' : $links . ' links';
                }
                return 'No sign-off yet';
        }

        return '';
    }

    /**
     * Is this block empty? Decides whether a step's first foldable section
     * should default open.
     *
     * @param string $type Block type slug.
     * @param array  $data Sanitized block data.
     * @return bool
     */
    public static function section_is_empty( $type, array $data ) {
        switch ( $type ) {
            case 'announcement':
                return '' === self::first_gist( $data, array( 'headline', 'when', 'text' ) );
            case 'featured':
                return '' === self::first_gist( $data, array( 'headline', 'eyebrow', 'body' ) ) && empty( $data['image_id'] );
            case 'events':
                return 0 === count( self::rows_of( $data, 'rows' ) );
            case 'story_cards':
                return 0 === count( self::rows_of( $data, 'cards' ) );
            case 'quick_notes':
                return 0 === count( self::rows_of( $data, 'items' ) );
            case 'footer':
                return '' === self::gist( isset( $data['signoff'] ) ? $data['signoff'] : '' ) && 0 === count( self::rows_of( $data, 'links' ) );
        }
        return false;
    }

    /** Plain one-line text: tags stripped, whitespace collapsed. */
    private static function gist( $text ) {
        $text = is_scalar( $text ) ? (string) $text : '';
        return trim( preg_replace( '/\s+/u', ' ', strip_tags( $text ) ) );
    }

    /** The first non-empty of $keys in $data, as a gist. */
    private static function first_gist( $data, array $keys ) {
        foreach ( $keys as $key ) {
            $g = self::gist( is_array( $data ) && isset( $data[ $key ] ) ? $data[ $key ] : '' );
            if ( '' !== $g ) {
                return $g;
            }
        }
        return '';
    }

    /** $data[$key] as a list, or an empty one. */
    private static function rows_of( array $data, $key ) {
        return isset( $data[ $key ] ) && is_array( $data[ $key ] ) ? array_values( $data[ $key ] ) : array();
    }

    /**
     * "First title + 2 more", or "3 dates" when nothing has a name yet.
     *
     * @param array  $rows     The list.
     * @param array  $keys     Fields that can name a row, best first.
     * @param string $one      Noun for one ("date").
     * @param string $many     Noun for several ("dates").
     * @param string $empty    What an empty list says.
     */
    private static function list_summary( array $rows, array $keys, $one, $many, $empty ) {
        $n = count( $rows );
        if ( 0 === $n ) {
            return $empty;
        }
        $first = '';
        foreach ( $rows as $row ) {
            $first = self::first_gist( $row, $keys );
            if ( '' !== $first ) {
                break;
            }
        }
        if ( '' === $first ) {
            return 1 === $n ? '1 ' . $one : $n . ' ' . $many;
        }
        return 1 === $n ? self::shorten( $first, 60 ) : self::shorten( $first, 48 ) . ' + ' . ( $n - 1 ) . ' more';
    }
}

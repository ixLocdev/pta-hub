<?php
/**
 * Plain typing → newsletter HTML (4.39.1).
 *
 * Volunteers (and the AI helper) type story text as plain words in a box. These
 * simple rules turn it into HTML, before the renderer's rich() cleans it with
 * wp_kses_post and styles the links:
 *
 *   - a blank line starts a new paragraph          (block mode only)
 *   - lines starting with "- ", "* " or "• " are bullets (block mode only)
 *   - any other line break stays a line break
 *   - [words](link) is a link that shows only the words
 *   - web addresses (https://…, www.…) and email addresses become links
 *   - **words** is bold
 *
 * Text that already holds block HTML (<p>, <ul>, <br>, <div> …) was written
 * as HTML on purpose and is left exactly as it is. One line of plain words
 * with nothing to link comes back unchanged, so older issues render
 * byte-for-byte as before.
 *
 * Inline mode is for text printed inside a <p> (greeting, sign-off, event
 * line, the email's announcement): breaks become <br>, and no <p> or <ul>.
 *
 * WordPress-free, like the renderer, so it runs in the plain-php tests.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Newsletter_Text {

    const BULLET = '/^\s*[-*•]\s+(.*)$/u';

    /**
     * @param string $text   What the volunteer typed.
     * @param bool   $blocks True where the text sits in a <div> and may hold paragraphs and lists.
     * @return string HTML, not yet kses-cleaned.
     */
    public static function to_html( $text, $blocks = true ) {
        $text = str_replace( array( "\r\n", "\r" ), "\n", (string) $text );
        if ( preg_match( '/<(p|ul|ol|li|br|div|h[1-6]|table|blockquote)\b/i', $text ) ) {
            return $text;
        }
        $text = trim( $text, "\n" );

        if ( ! $blocks ) {
            $text = preg_replace( '/\n{3,}/', "\n\n", $text );
            return implode( '<br>', array_map( array( __CLASS__, 'inline' ), explode( "\n", $text ) ) );
        }

        // Each paragraph is a run of plain lines and/or a run of bullets.
        $out = array();
        foreach ( preg_split( '/\n[ \t]*\n+/', $text ) as $para ) {
            $lines = array();
            $items = array();
            foreach ( explode( "\n", $para ) as $line ) {
                if ( preg_match( self::BULLET, $line, $m ) ) {
                    if ( $lines ) {
                        $out[]  = array( 'p', $lines );
                        $lines  = array();
                    }
                    $items[] = trim( $m[1] );
                } elseif ( '' !== trim( $line ) ) {
                    if ( $items ) {
                        $out[]  = array( 'ul', $items );
                        $items  = array();
                    }
                    $lines[] = trim( $line );
                }
            }
            if ( $lines ) {
                $out[] = array( 'p', $lines );
            }
            if ( $items ) {
                $out[] = array( 'ul', $items );
            }
        }

        if ( empty( $out ) ) {
            return '';
        }
        // One plain paragraph needs no wrapper: it stays as it always was.
        if ( 1 === count( $out ) && 'p' === $out[0][0] ) {
            return implode( '<br>', array_map( array( __CLASS__, 'inline' ), $out[0][1] ) );
        }

        $html = '';
        $last = count( $out ) - 1;
        foreach ( $out as $i => $block ) {
            $gap = $i === $last ? '0' : '0 0 12px';
            if ( 'p' === $block[0] ) {
                $html .= '<p style="margin:' . $gap . ';">' . implode( '<br>', array_map( array( __CLASS__, 'inline' ), $block[1] ) ) . '</p>';
            } else {
                $html .= '<ul style="margin:' . $gap . ';padding-left:22px;">';
                foreach ( $block[1] as $item ) {
                    $html .= '<li style="margin:0 0 4px;">' . self::inline( $item ) . '</li>';
                }
                $html .= '</ul>';
            }
        }
        return $html;
    }

    /**
     * The words only, for teasers ("Inside this issue"): [words](link) → words,
     * **words** → words.
     */
    public static function to_plain( $text ) {
        $text = preg_replace( '/\[([^\]\n]+)\]\(\s*[^)\s]+\s*\)/u', '$1', (string) $text );
        return preg_replace( '/\*\*(.+?)\*\*/u', '$1', $text );
    }

    /** Links and bold within one line. Existing tags are left alone. */
    private static function inline( $line ) {
        // [words](link) first, so its address isn't linked a second time.
        $line = preg_replace_callback(
            '/\[([^\]\n]+)\]\(\s*([^)\s]+)\s*\)/u',
            function ( $m ) {
                $href = self::href( $m[2] );
                return '' === $href ? $m[0] : '<a href="' . $href . '">' . $m[1] . '</a>';
            },
            $line
        );

        // Bare addresses, outside tags and outside links already made.
        $parts = preg_split( '#(<a\b[^>]*>.*?</a>|<[^>]+>)#is', $line, -1, PREG_SPLIT_DELIM_CAPTURE );
        foreach ( $parts as $i => $part ) {
            if ( 1 === $i % 2 ) {
                continue;
            }
            $parts[ $i ] = preg_replace_callback(
                '#\b(?:https?://|www\.)[^\s<>"]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}#i',
                function ( $m ) {
                    $addr  = $m[0];
                    $trail = '';
                    // A full stop or bracket after an address is the sentence's, not the link's.
                    if ( preg_match( '/[.,;:!?)\]\'"]+$/', $addr, $t ) ) {
                        $trail = $t[0];
                        $addr  = substr( $addr, 0, -strlen( $trail ) );
                    }
                    $href = self::href( $addr );
                    return '' === $href ? $m[0] : '<a href="' . $href . '">' . $addr . '</a>' . $trail;
                },
                $part
            );
        }
        $line = implode( '', $parts );

        return preg_replace( '/\*\*(?=\S)(.+?)(?<=\S)\*\*/u', '<strong>$1</strong>', $line );
    }

    /** A safe href for a typed address ('' when it isn't one). */
    private static function href( $addr ) {
        $addr = trim( $addr, " <>\t" );
        if ( preg_match( '/^[^\s@\/:]+@[^\s@\/]+\.[A-Za-z]{2,}$/', $addr ) ) {
            $addr = 'mailto:' . $addr;
        } elseif ( 0 === stripos( $addr, 'www.' ) ) {
            $addr = 'https://' . $addr;
        } elseif ( ! preg_match( '#^(https?://|mailto:|tel:)#i', $addr ) ) {
            return '';
        }
        return esc_url( $addr );
    }
}

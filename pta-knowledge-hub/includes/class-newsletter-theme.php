<?php
/**
 * How a newsletter looks: the two themes, as data.
 *
 * Pure PHP (no WordPress), so plain-php tests call it directly. The only
 * dependency is PTK_Share_Color's contrast maths, which is pure too.
 *
 * Editorial (key "harbor-navy", the key every issue already carries) keeps
 * every value it had, except the navy family, which comes from the school's
 * own color. With the default navy every derived value equals the old
 * constant, so Editorial with navy draws byte for byte as before.
 *
 * Hand-made (key "hand-made") is handwritten headings on cream paper; its
 * ink is the school's color made readable on the paper.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Newsletter_Theme {

    const EDITORIAL = 'harbor-navy';
    const HANDMADE  = 'hand-made';
    const NAVY      = '#1a2f5c';

    /** The darkest light background Editorial's primary sits on: the event pill. */
    const CHIP = '#f0eee7';

    /** Today's Editorial palette, exactly. */
    const EDITORIAL_PALETTE = array(
        'primary'  => '#1a2f5c',
        'accent'   => '#ffd166',
        'emphasis' => '#a51d23',
        'bg'       => '#efece6',
        'surface'  => '#ffffff',
        'text'     => '#111111',
        'muted'    => '#4a4a4a',
        'hairline' => '#e6e3dc',
        'on_navy'  => '#cfd8e3',
        'small'    => '#6b6b6b',
        'chip'     => '#f0eee7',
    );

    const HAND = array(
        'paper'    => '#f4f1ea',
        'note'     => '#ffffff',
        'text'     => '#2a2a2a',
        'muted'    => '#5f5f5f',
        'label'    => '#8a7f6a',
        'hairline' => '#e4ded2',
        'tape'     => 'rgba(255,210,63,0.8)',
        'tape_hex' => '#ffd23f',
    );

    /**
     * The short name a school goes by in "See you around ...!": the full name
     * without Elementary, School, PTA, PTO, PTSA, Parent, Teacher,
     * Association, Organization or Council, and without connector words
     * (of, the, at, and, for) or a stray 's / punctuation left at either end.
     * Fewer than 2 characters left means the full name (trimmed).
     */
    public static function short_school_name( $name ) {
        $full  = trim( preg_replace( '/\s+/', ' ', (string) $name ) );
        $short = preg_replace( '/\b(Elementary|School|PTA|PTO|PTSA|Parent|Teacher|Association|Organization|Council)\b/i', ' ', $full );
        $short = preg_replace( "/[\x{2019}']s\b/u", '', $short );
        $short = preg_replace( '/\s+/', ' ', $short );
        $short = trim( $short, " \t,.;:-\x{2013}\x{2014}&" );
        do {
            $before = $short;
            $short  = preg_replace( '/^(of|the|at|and|for)\b[\s,.;:-]*/i', '', $short );
            $short  = preg_replace( '/[\s,.;:-]*\b(of|the|at|and|for)$/i', '', $short );
            $short  = trim( $short, " \t,.;:-\x{2013}\x{2014}&" );
        } while ( $short !== $before );
        return ( function_exists( 'mb_strlen' ) ? mb_strlen( $short ) : strlen( $short ) ) < 2 ? $full : $short;
    }

    public static function keys() {
        return array( self::EDITORIAL, self::HANDMADE );
    }

    public static function label( $key ) {
        return self::HANDMADE === self::normalize_key( $key ) ? 'Hand-made' : 'Editorial';
    }

    /** Anything that is not exactly a known key is Editorial. */
    public static function normalize_key( $key ) {
        return ( is_string( $key ) && in_array( $key, self::keys(), true ) ) ? $key : self::EDITORIAL;
    }

    /** A valid hex color as lowercase #rrggbb; anything else is navy. */
    public static function normalize_ink( $ink ) {
        if ( ! is_string( $ink ) || ! PTK_Share_Color::is_hex( $ink ) ) {
            return self::NAVY;
        }
        return strtolower( PTK_Share_Color::normalize_hex( $ink ) );
    }

    /** Editorial's band: the school color, darkened only if it can't be read on the pill. */
    public static function band( $ink ) {
        $ink = self::normalize_ink( $ink );
        return self::NAVY === $ink ? self::NAVY : strtolower( PTK_Share_Color::readable_pair( $ink, self::CHIP ) );
    }

    /**
     * The band's softer body text. Navy keeps today's literal (it is not an
     * exact tint of navy). Otherwise: 75% toward white, then 5% more at a
     * time until it reads at 4.5:1 on the band; white is the limit.
     */
    public static function soft_on( $band ) {
        $band = self::normalize_ink( $band );
        if ( self::NAVY === $band ) {
            return self::EDITORIAL_PALETTE['on_navy'];
        }
        list( $r, $g, $b ) = PTK_Share_Color::to_rgb( $band );
        for ( $f = 0.75; $f < 1.0; $f += 0.05 ) {
            $c = strtolower( PTK_Share_Color::from_rgb(
                (int) round( $r + $f * ( 255 - $r ) ),
                (int) round( $g + $f * ( 255 - $g ) ),
                (int) round( $b + $f * ( 255 - $b ) )
            ) );
            if ( PTK_Share_Color::contrast_ratio( $c, $band ) >= PTK_Share_Color::MIN_CONTRAST ) {
                return $c;
            }
        }
        return '#ffffff';
    }

    /** The band's yellow date, or white where yellow can't be read. */
    public static function accent_on( $band ) {
        $yellow = self::EDITORIAL_PALETTE['accent'];
        return PTK_Share_Color::contrast_ratio( $yellow, $band ) >= PTK_Share_Color::MIN_CONTRAST ? $yellow : '#ffffff';
    }

    /**
     * Everything a renderer needs for one look.
     *
     * @param mixed $key Theme key; unknown means Editorial.
     * @param mixed $ink The school color; invalid means navy.
     * @return array
     */
    public static function get( $key, $ink = null ) {
        $key = self::normalize_key( $key );
        $ink = self::normalize_ink( $ink );

        if ( self::HANDMADE === $key ) {
            return self::handmade( $ink );
        }

        $band   = self::band( $ink );
        $soft   = self::soft_on( $band );
        $accent = self::accent_on( $band );

        $palette            = self::EDITORIAL_PALETTE;
        $palette['primary'] = $band;
        $palette['on_navy'] = $soft;
        $palette['accent']  = $accent;

        return array(
            'key'             => $key,
            'ink'             => $ink,
            'palette'         => $palette,
            'email'           => array(
                'navy'     => $band,
                'ink'      => '#111111',
                'body'     => '#4a4a4a',
                'muted'    => '#6b6b6b',
                'hairline' => '#e6e3dc',
                'yellow'   => $accent,
                'on_navy'  => $soft,
            ),
            'font_sans'       => "'Libre Franklin',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif",
            'font_serif'      => 'Newsreader,Georgia,serif',
            'font_hand'       => '',
            'email_sans'      => "'Libre Franklin', Helvetica, Arial, sans-serif",
            'email_serif'     => "Newsreader, Georgia, 'Times New Roman', serif",
            'email_hand'      => '',
            'fonts_url_page'  => 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,500;1,6..72,500&display=swap',
            'fonts_url_email' => 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,500;1,6..72,500&display=swap',
            'hand'            => array(),
        );
    }

    private static function handmade( $ink ) {
        $hand        = self::HAND;
        $hand['ink'] = strtolower( PTK_Share_Color::readable_pair( $ink, $hand['paper'] ) );

        // The renderer's shared palette keys still exist for any code that is
        // not theme-aware, mapped to the nearest Hand-made value.
        $palette = array(
            'primary'  => $hand['ink'],
            'accent'   => $hand['ink'],
            'emphasis' => self::EDITORIAL_PALETTE['emphasis'],
            'bg'       => $hand['paper'],
            'surface'  => $hand['paper'],
            'text'     => $hand['text'],
            'muted'    => $hand['muted'],
            'hairline' => $hand['hairline'],
            'on_navy'  => $hand['muted'],
            'small'    => $hand['label'],
            'chip'     => $hand['tape_hex'],
        );

        return array(
            'key'             => self::HANDMADE,
            'ink'             => $ink,
            'palette'         => $palette,
            'email'           => array(
                'navy'     => $hand['ink'],
                'ink'      => $hand['text'],
                'body'     => '#444444',
                'muted'    => $hand['muted'],
                'hairline' => $hand['hairline'],
                'yellow'   => $hand['tape_hex'],
                'on_navy'  => '#444444',
            ),
            'font_sans'       => "Nunito,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif",
            'font_serif'      => "Caveat,'Bradley Hand','Segoe Print',cursive",
            'font_hand'       => "Caveat,'Bradley Hand','Segoe Print',cursive",
            'email_sans'      => 'Nunito, Helvetica, Arial, sans-serif',
            'email_serif'     => "Caveat, Georgia, 'Times New Roman', serif",
            'email_hand'      => "Caveat, Georgia, 'Times New Roman', serif",
            'fonts_url_page'  => 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Nunito:wght@400;500;700;800&display=swap',
            'fonts_url_email' => 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Nunito:wght@400;700;800&display=swap',
            'hand'            => $hand,
        );
    }
}

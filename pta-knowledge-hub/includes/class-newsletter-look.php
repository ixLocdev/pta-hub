<?php
/**
 * Which look a newsletter issue is drawn in.
 *
 * A school picks a default look (Newsletter settings) and has one color
 * (the school's color, its own setting in Newsletter settings, navy by
 * default; it is separate from the share picture's colors). A NEW
 * issue takes both at the moment it is first saved; an EXISTING issue keeps
 * the theme and ink stored on it, so sent issues never change. Issues saved
 * before themes existed carry theme "harbor-navy" and no ink: navy.
 *
 * resolve() is pure and unit-tested; the rest is thin WordPress access.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Newsletter_Look {

    const DEFAULT_OPTION = 'ptk_nl_theme_default';
    const COLOR_OPTION   = 'ptk_school_color';
    const META_THEME     = 'ptk_nl_theme';
    const META_INK       = 'ptk_nl_ink';

    /**
     * @return array{theme:string,ink:string}
     */
    public static function resolve( $is_existing, $stored_theme, $stored_ink, $school_theme, $school_ink ) {
        if ( $is_existing ) {
            return array(
                'theme' => PTK_Newsletter_Theme::normalize_key( $stored_theme ),
                'ink'   => PTK_Newsletter_Theme::normalize_ink( $stored_ink ),
            );
        }
        return array(
            'theme' => PTK_Newsletter_Theme::normalize_key( $school_theme ),
            'ink'   => PTK_Newsletter_Theme::normalize_ink( $school_ink ),
        );
    }

    public static function school_theme() {
        return PTK_Newsletter_Theme::normalize_key( get_option( self::DEFAULT_OPTION, PTK_Newsletter_Theme::EDITORIAL ) );
    }

    /** The school's color: its own setting, navy until a school picks one. */
    public static function school_ink() {
        return PTK_Newsletter_Theme::normalize_ink( get_option( self::COLOR_OPTION, PTK_Newsletter_Theme::NAVY ) );
    }

    /** The look for a brand-new issue. */
    public static function for_new() {
        return self::resolve( false, '', '', self::school_theme(), self::school_ink() );
    }

    /** The look an existing issue was saved in; a post that isn't a newsletter gets for_new(). */
    public static function for_issue( $post_id ) {
        $post_id = absint( $post_id );
        if ( ! $post_id || 'pta_newsletter' !== get_post_type( $post_id ) ) {
            return self::for_new();
        }
        return self::resolve(
            true,
            (string) get_post_meta( $post_id, self::META_THEME, true ),
            (string) get_post_meta( $post_id, self::META_INK, true ),
            self::school_theme(),
            self::school_ink()
        );
    }

    /** Store a look on an issue. */
    public static function store( $post_id, array $look ) {
        update_post_meta( $post_id, self::META_THEME, PTK_Newsletter_Theme::normalize_key( $look['theme'] ) );
        update_post_meta( $post_id, self::META_INK, PTK_Newsletter_Theme::normalize_ink( $look['ink'] ) );
    }
}

<?php
/**
 * Newsletters > Newsletter settings: the school-wide settings that used to
 * be typed every issue. Renamed in place from "Sharing settings" (4.3.0) --
 * same file, same class, same PAGE_SLUG, so an old bookmark still lands
 * here (spec Decision 4).
 *
 *   ptk_share_bg_color      the Instagram square's background
 *   ptk_share_color         the Instagram square's text color
 *   ptk_share_facebook_url  the PTA's Facebook group (https only, may be empty)
 *   ptk_join_url            "Join the PTA" link, masthead
 *   ptk_news_url            "Got news?" submission link
 *   ptk_calendar_url        "See full calendar" link, Coming up
 *   ptk_contact_email       contact email for the "Got news?" closing
 *
 * All seven are BLOG options: each school sets its own, on its own site,
 * from the menu where it already works on newsletters.
 *
 * 4.3.0 amendment (the controller's call, overriding the original round-2
 * design doc): the square's two colors do NOT fall back to the Council's
 * network palette (PTK_Site_Colors) at all. Background defaults to navy,
 * text to white, full stop -- see PTK_Share_Color::square_background_color()
 * / square_text_color(). This page no longer offers an "own color" vs
 * "council color" choice for the square; it offers two independent
 * picker+hex pairs, each with its own plain default.
 *
 * Kept out of PTK_Share_Color, which stays pure contrast maths plus thin
 * option reads. The validation and wording helpers below are pure PHP too,
 * so tests/test-share-settings.php covers them without WordPress.
 *
 * The contrast guard is visible: a color pair that can't be read together is
 * adjusted (the TEXT color moves, never the background -- 4.1.1's existing
 * pattern of always moving the SAME side), the ADJUSTED color is what gets
 * saved, and the page says so in plain words. Nothing is swapped silently.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

require_once __DIR__ . '/class-calendar-source.php';
require_once __DIR__ . '/class-ics-reader.php';
require_once __DIR__ . '/class-newsletter-news-listing.php';
require_once __DIR__ . '/class-newsletter-linked-post.php';

class PTK_Share_Settings {

    const PAGE_SLUG    = 'ptk-share-settings';
    const ACTION       = 'ptk_share_settings';
    const FB_OPTION    = 'ptk_share_facebook_url';
    const JOIN_OPTION  = 'ptk_join_url';
    const NEWS_OPTION  = 'ptk_news_url';
    const CAL_OPTION   = 'ptk_calendar_url';
    const EMAIL_OPTION = 'ptk_contact_email';
    /**
     * How a single post signs off -- school-wide, written once, added to
     * the end of every post the Hub writes. NOT the newsletter's own
     * per-issue signoff, which lives inside each issue's data and is
     * untouched by this. Blank means a post ends without one.
     */
    const SIGNOFF_OPTION = 'ptk_post_signoff';

    /** How long a sign-off may be. Long enough for three lines, short enough not to be a paragraph. */
    const SIGNOFF_MAX = 240;
    const NOTICE_KEY   = 'ptk_share_settings_notice_';

    /**
     * Round 4: the school's Google Calendar, normalized to its public
     * .ics address -- separate from CAL_OPTION above, which is the
     * calendar PAGE on the school's own website. See
     * PTK_Calendar_Source::normalize() for accepted input shapes and
     * includes/class-ics-events-ajax.php for the "Add from your
     * calendar" panel that reads this.
     */
    const GCAL_OPTION = 'ptk_gcal_ics_url';

    /** @var string */
    private static $hook = '';

    public static function init() {
        add_action( 'admin_menu', array( __CLASS__, 'add_page' ) );
        add_action( 'admin_post_' . self::ACTION, array( __CLASS__, 'handle_save' ) );
        add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue_assets' ) );
    }

    /* ------------------------------------------------------------------
     * Pure helpers (no WordPress) -- unit-tested.
     * ----------------------------------------------------------------*/

    /**
     * Check a pasted Facebook group link.
     *
     * @param mixed $raw
     * @return array{value:string,error:string} value '' with no error means "clear it".
     */
    public static function validate_facebook_url( $raw ) {
        $url = is_string( $raw ) ? trim( $raw ) : '';

        if ( '' === $url ) {
            return array( 'value' => '', 'error' => '' );
        }

        if ( preg_match( '#^http://#i', $url ) ) {
            return array(
                'value' => '',
                'error' => 'That link starts with http://, which isn’t secure. Please use the address that starts with https:// -- open your group in a browser and copy the address from the top of the window.',
            );
        }

        $parts = preg_match( '#^https://#i', $url ) ? parse_url( $url ) : false;
        $valid = is_array( $parts )
            && isset( $parts['scheme'], $parts['host'] )
            && 'https' === strtolower( $parts['scheme'] )
            && false !== strpos( $parts['host'], '.' )
            && ! preg_match( '/[\s<>"\'`]/', $url )
            && false !== filter_var( $url, FILTER_VALIDATE_URL );

        if ( ! $valid ) {
            return array(
                'value' => '',
                'error' => 'That doesn’t look like a full web address. Please paste the whole link, starting with https:// -- for example https://www.facebook.com/groups/yourgroup',
            );
        }

        return array( 'value' => $url, 'error' => '' );
    }

    /**
     * Check a Join / News / Calendar link: a web address or a bare email
     * (round 1 Decision 6 -- a bare email becomes a mailto: link, nobody
     * has to know the word "mailto"). Reuses
     * PTK_Newsletter_Data::sanitize_link_url() for the actual cleaning, and
     * adds the same "not saved, here's why" plain-English error the
     * Facebook field already has.
     *
     * @param mixed  $raw
     * @param string $example Shown in the error, e.g. "https://yourschool.org/join".
     * @return array{value:string,error:string}
     */
    public static function validate_link_field( $raw, $example ) {
        $url = is_string( $raw ) ? trim( $raw ) : '';

        if ( '' === $url ) {
            return array( 'value' => '', 'error' => '' );
        }

        $clean = PTK_Newsletter_Data::sanitize_link_url( $url );

        if ( '' === $clean ) {
            return array(
                'value' => '',
                'error' => 'That doesn’t look like a web address or an email. Please paste a full link starting with https://, or type an email address -- for example ' . $example . '.',
            );
        }

        return array( 'value' => $clean, 'error' => '' );
    }

    /**
     * Check a contact email: plain address, no mailto: prefix (it's used
     * both as a mailto: link and as plain display text).
     *
     * @param mixed $raw
     * @return array{value:string,error:string}
     */
    /**
     * Pure: clean a sign-off. Plain text over one or more lines, so a
     * school can write "Thank you, as always," and its name underneath.
     * Markup is stripped, runs of blank lines collapse to one break, and
     * the whole thing is capped -- this is a sign-off, not a paragraph.
     *
     * @param string $raw What was typed.
     * @return string
     */
    public static function sanitize_signoff( $raw ) {
        $raw = is_scalar( $raw ) ? (string) $raw : '';
        // strip_tags() keeps what is INSIDE a script or style tag, which
        // would land in the sign-off as stray words. Drop those whole.
        $raw = preg_replace( '#<(script|style)\b[^>]*>.*?</\1>#is', ' ', $raw );
        $raw = strip_tags( (string) $raw );
        // One newline character, whatever the browser sent.
        $raw = str_replace( array( "\r\n", "\r" ), "\n", $raw );
        // Trim every line, drop empty ones, keep the order.
        $lines = array();
        foreach ( explode( "\n", $raw ) as $line ) {
            $line = preg_replace( '/[\t ]+/', ' ', $line );
            $line = trim( $line );
            if ( '' !== $line ) {
                $lines[] = $line;
            }
        }
        $out = implode( "\n", $lines );
        if ( strlen( $out ) > self::SIGNOFF_MAX ) {
            $out = rtrim( substr( $out, 0, self::SIGNOFF_MAX ) );
        }
        return $out;
    }

    public static function validate_contact_email( $raw ) {
        $email = is_string( $raw ) ? trim( $raw ) : '';

        if ( '' === $email ) {
            return array( 'value' => '', 'error' => '' );
        }

        $clean = sanitize_email( $email );

        if ( '' === $clean || ! is_email( $clean ) ) {
            return array(
                'value' => '',
                'error' => 'That doesn’t look like an email address. Please type one like office@yourschool.org.',
            );
        }

        return array( 'value' => $clean, 'error' => '' );
    }

    /**
     * What to tell someone after they pick a color pair. The direction
     * (lightened/darkened) is read off the two ACTUAL hex values, so this
     * works the same whether it is being told about the text color moving
     * against a navy background or a custom one.
     *
     * @param string $picked What they chose ('#rrggbb').
     * @param string $saved  What was stored after the contrast guard.
     * @return string
     */
    public static function color_message( $picked, $saved ) {
        $picked = PTK_Share_Color::normalize_hex( $picked );
        $saved  = PTK_Share_Color::normalize_hex( $saved );

        if ( $picked === $saved ) {
            return sprintf( 'Saved. Your color %s reads clearly against your background.', $saved );
        }

        if ( PTK_Share_Color::relative_luminance( $saved ) > PTK_Share_Color::relative_luminance( $picked ) ) {
            return sprintf(
                'That color (%1$s) was too dark to read on your square, so we lightened it to %2$s and saved that instead.',
                $picked,
                $saved
            );
        }

        return sprintf(
            'That color (%1$s) was too hard to read on your square, so we darkened it to %2$s and saved that instead.',
            $picked,
            $saved
        );
    }

    /**
     * Work out which color was submitted: the typed color code or the
     * picker. Both are sent, and JavaScript keeps them in step -- but without
     * JavaScript they can disagree, so the one the person actually CHANGED
     * wins: the typed code if it differs from what the page showed
     * ($initial), otherwise the picker.
     *
     * Typed codes are forgiving: "1a2f5c", "#1a2f5c" and "#abc" all work.
     *
     * @param mixed $picker  The native color input's value.
     * @param mixed $typed   The text field's value.
     * @param mixed $initial The color the page was rendered with.
     * @return array{value:string,error:string} value '#rrggbb', or '' with an error.
     */
    public static function submitted_color( $picker, $typed, $initial ) {
        $typed   = is_string( $typed ) ? trim( $typed ) : '';
        $initial = PTK_Share_Color::is_hex( $initial ) ? PTK_Share_Color::normalize_hex( $initial ) : '';

        $typed_changed = '' !== $typed
            && ( ! PTK_Share_Color::is_hex( $typed ) || PTK_Share_Color::normalize_hex( $typed ) !== $initial );

        if ( $typed_changed ) {
            if ( PTK_Share_Color::is_hex( $typed ) ) {
                return array( 'value' => PTK_Share_Color::normalize_hex( $typed ), 'error' => '' );
            }
            return array(
                'value' => '',
                'error' => sprintf( '“%s” isn’t a color code. Type six letters and numbers, like 1a2f5c.', substr( $typed, 0, 40 ) ),
            );
        }

        if ( PTK_Share_Color::is_hex( $picker ) ) {
            return array( 'value' => PTK_Share_Color::normalize_hex( $picker ), 'error' => '' );
        }

        return array( 'value' => '', 'error' => 'Please pick a color or type its code, like 1a2f5c.' );
    }

    /**
     * Plain-English result of a test-fetch, from the number of upcoming
     * events found (or a specific failure reason). Pure so it's
     * unit-tested without a network call.
     *
     * @param string $reason  '' on success, else one of
     *                        'unreachable' | 'not_public' | 'not_calendar'.
     * @param int    $count   Upcoming event count, when $reason is ''.
     * @return string
     */
    public static function calendar_test_message( $reason, $count = 0 ) {
        switch ( $reason ) {
            case 'unreachable':
                return 'Couldn’t reach that calendar. Please check the address and try again.';
            case 'not_public':
                return 'That calendar isn’t public yet. In Google Calendar, open the calendar’s Settings, turn on “Make available to public,” then save this again.';
            case 'not_calendar':
                return 'That address didn’t return a calendar. Please copy the “Public address in iCal format” again from Google Calendar’s Settings → Integrate calendar.';
            default:
                if ( 0 === $count ) {
                    return 'Found your calendar, but no upcoming events yet.';
                }
                return sprintf( 'Found %d upcoming event%s.', $count, 1 === $count ? '' : 's' );
        }
    }

    /**
     * Which of the three places a color came from, in plain words. Kept for
     * the general "why is this the color you see" wording; the square
     * itself no longer has a Council-fallback source (4.3.0 amendment) --
     * this is not called for the square's two fields any more, but stays
     * available (and tested) as a small, reusable piece of copy.
     *
     * @param string $source 'own' | 'council' | 'default'
     * @return string
     */
    public static function source_label( $source ) {
        switch ( $source ) {
            case 'own':
                return 'your school’s own pick';
            case 'council':
                return 'the color the district council set for your school';
            default:
                return 'the color your school’s website came with, since nobody has set one yet';
        }
    }

    /* ------------------------------------------------------------------
     * WordPress
     * ----------------------------------------------------------------*/

    /**
     * 4.3.0: parented on the real top-level PTA Hub slug, same reason and
     * same fix as PTK_Newsletter_Builder::add_page() — see its docblock.
     * PTK_Newsletter_Builder::redirect_old_bookmark() keeps the old
     * `post_type=pta_newsletter` URL shape working.
     */
    public static function page_url( $args = array() ) {
        return add_query_arg(
            array_merge( array( 'post_type' => 'pta_knowledge', 'page' => self::PAGE_SLUG ), $args ),
            admin_url( 'edit.php' )
        );
    }

    public static function add_page() {
        self::$hook = (string) add_submenu_page(
            'edit.php?post_type=pta_knowledge',
            'Newsletter settings',
            'Newsletter settings',
            'manage_options',
            self::PAGE_SLUG,
            array( __CLASS__, 'render_page' )
        );
    }

    public static function enqueue_assets( $hook ) {
        if ( '' === self::$hook || $hook !== self::$hook ) {
            return;
        }
        wp_enqueue_style( 'ptk-share-settings', PTK_PLUGIN_URL . 'assets/css/share-settings.css', array(), PTK_VERSION );
        wp_enqueue_script( 'ptk-share-settings', PTK_PLUGIN_URL . 'assets/js/share-settings.js', array(), PTK_VERSION, true );
    }

    /**
     * Save all seven fields. Nonce-checked POST to admin-post.php.
     */
    /** The newsletter look a form submitted: a known theme key, else Editorial. */
    public static function look_choice( $submitted ) {
        return PTK_Newsletter_Theme::normalize_key( $submitted );
    }

    /**
     * A small picture of the newsletter's top (masthead + one announcement) in
     * a given look, as an <iframe srcdoc>. Decorative: the visible label lives
     * outside it.
     */
    private static function look_preview( $theme_key, $ink ) {
        $blocks = array(
            array(
                'type' => PTK_Newsletter_Data::TYPE_HEADER,
                'data' => array(
                    'school_name' => wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ),
                    'headline'    => 'Week of October 12',
                    'summary'     => '',
                    'greeting'    => '',
                ),
            ),
            array(
                'type' => PTK_Newsletter_Data::TYPE_ANNOUNCEMENT,
                'data' => array(
                    'when'     => 'Monday, October 12',
                    'headline' => 'Spirit Week starts Monday',
                    'text'     => 'Five days, five themes.',
                ),
            ),
        );
        $html = PTK_Newsletter_Renderer::render( $blocks, array(
            'theme'       => $theme_key,
            'ink'         => $ink,
            'school_name' => wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ),
            'logo_url'    => '',
        ) );
        $t   = PTK_Newsletter_Theme::get( $theme_key, $ink );
        $doc = '<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="' . esc_url( $t['fonts_url_page'] ) . '">'
            . '<style>html,body{margin:0;overflow:hidden;}body{width:600px;}</style></head><body>' . $html . '</body></html>';
        return '<iframe class="ptk-ss-look-frame" scrolling="no" tabindex="-1" aria-hidden="true" title="" srcdoc="' . esc_attr( $doc ) . '"></iframe>';
    }

    public static function handle_save() {
        if ( ! current_user_can( 'manage_options' ) ) {
            wp_die( 'Only this site’s administrators can change the newsletter settings.', 'Not allowed', array( 'response' => 403 ) );
        }
        check_admin_referer( self::ACTION );

        $notice = array(
            'messages'      => array(),
            'fb_error'      => '',
            'fb_typed'      => '',
            'bg_error'      => '',
            'bg_typed'      => '',
            'color_error'   => '',
            'color_typed'   => '',
            'join_error'    => '',
            'join_typed'    => '',
            'news_error'    => '',
            'news_typed'    => '',
            'cal_error'     => '',
            'cal_typed'     => '',
            'email_error'   => '',
            'email_typed'   => '',
            'gcal_error'    => '',
            'gcal_typed'    => '',
            'gcal_result'   => '',
            'school_error'  => '',
            'school_typed'  => '',
        );

        // ---- How the newsletter looks ----
        $look_before = PTK_Newsletter_Look::school_theme();
        $look_new    = self::look_choice( isset( $_POST['ptk_nl_theme_default'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_nl_theme_default'] ) ) : $look_before );
        update_option( PTK_Newsletter_Look::DEFAULT_OPTION, $look_new );
        if ( $look_new !== $look_before ) {
            $notice['messages'][] = array( 'ok', 'Saved. New newsletters will look ' . PTK_Newsletter_Theme::label( $look_new ) . '.' );
        }

        // ---- The school's color (its own setting, independent of the share colors) ----
        $school_choice = self::submitted_color(
            isset( $_POST['ptk_school_color'] ) ? (string) wp_unslash( $_POST['ptk_school_color'] ) : '',
            isset( $_POST['ptk_school_color_hex'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_school_color_hex'] ) ) : '',
            isset( $_POST['ptk_school_color_initial'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_school_color_initial'] ) ) : ''
        );
        if ( '' !== $school_choice['error'] ) {
            $notice['school_error'] = $school_choice['error'];
            $notice['school_typed'] = isset( $_POST['ptk_school_color_hex'] ) ? substr( sanitize_text_field( wp_unslash( $_POST['ptk_school_color_hex'] ) ), 0, 40 ) : '';
            $notice['messages'][] = array( 'error', 'Your school’s color was not saved. ' . $school_choice['error'] );
        } else {
            $school_previous = PTK_Newsletter_Look::school_ink();
            update_option( PTK_Newsletter_Look::COLOR_OPTION, $school_choice['value'] );
            if ( $school_previous !== PTK_Newsletter_Theme::normalize_ink( $school_choice['value'] ) ) {
                $notice['messages'][] = array( 'ok', sprintf( 'Your school’s color saved: %s.', $school_choice['value'] ) );
            }
        }

        // ---- Background color ----
        $bg_choice = self::submitted_color(
            isset( $_POST['ptk_share_bg_color'] ) ? (string) wp_unslash( $_POST['ptk_share_bg_color'] ) : '',
            isset( $_POST['ptk_share_bg_color_hex'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_share_bg_color_hex'] ) ) : '',
            isset( $_POST['ptk_share_bg_color_initial'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_share_bg_color_initial'] ) ) : ''
        );
        if ( '' !== $bg_choice['error'] ) {
            $notice['bg_error'] = $bg_choice['error'];
            $notice['bg_typed'] = isset( $_POST['ptk_share_bg_color_hex'] ) ? substr( sanitize_text_field( wp_unslash( $_POST['ptk_share_bg_color_hex'] ) ), 0, 40 ) : '';
            $notice['messages'][] = array( 'error', 'The background color was not saved. ' . $bg_choice['error'] );
        } else {
            $previous = get_option( PTK_Share_Color::BG_OPTION, '' );
            update_option( PTK_Share_Color::BG_OPTION, $bg_choice['value'] );
            if ( $previous !== $bg_choice['value'] ) {
                $notice['messages'][] = array( 'ok', sprintf( 'Background color saved: %s.', $bg_choice['value'] ) );
            }
        }

        // ---- Text color -- checked for readability against the background ----
        $background = ( '' !== $bg_choice['error'] )
            ? PTK_Share_Color::square_background_color()
            : PTK_Share_Color::normalize_hex( $bg_choice['value'] );

        $text_choice = self::submitted_color(
            isset( $_POST['ptk_share_color'] ) ? (string) wp_unslash( $_POST['ptk_share_color'] ) : '',
            isset( $_POST['ptk_share_color_hex'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_share_color_hex'] ) ) : '',
            isset( $_POST['ptk_share_color_initial'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_share_color_initial'] ) ) : ''
        );
        if ( '' !== $text_choice['error'] ) {
            $notice['color_error'] = $text_choice['error'];
            $notice['color_typed'] = isset( $_POST['ptk_share_color_hex'] ) ? substr( sanitize_text_field( wp_unslash( $_POST['ptk_share_color_hex'] ) ), 0, 40 ) : '';
            $notice['messages'][] = array( 'error', 'The text color was not saved. ' . $text_choice['error'] );
        } else {
            $picked   = $text_choice['value'];
            $saved    = PTK_Share_Color::readable_pair( $picked, $background );
            $previous = get_option( PTK_Share_Color::OPTION, '' );
            update_option( PTK_Share_Color::OPTION, $saved );
            if ( $previous !== $saved ) {
                $notice['messages'][] = array( $picked === $saved ? 'ok' : 'warn', self::color_message( $picked, $saved ) );
            }
        }

        // ---- Facebook group link ----
        // Not sanitize_text_field(): it would strip %XX from a pasted link.
        $typed  = isset( $_POST['ptk_share_facebook_url'] ) ? (string) wp_unslash( $_POST['ptk_share_facebook_url'] ) : '';
        $typed  = wp_check_invalid_utf8( $typed, true );
        $result = self::validate_facebook_url( $typed );
        $before = (string) get_option( self::FB_OPTION, '' );

        if ( '' !== $result['error'] ) {
            $notice['fb_error'] = $result['error'];
            $notice['fb_typed'] = substr( $typed, 0, 2000 );
            $notice['messages'][] = array( 'error', 'The Facebook group link was not saved. ' . $result['error'] );
        } elseif ( '' === $result['value'] ) {
            delete_option( self::FB_OPTION );
            if ( '' !== $before ) {
                $notice['messages'][] = array( 'ok', 'The Facebook group link is removed. The share panel won’t show a Facebook button.' );
            }
        } else {
            $clean = esc_url_raw( $result['value'], array( 'https' ) );
            if ( '' === $clean ) {
                $notice['fb_error'] = 'That link could not be saved. Please copy it again from your browser’s address bar.';
                $notice['fb_typed'] = substr( $typed, 0, 2000 );
                $notice['messages'][] = array( 'error', $notice['fb_error'] );
            } else {
                update_option( self::FB_OPTION, $clean );
                if ( $clean !== $before ) {
                    $notice['messages'][] = array( 'ok', 'Facebook group link saved.' );
                }
            }
        }

        // ---- Join / News / Calendar links ----
        $link_fields = array(
            'join'  => array( 'option' => self::JOIN_OPTION, 'post' => 'ptk_join_url', 'label' => 'Join the PTA link', 'example' => 'https://yourschool.givebacks.com/shop' ),
            'news'  => array( 'option' => self::NEWS_OPTION, 'post' => 'ptk_news_url', 'label' => 'Send us your news link', 'example' => 'https://yourschool.org/newsletter-submission-form' ),
            'cal'   => array( 'option' => self::CAL_OPTION, 'post' => 'ptk_calendar_url', 'label' => 'Calendar page link', 'example' => 'https://yourschool.org/calendar' ),
        );
        foreach ( $link_fields as $key => $field ) {
            $typed  = isset( $_POST[ $field['post'] ] ) ? (string) wp_unslash( $_POST[ $field['post'] ] ) : '';
            $typed  = wp_check_invalid_utf8( $typed, true );
            $result = self::validate_link_field( $typed, $field['example'] );
            $before = (string) get_option( $field['option'], '' );

            if ( '' !== $result['error'] ) {
                $notice[ $key . '_error' ] = $result['error'];
                $notice[ $key . '_typed' ] = substr( $typed, 0, 2000 );
                $notice['messages'][] = array( 'error', 'The ' . $field['label'] . ' was not saved. ' . $result['error'] );
            } elseif ( '' === $result['value'] ) {
                delete_option( $field['option'] );
                if ( '' !== $before ) {
                    $notice['messages'][] = array( 'ok', $field['label'] . ' removed.' );
                }
            } else {
                update_option( $field['option'], $result['value'] );
                if ( $result['value'] !== $before ) {
                    $notice['messages'][] = array( 'ok', $field['label'] . ' saved.' );
                }
            }
        }

        // ---- Contact email ----
        $typed  = isset( $_POST['ptk_contact_email'] ) ? sanitize_text_field( wp_unslash( $_POST['ptk_contact_email'] ) ) : '';
        $result = self::validate_contact_email( $typed );
        $before = (string) get_option( self::EMAIL_OPTION, '' );

        if ( '' !== $result['error'] ) {
            $notice['email_error'] = $result['error'];
            $notice['email_typed'] = substr( $typed, 0, 200 );
            $notice['messages'][] = array( 'error', 'The contact email was not saved. ' . $result['error'] );
        } elseif ( '' === $result['value'] ) {
            delete_option( self::EMAIL_OPTION );
            if ( '' !== $before ) {
                $notice['messages'][] = array( 'ok', 'Contact email removed.' );
            }
        } else {
            update_option( self::EMAIL_OPTION, $result['value'] );
            if ( $result['value'] !== $before ) {
                $notice['messages'][] = array( 'ok', 'Contact email saved.' );
            }
        }

        // ---- Google Calendar (for adding events) ----
        $typed  = isset( $_POST['ptk_gcal_ics_url'] ) ? (string) wp_unslash( $_POST['ptk_gcal_ics_url'] ) : '';
        $typed  = wp_check_invalid_utf8( $typed, true );
        $result = PTK_Calendar_Source::normalize( $typed );
        $before = (string) get_option( self::GCAL_OPTION, '' );

        if ( '' !== $result['error'] ) {
            $notice['gcal_error'] = $result['error'];
            $notice['gcal_typed'] = substr( $typed, 0, 2000 );
            $notice['messages'][] = array( 'error', 'The calendar address was not saved. ' . $result['error'] );
        } elseif ( '' === $result['url'] ) {
            delete_option( self::GCAL_OPTION );
            if ( '' !== $before ) {
                $notice['messages'][] = array( 'ok', 'Google Calendar removed. "Add from your calendar" is now hidden on step 2.' );
            }
        } else {
            $clean = esc_url_raw( $result['url'], array( 'https' ) );
            if ( '' === $clean ) {
                $notice['gcal_error'] = 'That address could not be saved. Please copy it again from Google Calendar.';
                $notice['messages'][] = array( 'error', $notice['gcal_error'] );
            } else {
                update_option( self::GCAL_OPTION, $clean );
                delete_transient( PTK_Ics_Events_Ajax::cache_key( $clean ) );

                $test = self::test_fetch_calendar( $clean );
                $notice['gcal_result'] = $test['message'];
                $notice['messages'][]  = array( '' === $test['reason'] ? 'ok' : 'warn', $test['message'] );
            }
        }

        // ---- Round 8: newsletters with news posts (both default OFF) ----
        $in_news_before = (bool) get_option( PTK_Newsletter_News_Listing::OPTION, false );
        $in_news_after  = ! empty( $_POST['ptk_newsletters_in_news'] );
        update_option( PTK_Newsletter_News_Listing::OPTION, $in_news_after ? 1 : 0 );
        if ( $in_news_before !== $in_news_after ) {
            $notice['messages'][] = array(
                'ok',
                $in_news_after
                    ? 'Newsletters will now appear with your news posts.'
                    : 'Newsletters no longer appear with your news posts.',
            );
        }

        // ---- 4.39.0: help from your own AI (default ON) ----
        $ai_before = PTK_Newsletter_Builder::ai_help_on();
        $ai_after  = ! empty( $_POST['ptk_nl_ai_help'] );
        update_option( PTK_Newsletter_Builder::AI_HELP_OPTION, $ai_after ? 1 : 0 );
        if ( $ai_before !== $ai_after ) {
            $notice['messages'][] = array(
                'ok',
                $ai_after
                    ? 'Stories now offer “Get help from your AI.”'
                    : 'Stories no longer offer “Get help from your AI.”',
            );
        }

        $linked_before = (bool) get_option( PTK_Newsletter_Linked_Post::OPTION, false );
        $linked_after  = ! empty( $_POST['ptk_newsletters_linked_post'] );
        update_option( PTK_Newsletter_Linked_Post::OPTION, $linked_after ? 1 : 0 );
        if ( $linked_before !== $linked_after ) {
            $notice['messages'][] = array(
                'ok',
                $linked_after
                    ? 'Publishing a newsletter will now also create (or update) a short linked post.'
                    : 'Newsletters no longer create a linked post. Posts already made are left as they are.',
            );
        }

        // ---- How a post signs off (school-wide, blank means none) ----
        // Only when the field was on the screen. It is only drawn while the
        // new look is on, and a form that never carried it must not be read
        // as "the school cleared their sign-off".
        if ( isset( $_POST['ptk_post_signoff'] ) ) {
            $signoff_before = (string) get_option( self::SIGNOFF_OPTION, '' );
            $signoff_after  = self::sanitize_signoff( wp_unslash( $_POST['ptk_post_signoff'] ) );
            if ( '' === $signoff_after ) {
                delete_option( self::SIGNOFF_OPTION );
            } else {
                update_option( self::SIGNOFF_OPTION, $signoff_after );
            }
            if ( $signoff_before !== $signoff_after ) {
                $notice['messages'][] = array(
                    'ok',
                    '' === $signoff_after
                        ? 'Posts will end without a sign-off.'
                        : 'Saved how your posts sign off.',
                );
            }
        }

        // ---- The new Hub look (per-site, on by default) ----
        $look_before = PTK_Hub_Look::on();
        update_option( PTK_Hub_Look::OPTION, PTK_Hub_Look::sanitize_choice( isset( $_POST['ptk_hub_new_look'] ) ? wp_unslash( $_POST['ptk_hub_new_look'] ) : null ) );
        $look_after = PTK_Hub_Look::on();
        if ( $look_before !== $look_after ) {
            $notice['messages'][] = array(
                'ok',
                $look_after
                    ? 'The new PTA Hub look is on for this site.'
                    : 'Back to the usual look.',
            );
        }

        // ---- Who gets the simple view by default (only meaningful with the new look on, but harmless to save either way) ----
        if ( class_exists( 'PTK_Simple_Mode' ) ) {
            $roles_submitted = isset( $_POST['ptk_simple_mode_roles'] ) ? (array) wp_unslash( $_POST['ptk_simple_mode_roles'] ) : array();
            $roles_all       = array_keys( wp_roles()->get_names() );
            $roles_before    = PTK_Simple_Mode::default_roles_for_site();
            $roles_after     = PTK_Simple_Mode::sanitize_roles( $roles_submitted, $roles_all );
            update_option( PTK_Simple_Mode::ROLES_OPTION, $roles_after );
            if ( $roles_before !== $roles_after ) {
                $notice['messages'][] = array( 'ok', 'Updated who gets the simple view by default.' );
            }
        }

        if ( empty( $notice['messages'] ) ) {
            $notice['messages'][] = array( 'ok', 'Settings saved. Nothing needed changing.' );
        }

        set_transient( self::NOTICE_KEY . get_current_user_id(), $notice, 5 * MINUTE_IN_SECONDS );

        wp_safe_redirect( self::page_url( array( 'saved' => 1 ) ) );
        exit;
    }

    /**
     * Fetch a calendar's .ics URL once, right after saving it, and report
     * a plain-English result. Short timeout -- this runs inline in the
     * save request, so it must not make the admin feel stuck.
     *
     * @param string $url The public .ics URL (already normalized).
     * @return array{message:string,reason:string} reason '' means success.
     */
    private static function test_fetch_calendar( $url ) {
        $response = wp_remote_get( $url, array( 'timeout' => 8, 'redirection' => 3 ) );

        if ( is_wp_error( $response ) ) {
            return array( 'message' => self::calendar_test_message( 'unreachable' ), 'reason' => 'unreachable' );
        }

        $code = (int) wp_remote_retrieve_response_code( $response );
        $body = wp_remote_retrieve_body( $response );

        if ( 404 === $code || 410 === $code ) {
            return array( 'message' => self::calendar_test_message( 'not_public' ), 'reason' => 'not_public' );
        }
        if ( $code < 200 || $code >= 300 ) {
            return array( 'message' => self::calendar_test_message( 'unreachable' ), 'reason' => 'unreachable' );
        }
        if ( false === strpos( $body, 'BEGIN:VCALENDAR' ) ) {
            return array( 'message' => self::calendar_test_message( 'not_calendar' ), 'reason' => 'not_calendar' );
        }

        $today = current_time( 'Y-m-d' );
        $until = gmdate( 'Y-m-d', strtotime( $today . ' +180 days' ) );
        $events = PTK_Ics_Reader::events_in_range( $body, $today, $until, wp_timezone_string() );

        return array( 'message' => self::calendar_test_message( '', count( $events ) ), 'reason' => '' );
    }

    /**
     * "How your posts sign off" -- the last line of every post the Hub
     * writes. Only drawn where posts can be written at all, which is only
     * where the new look is on: with it off this screen is exactly what it
     * always was, down to the byte.
     *
     * Its own method, not an inline branch: PHP's alternate if/endif
     * indentation leaks into the output and would change the page even
     * when the field itself is absent.
     */
    private static function signoff_field() {
        if ( ! class_exists( 'PTK_Hub_Look' ) || ! PTK_Hub_Look::on() ) {
            return '';
        }

        $value = (string) get_option( self::SIGNOFF_OPTION, '' );

        $out  = "\n                ";
        $out .= '<h2>How your posts sign off</h2>';
        $out .= '<p><label for="ptk-post-signoff">The last line of every post you write</label><br>';
        $out .= '<textarea class="large-text" id="ptk-post-signoff" name="ptk_post_signoff" rows="2" placeholder="Thank you, as always,&#10;Your Northeast PTA">';
        $out .= esc_textarea( $value );
        $out .= '</textarea></p>';
        $out .= '<p class="description">Written once here, added to the end of every post the Hub writes, so nobody retypes it. Leave it empty and posts simply end. This is separate from the sign-off on a newsletter.</p>';
        $out .= "\n\n                ";

        return $out;
    }

    public static function render_page() {
        if ( ! current_user_can( 'manage_options' ) ) {
            wp_die( 'Only this site’s administrators can change the newsletter settings.', 'Not allowed', array( 'response' => 403 ) );
        }

        $notice = get_transient( self::NOTICE_KEY . get_current_user_id() );
        if ( false !== $notice ) {
            delete_transient( self::NOTICE_KEY . get_current_user_id() );
        }
        if ( ! is_array( $notice ) ) {
            $notice = array();
        }
        $notice = array_merge( array(
            'fb_error' => '', 'fb_typed' => '',
            'bg_error' => '', 'bg_typed' => '',
            'color_error' => '', 'color_typed' => '',
            'school_error' => '', 'school_typed' => '',
            'join_error' => '', 'join_typed' => '',
            'news_error' => '', 'news_typed' => '',
            'cal_error' => '', 'cal_typed' => '',
            'email_error' => '', 'email_typed' => '',
            'gcal_error' => '', 'gcal_typed' => '', 'gcal_result' => '',
            'messages' => array(),
        ), $notice );

        $bg_raw   = get_option( PTK_Share_Color::BG_OPTION, '' );
        $bg_has   = PTK_Share_Color::is_hex( $bg_raw );
        $bg_value = PTK_Share_Color::square_background_color();
        $bg_typed = '' !== $notice['bg_error'] ? (string) $notice['bg_typed'] : $bg_value;

        $text_raw   = get_option( PTK_Share_Color::OPTION, '' );
        $text_has   = PTK_Share_Color::is_hex( $text_raw );
        $text_value = PTK_Share_Color::square_text_color();
        $drawn      = PTK_Share_Color::readable_pair( $text_value, $bg_value );
        $text_typed = '' !== $notice['color_error'] ? (string) $notice['color_typed'] : $text_value;

        $look_current = PTK_Newsletter_Look::school_theme();
        $look_ink     = PTK_Newsletter_Look::school_ink();
        $school_value = $look_ink;
        $school_typed = '' !== $notice['school_error'] ? (string) $notice['school_typed'] : $school_value;
        $school_band  = PTK_Newsletter_Theme::band( $look_ink );

        $fb_value    = '' !== $notice['fb_error'] ? (string) $notice['fb_typed'] : (string) get_option( self::FB_OPTION, '' );
        $join_value  = '' !== $notice['join_error'] ? (string) $notice['join_typed'] : (string) get_option( self::JOIN_OPTION, '' );
        $news_value  = '' !== $notice['news_error'] ? (string) $notice['news_typed'] : (string) get_option( self::NEWS_OPTION, '' );
        $cal_value   = '' !== $notice['cal_error'] ? (string) $notice['cal_typed'] : (string) get_option( self::CAL_OPTION, '' );
        $email_value = '' !== $notice['email_error'] ? (string) $notice['email_typed'] : (string) get_option( self::EMAIL_OPTION, '' );
        $gcal_value  = '' !== $notice['gcal_error'] ? (string) $notice['gcal_typed'] : (string) get_option( self::GCAL_OPTION, '' );
        ?>
        <div class="wrap ptk-share-settings">
            <h1>Newsletter settings</h1>
            <p class="ptk-ss-intro">Set these once and every newsletter carries them automatically: how your newsletter looks and your school&#8217;s color, the two colors on the Instagram square, your Facebook group, the links families use to join, send news, and see the calendar, and where questions should go. Leave anything blank to leave it out of the newsletter -- nothing here is required.</p>

            <?php foreach ( (array) $notice['messages'] as $msg ) :
                if ( ! is_array( $msg ) || count( $msg ) < 2 ) {
                    continue;
                }
                $kind = in_array( $msg[0], array( 'ok', 'warn', 'error' ), true ) ? $msg[0] : 'ok';
                ?>
                <div class="ptk-ss-msg ptk-ss-msg-<?php echo esc_attr( $kind ); ?>" role="<?php echo 'error' === $kind ? 'alert' : 'status'; ?>">
                    <p><?php echo esc_html( $msg[1] ); ?></p>
                </div>
            <?php endforeach; ?>

            <form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" novalidate data-ptk-share-settings>
                <input type="hidden" name="action" value="<?php echo esc_attr( self::ACTION ); ?>">
                <?php wp_nonce_field( self::ACTION ); ?>

                <h2>How should your newsletter look?</h2>
                <div class="ptk-ss-looks" role="radiogroup" aria-label="How should your newsletter look?">
                    <?php foreach ( PTK_Newsletter_Theme::keys() as $look_key ) : ?>
                        <label class="ptk-ss-look">
                            <span class="ptk-ss-look-pic"><?php echo self::look_preview( $look_key, $look_ink ); // phpcs:ignore WordPress.Security.EscapeOutput -- built and escaped in look_preview(). ?></span>
                            <span class="ptk-ss-look-name">
                                <input type="radio" name="ptk_nl_theme_default" value="<?php echo esc_attr( $look_key ); ?>"<?php checked( $look_key, $look_current ); ?>>
                                <?php echo esc_html( PTK_Newsletter_Theme::label( $look_key ) ); ?>
                            </span>
                        </label>
                    <?php endforeach; ?>
                </div>
                <p class="description">New issues use this look. Issues already sent keep theirs.</p>

                <div class="ptk-ss-colorfield">
                    <label for="ptk-school-color"><strong>Your school&#8217;s color</strong> -- default navy (#1a2f5c)</label>
                    <div class="ptk-ss-picker">
                        <input type="color" id="ptk-school-color" name="ptk_school_color" value="<?php echo esc_attr( $school_value ); ?>" data-ptk-school-picker>
                        <label for="ptk-school-color-hex" class="screen-reader-text">School color code</label>
                        <input type="text" id="ptk-school-color-hex" name="ptk_school_color_hex" class="ptk-ss-hex" value="<?php echo esc_attr( $school_typed ); ?>" maxlength="7" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="1a2f5c" data-ptk-school-hex aria-describedby="ptk-school-color-error"<?php echo '' !== $notice['school_error'] ? ' aria-invalid="true"' : ''; ?>>
                        <input type="hidden" name="ptk_school_color_initial" value="<?php echo esc_attr( $school_value ); ?>">
                    </div>
                    <p class="ptk-ss-field-error" id="ptk-school-color-error" role="alert"><?php echo esc_html( $notice['school_error'] ); ?></p>
                    <p class="description">Used for your newsletter: Editorial&#8217;s headline band, dates and buttons, or Hand-made&#8217;s handwriting and circled dates.<?php if ( $school_band !== $school_value ) : ?> In your newsletter it is darkened to <code><?php echo esc_html( $school_band ); ?></code> so the words on it can be read.<?php endif; ?></p>
                </div>

                <hr>

                <h2>Colors on the Instagram square</h2>
                <p>Two colors: the square's background and its text. Leave either one alone and it uses the default shown below.</p>

                <div class="ptk-ss-color">
                    <div class="ptk-ss-colorfield">
                        <label for="ptk-share-bg-color"><strong>Background</strong> -- default navy (#1a2f5c)</label>
                        <div class="ptk-ss-picker">
                            <input type="color" id="ptk-share-bg-color" name="ptk_share_bg_color" value="<?php echo esc_attr( $bg_value ); ?>" data-ptk-bg-picker>
                            <label for="ptk-share-bg-color-hex" class="screen-reader-text">Background color code</label>
                            <input type="text" id="ptk-share-bg-color-hex" name="ptk_share_bg_color_hex" class="ptk-ss-hex" value="<?php echo esc_attr( $bg_typed ); ?>" maxlength="7" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="1a2f5c" data-ptk-bg-hex aria-describedby="ptk-share-bg-error"<?php echo '' !== $notice['bg_error'] ? ' aria-invalid="true"' : ''; ?>>
                            <input type="hidden" name="ptk_share_bg_color_initial" value="<?php echo esc_attr( $bg_value ); ?>">
                        </div>
                        <p class="ptk-ss-field-error" id="ptk-share-bg-error" role="alert"><?php echo esc_html( $notice['bg_error'] ); ?></p>
                    </div>

                    <div class="ptk-ss-colorfield">
                        <label for="ptk-share-color"><strong>Text</strong> -- default white (#ffffff)</label>
                        <div class="ptk-ss-picker">
                            <input type="color" id="ptk-share-color" name="ptk_share_color" value="<?php echo esc_attr( $text_value ); ?>" data-ptk-text-picker>
                            <label for="ptk-share-color-hex" class="screen-reader-text">Text color code</label>
                            <input type="text" id="ptk-share-color-hex" name="ptk_share_color_hex" class="ptk-ss-hex" value="<?php echo esc_attr( $text_typed ); ?>" maxlength="7" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="ffffff" data-ptk-text-hex aria-describedby="ptk-share-color-error"<?php echo '' !== $notice['color_error'] ? ' aria-invalid="true"' : ''; ?>>
                            <input type="hidden" name="ptk_share_color_initial" value="<?php echo esc_attr( $text_value ); ?>">
                        </div>
                        <p class="ptk-ss-field-error" id="ptk-share-color-error" role="alert"><?php echo esc_html( $notice['color_error'] ); ?></p>
                        <?php if ( $text_has && $drawn !== $text_value ) : ?>
                            <p class="description">On your square it is adjusted to <code><?php echo esc_html( $drawn ); ?></code> so it can be read against the background.</p>
                        <?php endif; ?>
                    </div>

                    <div class="ptk-ss-preview-wrap">
                        <div class="ptk-ss-preview" data-preview aria-hidden="true" style="--ptk-ss-bg:<?php echo esc_attr( $bg_value ); ?>;--ptk-ss-accent:<?php echo esc_attr( $drawn ); ?>;">
                            <span class="ptk-ss-preview-eyebrow">NEWSLETTER</span>
                            <span class="ptk-ss-preview-rule"></span>
                            <span class="ptk-ss-preview-issue">№ 041</span>
                            <span class="ptk-ss-preview-date">Week of September 21</span>
                        </div>
                        <p class="ptk-ss-preview-note" data-preview-note aria-live="polite">How the colors look on the square.</p>
                    </div>
                </div>

                <h2>Facebook group link</h2>
                <p>
                    <label for="ptk-share-facebook-url">Your PTA’s Facebook group</label><br>
                    <input type="url" class="regular-text" id="ptk-share-facebook-url" name="ptk_share_facebook_url" value="<?php echo esc_attr( $fb_value ); ?>" placeholder="https://www.facebook.com/groups/yourgroup" inputmode="url" autocomplete="off"<?php echo '' !== $notice['fb_error'] ? ' aria-invalid="true" aria-describedby="ptk-share-facebook-error"' : ''; ?>>
                </p>
                <?php if ( '' !== $notice['fb_error'] ) : ?>
                    <p class="ptk-ss-field-error" id="ptk-share-facebook-error"><?php echo esc_html( $notice['fb_error'] ); ?></p>
                <?php endif; ?>
                <p class="description">Open your group in a browser and copy the address from the top of the window. It must start with https://. Leave it empty if your PTA has no group -- the share panel then leaves out the Facebook button.</p>

                <h2>Join the PTA</h2>
                <p>
                    <label for="ptk-join-url">Where families go to join</label><br>
                    <input type="text" inputmode="url" class="regular-text" id="ptk-join-url" name="ptk_join_url" value="<?php echo esc_attr( $join_value ); ?>" placeholder="https://yourschool.org/join or join@yourschool.org" autocomplete="off"<?php echo '' !== $notice['join_error'] ? ' aria-invalid="true" aria-describedby="ptk-join-error"' : ''; ?>>
                </p>
                <?php if ( '' !== $notice['join_error'] ) : ?>
                    <p class="ptk-ss-field-error" id="ptk-join-error"><?php echo esc_html( $notice['join_error'] ); ?></p>
                <?php endif; ?>
                <p class="description">A web address, or a plain email address. Shows as "Join the PTA for 2026–2027 →" in the masthead of every newsletter. Leave it empty to leave the link out.</p>

                <h2>Send us your news</h2>
                <p>
                    <label for="ptk-news-url">Where families send news to include</label><br>
                    <input type="text" inputmode="url" class="regular-text" id="ptk-news-url" name="ptk_news_url" value="<?php echo esc_attr( $news_value ); ?>" placeholder="https://yourschool.org/submit-news or news@yourschool.org" autocomplete="off"<?php echo '' !== $notice['news_error'] ? ' aria-invalid="true" aria-describedby="ptk-news-error"' : ''; ?>>
                </p>
                <?php if ( '' !== $notice['news_error'] ) : ?>
                    <p class="ptk-ss-field-error" id="ptk-news-error"><?php echo esc_html( $notice['news_error'] ); ?></p>
                <?php endif; ?>
                <p class="description">Your news submission form, or an email address -- either works. Adds a "Got news? Put it in the newsletter." closing to every newsletter, right before the footer, with "Open the submission form" or "Email your news to …" to match. Leave it empty and that closing is left out.</p>

                <h2>Calendar page on your website</h2>
                <p>
                    <label for="ptk-calendar-url">Where families see the full calendar</label><br>
                    <input type="text" inputmode="url" class="regular-text" id="ptk-calendar-url" name="ptk_calendar_url" value="<?php echo esc_attr( $cal_value ); ?>" placeholder="https://yourschool.org/calendar" autocomplete="off"<?php echo '' !== $notice['cal_error'] ? ' aria-invalid="true" aria-describedby="ptk-calendar-error"' : ''; ?>>
                </p>
                <?php if ( '' !== $notice['cal_error'] ) : ?>
                    <p class="ptk-ss-field-error" id="ptk-calendar-error"><?php echo esc_html( $notice['cal_error'] ); ?></p>
                <?php endif; ?>
                <p class="description">The calendar page on your own website, like https://northeastpta.org/calendar -- not your Google Calendar address. Adds a "See full calendar →" link next to "What's coming up", shown once there's at least one date listed. Leave it empty to leave the link out.</p>

                <h2>Google Calendar (for adding events)</h2>
                <p>
                    <label for="ptk-gcal-url">Your PTA’s Google Calendar</label><br>
                    <input type="text" inputmode="url" class="regular-text" id="ptk-gcal-url" name="ptk_gcal_ics_url" value="<?php echo esc_attr( $gcal_value ); ?>" placeholder="https://calendar.google.com/calendar/ical/…/public/basic.ics" autocomplete="off"<?php echo '' !== $notice['gcal_error'] ? ' aria-invalid="true" aria-describedby="ptk-gcal-error"' : ''; ?>>
                </p>
                <?php if ( '' !== $notice['gcal_error'] ) : ?>
                    <p class="ptk-ss-field-error" id="ptk-gcal-error"><?php echo esc_html( $notice['gcal_error'] ); ?></p>
                <?php endif; ?>
                <?php if ( '' === $notice['gcal_error'] && '' !== $notice['gcal_result'] ) : ?>
                    <p class="ptk-ss-field-result"><?php echo esc_html( $notice['gcal_result'] ); ?></p>
                <?php endif; ?>
                <p class="description">In Google Calendar: open your calendar’s <strong>Settings</strong>, then <strong>“Integrate calendar,”</strong> and paste the <strong>“Public address in iCal format.”</strong> The calendar must be set to public. This is different from the calendar page above -- it&#8217;s what lets step 2 of the newsletter builder offer &#8220;Add from your calendar.&#8221; Leave it empty to hide that button.</p>

                <h2>Newsletters in your news list</h2>
                <p>
                    <label for="ptk-newsletters-in-news">
                        <input type="checkbox" id="ptk-newsletters-in-news" name="ptk_newsletters_in_news" value="1"<?php checked( (bool) get_option( PTK_Newsletter_News_Listing::OPTION, false ) ); ?>>
                        Show newsletters with your news posts
                    </label>
                </p>
                <p class="description">Published newsletters also appear in your news list, blog page and RSS feed, as if they were posts. They stay one page &mdash; nothing is copied.</p>

                <p>
                    <label for="ptk-newsletters-linked-post">
                        <input type="checkbox" id="ptk-newsletters-linked-post" name="ptk_newsletters_linked_post" value="1"<?php checked( (bool) get_option( PTK_Newsletter_Linked_Post::OPTION, false ) ); ?>>
                        Also add a short news post that links to it
                    </label>
                </p>
                <p class="description">Creates a real, separate post &mdash; a short summary with a link to the full newsletter &mdash; every time you publish or update one. Turning this off later leaves any posts it already made in place.</p>
                <?php if ( get_option( PTK_Newsletter_News_Listing::OPTION, false ) && get_option( PTK_Newsletter_Linked_Post::OPTION, false ) ) : ?>
                    <p class="description"><strong>Heads up:</strong> with both of these on, a newsletter can show up twice in your news list &mdash; once as itself, once as the short linked post.</p>
                <?php endif; ?>

                <h2>Help from your own AI</h2>
                <p>
                    <label for="ptk-nl-ai-help">
                        <input type="checkbox" id="ptk-nl-ai-help" name="ptk_nl_ai_help" value="1"<?php checked( PTK_Newsletter_Builder::ai_help_on() ); ?>>
                        Offer &#8220;Get help from your AI&#8221; on stories
                    </label>
                </p>
                <p class="description">Volunteers can turn a messy email or a flyer into a story with the ChatGPT, Claude or Grok they already use. This site never sends anything to an AI: it gives them a prompt to copy, and they paste the answer back. No account or key is needed here.</p>

                <h2>Contact email</h2>
                <p>
                    <label for="ptk-contact-email">Where questions about the newsletter go</label><br>
                    <input type="email" class="regular-text" id="ptk-contact-email" name="ptk_contact_email" value="<?php echo esc_attr( $email_value ); ?>" placeholder="office@yourschool.org" autocomplete="off"<?php echo '' !== $notice['email_error'] ? ' aria-invalid="true" aria-describedby="ptk-contact-email-error"' : ''; ?>>
                </p>
                <?php if ( '' !== $notice['email_error'] ) : ?>
                    <p class="ptk-ss-field-error" id="ptk-contact-email-error"><?php echo esc_html( $notice['email_error'] ); ?></p>
                <?php endif; ?>
                <p class="description">Added to the "Got news?" closing as "Questions? Email {address}." Only shown when a news link above is also set. Leave it empty to leave it out.</p>

<?php echo self::signoff_field(); // phpcs:ignore WordPress.Security.EscapeOutput -- escapes its own text. ?>
                <h2>The look of these screens</h2>
                <p>
                    <label for="ptk-hub-new-look">
                        <input type="checkbox" id="ptk-hub-new-look" name="ptk_hub_new_look" value="1"<?php checked( PTK_Hub_Look::on() ); ?>>
                        Use the new PTA Hub look on this site
                    </label>
                </p>
                <p class="description">A calmer, plainer set of screens, with plain-English questions instead of technical labels. On for every school &mdash; it changes only what you and other volunteers see when you sign in, never what families see on the website.</p>

                <?php if ( class_exists( 'PTK_Simple_Mode' ) ) :
                    $simple_roles = PTK_Simple_Mode::default_roles_for_site();
                    $all_roles    = wp_roles()->get_names();
                    ?>
                    <div class="ptk-ss-simple-roles<?php echo PTK_Hub_Look::on() ? '' : ' ptk-ss-hidden'; ?>" data-ptk-simple-roles>
                        <h2>Who gets the simple view by default</h2>
                        <?php foreach ( $all_roles as $role_slug => $role_name ) : ?>
                            <p>
                                <label for="ptk-simple-role-<?php echo esc_attr( $role_slug ); ?>">
                                    <input type="checkbox" id="ptk-simple-role-<?php echo esc_attr( $role_slug ); ?>" name="ptk_simple_mode_roles[]" value="<?php echo esc_attr( $role_slug ); ?>"<?php checked( in_array( $role_slug, $simple_roles, true ) ); ?>>
                                    <?php echo esc_html( translate_user_role( $role_name ) ); ?>
                                </label>
                            </p>
                        <?php endforeach; ?>
                        <p class="description">People can always switch for themselves.</p>
                    </div>
                <?php endif; ?>

                <?php submit_button( 'Save settings' ); ?>
            </form>
        </div>
        <?php
    }
}

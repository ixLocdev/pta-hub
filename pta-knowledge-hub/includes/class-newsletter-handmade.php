<?php
/**
 * Hand-made: the newsletter as a note sent home in a backpack.
 *
 * Markup only. PTK_Newsletter_Renderer parses every block, records its
 * sections and computes rich text, images and dates; it then hands the plain
 * values here when the theme is Hand-made. Every data-* hook the Builder
 * preview and the relabel script rely on is kept exactly.
 *
 * Decoration (tilts, shadows) is optional: where a client ignores
 * transform/box-shadow, a note is still a white card on cream paper.
 * No one-sided borders anywhere.
 *
 * Pure: only esc_html / esc_attr / esc_url, and never a call back into the
 * renderer.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class PTK_Newsletter_Handmade {

    /** One section on the paper. */
    private static function section( $t, $inner, $attrs = '', $padding = '30px 20px' ) {
        return '<div' . $attrs . ' style="font-family:' . $t['font_sans'] . ';color:' . esc_attr( $t['hand']['text'] ) . ';background:' . esc_attr( $t['hand']['paper'] ) . ';padding:' . $padding . ';box-sizing:border-box;overflow:hidden;overflow-wrap:anywhere;word-break:break-word;">'
            . '<div style="max-width:760px;margin:0 auto;">' . $inner . '</div></div>';
    }

    /** A handwritten heading. */
    private static function hand_heading( $t, $text, $size = 40, $color = '' ) {
        $color = '' !== $color ? $color : $t['hand']['text'];
        return '<h2 style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:' . (int) $size . 'px;line-height:0.95;margin:0 0 16px;color:' . esc_attr( $color ) . ';">' . esc_html( $text ) . '</h2>';
    }

    /** A strip of tape across the top edge of a note. */
    private static function tape( $t, $width = 70, $rotate = 2, $height = 20 ) {
        return '<div aria-hidden="true" style="position:absolute;top:-' . (int) ( $height / 2 ) . 'px;left:50%;width:' . (int) $width . 'px;height:' . (int) $height . 'px;background:' . esc_attr( $t['hand']['tape'] ) . ';transform:translateX(-50%) rotate(' . (float) $rotate . 'deg);"></div>';
    }

    /** A white note, taped, slightly tilted. */
    private static function note( $t, $inner, $rotate = -1, $padding = '26px 22px 20px', $attrs = '', $tape = array( 70, 2, 20 ) ) {
        return '<div' . $attrs . ' style="position:relative;background:' . esc_attr( $t['hand']['note'] ) . ';box-shadow:0 2px 8px rgba(0,0,0,0.08);padding:' . $padding . ';transform:rotate(' . (float) $rotate . 'deg);">'
            . self::tape( $t, $tape[0], $tape[1], $tape[2] ) . $inner . '</div>';
    }

    /** A slightly tilted hand-drawn rule, full width. */
    private static function rule( $t, $rotate = -0.4, $margin = '18px 0 0' ) {
        return '<div aria-hidden="true" style="height:2px;background:' . esc_attr( $t['hand']['ink'] ) . ';opacity:0.25;border-radius:2px;margin:' . $margin . ';transform:rotate(' . (float) $rotate . 'deg);"></div>';
    }

    /** A link worth drawing: both a usable URL and some text. */
    private static function has_link( $url, $text ) {
        return '' !== trim( $text ) && '' !== trim( esc_url( $url ) );
    }

    /** The round ink button. */
    public static function button( $t, $url, $text ) {
        return '<a href="' . esc_url( $url ) . '" style="display:inline-block;background:' . esc_attr( $t['hand']['ink'] ) . ';color:#ffffff;font-family:' . $t['font_sans'] . ';font-weight:800;font-size:15px;padding:12px 22px;border-radius:999px;text-decoration:none;">' . esc_html( $text ) . '</a>';
    }

    /** A text link in ink. */
    private static function link( $t, $url, $text, $size = 15 ) {
        return '<a href="' . esc_url( $url ) . '" style="color:' . esc_attr( $t['hand']['ink'] ) . ';font-weight:800;font-size:' . (int) $size . 'px;text-decoration:underline;text-underline-offset:3px;">' . esc_html( $text ) . '</a>';
    }

    /**
     * Masthead.
     *
     * @param string $greeting_html Rich greeting (may be '').
     */
    public static function header( $t, $school_name, $join_url, $join_text, $issue_label_line, $headline, $date_display, $summary, $logo_url, $greeting_html = '' ) {
        $h = $t['hand'];

        $name = '';
        if ( '' !== trim( $logo_url ) ) {
            $name .= '<img src="' . esc_url( $logo_url ) . '" alt="' . esc_attr( $school_name ) . '" style="width:32px;height:32px;display:block;flex-shrink:0;" />';
        }
        $name .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:22px;line-height:1.1;color:' . esc_attr( $h['ink'] ) . ';">' . esc_html( $school_name ) . '</div>';

        $in  = '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">';
        $in .= '<div style="display:flex;align-items:center;gap:10px;">' . $name . '</div>';
        if ( '' !== trim( $join_url ) ) {
            $in .= self::link( $t, $join_url, $join_text, 13 );
        }
        $in .= '</div>';

        if ( '' !== trim( $issue_label_line ) ) {
            $in .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:18px;color:' . esc_attr( $h['label'] ) . ';margin-top:14px;">' . esc_html( $issue_label_line ) . '</div>';
        }
        if ( '' !== trim( $headline ) ) {
            $in .= '<h1 style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:clamp(40px,9vw,58px);line-height:0.9;margin:2px 0 8px;color:' . esc_attr( $h['text'] ) . ';">' . esc_html( $headline ) . '</h1>';
        }

        $bits = array();
        if ( '' !== trim( $date_display ) ) {
            $bits[] = '<b style="color:' . esc_attr( $h['text'] ) . ';">' . esc_html( $date_display ) . '</b>';
        }
        if ( '' !== trim( $summary ) ) {
            $bits[] = esc_html( $summary );
        }
        if ( $bits ) {
            $in .= '<div style="font-size:14px;line-height:1.5;color:' . esc_attr( $h['muted'] ) . ';">' . implode( ' · ', $bits ) . '</div>';
        }
        if ( '' !== trim( $greeting_html ) ) {
            $in .= '<div style="font-size:16px;line-height:1.65;color:' . esc_attr( $h['muted'] ) . ';margin:16px 0 0;max-width:620px;">' . $greeting_html . '</div>';
        }
        $in .= self::rule( $t );

        return self::section( $t, $in, ' data-ptk-block="header"', '30px 20px 18px' );
    }

    /**
     * Announcement note.
     *
     * @param array $rows            Timeline rows (date, time, what).
     * @param array $states          PTK_Newsletter_Data::timeline_states() result.
     * @param array $timeline_dates  Formatted date string per row.
     */
    public static function announcement( $t, $when, $headline, $text_html, $rows, $states, $btn_url, $btn_text, $timeline_dates ) {
        $h = $t['hand'];

        $in = '';
        if ( '' !== trim( $when ) ) {
            $in .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:22px;line-height:1.1;color:' . esc_attr( $h['ink'] ) . ';">' . esc_html( $when ) . '</div>';
        }
        if ( '' !== trim( $headline ) ) {
            $in .= '<h2 style="font-family:' . $t['font_sans'] . ';font-weight:800;font-size:clamp(26px,5vw,34px);line-height:1.05;margin:2px 0 0;color:' . esc_attr( $h['text'] ) . ';">' . esc_html( $headline ) . '</h2>';
        }
        if ( '' !== trim( $text_html ) ) {
            $in .= '<div style="font-size:16px;line-height:1.6;margin-top:10px;color:#444444;">' . $text_html . '</div>';
        }

        if ( ! empty( $rows ) ) {
            $in .= '<div style="margin-top:16px;">';
            foreach ( $rows as $i => $r ) {
                $deadline = ! empty( $states[ $i ]['deadline'] );
                $past     = ! empty( $states[ $i ]['past'] );
                $date_txt = isset( $timeline_dates[ $i ] ) ? $timeline_dates[ $i ] : '';

                $detail = '';
                if ( '' !== trim( $r['time'] ) ) {
                    $detail .= '<strong style="color:' . esc_attr( $h['text'] ) . ';">' . esc_html( $r['time'] ) . '</strong>';
                }
                if ( '' !== trim( $r['time'] ) && '' !== trim( $r['what'] ) ) {
                    $detail .= ' · ';
                }
                if ( '' !== trim( $r['what'] ) ) {
                    $detail .= esc_html( $r['what'] );
                }

                $date_style = 'font-family:' . $t['font_hand'] . ';font-weight:700;font-size:22px;line-height:1.1;color:' . esc_attr( $h['ink'] ) . ';min-width:110px;';
                if ( $deadline ) {
                    $date_style .= 'color:' . esc_attr( $h['text'] ) . ';background:' . esc_attr( $h['tape_hex'] ) . ';padding:0 8px;';
                }
                $row_style = 'display:flex;flex-wrap:wrap;gap:2px 16px;align-items:baseline;padding:6px 0;' . ( $past ? 'opacity:0.45;' : '' );

                $in .= '<div data-timeline-date="' . esc_attr( $r['date'] ) . '"' . ( $deadline ? ' data-timeline-deadline' : '' ) . ' style="' . $row_style . '">';
                $in .= '<span style="' . $date_style . '"><span style="display:inline-block;">' . esc_html( $date_txt ) . '</span></span>';
                $in .= '<span style="font-size:15px;line-height:1.5;color:#444444;">' . $detail . '</span>';
                $in .= '</div>';
            }
            $in .= '</div>';
        }

        if ( self::has_link( $btn_url, $btn_text ) ) {
            $in .= '<div style="margin-top:18px;">' . self::button( $t, $btn_url, $btn_text ) . '</div>';
        }

        return self::section( $t, self::note( $t, $in, -1 ), ' data-ptk-block="announcement"', '34px 20px' );
    }

    /**
     * What's coming up.
     *
     * @param array $rows Each: date, title, desc_html, month, day, weekday, label, past.
     */
    public static function events( $t, $anchor_id, $calendar_url, $rows ) {
        $h = $t['hand'];

        $in  = '<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:6px;">';
        $in .= self::hand_heading( $t, "What's coming up", 40 );
        if ( '' !== trim( $calendar_url ) ) {
            $in .= self::link( $t, $calendar_url, 'See full calendar →', 14 );
        }
        $in .= '</div>';

        $tilts = array( -5, 4, -2, 3 );
        foreach ( array_values( $rows ) as $i => $row ) {
            $past  = ! empty( $row['past'] );
            $color = $past ? $h['label'] : $h['ink'];
            $tilt  = $tilts[ $i % 4 ];

            $in .= '<div data-event-row style="display:flex;gap:16px;align-items:center;padding:10px 0;' . ( $past ? 'opacity:0.45;' : '' ) . '">';
            if ( '' === $row['month'] ) {
                // No readable date: a "?" in the ring keeps the row aligned.
                $row['day'] = '?';
            }
            $in .= '<div data-event-numeral style="font-family:' . $t['font_hand'] . ';font-weight:700;color:' . esc_attr( $color ) . ';border:2px solid currentColor;border-radius:50%;width:60px;height:60px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:0.85;flex:0 0 auto;text-align:center;transform:rotate(' . (int) $tilt . 'deg);">';
            if ( '' !== $row['month'] ) {
                $in .= '<span style="font-size:15px;">' . esc_html( $row['month'] ) . '</span>';
            }
            $in .= '<span style="font-size:30px;">' . esc_html( $row['day'] ) . '</span>';
            $in .= '</div>';

            $chip_style = 'display:inline-block;font-family:' . $t['font_hand'] . ';font-weight:700;font-size:18px;line-height:1.3;'
                . ( $past
                    ? 'color:#4a4a4a;background:#e6e3dc;'
                    : 'color:' . $h['text'] . ';background:' . $h['tape_hex'] . ';' )
                . 'padding:0 8px;transform:rotate(-2deg);';

            $in .= '<div style="min-width:0;">';
            $in .= '<span data-event-date="' . esc_attr( $row['date'] ) . '"' . ( ! empty( $row['end'] ) ? ' data-event-end="' . esc_attr( $row['end'] ) . '"' : '' ) . ' data-default="' . esc_attr( $row['label'] ) . '" style="' . esc_attr( $chip_style ) . '">' . esc_html( $row['label'] ) . '</span>';
            $in .= '<div style="font-weight:800;font-size:17px;line-height:1.3;margin-top:2px;">' . esc_html( $row['title'] ) . '</div>';
            $sub = $row['desc_html'];
            if ( '' !== $row['weekday'] ) {
                $sub = esc_html( $row['weekday'] ) . ( '' !== trim( $sub ) ? ' · ' : '' ) . $sub;
            }
            if ( '' !== trim( $sub ) ) {
                $in .= '<div style="font-size:14px;line-height:1.5;color:' . esc_attr( $h['muted'] ) . ';">' . $sub . '</div>';
            }
            $in .= '</div>';
            $in .= '</div>';
        }

        return self::section( $t, $in, ' id="' . esc_attr( $anchor_id ) . '" data-ptk-block="events"', '30px 20px' );
    }

    /** Top story: Polaroid photo, headline, body, link. */
    public static function featured( $t, $anchor_id, $label, $headline, $body_html, $image_html, $link_url, $link_text, $as_button = false ) {
        $h = $t['hand'];

        $in = '';
        if ( '' !== $image_html ) {
            $in .= '<figure style="position:relative;background:#ffffff;padding:10px 10px 12px;box-shadow:0 2px 8px rgba(0,0,0,0.1);transform:rotate(1.5deg);max-width:460px;margin:8px auto 24px;">';
            $in .= self::tape( $t );
            $in .= $image_html;
            $in .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:22px;line-height:1.1;text-align:center;color:' . esc_attr( $h['muted'] ) . ';min-height:' . ( '' !== trim( $label ) ? '0' : '18px' ) . ';padding-top:8px;">' . esc_html( $label ) . '</div>';
            $in .= '</figure>';
        } elseif ( '' !== trim( $label ) ) {
            $in .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:22px;line-height:1.1;color:' . esc_attr( $h['ink'] ) . ';margin-bottom:2px;">' . esc_html( $label ) . '</div>';
        }
        if ( '' !== trim( $headline ) ) {
            $in .= '<h2 style="font-family:' . $t['font_sans'] . ';font-weight:800;font-size:clamp(24px,5vw,30px);line-height:1.1;margin:0 0 8px;color:' . esc_attr( $h['text'] ) . ';">' . esc_html( $headline ) . '</h2>';
        }
        if ( '' !== trim( $body_html ) ) {
            $in .= '<div style="font-size:16px;line-height:1.6;color:#444444;max-width:620px;">' . $body_html . '</div>';
        }
        if ( self::has_link( $link_url, $link_text ) ) {
            $in .= $as_button
                ? '<p style="margin:16px 0 0;">' . self::button( $t, $link_url, $link_text ) . '</p>'
                : '<p style="margin:12px 0 0;">' . self::link( $t, $link_url, $link_text, 15 ) . '</p>';
        }

        return self::section( $t, $in, ' id="' . esc_attr( $anchor_id ) . '" data-ptk-block="featured"', '30px 20px' );
    }

    /**
     * More stories: a grid of small taped notes.
     *
     * @param array $cards Each: anchor_id, label, heading, body_html, image_html, link_url, link_text, and optionally as_button.
     */
    public static function story_cards( $t, $cards ) {
        $h     = $t['hand'];
        $tilts = array( -1.2, 1, -0.6 );
        $tapes = array( array( 50, 2, 16 ), array( 50, -3, 16 ), array( 50, 1, 16 ) );

        $in = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:26px 18px;align-items:start;">';
        $cards = array_values( array_filter( $cards, function ( $c ) {
            return '' !== trim( $c['label'] . $c['heading'] . $c['body_html'] . $c['image_html'] ) || self::has_link( $c['link_url'], $c['link_text'] );
        } ) );
        if ( empty( $cards ) ) {
            return '';
        }

        foreach ( array_values( $cards ) as $i => $c ) {
            $n = '';
            if ( '' !== trim( $c['label'] ) ) {
                $n .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:18px;line-height:1.1;color:' . esc_attr( $h['ink'] ) . ';">' . esc_html( $c['label'] ) . '</div>';
            }
            if ( '' !== trim( $c['heading'] ) ) {
                $n .= '<div style="font-weight:800;font-size:17px;line-height:1.15;color:' . esc_attr( $h['text'] ) . ';">' . esc_html( $c['heading'] ) . '</div>';
            }
            if ( '' !== trim( $c['body_html'] ) ) {
                $n .= '<div style="font-size:14px;line-height:1.5;color:#555555;margin-top:6px;">' . $c['body_html'] . '</div>';
            }
            if ( '' !== $c['image_html'] ) {
                $n .= '<div style="margin-top:10px;">' . $c['image_html'] . '</div>';
            }
            if ( self::has_link( $c['link_url'], $c['link_text'] ) ) {
                $n .= ! empty( $c['as_button'] )
                    ? '<div style="margin-top:12px;">' . self::button( $t, $c['link_url'], $c['link_text'] ) . '</div>'
                    : '<div style="margin-top:8px;">' . self::link( $t, $c['link_url'], $c['link_text'], 14 ) . '</div>';
            }
            $in .= self::note( $t, $n, $tilts[ $i % 3 ], '18px', ' id="' . esc_attr( $c['anchor_id'] ) . '"', $tapes[ $i % 3 ] );
        }
        $in .= '</div>';

        return self::section( $t, $in, ' data-ptk-block="story_cards"', '30px 20px' );
    }

    /**
     * Quick notes: handwritten check marks.
     *
     * @param array $items Each: heading, body_html, link_url, link_text.
     */
    public static function quick_notes( $t, $anchor_id, $label, $items ) {
        $h = $t['hand'];

        $in = self::hand_heading( $t, $label, 34 );
        $in .= '<div style="display:grid;gap:12px;max-width:700px;">';
        foreach ( $items as $n ) {
            $in .= '<div style="display:flex;gap:12px;align-items:flex-start;">';
            $in .= '<span aria-hidden="true" style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:26px;line-height:1;color:' . esc_attr( $h['ink'] ) . ';">&#10003;</span>';
            $in .= '<div style="min-width:0;">';
            if ( '' !== trim( $n['heading'] ) ) {
                $in .= '<h3 style="font-family:' . $t['font_sans'] . ';font-weight:800;font-size:16px;line-height:1.3;margin:0;color:' . esc_attr( $h['text'] ) . ';">' . esc_html( $n['heading'] ) . '</h3>';
            }
            if ( '' !== trim( $n['body_html'] ) ) {
                $in .= '<div style="font-size:14px;line-height:1.55;color:' . esc_attr( $h['muted'] ) . ';">' . $n['body_html'] . '</div>';
            }
            if ( self::has_link( $n['link_url'], $n['link_text'] ) ) {
                $in .= '<div style="margin-top:4px;">' . self::link( $t, $n['link_url'], $n['link_text'], 14 ) . '</div>';
            }
            $in .= '</div></div>';
        }
        $in .= '</div>';

        return self::section( $t, $in, ' id="' . esc_attr( $anchor_id ) . '" data-ptk-block="quick_notes"', '30px 20px' );
    }

    /** "Got news?": a dashed coupon box, four-sided. */
    public static function news_cta( $t, $anchor_id, $news_url, $news_label, $email ) {
        $h = $t['hand'];

        $in  = '<div style="border:2px dashed ' . esc_attr( $h['ink'] ) . ';border-radius:14px;padding:22px;text-align:center;">';
        $in .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:32px;line-height:1;color:' . esc_attr( $h['text'] ) . ';">Got news? Put it in the newsletter.</div>';
        $in .= '<div style="font-size:14px;line-height:1.5;color:' . esc_attr( $h['muted'] ) . ';margin:8px 0 16px;">Send it our way and we\'ll get it in the next issue.</div>';
        $in .= self::button( $t, $news_url, $news_label );
        if ( '' !== trim( $email ) ) {
            $in .= '<div style="font-size:14px;color:' . esc_attr( $h['muted'] ) . ';margin-top:14px;">Questions? Email <a href="' . esc_url( 'mailto:' . $email ) . '" style="color:' . esc_attr( $h['ink'] ) . ';font-weight:800;text-decoration:underline;text-underline-offset:3px;">' . esc_html( $email ) . '</a>.</div>';
        }
        $in .= '</div>';

        return self::section( $t, $in, ' id="' . esc_attr( $anchor_id ) . '"', '30px 20px' );
    }

    /**
     * Footer.
     *
     * @param string $signoff_html Rich sign-off ('' when none).
     * @param array  $links        Each: label, url.
     * @param string $short_name   Short school name for the default sign-off.
     */
    public static function footer( $t, $signoff_html, $links, $short_name ) {
        $h = $t['hand'];

        $in = self::rule( $t, 0.4, '0 0 18px' );
        if ( '' === trim( $signoff_html ) && ! empty( $links ) && '' !== trim( $short_name ) ) {
            $signoff_html = esc_html( 'See you around ' . $short_name . '!' );
        }
        if ( '' !== trim( $signoff_html ) ) {
            $in .= '<div style="font-family:' . $t['font_hand'] . ';font-weight:700;font-size:26px;line-height:1.15;color:' . esc_attr( $h['ink'] ) . ';margin-bottom:10px;">' . $signoff_html . '</div>';
        }
        if ( ! empty( $links ) ) {
            $in .= '<div style="display:flex;flex-wrap:wrap;gap:6px 22px;font-size:13px;line-height:1.6;color:' . esc_attr( $h['muted'] ) . ';">';
            foreach ( $links as $l ) {
                $in .= '<div><a href="' . esc_url( $l['url'] ) . '" style="color:' . esc_attr( $h['ink'] ) . ';font-weight:700;text-decoration:underline;text-underline-offset:3px;word-break:break-word;">' . esc_html( $l['label'] ) . '</a></div>';
            }
            $in .= '</div>';
        }

        return self::section( $t, $in, ' data-ptk-block="footer"', '30px 20px 36px' );
    }
}

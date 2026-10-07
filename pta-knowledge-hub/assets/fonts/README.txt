Fonts bundled for the share square (PTK_Share_Image).

  LibreFranklin-Bold.ttf        Libre Franklin 700
  LibreFranklin-ExtraBold.ttf   Libre Franklin 800
  Newsreader-Regular.ttf        Newsreader 400
  Caveat-Bold.ttf               Caveat 700 (Hand-made theme, 2026-10)

Both families are licensed under the SIL Open Font License 1.1, which permits
bundling and redistribution -- see OFL-LibreFranklin.txt, OFL-Newsreader.txt
and OFL-Caveat.txt.

Caveat came from github.com/googlefonts/caveat (fonts/ttf/Caveat-Bold.ttf,
303,088 B) and was subset the same way, plus U+00B7 (the middle dot the
Hand-made square writes between "No. 041" and the week).

Source: Google Fonts (fonts.gstatic.com), then subset with pyftsubset to the
Latin range only (U+0020-007E, U+00A0-00FF, plus en/em dashes, curly quotes and
an ellipsis) and stripped of hinting and layout features, because GD's
imagettftext() uses none of them. Full families would have added roughly 1 MB
to a plugin zip that is 218 KB; these three files are about 66 KB together.

Only the three weights the square actually draws with are here. If a future
design needs another weight, subset it the same way rather than dropping in a
full family.

---

Fonts bundled for the Hub admin screens (PTK_Hub_Look, assets/css/hub.css).

  Literata-Variable.woff2   Literata, variable weight 400-900 (used 400-600)
  Karla-Variable.woff2      Karla, variable weight 400-800 (used 400-700)

Both are licensed under the SIL Open Font License 1.1 -- see OFL-Literata.txt
and OFL-Karla.txt.

Source: fetched directly from fonts.gstatic.com as served, each already a
single variable-weight woff2 in the Latin subset -- no further subsetting
needed. Literata is 39,260 B, Karla is 24,264 B.

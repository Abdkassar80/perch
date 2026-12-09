# perch panel redesign — spec v1 (Home page first)

Target: the panel web UI in `android/app/src/main/assets/www/` (runs in an Android WebView on an old tablet, 1920×1200 landscape, Android 12). Preview with `python tools/demo-server.py` → http://localhost:8790/panel/.

## Approach (keep it small and safe)
- Add ONE new stylesheet `perch.css`, linked in `index.html` AFTER `appearance.css`. It re-maps the `:root` tokens of `style.css` and overrides selectors. Do not edit `style.css`, `appearance.css` or `controls.css`.
- No JavaScript logic changes. Only the brand-text edits listed below.
- Do not use `backdrop-filter` or `filter: blur` (old tablet GPU). Fake glass with translucent fills + a 1px top highlight.
- Everything must still work for all 30 page templates; we review Home first.

## Brand
Name: **perch** (always lowercase). Palette (only these colours):
| Role | Hex |
|---|---|
| page background (night) | `#140608` base with a static radial glow of `#2C0107` from the top-left |
| deep wine (surfaces, glow) | `#2C0107`, `#550416` |
| accent — ONE use only: live/active state, critical values (>85 %), the play button ring, active page dot | `#C42759` |
| primary text | `#D8D6D7` |
| secondary text | `#ABABAB` |
| hints, tracks, inactive | `#797878` |
| light grey (chart lines) | `#C3C3C3` |
No teal, green, purple, amber, orange or blue anywhere in the default look.

## Token mapping (`:root` in perch.css)
- `--bg: #140608`
- `--card: rgba(216,214,215,0.055)`; `--card-hi: rgba(216,214,215,0.09)`; `--line: rgba(216,214,215,0.10)`
- `--text: #D8D6D7`; `--muted: #ABABAB`; `--dim: #797878`
- `--cpu`, `--gpu`, `--ram`, `--net`, `--up`: all `#C3C3C3` (neutral charts). Critical states use `#C42759`.
- `--ok: #C3C3C3`; `--err: #C42759`; `--ambient: 196, 39, 89`

## Look (from the user's inspiration images)
1. **Bento grid**: even 16px gaps between cards, card radius 28px, inner padding 24px. Cards: translucent fill (`--card`), 1px border `--line`, plus `inset 0 1px 0 rgba(216,214,215,0.08)` as the glass highlight. No drop shadows.
2. **Numbers**: big values thin and calm (font-weight 300, `font-variant-numeric: tabular-nums`), like a premium finance dashboard. Units small and `--muted`.
3. **Labels**: sentence case (not ALL CAPS, no letter-spacing), 14–15px, weight 500, `--muted`. Truncate with ellipsis, never mid-word clipping without it.
4. **Clock**: weight 200, `--text`; seconds `--dim`. Date and weather `--muted`.
5. **Status line** (top-left: computer name, connection, battery, AI quotas): turn each item into a pill — background `rgba(216,214,215,0.07)`, radius 999px, padding 6px 12px, 15px text, 8px gap between pills. Quota percentages tabular. A quota above 85 % shows its number in `#C42759`.
6. **Media card**: artwork radius 24px; progress track `#797878` at 35 % opacity, fill `#D8D6D7`; play button a 72px circle filled `#D8D6D7` with a `#2C0107` icon and a 2px `#C42759` ring; other controls `--muted`. The "Nothing playing" state stays compact (no big empty block).
7. **Charts / sparklines**: 2px stroke `#C3C3C3`, area fill from `rgba(195,195,195,0.18)` to transparent. Critical → `#C42759`.
8. **Bottom navigation** (page dots + grid + pause icons): sits in one glass pill. Dots 10px `#797878`; active dot a 28×10 pill `#C42759`. Every tappable item at least 48×48px hit area (padding), icons 20px `#ABABAB`.
9. **Page background**: `background: radial-gradient(1200px 800px at 0% 0%, rgba(85,4,22,0.55), transparent 60%), #140608` — static, no animation.
10. Keep the existing layout grid, widget sizes and behaviour. Only the visual layer changes.

## Brand-text edits (user-visible only)
- `index.html`: `<title>PhoneBox</title>` → `<title>perch</title>`; the WebView-warning sentence "…then open PhoneBox again." → "…then open perch again."; add `<link rel="stylesheet" href="perch.css">` after the appearance.css link.
- `storage-move.html`: title → `perch`.
- `widgets/controls.js`: the text "No microphone muted by PhoneBox to unmute" → "No microphone muted by perch to unmute".
- DO NOT rename identifiers: `X-PhoneBox-*` headers, `PhoneBoxI18n`, `PhoneBoxAppearance`, file names, URLs. They are the protocol with the computer program.

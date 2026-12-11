# PageDiet

**Put heavy web pages on a diet.** A Chrome extension (Manifest V3) that trims trackers, ad scripts, autoplay video and
off-screen images on slow connections and cheap phones, then shows a before/after receipt.

Median mobile pages grew from 845 KB (2015) to 2,362 KB (2025) per the HTTP Archive Web Almanac, and Chrome's Data Saver
extension is gone. PageDiet works locally: no server, nothing uploaded.

## Use it
1. Download this repo, open `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick the `extension` folder.
2. Click the PageDiet icon. Choose **Light / Standard / Max** for the site, or leave **Auto** (diet only on slow or Save-Data connections).
3. Press **Weigh this page**: it loads the page twice (full, then dieted) and shows KB, requests and load time.
4. If a page breaks, press **Show full page** on its pill, or set the site to Off. Mark "Broke" so the log remembers.

| Level | What it removes |
|---|---|
| Light | known trackers and ad networks, third-party fonts |
| Standard | + third-party scripts, ad frames and video (common library CDNs are kept) |
| Max | + all media and fonts; images load only when scrolled near |

## Test it
`xvfb-run python3 tests/run.py` starts a heavy local page and runs all four levels. See [ITERATIONS.md](ITERATIONS.md) for what testing found and fixed.

## Honest limits
- Sizes come from Content-Length headers, so responses without one make totals a lower bound (the receipt says so).
- Blocking scripts can break some sites. That is why it is per-site, reversible, and has a "Broke" button.
- Built-in lists are small and hand-written; this is not a replacement for uBlock Origin. The difference: PageDiet measures what it saved and works per page weight, not per ad.

MIT license.

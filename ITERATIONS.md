# How testing shaped PageDiet

Every row below was found by running the extension in real Chrome (Chrome for Testing 158) against a local heavy page
(`tests/server.py`: 8 large images, tracker and ad scripts, an ad iframe, a font, an autoplay video). Run it with
`xvfb-run python3 tests/run.py`.

| # | What failed | How it was found | Fix |
|---|---|---|---|
| 1 | The "PageDiet" status pill sat on top of the page's own button and swallowed clicks. | Automated click on the page button timed out: "pagediet-pill intercepts pointer events". | Pill collapses to a 14 px dot after 4 s. |
| 2 | Blocking rules were installed during navigation, so the first requests could load before the rules existed (random "no savings"). | Same page, same level: sometimes 6,922 KB, sometimes lower. | Site rules are now installed ahead of time (by site) and per-tab rules are only used for the before/after test. |
| 3 | Max level blocked images, but a blocked `<img>` collapses to `display:none`, so lazy loading never saw it and images never came back. | Zero images after scrolling to the bottom. | Swap in a 1x1 placeholder that keeps the width/height box, load the real image when it nears the viewport. |
| 4 | Test setup mistake: `.test` hostnames count as the same site, so "third-party" rules never matched. | Standard level saved only the video. | Test hosts changed to `.com` names mapped to localhost. |

## Result on the local test page (KB transferred at load)

| Level | KB | Requests blocked |
|---|---|---|
| Off | 6,922 | 0 |
| Light | 6,678 | 2 |
| Standard | 5,750 | 4 |
| Max | 80 (788 after scrolling to the end) | 14 |

On every level the page text, its own script (title change) and its button kept working.
Not yet tested: real third-party sites (the build sandbox cannot reach them). The extension's receipt exists for exactly that:
anyone can weigh a real page and press "Broke" if it breaks; the verdicts are kept locally.

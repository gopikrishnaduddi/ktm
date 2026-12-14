# KTM Bikeville: the build

This is the one-page showroom built from the kit's 28 prompts, section by section, in Next.js,
React, three.js, GSAP and Lenis with plain CSS. Every section is here and works: preloader,
header, hero film, 3D showroom and configurator, riders gallery, offers band, five leaning
doors, engineering film, rider blogs and reel viewer, trade, footer and cart.

**All pictures, films, reels and the logo film are stand-ins.** They were drawn or rendered
from scratch for this build, so the page runs end to end. Swap in your own files using the
steps below; nothing in the code needs to change.

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
# or the production build
npm run build && npm start
```

Node 20 or newer.

## Swap in your real assets

| What | Where it goes | Notes |
|---|---|---|
| Logo film (about 2 s, no sound) | `public/media/logo/logo.mp4` and `logo.webm`, `logo-poster.webp` | Played once, at normal speed, in the middle of the preloader. |
| Hero film (300 frames, 1920×1080) | run `python3 scripts/make_film_sets.py <frames folder> hero --tall` | Makes `desktop/` (300), `phone/` (150, 960 wide), `tall/` (150, 9:16 crop) and the posters. |
| Engineering film (300 frames) | `python3 scripts/make_film_sets.py <frames folder> engineering --phone-width 1280` | Phones pan along the loose parts. Adjust the `PAN` list in `components/engineering/Engineering.jsx` to where your parts are. |
| Bike photos (cut out, facing right) | `python3 scripts/make_bike_maps.py photo.png --id 1390-super-duke-r` | Writes the photo, its map (surface direction and depth) and a check sheet, and prints the three measured points. Copy them into `data/bike-points.json`. For bikes that are not orange: add `--panel "#hex" --trim "#hex"` to make the paint mask. |
| Rider photos (six) | `public/media/riders/<id>.webp` | Ids are in `data/site.js` (`RIDER_PHOTOS`). Three landscape, three portrait. |
| Reels (four) | `public/media/reels/<id>.mp4` (with sound), `<id>-loop.mp4` (small, silent), `<id>-poster.webp`, `<id>-poster-sm.webp` | Update the lengths in `data/reel-durations.json`. |
| Trade photos (two) | `public/media/trade/sell.webp`, `buy.webp` | Wide pictures. |

All the words on the page (bikes, prices, specs, offers, doors, rooms, reels, showroom
details) live in `data/site.js`.

To rebuild every stand-in from scratch: `python3 tools/make_all.py` (see the note at the top
of that file for what it needs).

## Where things are

```
app/                 layout, page, tokens and base styles
components/          one folder per section, with its CSS next to it
  text/              Headline, Paragraph, RollingLabel, Odometer
  button/            Button, IconButton, icons
lib/
  scroll.js          Lenis on the GSAP ticker, scrollTo, scroll lock
  cue.js             when entrances play
  frame-player.js    the scroll film player (hero and engineering)
  three/showroom/    bikes as photos with depth, lighting looks, repaint, numeral
  three/gallery/     the corridor, its murals, and the camera walk
  three/looks.js     Studio, Sunset, Night and the line-up light, as value lists
data/                everything the page says, and the measured bike points
scripts/             film sets, bike maps, fit check, visitor check, speed numbers
tools/               the stand-in generators (bikes, scenes, films, reels, logo)
```

## Checks

With the production build running (`npm run build && npm start`):

```bash
node scripts/check-fit.mjs --shots out/fit      # 21 screen sizes: nothing taller than the screen, nothing wider than the page
node scripts/check-visit.mjs                     # clicks through the site like a visitor, pass or fail per step
node scripts/check-visit.mjs --engine webkit     # the same in WebKit (needs: npx playwright install webkit)
node scripts/measure.mjs                         # speed on a slowed-down phone profile
```

The scripts use Playwright's Chromium. Run `npx playwright install chromium`, or set
`CHROME_PATH` to an installed Chrome. Chrome draws with the graphics chip; on a machine without
one, add `SOFTWARE_GL=1` (the 3D rooms then run at a few frames a second, so the freeze and
late-frame numbers mean little).

### Results on this build

These ran on a cloud machine with no graphics chip, where Chrome draws the 3D rooms in software
at a few frames a second. The visitor check gives each reaction a few seconds to arrive.

| Check | Result |
|---|---|
| Fit: 21 screen sizes (phones upright and on their side, tablets, laptops) | 21 of 21 fit |
| Visitor in Chromium: laptop, tablet, phone, keyboard only, reduced motion | 64 of 64 steps pass, no console errors |
| Visitor in WebKit (Safari on iPhone) | Not run: WebKit could not be installed on that machine. Run it before launch. |
| Every bike in every finish | `docs/finish-sheet.jpg` |
| Bike photos, maps and measured points | `docs/bike-maps.png` |

Speed on the kit's slowed-down phone profile (4× slower processor, fast 4G), with the stand-in
films:

| What we measured | This build | The kit's "after" |
|---|---|---|
| First picture on screen | 0.62 s | 0.56 s |
| Preloader gone, page usable | 3.91 s | 3.9 s |
| Data for a full visit | 7.5 MB (laptop: 29.3 MB) | 13.1 MB |
| Longest freeze, late frames | Can't be judged without a graphics chip. Measure on a real phone. | 146 ms, 0.4 to 0.5% |

Screenshots of this build: `docs/preview-desktop.jpg` and `docs/preview-phone.jpg`.

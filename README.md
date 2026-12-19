# 🎄 NVIDIA Holiday Express

A three.js Christmas **snow-globe**: a reflective tree with shiny clearcoat
ornaments and helix string lights, a gift train circling the track, a rippling
reflective water ring, Santa's sleigh circling the dome under aurora curtains,
bloom-lit fireworks and snowfall — all sealed under a glass dome on a
gold-trimmed wooden base.

![Snow-globe wide](screenshots/01-snow-globe-wide.png)

| | |
|---|---|
| ![Tree ornaments](screenshots/02-tree-ornaments.png) | ![Gift train](screenshots/03-gift-train.png) |
| ![Water ripples](screenshots/04-water-ripples.png) | ![NVIDIA logo](screenshots/05-nvidia-logo.png) |
| ![Snowman village](screenshots/06-snowman-village.png) | ![Santa's sleigh](screenshots/07-santa-sleigh.png) |
| ![Aurora borealis](screenshots/08-aurora.png) | ![Snow-globe dome](screenshots/09-snow-globe-dome.png) |

## What's in the scene

- **Tree** — layered foliage cones, 100+ clearcoat baubles, spiral light helix
  with a running brightness chase wave, star topper with a point light, gift
  pile at the base
- **Santa's sleigh** — Santa and two reindeer (Rudolph's nose glows) fly a
  banked circuit inside the dome, trailing golden sparkles and a blinking beacon
- **Aurora borealis** — two animated shader curtains with crisp lower edges
  flow around the dome sky
- **Gift train** — locomotive with festoon lights, glowing headlamp, smoke,
  and wagons loaded with presents, circling a full rail track
- **Water** — mirror-reflective ring (`three/addons` `Water`) with procedural
  tileable ripple normals; reflects the tree, logo, and sky
- **Snow-globe dome** — fresnel-rim glass shader, wooden base + gold trim;
  snowfall and fireworks are contained inside the dome
- **NVIDIA branding** — extruded eye logo + wordmark, plus mini logos orbiting
  the tree
- **Atmosphere** — UnrealBloom + ACES tone mapping, starfield, moon, drifting
  two-layer snow with wind gusts, twinkling ground sparkles, snowman, candy
  canes, pine forest, click-to-launch fireworks (orbit-dragging no longer
  triggers them), on-demand synthesized "Jingle Bells" chiptune, fps readout

## Requirements

- A modern desktop browser with **WebGL2** (Chrome, Edge, Firefox, Safari 16+)
- **Nothing to install.** three.js r169 is vendored in `node_modules/three`
  (committed to the repo), so there is no build step and no `npm install`.
- Any static file server. The easiest: Python 3 (preinstalled on macOS/Linux).

## Run it

```bash
git clone https://github.com/raymondlo84/xmas-tree-demo.git
cd xmas-tree-demo
python3 serve.py          # no-cache server (recommended); or: python3 -m http.server 8471
```

Open <http://127.0.0.1:8471/> — the root `index.html` symlinks through
`latest`, so you always get the newest day. Prefer `serve.py`: it sends
`Cache-Control: no-store`, so a browser can never test stale code after a
push (plain `http.server` sends no cache headers — iOS Safari can keep
holding old ES modules and make a fix look ineffective).

> Don't open `index.html` with `file://` — the ES-module import map and the
> SVG logo fetch need HTTP. Any static server works
> (`npx serve`, `php -S`, nginx, …).

To run an older version instead, serve that folder directly:

```bash
cd day1 && python3 -m http.server 8080   # then open http://127.0.0.1:8080/
```

## Controls

| Input | Action |
|---|---|
| Drag | Orbit the globe (dragging never launches fireworks) |
| Scroll / pinch | Zoom (14–110 units) |
| Click / tap | Launch a firework at that spot |
| 🔄 button | Toggle camera auto-rotation |
| 🔔 button | Toggle the synthesized "Jingle Bells" chiptune (WebAudio, zero assets, off by default) |

### Debug / capture hooks (URL parameters)

| Parameter | Effect |
|---|---|
| `?ff=<seconds>` | Fast-forward the simulation before first render (e.g. `?ff=8` to skip the opening seconds) |
| `?cam=x,y,z[,tx,ty,tz]` | Override camera position and look-at target for screenshots, e.g. `?cam=10,7,16,0,11,0` |
| `?noaurora=1` | Hide the aurora bands (diagnostic A/B) |
| `?bloom=full` / `?bloom=half` / `?bloom=off` | Mobile bloom A/B: full-resolution glow, the lighter half-res setting, or no bloom at all |
| `?water=off` | Phones: drop real-time water reflections for the static glossy ring |
| `?aa=off` | Drop 4× MSAA everywhere (A/B) |

## Repository layout

```
├── day1/ day2/ day3/ day4/  # full per-day snapshots (never deleted)
│   ├── index.html         # import map + HUD
│   ├── src/main.js        # the whole scene
│   ├── assets/            # nvidia.svg logo
│   └── VERSION            # UTC timestamp of the snapshot
├── latest -> day4         # symlink to the newest day
├── index.html / src / assets   # root symlinks through latest
├── screenshots/           # README gallery captures
├── new-version.sh         # creates the next day folder, stamps VERSION,
│                          #   repoints latest (idempotent per day)
├── serve.py               # no-cache static server (recommended way to run)
└── node_modules/three     # vendored three.js r169 (offline-capable)
```

Each `day<N>/` also contains a `node_modules` symlink to the repo's shared
modules, so any day runs standalone from its own folder.

## Versioning workflow

One folder per day of work — older versions are **never** removed:

1. `./new-version.sh` copies current `latest` into `day<N>`, stamps `VERSION`,
   repoints the `latest` symlink (safe to re-run the same day).
2. Edit `day<N>/src/main.js` (or create the next day for the next change).
3. A daily automation runs this at 9:00 AM PT: research one idea, make the
   scene prettier, verify headlessly, push.

## Mobile

Phones (coarse pointer or mobile UA) automatically get a **lite render path**:
pixel ratio 1.0, no shadow-map pass (the blob contact-shadow decals remain,
so grounding is kept), and 4× MSAA — applied via render-target samples on the
composer (`?aa=off` to drop). Every scene element stays — tree, train, Santa,
aurora, snow, fireworks.

**Bloom on phones runs at three-quarter resolution by default** — sharper
glow than the old half-res setting while staying ~44% cheaper than full-res,
inside the stable per-frame budget. `?bloom=half` restores the lighter
setting, `?bloom=off` the no-glow lite path. **Water keeps its real-time
mirror reflections at a 256² reflection RT** with coarser ring geometry — the
mirror pass re-renders the scene, and at 256² it stays fill-cheap. `?water=off`
falls back to the static glossy ring.

Why all this: iOS Safari's compositor was observed dropping pure-black tile
bands over the canvas for a few frames during camera movement on this scene
(a WebKit presentation bug that reproduces on all day versions, device depth
24-bit). Cutting the per-frame GPU cost closed the race window — confirmed
fixed by the user on iPhone with build b7 (bloom off). Builds b8–b11 restored
the glow in stages (currently three-quarter resolution by default, with 4×
MSAA and real-time water) — all confirmed flicker-free on the user's iPhone.
If flicker ever returns, `?bloom=off` is the proven-stable fallback and
`?bloom=full` re-enables the heavy chain for comparison.

## Troubleshooting

- **Black screen / "LOADING…" stuck** — the browser lacks WebGL2, or the page
  was opened via `file://`. Use a current browser over HTTP.
- **Low frame rate** — the scene is heavy on software renderers (SwiftShader /
  VMs). On a real GPU it runs smoothly; reduce `textureWidth/Height` in the
  `Water` options or disable `UnrealBloomPass` in `src/main.js` if needed.
- **`new-version.sh` says the day exists** — by design: same-day edits go into
  the current day folder; run the script again tomorrow for `day<N+1>`.

## Credits

Built with [three.js](https://threejs.org) r169 (MIT). NVIDIA and the NVIDIA
logo are trademarks of NVIDIA Corporation; this is a fan demo, not an
official NVIDIA project.
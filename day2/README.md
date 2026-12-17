# NVIDIA Holiday Express 🎄

A 3D HTML5 Christmas demo built with three.js (r169):

- Layered 3D Christmas tree with ~110 shiny reflective ornaments (clearcoat + env-map reflections)
- Golden helix string lights with HDR glowing bulbs, pulsing star topper
- 3D extruded NVIDIA eye logo + wordmark, plus mini logos orbiting the tree
- Gift train: NVIDIA-green locomotive with smoke, headlight, spinning wheels, 6 wagons loaded with ribbed gifts, circling the tree on a full rail track
- Reflective animated water ring around the snowy island (procedural normal map, real-time reflections)
- Bloom post-processing (UnrealBloomPass + ACES tone mapping)
- Particles: snowfall, golden dust, periodic + click-to-launch fireworks, chimney smoke
- Snowman, candy canes, pine forest, moon, starfield

## Run

```bash
cd xmas-tree-demo
python3 -m http.server 8080
# open http://localhost:8080
```

(Any static file server works; the page must be served over HTTP, not file://, because it fetches assets.)

## Controls

- Drag to orbit, scroll to zoom (camera auto-rotates)
- Click anywhere to launch a firework

## Verification hook

`?ff=<seconds>` fast-forwards the simulation before the first render
(e.g. `http://localhost:8080/?ff=6`) — handy for headless screenshots and
checking animation state without waiting.
# TrackRacer: Legends

A Trackmania-style time-attack racer with F1-style cars. It runs in the browser on three.js, with no build step.

## Run it

Serve the folder over HTTP and open the address it prints (opening `index.html` directly won't work, because browsers block modules on `file://`):

```
npx http-server .
```

three.js and the font load from a CDN, so you need to be online.

## Tracks

Golden Bay (sunset coast), Neon Harbor (night city) and Red Mesa (canyon).

## Controls

| Key | Action |
|---|---|
| Arrows / WASD | drive |
| Space | slide |
| R | restart |
| Enter | back to checkpoint |
| C | change camera |
| F | show frame rate |
| Esc | menu |

## Code

| File | What it does |
|---|---|
| `main.js` | game loop, menus, HUD, input |
| `physics.js` | car physics and the bot that drives the author laps |
| `track.js` | track definitions and geometry |
| `world.js` | scenery, materials, asset loading |
| `gfx.js` | shared shading and post-processing |
| `carmesh.js` | car model |
| `sound.js` | sound |
| `a/` | textures, skies, prop models and baked lighting |
| `tools/bake/` | path tracer that makes the baked lighting |

## Baked lighting

The global illumination is path traced ahead of time and stored in `a/bake_<track>.bin`. If a file is missing, that track falls back to flat ambient light.

Bake again after changing a track, the scenery or the light settings in `world.js`. You need Node 22.12 or newer and a C++ compiler:

```
cd tools/bake
npm install
npx playwright install chromium
npm run bake                   # all tracks, several minutes
npm run bake -- bay --quick    # one track (bay, harbor or mesa), rough quality
```

`bake.mjs` lets the game build each scene in a headless browser, `trace.cpp` lights it, and the result is filtered and packed. The compiler flags are for GCC or Clang, so on Windows run it in WSL.

## Assets

The scanned textures, skies and models come from Poly Haven and ambientCG (CC0).

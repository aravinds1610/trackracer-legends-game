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
| `a/` | textures, skies and prop models |

## Baked lighting

The path-traced lighting is stored in `a/bake_bay.bin`, `a/bake_harbor.bin` and `a/bake_mesa.bin`. These files are **not in the repository yet**. The game still runs without them, with flat ambient light instead of the traced light.

## Assets

The scanned textures, skies and models come from Poly Haven and ambientCG (CC0).

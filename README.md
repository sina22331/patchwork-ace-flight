# patchwork-ace-flight
[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/sina22331/patchwork-ace-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/sina22331/patchwork-ace-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

## PATCHWORK ACE — 24 Farms, 96 Spray Gates, 12 Crop Contracts, 6 Weathers

A bright crop-dusting flight game over a patchwork valley. You fly a yellow
biplane from the contract board: pick one of **12 crop contracts**, thread its
**8 numbered spray gates** in order (96 gates across the season), make low
spray passes until the target field hits its **coverage %**, then land back on
the strip for a grade (S/A/B/C/D), payout coins and the next unlock.

- **24 named farms** — Hollowbrook to Farthing, each with its crop and acreage
  on the board; coverage is spatial — the target field is an 8×6 grid and each
  sprayed cell lights up, so passes have to be planned across the field.
- **6 weathers** — clear & calm, crosswind, thermal gusts, morning mist, rain
  shower and golden haze, each changing wind drift, turbulence and visibility.
- **18 landmarks** to navigate by (and not hit): wind turbines, red barns,
  silos, a water tower, Wrenford village and church, a river bridge, a windmill.
- Tank, fuel and daylight all run down: skim the pale refill strip beside the
  runway to top up, watch the PAPI lights on final, and keep her slow,
  straight and flared for the landing — dive-bombing bends the prop.
  Crashes cost score but keep your progress.
- Endless free-flight mode, procedural engine/wind/spray audio, seeded valley
  (`?seed=`), and screenshot staging (`?shot=cover|board|spray|landing`).

## Controls

| Input | Action |
| --- | --- |
| A / D or ← / → | bank & turn |
| W / S or ↑ / ↓ | pitch (W climbs) |
| Shift / Ctrl or + / − | throttle |
| SPACE (hold) | spray (drains the tank) |
| Mouse hold + move | steer toward pointer |
| Mouse wheel | throttle |
| P / H / R / M | pause / help / restart / mute |

## Run it

Static files, no build step, zero network requests. Serve `game/` with any
static server and open it in desktop Chrome:

```sh
cd game && python3 -m http.server 8080   # then http://localhost:8080
```

Hand-in: `MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and
`screenshots/` to `out/` and writes `out/dossier.json`.

## Layout

- `game/src/data.js` — the 24 farms, 12 contracts, 6 weathers, 18 landmarks
- `game/src/world.js` — seeded valley: patchwork, river, roads, scenery, gates
- `game/src/render.js` — chase-camera painter renderer + lit instruments
- `game/src/main.js` — flight model, contract flow, HUD, board, minimap
- `game/src/audio.js` — procedural WebAudio (engine, wind, spray, chimes)
- `main.ts` — copies the game out and builds the dossier

MIT licensed.

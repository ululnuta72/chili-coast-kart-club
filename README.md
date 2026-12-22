# Chili Coast Kart Club 🌶

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/ululnuta72/chili-coast-kart-club/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/ululnuta72/chili-coast-kart-club/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

An original top-down kart racer in plain canvas JavaScript. Eight karts on
the grid, three laps, and you start **last** — because the item boxes favour
the back of the pack, and comebacks are the whole point.

Two tracks: **Chili Coast** (sunset hairpins, a dirt shortcut through the
palms, boost pads on the back straight) and **Pine Ridge** (a cool mountain
loop with a lakeside chicane). Every rival drives a racing line, brakes for
the sharp stuff, drifts the hairpins and uses its items on you.

## Items

- 🌶 **Chili Boost** — a hot burst of speed (🔥 flames included)
- 🌶🌶 **Triple Chili** — three boosts in a row, for the truly behind
- 🫧 **Bubble Shield** — blocks exactly one spin
- 🧼 **Soap Slick** — dropped behind you; whoever touches it spins once
- 🧲 **Magnet** — drags you toward the kart ahead

## How to play

- **W A S D / arrow keys** — drive and steer
- **Shift / Space + steer** — drift; hold it to charge, release for a
  mini-turbo (blue, then pink for the big one)
- **E or mouse click** — use your item
- **P** pause · **R** restart · **M** mute · **Q** track select
- Grass is slow, the dirt shortcut is brave, boost pads are free speed.
  Lap counter, live standings, minimap and best-lap times are on the HUD.

Open `game/index.html` in desktop Chrome and play offline — no libraries,
no network, sounds synthesised live with WebAudio.
`main.ts` is the make.fun hand-in program (copies `game/` and
`screenshots/` to `/output` and writes the dossier).

## Screenshots

![The grid at Chili Coast — eight karts, start lights, lap counter ready](screenshots/1-grid.jpg)
![Lap 2 in the pack — item boxes, bubble shield, triple chili in hand](screenshots/2-race.jpg)
![Final lap — Mango spun out on a soap slick](screenshots/3-item.jpg)
![Crossing the line first — results and confetti](screenshots/4-finish.jpg)

# Greybox shooter

A third person shooter that runs in the browser. Play alone against targets, or send friends a link and play up to six in one room, first to 15.

**Play:** https://fpsbox.vercel.app

![Home screen](docs/screenshots/home.png)
![Online play](docs/screenshots/online-play.png)

## Built in Blood

The rules of the game are written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly: the arena, collisions, movement, camera, aiming, recoil and every feel number. They live in `core/`.

JavaScript does what only the browser can: drawing with three.js, sound, keys and mouse, the page, and the online connection.

The compiled file, `public/core.wasm`, is kept here, so playing or deploying needs no Blood compiler.

## How online play works

1. **Play with friends** makes a room with a private link.
2. Supabase introduces the players to each other.
3. The browsers then talk directly, 30 times a second. This is the shortest path, and it uses almost none of the Supabase allowance.
4. If a direct line cannot be made, messages go through Supabase instead, less often.

Finished rounds are saved in Supabase. A daily job copies them to `logs/rounds.jsonl` here.

Good to know:
- Players in a room can see each other's internet address, as with any direct connection. Share links with people you know.
- Each browser reports its own results, so a determined cheat could lie. That is fine among friends, not for ranked play with strangers.
- The game log is public, so it says "Player 1", not real names. The winner is always Player 1.

## Connect it

1. **Supabase:** create a project, open the SQL editor and run `supabase/migrations/0001_game_log.sql`.
2. **Settings:** put the project address and the *publishable* key in `public/js/config.js`. Never a secret key.
3. **Vercel:** import this repository. `vercel.json` holds the settings, and every push to `main` then goes live.

## Work on it

```bash
npm install
```
```bash
npm start
```
Open http://localhost:8080 in two windows. A small stand in for Supabase runs on your computer.

To change the rules, [install Blood](https://github.com/anomalyco/blood) 0.0.28, the version this was built with, then check, test and compile:

```bash
npm run core
```

```bash
npm test
```
Real browsers play each other, once directly and once relayed, and the online screenshots are taken again.

| Where | What |
| --- | --- |
| `core/tuning.blood` | Every number that decides how the game feels |
| `core/map.blood` | The arena, as plain data |
| `core/world.blood` | Collisions and rays |
| `core/game.blood` | Looking, moving, the camera, the rifle |
| `core/tests.blood` | Checks on the rules |
| `public/js/core.js` | The bridge between Blood and the browser |
| `public/js/world.js` | Drawing the arena |
| `public/js/game.js` | Drawing players and effects, sound, input, rounds |
| `public/js/net.js` | Rooms and messages |
| `public/js/others.js` | Drawing the other players smoothly |
| `public/js/home.js` | Home screen |
| `DEVLOG.md` | What changed, with pictures |

# Greybox shooter

A third person shooter drawn entirely in pencil, played in the browser. Press Play and you join whoever is online: up to six in an arena, first to 15. Alone, you practise on targets until someone comes. Three weapons: a rifle, a shotgun and a sniper.

**Play:** https://fpsbox.vercel.app

![Home screen](docs/screenshots/home.png)
![Online play](docs/screenshots/online-play.png)
![The map](docs/screenshots/map.png)
![The three weapons](docs/screenshots/weapons.png)
![Running, jumping, crouched walk, reloading, falling](docs/screenshots/moves.png)

## Built in Blood

The rules of the game are written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly: the arena, collisions, movement, camera, aiming, recoil, health, scoring, rounds and every feel number. So is the look: body shapes, the rifle, the targets, the colours and what each piece of the arena is made of. And so is every movement of every body, joint by joint. They live in `core/`.

JavaScript does what only the browser can: drawing with three.js, sound, keys and mouse, the page, and the online connection.

The compiled file, `public/core.wasm`, is kept here, so playing or deploying needs no Blood compiler.

## How online play works

1. **Play** puts you in the first arena with a free place. Nobody needs a link or an account.
2. Supabase introduces the players to each other.
3. The browsers then talk through Cloudflare's relay, 30 times a second. This uses almost none of the Supabase allowance.
4. If the relay cannot be reached, messages go through Supabase instead, less often.

Finished rounds are saved in Supabase. A daily job copies them to `logs/rounds.jsonl` here.

Good to know:
- Players never see each other's internet address: everything between them goes through Cloudflare's relay. If the relay fails, messages go through Supabase; the game never falls back to a direct line.
- Each browser reports its own results, so a determined cheat could lie. That is fine for casual play, not for ranked play or prizes.
- Chat goes straight to the players in your arena and is not stored. Bad language is hidden on each player's own screen (`public/js/words.js`, English only), and players can be muted. Both are in the settings, and chat can be switched off there.
- When the map, health, weapons or messages change, raise the number in `v3arena` in `public/js/game.js`, so old and new versions never meet.
- The game log is public, so it says "Player 1", not real names. The winner is always Player 1.

## Connect it

1. **Supabase:** create a project, open the SQL editor and run `supabase/migrations/0001_game_log.sql`.
2. **Settings:** put the project address and the *publishable* key in `public/js/config.js`. Never a secret key.
3. **Vercel:** import this repository. `vercel.json` holds the settings, and every push to `main` then goes live.
4. **Relay:** in Cloudflare, create a TURN key and a Worker from `relay/worker.js`, with the key stored as the secrets `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` and a rate limit named `LIMIT`. Put the address of the Worker in `relayUrl` in `public/js/config.js`. Leave it empty and players connect directly, and the home screen says so. Never put the key in this repository.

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
Real browsers play each other, once directly and once relayed. `node tests/relay.js` checks the relay and needs coturn installed. Eight players then fill two arenas, and the online service is switched off and on again.

| Where | What |
| --- | --- |
| `core/tuning.blood` | Every number that decides how the game feels, and the three weapons |
| `core/map.blood` | The arena, as plain data |
| `core/world.blood` | Collisions and rays |
| `core/game.blood` | Looking, moving, the camera, shooting |
| `core/match.blood` | Health, scoring, rounds |
| `core/look.blood` | Shapes, colours and materials: change a character here |
| `core/motion.blood` | How bodies move: walking, crouching, jumping, shooting, reloading, falling |
| `core/tests.blood` | Checks on the rules |
| `public/js/core.js` | The bridge between Blood and the browser |
| `public/js/ink.js` | The pencil: paper, hatching, outlines, doodled horizon |
| `public/js/world.js` | Drawing the arena |
| `public/js/game.js` | Drawing players and effects, sound, input, joining arenas |
| `public/js/net.js` | Rooms and messages |
| `public/js/others.js` | Drawing the other players smoothly |
| `public/js/hud.js` | Health, scores, eliminations, chat and damage numbers |
| `public/js/words.js` | Hides bad language |
| `public/js/home.js` | Home screen |
| `public/fonts/` | Cabin Sketch and Patrick Hand, with their open licences |
| `relay/worker.js` | Runs on Cloudflare and hands out short passes for the relay |
| `DEVLOG.md` | What changed, with pictures |

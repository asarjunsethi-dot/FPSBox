# Development log

Newest first.

## 31 December 2026: windows for the shop and the weapons, and a full check

- The shop and the weapons now open in windows of their own. The weapons lie side by side with all their numbers. Close with the cross, Escape or a click beside the window.
- Fixed: on short screens and phones, Play slid out of view while Character was open.
- Fixed: a message sent in the moment a line between two players closes could raise an error in the middle of a frame. It now goes through the server until the line is back.
- New test in Blood: 12 players wander the whole map at random, 15 minutes of play in all. Nobody got stuck, left the arena or got the camera into a wall.
- New `tests/home.js`: every window and choice, with real clicks, at five screen sizes.
- Six simulated minutes of running, shooting and changing clothes in the browser: no errors, and memory stays level.

![Shop and weapons](docs/screenshots/windows.png)

## 31 December 2026: a larger map, sniper towers, clothes

- The map grew from 60 by 60 to 92 by 92 metres, 2.4 times the ground. The middle is as it was. Round it are new:
  - two sniper towers, 8 metres high, in opposite corners, with a ramp winding round each. The top has a wall to crouch behind, and each tower can see the other;
  - two lookouts, 4 metres high, each with a ramp;
  - two tunnels only 1.3 metres high, so you have to crouch, and a bunker with slits to shoot through and holes to crawl through;
  - trenches of low walls in one corner, and more cover all the way round.
- Shotgun: full damage up to 5 metres instead of 8, almost none beyond 14 instead of 26. Average seconds to win in the Blood simulation: 0.67 at 8 metres, 2.86 at 12, 18 at 18.
- Sniper: about twice the kick. It throws the view up, then mostly settles back.
- Colours in the lists: each name has the colour of that player's shirt, darkened so it reads well, you are always orange, and each weapon has its own marker colour.
- Home screen: icons for settings, shop, weapons and character. The shop is empty for now.
- Character: 8 shirts, 5 trousers, 5 hats and 4 faces. Others see them too, in 13 spare bits of the message that was sent anyway. Hats are not part of the hit zones. Someone who keeps the white shirt is still shown in a colour to the others, because white is hard to see on paper.
- Players now appear in one of the 12 places at least 50 metres from everyone, if there is one, chosen by chance.
- Cost: one frame takes about 10 percent longer to draw on the slow test machine. The game rules still take 0.1 milliseconds.
- Tests: 24 in Blood, which also climb both towers and crawl through both tunnels, and 43 online checks direct and 43 relayed.

![The map](docs/screenshots/map.png)
![Shop and character](docs/screenshots/character.png)

## 31 December 2026: mute, language filter, crosshair and aiming

- Mute: every player in your arena is listed in the settings with a mute button. Or write `/mute name` and `/unmute name` in the chat. It lasts until that player reloads the page, because there are no accounts to recognise them by.
- Bad language in names and messages is replaced with stars on your own screen. On from the start, can be switched off. English only, and no list catches everything. `tests/words.js` keeps ordinary words such as therapist and Scunthorpe safe.
- Crosshair: a cross for the rifle, a ring that shows where the shotgun pellets land, and a faint cross for the sniper until you use the scope. Four colours and any size, in the settings. It still shows the true spread.
- A ring round the crosshair fills while you reload, and between shots of the slow weapons.
- Aiming: the rifle zooms in about a third quicker (0.14 seconds instead of 0.21), and your body stands further aside, so it covers less of the view.
- Aim speed now follows the zoom at every moment: the same hand movement moves the crosshair equally far over the screen, half way through a zoom too. It has its own slider, and aiming can be one click instead of holding.
- Shooting: a short jolt of the view with each shot, which never moves the aim. A click up to 0.2 seconds early still counts, before it was 0.12. A red arc shows where a hit on you came from, and eliminations are named under the crosshair.
- Damage, fire rate and recoil are unchanged, so the balance is too.
- Tests: 20 in Blood, 41 online checks direct and 41 relayed, plus new ones for aiming and for the filter. Drawing one frame costs the same as before on the slow test machine.

![Crosshairs](docs/screenshots/crosshairs.png)

## 31 December 2026: three weapons, health bars, chat

- New: a shotgun and a sniper beside the rifle. Everyone carries all three: keys 1, 2, 3 or the wheel. The home screen picks the one you start with.
- Players and targets now have 200 health instead of 100. Damage depends on where you hit and from how far:

| | Head | Body | Legs | Shots a second | Rounds |
| --- | --- | --- | --- | --- | --- |
| Rifle | 45 | 25 | 18 | 10 | 30 |
| Shotgun, each of 10 pellets | 26 | 18 | 12 | 1.5 | 6 |
| Sniper | 220 | 120 | 75 | 0.8 | 5 |

- Balanced by simulation in Blood: a player with a slightly shaky hand, 60 fights for each case. Average seconds to win:

| Distance | Rifle | Shotgun | Sniper |
| --- | --- | --- | --- |
| 4 m | 0.72 | **0.67** | 1.25 |
| 18 m | **0.96** | 1.89 | 1.25 |
| 45 m | 4.93 | 19.55 | **2.09** |

- A test keeps it so: each weapon has to win at its own distance. Swapping weapons never fires faster.
- A health bar above every rival, and above a target once it is hit. The damage of each hit rises from the spot, bigger and red for the head.
- Simpler screen: health bar and kills top left, scores folded away behind Tab, eliminations and chat bottom left, weapon bottom right. No more boxes.
- Chat: Enter to write, Enter to send. Messages are shown as plain text only, at most four in six seconds from one player, and can be switched off in the settings. There is no filter for bad language.
- Fixed: sparks and the ejected case had not been drawn since the pencil update. The entry below says the case hops out; it does only from this version on.
- Known: when two people press Play in the same instant, a full looking arena can keep one seat free until the next arrival. Older than this version.
- Cost of drawing one frame is unchanged: 44 to 52 ms on the slow test machine, old and new measured in turn. Not measured on a real graphics card.
- Tests: 19 in Blood, 35 online checks direct and 35 relayed, relay, arenas, and the service going down and coming back.

![Weapons and the new screen](docs/screenshots/weapons.png)

## 31 December 2026: every move, in Blood

- Bodies now have knees, elbows and 14 joints. Blood works out every joint of every player (`core/motion.blood`); JavaScript only draws the result.
- Walking and running: feet are planted and the legs reach for them, so they do not slide, in any direction. Running leans forward with the rifle across the chest.
- Crouching: a real squat, and steps while low. The drawn head now sits in its hit zone when crouched; before, it was drawn too high.
- Jumping: push off, one knee up, both legs reach for the ground, knees take the landing.
- Shooting: rifle, shoulders and head kick with each shot, both hands stay on the rifle, and an empty case hops out.
- Reloading: the left hand pulls the magazine, fetches a new one and pushes it home.
- Also: breathing, the head turning before the feet, flinching when hit, falling over, and targets that hop, rock, topple and spring up.
- Rivals move the same way. Two spare bits of the message between players now say "reloading" and "sprinting".
- Speed, camera, aim and hit zones did not change.
- Cost: about 1.3 millionths of a second for one body. Drawing one frame on the slow test machine stays at 46 to 52 ms. Not measured on a real graphics card.
- Tests: 16 in Blood (one checks planted feet), 24 online checks direct and 24 relayed, relay, two arenas, and the service going down and coming back.

From top to bottom: running, jumping, crouched walk, reloading, falling.

![Moves](docs/screenshots/moves.png)

## 30 December 2026: everything in pencil

- The whole game is now one pencil drawing: players, rifle, targets, arena, horizon, effects, home screen, settings and the labels in play. Style number 4 of 20.
- Hatching follows the light: sunlit paper stays blank, shade is hatched, shadows are cross hatched. Strokes keep the same size near and far and stick to what they are drawn on.
- The arena is drawn lighter than people, so players and orange targets stand out. Each rival has a coloured pencil.
- Shapes, colours and materials are data in Blood (`core/look.blood`). A test there checks that the head is not drawn wider than its hit zone. Hit zones did not change.
- Lettering is served from the game itself, no longer from Google.
- Cost of drawing one frame on a slow test machine without a graphics card, at 1280 by 720: 43 to 47 ms before, 47 to 52 ms after. The first version took 250 ms and was reworked. Not measured on a real graphics card.
- Tests: 13 in Blood, 22 online checks direct and 22 relayed, eight players over two arenas, and the service going down and coming back.

![Playing alone](docs/screenshots/single-player.png)

## 30 December 2026: relay, so players cannot see each other's internet address

- Every line between players now goes through Cloudflare's relay. A small Worker (`relay/worker.js`) keeps the key and hands out passes that end after four hours, only to the game's own page and at most 20 a minute for each connection.
- If the relay fails, messages go through Supabase. The game never returns to direct lines.
- Tested with a local relay program (coturn), then with Cloudflare itself: relay on both sides, and only relay addresses are sent. That last test reached Cloudflare over a web tunnel, so its ping says nothing about real play.

## 30 December 2026: press Play to join, and scoring in Blood

- No more links. Play joins the first arena with a free place; a full one sends you on to the next. Alone, you practise until someone comes.
- Health, scoring, rounds and practice scores moved to Blood (`core/match.blood`).
- Hits from one player are now believed only as fast as the rifle fires, after a first burst of six.
- Paused for a minute: your place goes to someone else.
- If the online service is down, the game says so, lets you practise and keeps trying.
- Tests: 12 in Blood, 22 online checks direct and relayed, eight players over two arenas, and the service going down and coming back.

![An arena](docs/screenshots/online-room.png)

## 30 December 2026: connected to Supabase

- The game now holds the project address and the publishable key, so "Play with friends" appears.
- Tested on https://fpsbox.vercel.app with the real project: two browsers met in a room and played over a direct line, and again with direct lines blocked. Both browsers ran on one machine, so ping between homes is not known yet.
- The game log works: a round finished on the live site was saved and copied to `logs/rounds.jsonl` (round 1 is that test). With the public key, reading, writing and deleting in the table are all refused.
- Player names are left out of the game log, because the log is public.

![Live room](docs/screenshots/live-room.png)

## 30 December 2026: rules rewritten in Blood

- Arena, collisions, movement, camera, rifle and feel numbers moved from JavaScript to Blood 0.0.28, compiled to an 85 KB WebAssembly file.
- It plays exactly as before: 18,000 scripted frames through the old and new rules differ by at most 0.00000000000003.
- The game's own code went from about 0.034 ms to 0.020 ms a frame. Drawing is still nearly all of the work, so do not expect a visibly higher frame rate from this.
- The rules use no new memory while playing; the compiler enforces it.
- Tests: 7 in Blood, and the 20 online checks again, direct and relayed.

![Single player](docs/screenshots/single-player.png)

## 30 December 2026: online play

- Rooms by link, up to six players, first to 15, health, respawns, score list with ping.
- Finished rounds are saved to a game log.
- Lighter shadows: drawing a frame took 62.5 ms before and 43.5 to 48.1 ms after, on a slow test machine without a graphics card. Real computers are far faster; the share saved will differ.
- Removed the "Drag to spin" label. Dragging still works.
- Tests: 20 checks with real browsers on a direct line, and the same 20 relayed. Not yet run against a real Supabase project.

![A room](docs/screenshots/online-room.png)
![Playing](docs/screenshots/online-play.png)
![Put down](docs/screenshots/online-down.png)

## 30 December 2026: home screen

- Side pane with the weapon, a character you can spin, settings behind one icon. Backpack removed.

![Home](docs/screenshots/home.png)
![Settings](docs/screenshots/settings.png)
![Phone width](docs/screenshots/home-phone.png)

## 30 December 2026: feel

- Recoil that can be learned, bullets that respect cover, mouse speed matched to a Logitech M185, and no delay between hand and view.

![Single player](docs/screenshots/single-player.png)

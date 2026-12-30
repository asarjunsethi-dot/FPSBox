# Development log

Newest first.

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

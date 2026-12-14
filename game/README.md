# Palm Haven

An original open-world crime sandbox that runs in the browser: a sunny coastal city with traffic,
pedestrians, a police wanted system, story missions, weapons, a day and night cycle and a synthesized radio.
Everything (city, cars, people, sounds, music) is generated in code; there are no asset files.

## Play

Open `dist/index.html` in a browser (Chrome, Edge, Firefox, Safari). No server is needed.
Play with a keyboard and mouse, or with touch on a phone or tablet. On a computer, click **Play**,
then click the game to capture the mouse.

| Keys | Action |
| --- | --- |
| W A S D | Walk / drive |
| Mouse | Look · left click shoots · right click aims |
| Shift | Sprint |
| Space | Jump / handbrake |
| F | Get in or out of a car (any car can be stolen) |
| Q E or 1-4 | Weapons: fists, pistol, SMG, launcher |
| H · G | Horn · police siren |
| R | Radio station |
| M | City map |
| Mouse wheel | Camera distance |
| Esc / P | Pause |

### Touch controls (phones and tablets)

On-screen controls appear by themselves on touch devices. Landscape works best.

| Control | Action |
| --- | --- |
| Left thumb | Floating joystick: walk or steer. Push it all the way to sprint |
| Right thumb | Drag anywhere to look around |
| Fire | Shoot where the camera points; hold to keep firing |
| Jump · Weapon | Jump · switch weapon |
| Get in / Get out | Shows up next to a car |
| Gas · Brake · Drift · Horn | Driving pedals, handbrake and horn |
| II · Map · Radio | Pause · city map · radio station |

On phones the game lowers its resolution and shadow quality and spawns fewer cars and people to keep it smooth.

## What's in it

- **City**: 8×8 grid of blocks with downtown towers, pastel beachfront hotels, parks, parking lots,
  palm-lined beach and ocean, street lamps, neon signs, lit windows at night.
- **Driving**: arcade physics with drifting and a handbrake, six car types (sedan, sports, SUV, van, taxi, police),
  damage, fires and explosions.
- **Traffic and people**: AI cars follow lanes and turn at junctions; pedestrians walk the sidewalks and flee from danger.
- **Wanted level**: crimes raise up to five stars. Police cars chase you along the road grid, officers get out and
  shoot, and at low levels they arrest you. Stay out of sight and the stars fade.
- **Story**: six missions (deliveries, a police shake-off, a checkpoint race, a demolition job and a finale),
  plus ten hidden packages, health/armor/ammo pickups and cash drops.
- **Progress** saves in the browser's localStorage.

## Develop

```bash
npm install
npm run build      # bundles src/ into dist/index.html
```

Source lives in `src/`: `world.js` (city), `vehicles.js` (driving + traffic AI), `player.js`, `peds.js`,
`police.js`, `combat.js`, `missions.js`, `hud.js`, `audio.js`, `touch.js` (on-screen controls),
`main.js` (loop, lighting, spawning).
Built with [three.js](https://threejs.org).

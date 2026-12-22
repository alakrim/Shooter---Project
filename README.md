# Ashline: Black Ridge

**Version 0.10.2** is an Android-first tactical shooter set on the Western Front in November 1917. You run a small company on a quiet stretch of the line where a secret Russian programme has left something behind. Plan the attack on a relief map, give one man the whistle, and go over the top as one of them. Play the campaign, a single battle, a raid behind enemy lines with up to 50 a side, or two phones on one Wi-Fi network.

[Install Ashline Field](builds/Ashline-field.apk) · [Watch the advance at the Mill with sound](docs/close-contact.mp4) · [Campaign story](LORE.md) · [Compare devices offline](docs/benchmark.html)

**Ashline Field** installs alongside Ashline under its own Android application ID. It starts with a separate campaign. The [standard debug APK](builds/Ashline-debug.apk) uses the original 0.9.1 signing key. The 0.9.2 build on main was signed with a different key. Use Ashline Field to keep your current installation and saves intact.

![The company at the parapet in gas masks](docs/v102/title.webp)

## Behind the lines

![Two routes to a single command post on the far side of the enemy patrol](docs/v102/map.webp)

Choose **Behind the lines** on the title screen for a solo raid with 5 to 50 soldiers per side. The red flag is behind the entire garrison. The front sentries face south while a patrol crosses the rear trench. The observer only knows about two of their squads.

- Drag the point of an arrow to choose a destination. Drag the middle to change the route. Tap a squad to position individual soldiers. The blue routes initially send raiders up the left flank and a second group around the Mill 20 seconds later.
- Tap **Move out**. After the countdown, cross quietly. There is no opening whistle. The red flag on the compass marks the objective. The yellow marker follows your orders, including any bend you placed on the route.
- Get at least one soldier within 7 m of the post and keep the circle clear of defenders for eight seconds. Extra troops can protect the circle. The timer pauses while contested and drains at double speed when you leave.
- As the flag comes down, listen for two strikes on a brass shell casing. The reserve and patrol turn back. Artillery starts after the alarm. Take the post before the three-minute clock runs out, even if you have eliminated all the defenders.

Your raid plan stays in memory during the session. Single battle and Wi-Fi co-op keep their own saved deployment and three objectives.

## The map

![The relief map with five squads and their arrows](docs/v101/map.webp)

The map is a plaster relief of the real battlefield, made from the same height field and cover the men fight over. Your men are blue tin soldiers. The enemy is red, and only what your observer has seen is on the table.

- **Drag a squad** to move it.
- **Drag the point of its arrow** to send it somewhere. End it on a flag and the squad takes the flag. End it short and the squad holds that ground. Bend the arrow to go round.
- **Tap a squad** to come close, choose how it stands and when it leaves, and place each man by hand.
- **Tap a man** to give him the whistle or send him somewhere on his own.

That is the whole map. Then press **Blow the whistle**.

## The fight

[![The squad pushes toward the Mill](docs/v102/advance.jpg)](docs/close-contact.mp4)

The [six-second clip](docs/close-contact.mp4) follows a marksman in a 25-a-side bot match on seed 8. The game rendered the frames at 960 × 540 with the HUD hidden. The playback rate of 24 fps is independent of device performance. The clip includes gunfire and combat injuries.

The shoulder camera sits 1.48 m back at a walk, closes to 1.38 m at a sprint and moves to 1.09 m when aiming. The camera slides slightly sideways and down when reloading. The left hand supports the rifle as the right reaches for the pouch. Watch the glove and listen for the leather and metal as each clip goes in.

| Sprint | Reload |
| --- | --- |
| ![Shoulder camera during a sprint](docs/v102/sprint.webp) | ![The firing hand reaches for the pouch](docs/v102/reload.webp) |

**First contact.** The player takes a sharp breath and may whisper when an enemy is confirmed in view within 30 m. Both the soldier and the camera need a clear sight line. The [ten short lines](src/whispers.json) include profanity. They use offline synthetic speech with custom breath processing, packed into one 16 kHz mono [audio file](src/whispers.ogg). A shuffle plays each once before repeating. The voice has a 16-second cooldown, and a fresh encounter needs a 12-second break in visual contact. Only the player hears it. Injuries take priority.

**Zero hour.** The watch counts down to the whistle in regular battles. The raiders in Behind the lines leave in silence.

**The commander.** The man on the brass base carries your orders. While he lives, squads change plans when you change them. If he falls, everybody hears it. Nearby men waver until somebody picks up the whistle.

**The live map.** Open it during a solo battle and time slows to a crawl. Pull an arrow to send a squad somewhere else. The order leaves with a runner, who takes as long as the ground takes. Tap any man to fight as him.

**No radar.** You have a compass, a point to reach, and your eyes. An enemy is a shape in the fog until you have looked at him long enough to be sure. Marks over enemies your men can see are off by default. You can turn them on in Settings.

In a standard battle, flags change hands when you outnumber the enemy within 7 m. Each one earns a point a second. Reach 100, wipe out the other side, or lead after three minutes.

In a standard battle, **artillery** starts at 23.5 seconds and lands about every seven seconds. When you hear it coming, get 9 m from the orange ring or lie behind something solid. Shells open gaps in walls for the rest of the battle.

**On a phone** the left thumb walks and runs when pushed right up. The right thumb looks. Hold the red button to fire and slide on it to follow a target. Tap the round count to reload.

**On a keyboard** WASD moves, Shift runs, the mouse looks and fires, right click aims, C crouches, F and G throw, R reloads, M opens the map and P pauses.

## The campaign

![Five men of the company, with the next mission](docs/v101/company.webp)

You start with five riflemen and 150 francs. The company stands in front of you between missions, each man carrying the gun and kit you gave him. Tap one to see how he shoots, how steady he is, and what he has. Stores sells sixteen weapons, Recruits brings a few volunteers after each battle, and Papers holds the story and the names of the dead.

A win pays, and so does each flag and each enemy killed. Survivors get better at what they did. The fallen are wounded and miss a mission, or they are dead. Eight missions tell the story, then the line has to be held for as long as you can.

![A trench gun on show in the stores](docs/v10/stores.webp)

## Weapons

| Kind | Weapons |
| --- | --- |
| Bolt-action rifles | Lebel M1886 (tube magazine, loads a round at a time), Mosin–Nagant M1891, Lee–Enfield SMLE Mk III (ten rounds, fastest bolt), Gewehr 98 |
| Carbines | Berthier M1916, Karabiner 98AZ |
| Close quarters | Winchester M1897 trench gun (nine pellets, loads a shell at a time), Bergmann MP 18, Villar Perosa OVP 1918 |
| Automatic rifles and machine guns | Chauchat M1915 (jams often), Lewis gun, MG 08/15, Vickers gun |
| Marksman rifles | Lebel with APX scope, Gewehr 98 with scope, Mauser 1918 T-Gewehr (anti-tank, punches through sandbags and timber) |

Each gun has its own damage, range, accuracy, rate, recoil and handling. Some load a round at a time and can be fired half full. Some jam. Machine guns overheat and spray on the move. Braced, they decide battles.

## Two Android phones on Wi-Fi

1. Install the same APK on both phones and join the same trusted Wi-Fi.
2. On the first phone, choose **Play with a friend**, then **Host with my plan**. The first phone runs the battle with the plan on its map.
3. On the second phone, choose **Play with a friend**, type the room code and press **Join with a code** within two minutes.

The phones talk directly over TCP port 38471 without encryption. Use a network you trust. If they cannot find each other, look for a guest network with client isolation, a VPN or an IPv6-only network. The live map stays closed in this mode, because time cannot slow down for two.

## Run locally

Use Node.js 22.12+ or 24, npm and a WebGL 2 browser. From the repository root run these commands.

```sh
npm ci
npm test
npm run dev
```

Open the development server on port 5173. For production assets, run `npm run build` and serve `dist/` over HTTP. The game ships with all fonts, artwork, geometry and audio locally. No accounts or API keys are needed.

## Browser co-op using a computer on the LAN

This separate mode uses a six-character code. Both players use a browser for this mode.

1. On a computer on your trusted Wi-Fi network run `npm run build` and then `PORT=5281 npm run host`.
2. Both players open `http://<computer-LAN-IP>:5281/` in their mobile browsers. The host chooses **Play with a friend**, then **Host with my plan**.
3. The other player types the six-character room code within two minutes. Both get different soldiers on the same side.

The Node server owns movement, swaps, hits, objectives and bot decisions at 30 Hz. It sends snapshots at 15 Hz. The match stays live when one player pauses and ends on disconnect. The prototype uses an in-memory room and plain HTTP on a trusted LAN. Keep it off the public internet. Online matchmaking and reconnects remain future work.

## Build the APK

Use Linux with JDK 17 or 21, zip, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to that SDK. The cloud workspace can prepare the pinned components with the following commands.

```sh
export ANDROID_HOME=/workspace/scratch/ashline-sdk
bash android/setup-linux.sh
npm ci
npm run android
```

The build produces `out/Ashline-debug.apk` and verifies it with apksigner. The local debug key stays in the ignored `out/` directory. Android requires the same signing key for upgrades. Run `ASHLINE_PREVIEW=1 npm run android` to build `out/Ashline-field.apk` with the separate application ID `game.ashline.ridge.fieldkit`.

## How it is made

**Soldiers** use the original faceted masks, split greatcoats, ribbed helmets and strapped canvas packs. The field rig has 23 bones, including one for a helmet that can come loose during a fall. The nearest model has 5,892 triangles for Blue and 5,712 for Red. The distant models use 1,078 and 1,066. Tapered breeches, puttees and shaped boots follow the knees and ankles. The magazine and cartridge ride on the existing hand bone and use the same draw call. Tint and roughness share four bytes per vertex. Grain and wet mud use the terrain texture. The 16 weapons keep the 0.10 models and individual grips.

**Movement** blends motion capture from Carnegie Mellon by speed and direction. Planted feet follow the slope. The load shifts on its straps through a turn, and the hands settle as the soldier raises the sights.

**Drawing a hundred men.** All bones live in one texture and each side is drawn with one call per level of detail. The battlefield, the menus and the map share one WebGL context.

**The simulation** in `src/battle.js` is separate from the drawing, runs at a fixed 30 Hz and is deterministic for a seed. The same code runs both sides, the phone host and the computer host.

Run `node scripts/infantry.js` to regenerate the two shipped soldier meshes from the original uniform shapes and `scripts/infantry-rig.json`. The joint positions come from the 0.10 rig. The archived Blender soldier exporter uses a different vertex format. The weapon meshes can still be rebuilt with `python scripts/blender/guns.py src/assets`.

## Tests and measurements

- `npm test` covers orders and arrows, the whistle, runners and officers, cover and sight lines, weapons, campaign, planted feet, mesh files, sound cues, phone packets and a two-client network battle.
- `node scripts/scale.js` times the simulation at every size. `node scripts/contact.js` and `node scripts/check-sight.js` check first contact and that bots only shoot at what they can see.
- With `npm run dev` running, `scripts/render-check.html`, `arms-check.html`, `field-check.html`, `effects-check.html` and `casualty-check.html` draw fixed scenes for comparing changes.
- **Settings → Speed test** measures frame rate on a phone at 5 to 50 a side and copies the result as CSV. Paste it into [the offline viewer](docs/benchmark.html) to compare phones.

**Rendering workload** across the six views in `scripts/render-check.html` at 1280 × 720, with the same units, seed and tick counts in Chromium with SwiftShader. Each revision uses its own shoulder camera.

| Version | Mean triangles | Mean draw calls | Rain lines |
| --- | ---: | ---: | ---: |
| 0.10.0 (`6e850ae`) | 217,166 | 27.8 | 1,960 |
| 0.10.1 (`0f8cf18`) | 183,000 | 28.0 | 1,960 |
| 0.10.2 | 173,284 | 27.7 | 1,960 |

The 0.10.2 views submit 5.3% fewer triangles on average than 0.10.1. Draw counts depend on the weapons and detail levels in view. These measurements cover geometry and submission work. Phone FPS, thermal throttling and battery life still need a device run.

**Simulation cost.** [Three isolated runs at all ten sizes](docs/v102/simulation.csv) using `node scripts/scale.js` on the cloud CPU with Node 24.22.3. Each run samples 900 ticks per size in the benchmark drill. At 50 a side, the 95th percentile ranged from 1.42 to 2.15 ms per tick. The slowest tick across all sizes took 61.7 ms at 35 a side, above the 33.3 ms budget. An earlier run during software rendering had larger spikes. These timings exclude graphics and sound. Use the in-game speed test to check frame pacing on a phone.

**Raid trial.** In 15 bot-only runs of the default raid plan (seeds 1 to 5 at 5, 25 and 50 a side, no countdown), first fire came 12.7 to 22.4 seconds in. Attackers won 3 of 15. The default approach is deliberately hard. This small sample does not predict human win rates.

**Standard battle.** With nobody at the controls, the opening plan at 25 a side wins 6 of 18 battles and the average score in trials of similar plans is level. Your own shooting and orders are meant to tip it.

Pictures and clips of earlier versions stay in [docs](docs). Third-party notices are in [public/NOTICE.txt](public/NOTICE.txt).

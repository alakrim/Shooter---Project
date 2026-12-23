# Ashline: Black Ridge

**Version 0.13.0** is an Android-first tactical shooter set on the Western Front in November 1917, with a horror mode under it. You run a small company on a quiet stretch of the line where a secret Russian programme has left something behind. Your flag hangs in your command post, theirs hangs in theirs. Plan who guards and who goes, give one man the whistle, and cross the wire as one of them. Then, when you are ready, open the mill cellar. Everything but the campaign can be played by two, each on their own device or both on one big screen. The whole game speaks English, Spanish and Portuguese.

[Campaign story](LORE.md) · [Working notes for the cellar](docs/cellar/README.md) · [Compare devices offline](docs/benchmark.html)

![The front page, with the two games](docs/v120/title.webp)

## Zombies: the mill and the quarry

You go down alone or with a friend, in first person, with a revolver, six rounds in it and a lamp that eats its battery. Under the mill is a closed hospital: a ward, a wash room, a theatre, a morgue, a chapel, stores, a boiler room, cells. What was done there was done to the patients, and they have not stopped. A drain leads on to the old sugar works next door, with halls the moon shines into. And there is a second place, a chalk quarry that two armies shared.

![The hall under the mill](docs/v110/hall.webp)

| | |
| --- | --- |
| ![A patient in the beam](docs/v110/patient.webp) | ![One of them comes along the ceiling](docs/v110/crawler.webp) |
| ![Boiling pans in the sugar works, moon through the roof](docs/v120/sugar-works.webp) | ![The hatch has sent something up](docs/v120/hatch.webp) |
| ![The German gallery in the quarry](docs/v120/german-gallery.webp) | ![Where the coins are counted](docs/v120/counting-room.webp) |

- **You see what your lamp sees.** Everything else is dark. The lamp helps you and it shows them where you are. Turn it off to save the cell, if you can stand it. Batteries are down there somewhere.
- **Rounds get harder.** They come through breaches in the walls. Nail boards over the holes, shut doors and bar them. Boards only buy time.
- **They are not all alike.** Patients are slow and there are many. Runners are not slow. Some have learnt what a raised gun means and step out of the line of fire. The crawlers use walls, ceilings and the floor under the beds. There is a stoker who never went off shift, and there is Sister Agathe. Keep looking at her.
- **Aim at something.** Heads stop them. A leg brings them to the floor, where they go on crawling. An arm takes some of the reach away. A blow with the gun makes room when it is empty.
- **They pay by the head.** Every hit and every kill earns francs, a shot in the head earns more, a round outlived earns a hundred. Money opens the way to the sugar works or to the German side, buys a gun out of a locker or cartridges for the one you have, and four bottles that do you good.
- **Ring the hatch.** Pay 950 francs and something is sent up from a floor that is on no plan. It may be any gun, two of which exist nowhere else. It may be nothing. Take it before the shutter falls. After a few times the rope breaks, and a bell rings somewhere else.
- **Answer the telephone.** Between rounds the Bureau has small jobs: fetch a file and do not open it, stand in the dark, do not turn round. They pay well.
- **Nine weapons.** The French 1892 revolver, the Mauser pistol, the trench gun, the Berthier carbine, the MP 18, the Chauchat, the Lewis gun, and two from the hatch: a flame thrower and a horn. Each was built from drawings for this view, and each is loaded by hand the way the real one was: shell by shell, by clip, by drum, by pan. With a long gun the lamp hangs on your chest.
- **There are two ways out** of each place. In the mill one needs fuses and somebody who can start an engine. In the quarry it needs three charges and a hand on the plunger. The other one is quieter. That one is not explained to you.
- **Bed nine is empty.** He will not hurt you.

Wear headphones. The left thumb walks, pushed right up it runs. The right thumb looks. Hold the word in the middle of the screen to work on a door, a board or a drawer. With a keyboard: WASD, Shift to run, the mouse to look and shoot, E to work, F for the lamp, R to reload, Q to change weapon, H for a dressing.

## Two flags

![The relief map with two command posts](docs/v110/map.webp)

The standard battle has one flag on each side, inside a command post with walls, wire in front and four ways in: a gate, a west door, an east door and a back door. Lower their flag before first light and do not lose yours. If both still fly in the morning nobody has won. One soldier alone at the pole needs ten seconds. A bell rings the moment he steps inside the ring, and a defender next to the pole stops him.

Three kinds of single battle, with 5 to 50 soldiers a side:

- **Two flags.** Attack and defend at the same time, with the men you have.
- **Hold.** They come with more than you. Put a man at every door.
- **Raid.** Nobody comes for you tonight. Get in quietly and lower their flag.

**A rush fails.** One hit from a rifle usually ends it. Garrisons sit behind parapets, watch their doors and answer for them. Men who see somebody fall drop, look for the shot and call the reserve. What works is a plan: a squad that keeps their heads down at the gate while another goes round to the back door, smoke or a grenade first, or a few men who are never seen at all.

**Being noticed takes time.** Lying down, moving slowly, coming from behind or out of the dark all help. An arc on your screen points at whoever is about to notice you. A bayonet from behind makes no noise.

**If you fall, you go on** as another man of your squad. There are only so many of them.

## The map

The map is a plaster relief of the real battlefield, made from the same height field and cover the men fight over. Your men are blue tin soldiers. The enemy is red, and only what your observer has seen is on the table.

- **Drag a squad** to move it.
- **Drag the point of its arrow** to send it somewhere. End it at a door of their post and the squad goes in there. End it short and the squad holds that ground. Bend the arrow to go round.
- **Tap a squad** to come close and choose how it goes (quietly, steadily or fast), when it leaves, or that it waits for your whistle. Place each man by hand if you like.
- **Tap a man** to give him the whistle or send him somewhere on his own.

Then begin. During a solo battle you can open the same map and time slows to a crawl. New orders leave with a runner, who takes as long as the ground takes.

## The fight

The shoulder camera sits close. You have a compass, a point to reach, and your eyes: there is no radar, and an enemy is a shape in the fog until you have looked at him long enough to be sure. When one is confirmed within 30 m the man you play takes a sharp breath and may whisper. The [ten short lines](src/whispers.json) include profanity.

**The commander** carries your orders and the whistle. While he lives, squads change plans when you change them. If he falls, everybody hears it, and nearby men waver until somebody picks the whistle up.

**On a phone** the left thumb walks and runs when pushed right up. The right thumb looks. Hold the red button to fire and slide on it to follow a target. Tap the round count to reload.

**On a keyboard** WASD moves, Shift runs, the mouse looks and fires, right click aims, C crouches, F and G throw, R reloads, M opens the map and P pauses.

## The campaign

![The roll of the company, with the next mission](docs/v120/company.webp)

You start with five riflemen and 150 francs. Between missions you have the roll in front of you: rank, duty, gun and record of every man, and who is in hospital. Stores sells sixteen weapons, Recruits brings a few volunteers after each battle, and Papers holds the story and the names of the dead.

Eight missions, each fought differently: hold the flag at First Light, keep the quarry, take the relay, go round to the mill, two flags against Nordlicht, everyone at once for the Russian, two flags again in the Counterstroke, and a raid for the key to the cellar. After that the line has to be held for as long as you can.

A win pays, and so does each enemy killed. Survivors get better at what they did. The fallen are wounded and miss a mission, or they are dead.

## Weapons

| Kind | Weapons |
| --- | --- |
| Bolt-action rifles | Lebel M1886 (tube magazine, loads a round at a time), Mosin–Nagant M1891, Lee–Enfield SMLE Mk III (ten rounds, fastest bolt), Gewehr 98 |
| Carbines | Berthier M1916, Karabiner 98AZ |
| Close quarters | Winchester M1897 trench gun (nine pellets, loads a shell at a time), Bergmann MP 18, Villar Perosa OVP 1918 |
| Automatic rifles and machine guns | Chauchat M1915 (jams often), Lewis gun, MG 08/15, Vickers gun |
| Marksman rifles | Lebel with APX scope, Gewehr 98 with scope, Mauser 1918 T-Gewehr (anti-tank, punches through sandbags and timber) |

Each gun has its own damage, range, accuracy, rate, recoil and handling. Some load a round at a time and can be fired half full. Some jam. Machine guns overheat and spray on the move. Braced, they decide battles.

## With a friend

![Both of them on one screen](docs/v130/one-screen.webp)

One of you needs the app. The other one needs a browser on the same Wi-Fi: a handheld PC, a laptop, a second phone. No Wi-Fi? Turn on the hotspot of the phone and let the other device join that.

1. In the app choose **Play with a friend**, then **Open the door**. It shows an address, something like `192.168.1.20:8080`.
2. Type the address into the browser of the other device (Edge or Chrome). The phone sends it the whole game. Press **Knock**.
3. **Let them in** on the phone. Then choose where the two of you go: the mill cellar, the chalk quarry or the ridge.

Two phones with the app do the same: the second one chooses **Join somebody** and types the address. Both need the same version.

**Each on your own screen** is the usual way. **One screen for both** is for a projector or a television: the device that is connected to it shows both views, one above the other, and the other device becomes a controller, with its own buttons if it has any and with big touch controls if not. The device at the projector draws everything twice, so let the stronger one do it.

**Under the mill with two:**

- Each has his own money, weapons and lamp. More of them come, and each of them picks one of you.
- Whoever goes down lies there with his pistol for 45 seconds. The other one can kneel and get him up. That takes three and a half seconds.
- Nobody came? Then he is gone until the next round and sees what his comrade sees. He comes back with half of his money and a revolver.
- When both are down it is over. The way out waits for both of you. If one is down or gone, the other can go without him.
- Scares are not shared. What one of you sees the other may not.

**On the ridge** both of you lead men of the same side with the plan of whoever opened the door. The live map stays closed, because time cannot slow down for two.

The two devices talk directly, without encryption and without any server on the internet. Use a network you trust. The address only answers while the door is open, and nobody gets in without being let in. If the browser finds nothing, look for a guest network that keeps its devices apart, or a VPN.

## With a controller

Everything works with a controller, in the browser and in the app: Xbox, PlayStation and handhelds like the ROG Ally. Handhelds have a desktop mode that hides the controller from the browser. If the page says it sees none, switch to gamepad mode.

| | Zombies | Battle |
| --- | --- | --- |
| Left stick, pressed | walk, run | walk, run |
| Right stick | look | look |
| RT, LT | fire, aim | fire, aim |
| A | hold to work, search, buy, help | run |
| B | | crouch |
| X | reload | reload |
| Y | change weapon | change soldier |
| RB, LB | lamp, dressing | grenade, smoke |
| Up | lamp | whistle |
| Start | pause | pause |

In the menus the cross or the left stick chooses, A presses and B goes back.

## Run locally

Use Node.js 22.12+ or 24, npm and a WebGL 2 browser. From the repository root run these commands.

```sh
npm ci
npm test
npm run dev
```

Open the development server on port 5173. For production assets, run `npm run build` and serve `dist/` over HTTP. The game ships with all fonts, artwork, geometry and audio locally. No accounts or API keys are needed.

## For two without the app

A computer can hold the door open as well. Run `npm run build` and then `npm run host` on it (`PORT=5281 npm run host` for another port than 8080). It prints the address. Both players open it in a browser, and the first to press **Open the door** is the host. Keep it off the public internet: it is plain HTTP for a home network.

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

**The simulation** in `src/battle.js` is separate from the drawing, runs at a fixed 30 Hz and is deterministic for a seed. The same code runs both sides and both players' devices.

Run `node scripts/infantry.js` to regenerate the two shipped soldier meshes from the original uniform shapes and `scripts/infantry-rig.json`. The joint positions come from the 0.10 rig. The archived Blender soldier exporter uses a different vertex format. The weapon meshes can still be rebuilt with `python scripts/blender/guns.py src/assets`.

## Tests and measurements

- `npm test` covers orders and arrows, the whistle, runners and officers, cover and sight lines, weapons, campaign, planted feet, mesh files, sound cues, zombies for two over a bad line, and the same questions to both servers, the one in the app (needs Java) and `server.js`.
- `node scripts/scale.js` times the simulation at every size. `node scripts/contact.js` and `node scripts/check-sight.js` check first contact and that bots only shoot at what they can see.
- With `npm run dev` running, `scripts/render-check.html`, `arms-check.html`, `field-check.html`, `effects-check.html` and `casualty-check.html` draw fixed scenes for comparing changes.
- **Settings → Speed test** measures frame rate on a phone at 5 to 50 a side and copies the result as CSV. Paste it into [the offline viewer](docs/benchmark.html) to compare phones.

**Rendering workload** of version 0.10.2 across the six views in `scripts/render-check.html` at 1280 × 720, with the same units, seed and tick counts in Chromium with SwiftShader. Each revision uses its own shoulder camera.

| Version | Mean triangles | Mean draw calls | Rain lines |
| --- | ---: | ---: | ---: |
| 0.10.0 (`6e850ae`) | 217,166 | 27.8 | 1,960 |
| 0.10.1 (`0f8cf18`) | 183,000 | 28.0 | 1,960 |
| 0.10.2 | 173,284 | 27.7 | 1,960 |

The 0.10.2 views submit 5.3% fewer triangles on average than 0.10.1. Draw counts depend on the weapons and detail levels in view. These measurements cover geometry and submission work. Phone FPS, thermal throttling and battery life still need a device run.

**Simulation cost.** [Three isolated runs at all ten sizes](docs/v102/simulation.csv) using `node scripts/scale.js` on the cloud CPU with Node 24.22.3. Each run samples 900 ticks per size in the benchmark drill. At 50 a side, the 95th percentile ranged from 1.42 to 2.15 ms per tick. The slowest tick across all sizes took 61.7 ms at 35 a side, above the 33.3 ms budget. An earlier run during software rendering had larger spikes. These timings exclude graphics and sound. Use the in-game speed test to check frame pacing on a phone.

**Campaign trial.** Scripted players without quick reactions went through 24 campaigns each way in this version. Careful ones, who guard their flag and go round, win the first four missions 100, 87, 83 and 75% of the time and the last four between 50 and 70%. The same soldiers sent straight at the front lose most of them. A person at the controls should do better than either.

Pictures and clips of earlier versions stay in [docs](docs). Third-party notices are in [public/NOTICE.txt](public/NOTICE.txt).

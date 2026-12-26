# Under the mill and in the quarry: working notes

For whoever goes on with the zombies mode. The player's side of it is in the README, the story in `LORE.md`.

## Where things are

- `src/cellar/plan.js` is the building that is being played. The two places are plain data in `src/cellar/maps/mill.js` and `quarry.js`: rooms, ways, furniture, prices, what the goals are called. `use(id)` changes the place, and whatever depends on it is wrapped in `each(() => …)`. A third place is a third file there, plus its papers in `notes.js`. `ground.js` walks on it, `sim.js` has the rules at 60 Hz without a screen, `dread.js` the scares and number nine, `trade.js` everything with a price (lockers, bottles, doors, the hatch, the telephone and its jobs, the counting room), `arms.js` the weapons. The same seed gives the same night. Nothing in the rules knows about pictures.
- `view.js`, `house.js`, `room.js`, `things.js`, `body.js`, `dead.js`, `hands.js`, `works.js` (how each gun is loaded), `fx.js`, `sky.js`, `shafts.js` (beams of moon and morning), `look.js` draw it. They only read the state and the list of events.
- `sound.js` plays one bank, `public/cellar/sounds.ogg`. `hud.js`, `controls.js` and `cellar.css` are the screen.
- `test/cellar.test.js` finishes nights, walks the dead through every room and checks that no scare can hurt you. `test/quarry.test.js` runs the same twenty tests in the quarry (`MAP=quarry`).
- `node scripts/words.mjs` lists sentences that have no translation. A new sentence in `src/cellar` needs one in `src/words/es.js` and `pt.js`, or `test/words.test.js` fails.

## Two of them

- `sim.js` has a list `s.men`. `s.p` is the man the rules are about at this moment, and `as(s, man, f)` changes him for the length of `f`. With one man in the list everything is as it was in 0.12.0, to the last digit. Events carry `e.man`.
- `pair.js` keeps two devices in step. The host runs the rules for both. The guest gets what has changed thirty times a second, moves his own man at once and goes over his last steps again when the host has the final word. He sees and hears his own shot at once, but whether it hit is the host's word.
- `mate.js` is the comrade: a body of his own (`mate.bin`), walking, aiming, loading, lying, and his lamp with real shadows, drawn every second picture. He costs about 80 to 100 draw calls and 90,000 triangles while his light is in sight.
- His files come from the same scripts: `ASHLINE_ALIVE=1` for `motion.py` (he walks like somebody who is alive), `dead.py comrade`, then `packdead.py <work> <motion.pkl> public/cellar mate comrade`.
- `src/link.js` is the line between two devices, `src/room.js` everything on the screen between knocking and leaving. In the app the other end of the line is `android/Room.java`, a small web server with one room, on a computer it is `server.js`. `test/room.test.js` asks both the same questions.
- `src/pad.js` reads controllers, for the menus, the battles and the cellar.
- A page from `http://192.168…` is no secure place for a browser. Controllers, the mouse lock, full screen, sound and WebGL work there all the same (Chromium 158). The wake lock and audio worklets do not.

## How the files in `public/cellar` are made

All of it comes from the scripts in `scripts/cellar` with Blender as a Python module (`bpy` 5.3), numpy and Pillow. What else is free to use is listed in [free-resources.md](free-resources.md). Three folders are needed that are not in the repository, all CC0:

| Variable | What |
| --- | --- |
| `ASHLINE_MPFB` | data of the MakeHuman base mesh (the dead) |
| `ASHLINE_HAVEN` | models from Poly Haven (lamp, furniture) |
| `ASHLINE_BASE` | `human_base_meshes_bundle.blend` by the Blender Studio (your arm) |

```sh
# your hands, the revolver, the lamp
python scripts/cellar/hands.py <work>/hands 2048
# the long guns, and what only the hatch sends (pistol.py, oddarms.py come with it)
python scripts/cellar/longarms.py <work>/guns 2048
python scripts/cellar/packhands.py <work>/hands public/cellar
python scripts/cellar/packhands.py <work>/guns public/cellar guns
# only some grips again, after a change in grips.json (needs the full run once)
python scripts/cellar/hands.py <work>/hands right.bolt,left.shell
# the dead
python scripts/cellar/dead.py …            # one after the other, see its first lines
python scripts/cellar/packdead.py <work>/dead <work>/dead/motion.pkl public/cellar
# the rooms of one place: plan, shell, furniture, light (half an hour at full size, two
# minutes at 4 1024), marks, pack. The quarry is dug by rock.py, called by shell.py.
# shell.py is never quite the same twice: bake, mark and pack one and the same shell.
node scripts/cellar/plan.mjs mill|quarry > <work>/plan.json
python scripts/cellar/shell.py <work>/plan.json <work>
python scripts/cellar/things.py <work>/plan.json $ASHLINE_HAVEN <work>/a <kinds>
python scripts/cellar/merge.py <work> <work>/a <work>/b …     # all furniture of both places in one file
python scripts/cellar/packthings.py public/cellar/s/surfaces.json $ASHLINE_HAVEN <work> public/cellar
python scripts/cellar/light.py <work>/plan.json public/cellar/s/surfaces.json <work> 24 4096
python scripts/cellar/marks.py <work>/plan.json node_modules <work> public/cellar/<place>
python scripts/cellar/pack.py <work>/plan.json public/cellar/s/surfaces.json <work> public/cellar/<place>
# the sounds
python scripts/cellar/sounds.py <downloads> <unpacked> . public/cellar
```

`forge.py` draws metal and wood by outline, once fine and once light. `grips.py` closes a hand round anything. `atlas.py` bakes the fine one onto the light one.

## Looking at it

With `npm run dev` running and Playwright at hand:

- `node scripts/cellar/tools/play.cjs <out> scripts/cellar/tools/<what>.cjs` takes pictures in the running game. `weapons`, `revolver` (its reload), `reload` (the long guns), `shot` (after a shot), `blow`, `dead`, `wounds`, `scares`. `SET=chauchat,lewis` or `SET=crawler` says which. `kit.cjs` has the helpers to put anyone anywhere. Time stands still between pictures.
- `node scripts/cellar/tools/sweep.mjs walker,crawler 60` looks for places where the dead get stuck, `players.mjs 0 3` (both take `MAP=quarry`) lets scripted men play whole nights and prints how far they came. They know the house and never miss much. `CLUMSY=1` gives you one who does not know it, walks into things and shoots badly.
- `ASHLINE_WORK=<work> python scripts/cellar/tools/gunview.py <out.jpg> lewis` shows one gun, `poses.py <out.jpg> mp18 right.mp18,left.mp18` the hands on it, `holds.py` a row of grips from four sides. `fit.py` looks for a grip by itself and `stuff.cjs` shows furniture under a plain light.

## State on 23 December

Version 0.14.0. Two places (the mill with the sugar works, the quarry), each with its own light, marks, papers and way out. Six kinds of dead and number nine, nine weapons with hands that fit and reloads in steps, money, lockers, bottles, the bench, the hatch, the telephone and its jobs, the counting room, sounds, scares. All of it for one or for two, with touch, keys or a controller. Everything in English, Spanish and Portuguese.

Measured with scripted men: in the mill one who knows the house by heart and goes straight for the lift gets out about one time in three, before round four. In the quarry he gets as far as the last stand in more than half of the nights and out in one of six or seven. One who does not know the place dies in round three to five after five to ten minutes. Calling the lift or pushing the plunger brings the strength of round five at least, so the way out is the worst of it.

A picture is 60 to 230 draw calls and up to 300,000 triangles (half of them for the shadow of the lamp), half a millisecond of script. Only what stands in the visible part of a room is drawn (`within` in `room.js`). In 0.11.0 the pictures took 420 MB on the card, a quarter of that on a phone with 4 GB or less; not measured again since. If a phone is slow the picture gets coarser by itself (`pacing` in `game.js`).

Not checked: a real phone, a real handheld, a real Wi-Fi and a controller plugged into the phone (all of it was tried with browsers, a pretended controller and the app's own server on one computer; the network side of the app also on an emulated Android 14, the page also in WebKit, the engine of Safari), and the sound by ear. Loudness was only measured. Not balanced with scripted men: nights for two.

Ideas for later: lending the comrade money, coming back into a night after the line broke. If the line breaks now, the night is over for both. A shared screen for a projector was built and taken out again, because the owner did not want it: it is in the git history at `2af5993` (`src/both.js`, `src/remote.js`).

[Free resources](free-resources.md) lists what was found on the web, with licences and what to stay away from.

# The mill cellar: working notes

For whoever goes on with the zombies mode. The player's side of it is in the README, the story in `LORE.md`.

## Where things are

- `src/cellar/plan.js` is the building. `ground.js` walks on it, `sim.js` has the rules at 60 Hz without a screen, `dread.js` the scares and number nine, `arms.js` the weapons. The same seed gives the same night. Nothing in the rules knows about pictures, so a second player can be added to `sim.js` later without touching the view.
- `view.js`, `house.js`, `things.js`, `body.js`, `dead.js`, `hands.js`, `fx.js`, `look.js` draw it. They only read the state and the list of events.
- `sound.js` plays one bank, `public/cellar/sounds.ogg`. `hud.js`, `controls.js` and `cellar.css` are the screen.
- `test/cellar.test.js` finishes nights, walks the dead through every room and checks that no scare can hurt you.

## How the files in `public/cellar` are made

All of it comes from the scripts in `scripts/cellar` with Blender as a Python module (`bpy` 5.3), numpy and Pillow. Three folders are needed that are not in the repository, all CC0:

| Variable | What |
| --- | --- |
| `ASHLINE_MPFB` | data of the MakeHuman base mesh (the dead) |
| `ASHLINE_HAVEN` | models from Poly Haven (lamp, furniture) |
| `ASHLINE_BASE` | `human_base_meshes_bundle.blend` by the Blender Studio (your arm) |

```sh
# your hands, the revolver, the lamp
python scripts/cellar/hands.py <work>/hands 2048
# the five long guns
python scripts/cellar/longarms.py <work>/guns 2048
python scripts/cellar/packhands.py <work>/hands public/cellar
python scripts/cellar/packhands.py <work>/guns public/cellar guns
# only some grips again, after a change in grips.json (needs the full run once)
python scripts/cellar/hands.py <work>/hands right.bolt,left.shell
# the dead
python scripts/cellar/dead.py …            # one after the other, see its first lines
python scripts/cellar/packdead.py <work>/dead <work>/dead/motion.pkl public/cellar
# the rooms: plan, shell, furniture, light (10 minutes at 32 samples), marks, pack
node scripts/cellar/plan.mjs > <work>/plan.json
python scripts/cellar/shell.py <work>/plan.json <work>
python scripts/cellar/things.py <work>/plan.json $ASHLINE_HAVEN <work>/a <kinds>
python scripts/cellar/light.py <work>/plan.json public/cellar/s/surfaces.json <work> 32 2048
python scripts/cellar/marks.py <work>/plan.json node_modules <work> public/cellar
python scripts/cellar/pack.py <work>/plan.json public/cellar/s/surfaces.json <work> public/cellar
# the sounds
python scripts/cellar/sounds.py <downloads> <unpacked> . public/cellar
```

`forge.py` draws metal and wood by outline, once fine and once light. `grips.py` closes a hand round anything. `atlas.py` bakes the fine one onto the light one.

## Looking at it

With `npm run dev` running and Playwright at hand:

- `node scripts/cellar/tools/play.cjs <out> scripts/cellar/tools/<what>.cjs` takes pictures in the running game. `weapons`, `revolver` (its reload), `reload` (the long guns), `shot` (after a shot), `blow`, `dead`, `wounds`, `scares`. `kit.cjs` has the helpers to put anyone anywhere. Time stands still between pictures.
- `node scripts/cellar/tools/sweep.mjs walker,crawler 60` looks for places where the dead get stuck, `players.mjs 0 3` lets scripted men play whole nights and prints how far they came. They know the house and never miss much. `CLUMSY=1` gives you one who does not know it, walks into things and shoots badly.
- `ASHLINE_WORK=<work> python scripts/cellar/tools/gunview.py <out.jpg> lewis` shows one gun, `poses.py <out.jpg> mp18 right.mp18,left.mp18` the hands on it.

## State on 23 December

Version 0.11.0. Building, light, marks and papers, six kinds of dead and number nine, six weapons with hands that fit and reloads in steps, sounds, scares, two ways out.

Measured with scripted men: one who knows the house by heart and goes straight for the lift gets out about one time in three, before round three. One who does not dies in round three to five after five to eight minutes. Calling the lift brings the strength of round five at least, so the way out is the worst of it.

A picture is 60 to 170 draw calls and up to 190,000 triangles, half a millisecond of script. The pictures take 420 MB on the card, a quarter of that on a phone with 4 GB or less. If a phone is slow the picture gets coarser by itself (`pacing` in `game.js`).

Not checked: a real phone, and the sound by ear. Loudness was only measured.

Later, when the owner says so: controller support, zombies for two, joining from a browser, a shared screen.

[Free resources](free-resources.md) lists what was found on the web, with licences and what to stay away from.

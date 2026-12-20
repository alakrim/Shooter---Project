# Ashline — Black Ridge

**Version 0.8.0** is an Android-first tactical shooter set on the Western Front after the Quiet, the morning the guns stopped and the dead got up. Lead the Ashline Company through a story campaign, or deploy up to 50 soldiers in a skirmish and take control of one of them against the bots. Fight offline or team up with one other player on your Wi-Fi network. One Android phone can host the match.

New in 0.8.0: a story campaign with a persistent company, pay, a quartermaster, recruits and veterans; sixteen First World War weapons with their own reloads, stoppages, heat and bipods; the Risen and the Unusuals; and a deployment editor that places every soldier by hand. The world is described in [LORE.md](LORE.md).

[Android test build](builds/Ashline-debug.apk) · [Benchmark data](docs/benchmark.csv) · [Compare devices offline](docs/benchmark.html) · [Watch the 0.6.0 approach and first contact](docs/assault.mp4) · [Hear the 0.4 and 0.5 mixes](docs/audio-comparison.mp3) · [Deployment](docs/deployment.webp) · [Terrain survey](docs/terrain.webp) · [Smoke screen](docs/smoke.webp)

![Support #13 approaching B in the rain](docs/combat.webp)

**Before contact**, squads walk towards their lanes. Stay low as you cross the duckboards or push ahead and risk drawing fire. A flare rises at 11 seconds, illuminating a different stretch of the front on each pass. Moving figures and muzzle flashes stand out against the fog. Both armies can use the light.

![Illumination over the central approach](docs/flare.webp)

**Once you spot movement**, listen for a short intake of breath and your pulse. Enemy markers appear after a third of a second of confirmed sight. Turning away, ducking behind cover or breaking sight with smoke removes the marker from the view and radar. Bots need time to turn and acquire you again. They alternate covering fire with short advances. Automatic squads stay on their original lanes for at least 45 seconds before they can reinforce other objectives.

**Check your muzzle.** The shoulder camera sits above your weapon. An amber reticle warns when nearby cover blocks the shot while crouching, aiming or firing. A low parapet can protect a crouched soldier while leaving a standing one exposed. Shots and sight lines use the full depth of stone and sandbag cover and the triangular ground surface. Thin props such as barbed wire are scenery.

Rain blows across the ridge. Boots knock on timber and splash through flooded shell holes. You can hear a round pass your ear before the distant rifle report. A wall muffles the gunfire until a shell tears through it.

**When you're hit**, your soldier gasps, his breathing quickens and his pulse starts pounding. Even a light wound triggers the response. Another hit prolongs it. The initial panic subsides over 7.5 seconds, though low health and incoming fire can keep your breathing heavy.

The first live shell lands at 23.5 seconds. Its dust briefly obscures sight. **When you hear the whistle**, look for the orange circle on the radar. Its rim fills as the shell approaches. Move outside the 9 m blast radius or crouch behind cover. A bank of earth or a barrier that survives the hit cuts fragment damage by 76%. A wall destroyed by that shell offers no protection. Watch for bots ducking just before impact and new gaps opening through the scorched line.

Shells landing within 16 m splash mud across the edges of your view. Surviving cover reduces the spray. The rain washes the mud away, and switching soldiers clears it immediately.

![A shell explodes beside Support #13, spattering mud around the edges of the screen](docs/barrage.webp)

The 0.6.0 gameplay clip follows Support #13 toward B on the default deployment, seed 908. It was captured frame by frame in Chromium at 960 × 540 using scripted controls and the game’s audio engine. The export plays at 24 fps. The earlier barrage image is from 0.5.0. In the [audio comparison](docs/audio-comparison.mp3) the same eight seconds play twice. Version 0.4.0 plays first and 0.5.0 starts at 0:09. Both excerpts measure −17.5 LUFS. The gameplay video retains the in-game levels.

### Sound on mobile

The game loads 43 sounds from one 328 KiB Ogg Vorbis file while the deployment map is open. The decoded mono buffer uses about 4.9 MiB. The stereo mix combines recordings with generated sounds for bullet passes, heartbeat and blast pressure. Gunshots use near and mid-distance recordings, travel time and filtering based on cover. If the device cannot decode the recordings, procedural effects remain available.

The game and clips include *Oculus Audio Pack 01* by [Oculus VR, LLC](https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/), edited and mixed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Free Firearm Sound Library and additional effects by rubberduck are CC0. See the [full credits and edits](public/NOTICE.txt) or open **Field Manual → Sound Credits** in the game.

## Campaign

Tap **Campaign** on the deployment screen. You start with five riflemen carrying Lebel M1886 rifles and 150 francs. Between missions the company headquarters has four tabs:

- **Company.** Open a soldier's sheet to see aim, nerve, handling, pace and health, hand him a gun from the armoury, buy him a helmet, trench armour, a second grenade or a second smoke canister, give him the medical bag, keep him in reserve or discharge him.
- **Quartermaster.** Buy weapons for the armoury. Better guns become available as the war goes on.
- **Depot.** Hire volunteers. A new group arrives after every battle. From the third mission, Unusuals may come looking for work.
- **Archive.** The lore, the roll of honour and the war diary.

The briefing bar shows the next mission and roughly what you will face. **Plan deployment** opens the map with your five sections. Enemy strength scales with how many soldiers you deploy. Leaving a mission from the pause menu is a retreat: survivors come home, but the mission pays only bounties.

After each mission you are paid for the result, for every enemy and every one of the dead put down, and for each flag held. Survivors earn experience and climb from Private to Sergeant Major. What they did in the fight gives small capped gains: kills and accuracy improve aim, being under fire improves nerve, sustained firing improves handling, time on a flag improves pace, and promotions add health. A soldier who falls is wounded and misses one mission, or is killed. A living medic and a won field improve the odds. The story runs eight missions and then continues as endless holding actions.

## Place every soldier

Every soldier appears as a dot on the deployment map. Select a squad and tap **Arrange** to open a terrain plate around it showing trenches, contours, sandbags, walls and timber. Drag any soldier to an exact spot, or tap the ground to move the highlighted one. Lay the squad out as a Line, Skirmish line, Wedge, Column, Echelon, Pairs or Ring at tight, normal or wide spacing, and zoom between 24, 36 and 56 m. In the campaign you can also move a soldier to another section, choose who you lead, or send him to the reserve.

A squad on **Hold** keeps each soldier exactly where you put him. Advancing squads keep the shape loosely around their objective. **Plans** saves the current orders with every soldier's position under a name of your choice, alongside the four preset plans.

## Arsenal

| Kind | Weapons |
| --- | --- |
| Bolt-action rifles | Lebel M1886 (tube magazine, loads a round at a time), Mosin–Nagant M1891, Lee–Enfield SMLE Mk III (ten rounds, fastest bolt), Gewehr 98 |
| Carbines | Berthier M1916, Karabiner 98AZ |
| Close quarters | Winchester M1897 trench gun (nine pellets, loads a shell at a time), Bergmann MP 18, Villar Perosa OVP 1918 |
| Automatic rifles and machine guns | Chauchat M1915 (jams often), Lewis gun, MG 08/15, Vickers gun |
| Marksman rifles | Lebel with APX scope, Gewehr 98 with scope, Mauser 1918 T-Gewehr (anti-tank, punches through sandbags and timber) |

Each gun has its own damage, range, accuracy, rate, recoil and handling. Rifles reload a round or a clip at a time, and a tube or a shotgun can be fired between cartridges. Some guns jam and must be cleared. Machine guns overheat and need a rest: fired on the move they spray, braced they are deadly. Up close, every weapon has its own model in the soldier's hands. In a skirmish, Blue carries the SMLE, Villar Perosa, Vickers, Lebel APX and Berthier; Red carries German issue.

## The dead and the Unusuals

The Risen lie in no man's land like any other corpse until someone walks close or fires nearby. They hunt by sound, remember where they last heard it, and attack both armies. Body hits are half wasted on them; aim for the head. A Concord **Bellringer** wakes them and drives them at your trench every time the bell rings. Kill the Bellringer and the dead go back to hunting whoever is loudest.

Unusuals are rare soldiers changed by the Quiet. Ironhide takes half damage and never flinches, Farsight sees through fog and smoke, Shade cannot be made out beyond nine metres unless firing, Mender heals anyone close, and Rally steadies everyone nearby. Gifted enemies show a gold marker; the dead show pale green.

## Play

On Android, download the APK from the file's raw download button. This is a debug-signed test build. It requires Android 8 or later, a current Android System WebView, WebGL 2 and a compatible GPU. All game assets are bundled. Android network permissions allow the app to check for Wi-Fi and open a local game connection for co-op. Solo play works without Wi-Fi. There is no store release or native iOS build.

### Plan the assault

The playable area measures 144 × 96 metres. Two ridges separate the sunken quarry in the west, the relay and the mill to the northeast. Try the cut along the western edge to approach A under cover. Watch the stacked beams and the gap in the ridge as you approach C.

![Deployment map with the three staggered flags and paths through cover](docs/deployment.webp)

Open **Plans** to choose Broad Front, Quarry Hook, Twin Flanks or Mill Ambush. Broad Front resets your deployment. Drag a blue marker or select a squad and tap within the blue zone. Tap a flag to pin it. Tap it again to return to the nearest objective. The routes icon toggles the full plan.

- **Advance** approaches the flag. Support and marksmen cover the approach from further back. Their firing positions depend on the side you deploy them on.
- **Flank** sends the squad around the near side and behind the flag. Move the starting marker across the flag to change sides.
- **Route** lets you tap up to two waypoints. Tap **Finish** after one or place a second. Use **Clear path** to start over. Choosing Flank replaces a custom route.
- **Hold** defends the last plotted stop. With no route it defends the deployment position. Try putting a machine gun behind a parapet covering a pass.

The dashed line previews the squad centre’s route. Each soldier goes around obstacles independently. Your combat radar points toward your next waypoint, post or flag. Once you reach a waypoint, a soldier you release continues from there. A pin or a custom route keeps a squad on its assignment. From 45 seconds onward, up to three soldiers in an automatic rifle, assault or medic squad can reinforce a different flag after securing their own. The others guard the captured ground. Medics can also treat wounded soldiers nearby.

**Check a firing lane.** Select Support, tap the binoculars and plot a Hold. The survey uses the planned post for a plotted Hold and the starting position otherwise. Light bars mark barriers. The dashed amber circle marks weapon range. Amber shading shows clear firing lanes towards standing targets. The blue ring estimates how far the squad can identify a moving, upright soldier in the opening fog. Crouching, smoke and artillery breaches change those sight lines during combat.

![Terrain and firing lanes from the selected support position](docs/terrain.webp)

| Squad | Use |
| --- | --- |
| Riflemen | Advance to a flag and hold at medium range. Throw grenades at crouched enemies behind cover. |
| Assault | Close quickly and contest the objective with submachine guns. |
| Support | Fire sustained bursts from behind the advance, best from a braced position. Near misses suppress enemy fire. |
| Marksmen | Cover long approaches. A scope gives a narrower field of view. |
| Medics | Follow casualties and restore up to 10 HP per second within 5 m. |

Bots settle into cover near their post facing the threat, crouch and peek out, return fire when shot at, keep pace with their squad, share sightings, sweep reported positions with automatic fire, dodge grenades and step around obstacles when stuck.

Try sending assault and medics to B, riflemen and support to A, and marksmen to C. If C stays empty, move onto it yourself. Outnumber the enemy within 7 m of a flag to take it. Captured flags earn one point per second. Reach 100 points, eliminate the other platoon, or lead at three minutes. Surviving soldiers break a score tie.

![Riflemen on a two-waypoint route behind the quarry](docs/orders.webp)

**Touch** — Play in landscape. Use the left stick to move and drag on the right to look. Hold the bullet button and drag to aim while firing. Tap the scope to zoom, crouch behind cover, and tap the ammo count to reload. Tap the canister to throw smoke. Each soldier carries one. Smoke interrupts targeting for both sides for up to nine seconds, but shots can travel through it. Avoid the orange artillery warning. Swap gives you a random surviving ally with an eight-second cooldown. Death automatically switches soldiers when one is available.

**Keyboard and mouse** — WASD moves. Click the field for mouse look and fire. Space also fires. Right click zooms. C crouches, G throws smoke, R reloads, Q swaps and P pauses. Arrow keys adjust aim.

After the battle, compare squad orders, kills, survivors and the time each side held each flag. Blue is your platoon. Red is the enemy. Redeploy repeats your plan with a new battle seed.

## Two Android phones on Wi-Fi

1. Install the same 0.7.0 APK on both devices. Connect both to a trusted Wi-Fi network with private IPv4 addresses and communication between devices enabled.
2. On the first phone, position the squads, tap the group icon and select **Host match**.
3. On the second phone, tap the group icon, enter the ten-character room code and select **Join match** within two minutes. Keep both apps in the foreground. The gold marker shows your partner.

The code encodes the host's local address and a random room ID. The first phone runs the match over a direct connection on TCP port 38471. The connection is unencrypted. Use a trusted network and keep this port off the public internet. If pairing fails, check for a guest network with client isolation, a VPN or an IPv6-only network. Disconnecting ends the room. Co-op menus do not pause the other player.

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
2. Both players open `http://<computer-LAN-IP>:5281/` in their mobile browsers. Use the group icon beside sound. The host sets the deployment and selects **Host match**.
3. The other player enters the six-character room code and selects **Join match** within two minutes. Both get distinct allied soldiers. The gold marker identifies your partner.

The Node server owns movement, swaps, hits, objectives and bot decisions at 30 Hz. It sends snapshots at 15 Hz. The match stays live when one player pauses and ends on disconnect. The prototype uses an in-memory room and plain HTTP on a trusted LAN. Keep it off the public internet. Online matchmaking and reconnects remain future work.

## Build the APK

Use Linux with JDK 17 or 21, zip, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to that SDK. The cloud workspace can prepare the pinned components with the following commands.

```sh
export ANDROID_HOME=/workspace/scratch/ashline-sdk
bash android/setup-linux.sh
npm ci
npm run android
```

The build produces `out/Ashline-debug.apk` and verifies it with apksigner. The local debug key stays in the ignored `out/` directory. Android requires the same signing key for upgrades. A test build made on another machine may require a fresh install.

## Test a phone

1. Open **Benchmark** at the bottom right of the deployment screen. Turn the phone to landscape. Select a single size or leave **Full sweep** selected to run 5v5, 10v10 and every step of five through 50v50. Normal battles stay at 25v25.
2. Tap **Run test** and leave the app in the foreground. Each stage warms up for 1.5 seconds and measures at least six seconds. A full pass takes about 75 seconds plus loading and frame alignment. Switching apps, changing screen size or pressing Stop discards the unfinished test.
3. **Copy CSV** exports the last completed run, including the Android model, OS version, time and actual render resolution. Results remain local. Download [the offline viewer](docs/benchmark.html) and open the HTML file in a browser. Use **Compare a phone** to paste each run. Keep a copy of the CSV before starting another test. Imported comparisons last until the viewer is closed or refreshed.
4. Repeat on each device under comparable conditions, including a pass after a sustained match. Compare rendered pixels, refresh rate and power mode. Averages can hide stutters. Look for P95 frame times below 33.3 ms for a 30 FPS target or 16.7 ms for 60 FPS. Six seconds gives a quick check and cannot establish sustained thermal performance.

The drill uses a fixed seed and a stationary camera soldier facing a dense firefight. All five roles, AI, collision, weather, lighting, animation and combat effects run. Soldiers stay alive for a constant load. Audio and the combat HUD are off. Resolution stays at the game’s full capped setting. Real matches can lower it dynamically. FPS uses measured wall time between animation callbacks, including stalls. Draw counts and triangles are means per frame. The fixed 30 Hz simulation caps catch-up at six ticks per frame, so check the tick count on slow runs.

The included [30 measurements](docs/benchmark.csv) come from Chromium 156 on Linux using SwiftShader software rendering at 640 × 360, 960 × 540 and 1344 × 756. These are three render resolutions on the same cloud CPU. They provide no Android FPS estimate. The low frame counts make the percentiles noisy. The offline viewer separates imported device runs from the software measurements. The three sweeps preceded a final adjustment to scenery behind the starting zone. A follow-up 50v50 run on the packaged web assets at 844 × 390 recorded 2.0 FPS and 37 draw calls per frame with the same software renderer.

### Simulation cost

The cloud CPU test used Node 24.22.3 on an Intel Xeon Platinum 8573C. Each size has 900 measured ticks across five warmed runs. The table shows milliseconds per simulation tick. These times exclude rendering, audio and HUD work.

| Per side | Mean ms | P95 ms | P99 ms |
| ---: | ---: | ---: | ---: |
| 5 | 0.048 | 0.102 | 0.294 |
| 10 | 0.082 | 0.171 | 0.370 |
| 15 | 0.138 | 0.259 | 0.460 |
| 20 | 0.196 | 0.332 | 0.982 |
| 25 | 0.253 | 0.449 | 0.967 |
| 30 | 0.350 | 0.681 | 2.202 |
| 35 | 0.388 | 0.654 | 1.433 |
| 40 | 0.500 | 0.926 | 1.920 |
| 45 | 0.637 | 1.304 | 2.789 |
| 50 | 0.714 | 1.463 | 2.395 |

## Tactical checks

Run `node scripts/deployments.js` for 24 matched enemy seeds per plan, with all troops controlled by bots. The table shows blue wins and mean seconds of control. The last column assigns each shot from either side to the nearest flag at the shooter's position and rounds to a whole percent. Red chooses its opening independently of blue orders.

| Plan | Wins / 24 | Quarry | Relay | Mill | Shots outside Relay |
| --- | ---: | ---: | ---: | ---: | ---: |
| Broad Front | 13 | 15.7 | 45.5 | 17.2 | 65% |
| Quarry Hook | 16 | 40.8 | 50.8 | 0.0 | 69% |
| Twin Flanks | 15 | 62.2 | 0.0 | 18.9 | 100% |
| Mill Ambush | 8 | 0.0 | 49.5 | 18.5 | 88% |

## Performance and verification

- `npm test` covers deployment, firing lanes, assignment, cover, combat, healing, flanking, smoke, shell breaches, mud splashes, footing, sound direction and occlusion, injury response, audio cue ranges, weather, match completion, phone packet validation and a two-client WebSocket session.
- Run `bash scripts/test-lan.sh` with a JDK and a private IPv4 network interface to exercise the Java transport locally. It checks room codes, rejection of a wrong code, 50 two-way message exchanges and disconnection.
- `node scripts/scale.js` times the simulation alone at all ten sizes in milliseconds per tick. The `--json` option emits machine-readable results.
- `npm run benchmark` runs 18 seeded bot matches across three deployments. It measures the fixed-step simulation without browser rendering.
- `npm run benchmark -- --balance` runs 96 matches with the default deployment and a wider range of seeds. On version 0.7.0, blue won 42 and red won 54. All 96 matches ended on objectives. Matches averaged 66.93 simulated seconds. This measures bot play only.
- Rendering uses instanced infantry, close-range equipment detail, tiled terrain, cached static shadows, capped effects and adaptive resolution. AI, shooting and terrain meshes share a cached height field. Only nearby visible enemies receive world markers.
- Two touch-emulated Chromium clients were paired through the Java socket transport with a test bridge. Physical Android Wi-Fi pairing and the native WebView bridge still need verification. Phone frame times, memory, audio quality and thermal behavior need physical-device testing. Profile a sustained 25v25 match on midrange Android hardware before raising the unit cap.

### First contact

Run `node scripts/contact.js` to replay the same 24 seeds per approach. The first two rows use only bots. The other rows give one random soldier a constant movement command and leave the rest of the platoon on default orders. All times are medians, in seconds from deployment. First fire counts the first shot anywhere on the field. A shot may miss or hit another soldier.

| Approach | First shot | First damage | Player wounded within 22 s |
| --- | ---: | ---: | ---: |
| Default | 12.90 | 12.92 | — |
| All squads on the front line | 9.67 | 9.68 | — |
| Push forward without firing | 11.80 | 12.20 | 14 of 24 |
| Remain crouched at deployment | 12.90 | 12.90 | 0 of 24 |

Version 0.5.0 opened fire at 2.70 seconds on every default seed. The new simulation has no opening immunity. Players can fire immediately.

Run `node scripts/check-sight.js` to check the intended target at the instant a bot spends a round. This avoids counting a target that moved behind cover later in the same tick. In 24 complete seeded battles, all 10,908 shots passed the visibility and reaction-time checks. Separate collision tests exercise the shot trajectory, top surfaces, corners and trench lips.

### Compare rendering workload

Run `npm run dev` and open [the rendering check](http://localhost:5173/scripts/render-check.html) at 1280 × 720 with a device pixel ratio of 1. The page renders five roles and a zoomed view on seed 17. It records the second frame of each view after warming the static shadows. The table shows the means from Chromium with SwiftShader.

| Version | Draw calls per frame | Triangles per frame | Rain lines per frame |
| --- | ---: | ---: | ---: |
| 0.2 (`d5fa037`) | 33.7 | 160,813 | 0 |
| 0.3.1 (`a9fb07b`) | 30.5 | 108,571 | 0 |
| 0.4.0 (`9397cdf`) | 30.3 | 89,256 | 1,960 |
| 0.6.0 (`d7f5cf7`) | 30.2 | 86,221 | 1,960 |
| 0.7.0 | 28.7 | 86,308 | 1,960 |

Version 0.6.0 changed starting positions and removed the staged opening explosion. Version 0.7.0 uses the enlarged map and a new deployment, so these rows describe different opening scenes. Rain uses a single draw call and reduces its line count as adaptive resolution falls. The counters measure submitted geometry and draw calls. Device frame times also depend on shading, transparency, resolution and the hardware.

Third-party notices are in [public/NOTICE.txt](public/NOTICE.txt).

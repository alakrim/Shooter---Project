# Ashline — Black Ridge

**Version 0.6.0** is an Android-first tactical shooter. Deploy five squads of five, then take control of a randomly chosen soldier against 25 bots. Fight offline or team up with one other player on your Wi-Fi network. One Android phone can host the match.

[Android test build](builds/Ashline-debug.apk) · [Watch the 17-second approach and first contact](docs/assault.mp4) · [Hear the 0.4 and 0.5 mixes](docs/audio-comparison.mp3) · [Deployment](docs/deployment.webp) · [Terrain survey](docs/terrain.webp) · [Smoke screen](docs/smoke.webp)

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

The gameplay clip follows Support #13 toward B on the default deployment, seed 908. It was captured frame by frame in Chromium at 960 × 540 using scripted controls and the game’s audio engine. The export plays at 24 fps. The earlier barrage image is from 0.5.0. In the [audio comparison](docs/audio-comparison.mp3) the same eight seconds play twice. Version 0.4.0 plays first and 0.5.0 starts at 0:09. Both excerpts measure −17.5 LUFS. The gameplay video retains the in-game levels.

### Sound on mobile

The game loads 43 sounds from one 328 KiB Ogg Vorbis file while the deployment map is open. The decoded mono buffer uses about 4.9 MiB. The stereo mix combines recordings with generated sounds for bullet passes, heartbeat and blast pressure. Gunshots use near and mid-distance recordings, travel time and filtering based on cover. If the device cannot decode the recordings, procedural effects remain available.

The game and clips include *Oculus Audio Pack 01* by [Oculus VR, LLC](https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/), edited and mixed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Free Firearm Sound Library and additional effects by rubberduck are CC0. See the [full credits and edits](public/NOTICE.txt) or open **Field Manual → Sound Credits** in the game.

## Play

On Android, download the APK from the file's raw download button. This is a debug-signed test build. It requires Android 8 or later, a current Android System WebView, WebGL 2 and a compatible GPU. All game assets are bundled. Android network permissions allow the app to check for Wi-Fi and open a local game connection for co-op. Solo play works without Wi-Fi. There is no store release or native iOS build.

Drag the blue squad markers into position. Select a squad to give orders. Tap a flag to pin it, or tap the assigned flag again to return to automatic targeting. The route icon at the top shows the whole plan.

- **Advance** approaches the flag. Support and marksmen stand back to cover the advance.
- **Flank** sends the squad to a side approach before converging on the flag. Place the squad to the left or right of the objective to choose a side.
- **Hold** keeps the squad at its deployment position. A soldier you release returns to that position.

An automatic squad starts with the nearest objective and can reinforce other lanes later. Pinned squads stay committed to their objective. Medics can break away to treat wounded allies. The dashed line previews the squad center's planned approach. Each soldier navigates independently.

**Check a firing lane.** Select Support, tap the binoculars and drag the squad until the amber area covers an approach to a flag. Choose Hold to keep them there. The survey uses the battle's terrain heights and cover. Light bars mark barriers. The dashed amber circle marks weapon range. Amber shading shows clear firing lanes towards standing targets. The blue ring estimates how far the squad can identify a moving, upright soldier in the opening fog. Crouching, smoke and artillery breaches change those sight lines during combat.

![Terrain and firing lanes from the selected support position](docs/terrain.webp)

| Squad | Use |
| --- | --- |
| Riflemen | Advance to a flag and hold at medium range. |
| Assault | Close quickly and contest the objective with SMGs. |
| Support | Fire sustained bursts from behind the advance. Near misses suppress enemy fire. |
| Marksmen | Cover long approaches. Zoom gives a narrower field of view. |
| Medics | Follow casualties and restore up to 10 HP per second within 5 m. |

Try sending assault and medics to B, riflemen and support to A, and marksmen to C. If C stays empty, move onto it yourself. Outnumber the enemy within 7 m of a flag to take it. Captured flags earn one point per second. Reach 100 points, eliminate the other platoon, or lead at three minutes. Surviving soldiers break a score tie.

![Assault squad flanking objective A on the Black Ridge planning map](docs/orders.webp)

**Touch** — Play in landscape. Use the left stick to move and drag on the right to look. Hold the bullet button and drag to aim while firing. Tap the scope to zoom, crouch behind cover, and tap the ammo count to reload. Tap the canister to throw smoke. Each soldier carries one. Smoke interrupts targeting for both sides for up to nine seconds, but shots can travel through it. Avoid the orange artillery warning. Swap gives you a random surviving ally with an eight-second cooldown. Death automatically switches soldiers when one is available.

**Keyboard and mouse** — WASD moves. Click the field for mouse look and fire. Space also fires. Right click zooms. C crouches, G throws smoke, R reloads, Q swaps and P pauses. Arrow keys adjust aim.

After the battle, compare squad orders, kills and survivors in the [after-action report](docs/report.webp). Redeploy repeats your plan with a new battle seed.

## Two Android phones on Wi-Fi

1. Install the same 0.6.0 APK on both devices. Connect both to a trusted Wi-Fi network with private IPv4 addresses and communication between devices enabled.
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

## Performance and verification

- `npm test` covers deployment, firing lanes, assignment, cover, combat, healing, flanking, smoke, shell breaches, mud splashes, footing, sound direction and occlusion, injury response, audio cue ranges, weather, match completion, phone packet validation and a two-client WebSocket session.
- Run `bash scripts/test-lan.sh` with a JDK and a private IPv4 network interface to exercise the Java transport locally. It checks room codes, rejection of a wrong code, 50 two-way message exchanges and disconnection.
- `npm run benchmark` runs 18 seeded bot matches across three deployments. It measures the fixed-step simulation without browser rendering.
- `npm run benchmark -- --balance` runs 96 matches with the default deployment and a wider range of seeds. On version 0.6.0, blue won 47 and red won 49. There were 89 objective wins, seven eliminations and zero timeouts. Matches averaged 75.23 simulated seconds. This measures bot play only.
- Rendering uses instanced infantry, close-range equipment detail, tiled terrain, cached static shadows, capped effects and adaptive resolution. AI, shooting and terrain meshes share a cached height field. Only nearby visible enemies receive world markers.
- Two touch-emulated Chromium clients were paired through the Java socket transport with a test bridge. Physical Android Wi-Fi pairing and the native WebView bridge still need verification. Phone frame times, memory, audio quality and thermal behavior need physical-device testing. Profile a sustained 25v25 match on midrange Android hardware before raising the unit cap.

### First contact

Run `node scripts/contact.js` to replay the same 24 seeds per approach. The first two rows use only bots. The other rows give one random soldier a constant movement command and leave the rest of the platoon on default orders. All times are medians, in seconds from deployment. First fire counts the first shot anywhere on the field. A shot may miss or hit another soldier.

| Approach | First shot | First damage | Player wounded within 22 s |
| --- | ---: | ---: | ---: |
| Default | 11.90 | 12.20 | — |
| All squads on the front line | 9.40 | 9.73 | — |
| Push forward without firing | 11.20 | 11.60 | 23 of 24 |
| Remain crouched at deployment | 11.90 | 12.12 | 1 of 24 |

Version 0.5.0 opened fire at 2.70 seconds on every default seed. The new simulation has no opening immunity. Players can fire immediately.

Run `node scripts/check-sight.js` to check the intended target at the instant a bot spends a round. This avoids counting a target that moved behind cover later in the same tick. In 24 complete seeded battles, all 15,663 shots passed the visibility and reaction-time checks. Separate collision tests exercise the shot trajectory, top surfaces, corners and trench lips.

### Compare rendering workload

Run `npm run dev` and open [the rendering check](http://localhost:5173/scripts/render-check.html) at 1280 × 720 with a device pixel ratio of 1. The page renders five roles and a zoomed view on seed 17. It records the second frame of each view after warming the static shadows. The table shows the means from Chromium with SwiftShader.

| Version | Draw calls per frame | Triangles per frame | Rain lines per frame |
| --- | ---: | ---: | ---: |
| 0.2 (`d5fa037`) | 33.7 | 160,813 | 0 |
| 0.3.1 (`a9fb07b`) | 30.5 | 108,571 | 0 |
| 0.4.0 (`9397cdf`) | 30.3 | 89,256 | 1,960 |
| 0.6.0 (`d7f5cf7`) | 30.2 | 86,221 | 1,960 |

Version 0.6.0 uses the new starting positions and removes the staged opening explosion, so these rows describe different opening scenes. Rain uses a single draw call and reduces its line count as adaptive resolution falls. The counters measure submitted geometry and draw calls. Device frame times also depend on shading, transparency, resolution and the hardware.

Third-party notices are in [public/NOTICE.txt](public/NOTICE.txt).

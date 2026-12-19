# Ashline — Black Ridge

A playable Android-first tactical shooter. You deploy 25 soldiers, then fight as one of them. The 25 opponents are bots. You can play alone offline or together with one other player using the LAN browser host.

[Android test build](builds/Ashline-debug.apk) · [Deployment](docs/deployment.webp) · [Combat](docs/combat.webp)

![Black Ridge deployment screen](docs/deployment.webp)

## Play

On Android, download the APK from the file's raw download button. This is a debug-signed test build. It requires Android 8 or later, a current Android System WebView, WebGL 2 and a compatible GPU. The offline WebView loads the packaged game without network permissions. There is no store release or native iOS build.

Drag the five blue markers, or select a squad and tap an open spot in the blue zone. Each squad moves toward the closest objective. The highlighted line shows its initial assignment. Placement sets the starting distance, approach, and supporting fire for that lane. The planning illustration shows the broad layout. Individual obstacles differ in the 3D terrain.

| Squad | Use |
| --- | --- |
| Riflemen | Advance to a flag and hold at medium range. |
| Assault | Close quickly and contest the objective with SMGs. |
| Support | Fire sustained bursts from behind the advance. Near misses suppress enemy fire. |
| Marksmen | Cover long approaches. Zoom gives a narrower field of view. |
| Medics | Follow casualties and restore up to 10 HP per second within 5 m. |

Try sending assault and medics to B, riflemen and support to A, and marksmen to C. If C stays empty, move onto it yourself. Outnumber the enemy within 7 m of a flag to take it. Captured flags earn one point per second. Reach 100 points, eliminate the other platoon, or lead at three minutes. Surviving soldiers break a score tie.

![Third-person combat on Black Ridge](docs/combat.webp)

**Touch** — Play in landscape. Use the left stick to move and drag on the right to look. Hold the bullet button and drag to aim while firing. Tap the scope to zoom, crouch behind cover, and tap the ammo count to reload. Avoid the orange artillery warning. Swap gives you a random surviving ally with an eight-second cooldown. Death automatically switches soldiers when one is available.

**Keyboard and mouse** — WASD moves. Click the field for mouse look and fire. Space also fires. Right click zooms. C crouches, R reloads, Q swaps and P pauses. Arrow keys adjust aim.

## Run locally

Use Node.js 22.12+ or 24, npm and a WebGL 2 browser. From the repository root run these commands.

```sh
npm ci
npm test
npm run dev
```

Open the development server on port 5173. For production assets, run `npm run build` and serve `dist/` over HTTP. The game ships with all fonts, artwork, geometry and synthesized sound locally. No accounts or API keys are needed.

## Two-player LAN co-op

1. On a computer on your trusted Wi-Fi network run `npm run build` and then `PORT=5281 npm run host`.
2. Both players open `http://<computer-LAN-IP>:5281/` in their mobile browsers. Use the group icon beside sound. The host sets the deployment and selects **Host match**.
3. The other player enters the six-character room code and selects **Join match** within two minutes. Both get distinct allied soldiers. The gold marker identifies your partner.

The Node server owns movement, swaps, hits, objectives and bot decisions at 30 Hz. It sends snapshots at 15 Hz. The match stays live when one player pauses and ends on disconnect. The prototype uses an in-memory room and plain HTTP on a trusted LAN. Keep it off the public internet. Online matchmaking, reconnects and co-op in the offline APK remain future work.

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

- `npm test` covers deployment, assignment, cover, combat, healing, match completion and a two-client WebSocket session.
- `npm run benchmark` runs 18 seeded bot matches across three deployments. It measures the fixed-step simulation without browser rendering.
- Rendering uses instanced infantry, close-range equipment detail, tiled terrain, cached static shadows, capped effects and adaptive resolution. AI, shooting and terrain meshes share a cached height field. Only nearby visible enemies receive world markers.
- Chromium touch emulation and APK signature checks are part of the initial validation. Phone frame times, memory, audio quality and thermal behavior need physical-device testing. Profile a sustained 25v25 match on midrange Android hardware before raising the unit cap.

Third-party notices are in [public/NOTICE.txt](public/NOTICE.txt).

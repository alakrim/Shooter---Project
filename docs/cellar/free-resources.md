# Free resources for the cellar mode and the soldiers (researched 2026-12-23)

How to read this
- "API" = licence and counts come from Sketchfab's official public API record for that model (not the rendered page). I saw thumbnails only for the items marked "thumb"; no model was opened, so mesh, rig and texture quality are untested.
- DL = can this machine fetch it: yes / no / account (owner downloads by hand).
- CC BY 4.0 conditions: credit author + title + link + licence, say what was changed. Add to public/NOTICE.txt. Allowed commercially and in a public repo.
- "nv" = not verified.

## A. Five biggest wins

### 1. 100STYLE motion capture (Ian Mason)
- https://www.ianxmason.com/100style/ and https://zenodo.org/records/8127870
- CC BY 4.0 (both pages). Credit example on the page: "The 100STYLE Dataset - Ian Mason".
- BVH, 60 fps, 100 locomotion styles. Includes Zombie, LimpLeft, LimpRight, DragLeftLeg, DragRightLeg, Drunk, Lunge, Old, Stiff, Crouched, Heavyset. Each has forward/back walk and run, sidesteps, idle, transitions.
- DL: yes. https://zenodo.org/api/records/8127870/files/100STYLE.zip/content answers 200, 1.47 GB. Single BVH links on the project page are Google Drive (answer, but a file transfer is nv).
- Replaces: the CMU clips used as stand-ins for dead walks in scripts/cellar/motion.py.
- Weakness: locomotion only (no crawl, attack, death or get-up), one healthy actor acting the styles.

### 2. "First Person arms" by bumstrum (DJMaesen)
- https://sketchfab.com/3d-models/first-person-arms-e3c42c05b22944e5839deb8e003f0987
- CC BY (API). 7,240 faces, 4 textures, 2k maps, rigged (description). thumb: dark sleeves, fingerless gloves, reads well.
- DL: account.
- Replaces: the generated hands and sleeves (scripts/cellar/hands.py output).
- Weakness: the gloves look modern-tactical and need repainting to wool; bone list and close-up texture quality unchecked. Second variant by the same author: https://sketchfab.com/3d-models/fps-arms-08ec4403a47645d8ad80633abf13d39d (7,028 faces, CC BY). His other uploads look like original low-poly work (trees, rocks, knights); no sign of rips.

### 3. Period first-person guns (each CC BY, API; DL: account)
- Berthier, remidoes3d, 36,980 faces, 3 textures, thumb: photoreal. https://sketchfab.com/3d-models/free-french-berthier-rifle-ww1-ww2-weapon-0c9c743d81f647b6999571aec2e4c3d3
- Chauchat, alexanderkirby, 14,402 faces, 4 textures, thumb: very good. https://sketchfab.com/3d-models/chauchat-machine-gun-e2673aacf8554b098f3c2fca7fc4334a
- Winchester 1897, buh-late, 18,294 faces, 14 textures, thumb: very good. https://sketchfab.com/3d-models/winchester-model-1897-6194ecd23344442fb23f5820f895a0d8
- Replaces: script-built guns. Weakness: static meshes, so bolt, pump and magazine must be checked for separable parts and animated by us.

### 4. MakeHuman community asset packs (we use the base mesh and targets, apparently not these)
- https://static.makehumancommunity.org/assets/assetpacks.html (licence per asset listed on each pack page)
- skins02 natural male skins, CC0, 76 MB: https://files.makehumancommunity.org/asset_packs/skins02/skins02_cc0.zip
- gloves01, CC0, 3 MB: https://files.makehumancommunity.org/asset_packs/gloves01/gloves01_cc0.zip
- masks02 (includes gredal_gas_mask), CC BY, 18 MB: https://files.makehumancommunity.org/asset_packs/masks02/masks02_ccby.zip
- DL: yes (all three answer 200).
- Replaces: painted-by-code skin on hands and dead; fits our existing UVs, so it is the cheapest upgrade to try.
- Weakness: whole-body maps, so hands get few texels; no WW1 uniform in any pack. Choose older/rougher skins (jartur69, onlytheghosts).

### 5. Quaternius Universal Animation Library 1 and 2
- https://quaternius.com/packs/universalanimationlibrary.html , https://quaternius.com/packs/universalanimationlibrary2.html
- CC0. FBX, GLB, BLEND. 120+ and 130+ clips (the free "Standard" parts are smaller; library 1 Standard = 45).
- DL: yes, via OpenGameArt: https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip and https://opengameart.org/sites/default/files/universal_animation_library_2standard.zip (10.3 MB).
- Library 1 lists crawling and deaths; library 2 lists zombie locomotion and melee. Which clips are in the free Standard zips: nv.
- Weakness: hand-keyed, exaggerated game style; less realistic than mocap.

## B. Tables by area

### 1. Hands and arms
| Item / author | Link | Licence | Format, size | DL | Replaces / weakness |
|---|---|---|---|---|---|
| First Person arms / bumstrum | see A2 | CC BY | 7.2k faces, 2k, rigged | account | best; modern gloves |
| Human Base Meshes / Blender Studio (has separate hand meshes) | https://download.blender.org/demo/asset-bundles/human-base-meshes/ (v1.4.1 zip) | CC0 per https://www.cgchannel.com/2023/06/download-blender-studios-free-human-base-meshes ; Blender's own page refused us: nv, check inside zip | BLEND, 50 MB | yes | better hand topology than MakeHuman; no skin texture, no rig nv |
| MakeHuman skins02 + gloves01 | see A4 | CC0 | textures, proxy meshes | yes | skin upgrade; low texel density |
| Hand and arm FP / Igor.Jop | https://sketchfab.com/3d-models/hand-and-arm-for-first-person-perspective-5f1beb235d0c409eb4f1ea0059ee8a91 | CC BY (API) | 16.5k faces, 6 textures | account | one gloved modern arm; rig nv |
| First Person hands rigged / davidfischer | https://sketchfab.com/3d-models/first-person-hands-rigged-547a45535f0c4fe787948f7a7a6a88db | CC BY (API) | 8.2k faces, FBX+BLEND, no textures | account | bare arms, needs our skin |
| Hands Rigged / SparrowHawk | https://blendswap.com/blend/22269 | CC0 | BLEND, no texture | account nv | one female, one male hand; thumb has no control |
Weak and skip: https://opengameart.org/content/fps-arms-rigged-only (CC0, MakeHuman based, 8k tris: what we have already); WebXR generic hand (MIT, https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets/dist/profiles/generic-hand/right.glb, 94 KB, untextured).
No CC0/BY arm with a period greatcoat sleeve and no ready lantern/rifle grip poses were found: poses remain our work.

### 2. Guns, lamps, melee (all CC BY via API, DL account)
| Item / author | Link | Faces | Note |
|---|---|---|---|
| Berthier, Chauchat, Winchester 1897 | see A3 | 37k / 14k / 18k | |
| MP-18 / Tnkii | https://sketchfab.com/3d-models/mp-18-submachine-gun-ww1-86d89a53ca204354a362dae4865c7f70 | 32k, 5 tex | not viewed |
| Lee-Enfield MkIII / Moony_State | https://sketchfab.com/3d-models/lee-enfield-mkiii-f6a2160daf134071a84e3cae5f831875 | 20k, 35 tex 4k | with bayonet, strap; not viewed |
| Nagant M1895 / jeandiz | https://sketchfab.com/3d-models/nagant-m1895-revolver-d8ce5431c53c4f32af9c82fbd2ffeac6 | 21k, 20 tex | not viewed |
| Lewis / tomas.anglim.811 ; Gewehr 98 / janovich3D | https://sketchfab.com/3d-models/lewis-gun-british-ww1-heavy-machine-gun-2332041c12f640e6a9ce432e6e278455 ; https://sketchfab.com/3d-models/gewehr-98-ww1-387295724d4d40c3867098e096a63318 | 70k ; 7k | janovich states the mesh is not his (he did UVs/texture): provenance caution on the Gewehr |
| Lamps: 1900s railroad oil lamps / Mad_Lobster_Workshop. Melee: WW1 Trench Club / Binghampton; WW1 Trench Knife / FJH | https://sketchfab.com/3d-models/early-1900s-railroad-oil-lamps-62f6c24afc4d438fa0742fe0294bee87 ; https://sketchfab.com/3d-models/none-a1d52344129e4392b706bdd9014d8423 ; https://sketchfab.com/3d-models/none-743613b4cf1a4594b9048feaac2ebd35 | 72k ; 2.5k ; 2.6k | lamp includes glass and interior |
Not found: French Mle 1892 revolver; a WW1 electric hand lamp. remidoes3d also has free WW1 trench shovel, ammo case and trench sign (licence of those nv). alexanderkirby also has Schwarzlose, Chassepot, Webley, Ruby pistol (licence of each nv).

### 3. Creatures and soldiers (CC BY via API unless said; DL account)
| Item / author | Link | Faces, tex | Weakness |
|---|---|---|---|
| Zombie (Male 1), (Female 1) / martinezequielgorno | https://sketchfab.com/3d-models/zombie-male-1-f40dda49b8b94f2faedf58679f676763 ; https://sketchfab.com/3d-models/zombie-female-1-ce037bf3c08e40eea92df46e4ec32b16 | 24k, 16 | thumb: realistic, good. Modern clothes. Description says "only for MIXAMO and free for your games": probably means rigged for Mixamo, but ambiguous; ask the author |
| WW2 Panzergrenadier 2k / britdawgmasterfunk | https://sketchfab.com/3d-models/ww2-panzergrenadier-2k-cc0-6a104431bcb8400080b79446ec019696 | 27k, 2k PBR, UE4 skeleton | thumb: believable proportions. WW2 kit, needs M16 helmet and repaint. Title says CC0, the licence field says CC BY: treat as CC BY |
| Stahlhelm M16 / janovich3D | https://sketchfab.com/3d-models/german-stahlhelm-m16-ww1-13fe570e7eb04b5bb44275e966f2991a | 27.5k | helmet only |
| Adrian helmet / janovich3D | https://sketchfab.com/3d-models/french-adrian-helmet-ww1-38d5f0a6febb434088fcbffdb40f77cb | 10k | helmet only |
| Male City Zombie / Rikindle3D | https://opengameart.org/content/male-city-zombie-ready-for-use-in-game-engines | CC0, 4.4 MB, rigged+animated; DL yes nv | a commenter asked where the textures came from, unanswered in what I saw: check before use |
| French army props / HeerBeer (Chauchat, Adrian, barbed-wire stakes) | https://sketchfab.com/3d-models/none-cf3a3632dddb4ff0a3c78ad0b3d1c676 | 16k, 15 | not viewed |
No usable WW1 French or German full soldier, nurse or crawler was found under an acceptable licence (German WW1 Soldier by malewe24 is toy-like: skip). Keep building bodies from MakeHuman and borrow helmets, pouches (janovich3D "Leather Ammo Pouch") and guns.

### 4. Motion
| Source | Link | Licence | Zombie / crawl | Verdict |
|---|---|---|---|---|
| 100STYLE | A1 | CC BY 4.0 | zombie, limp, drag, lunge; no crawl | use |
| Quaternius UAL 1/2 | A5 | CC0 | crawl (1), zombie (2) | use |
| Mesh2Motion (GLB in repo static/animations) | https://github.com/scottpetrovic/mesh2motion-app | CC0 art, MIT code (README) | clip names nv; file fetch failed here (404) | largely Quaternius-derived nv |
| CMU | already used | | | |
No verified source of first-person weapon animation or reloads for our guns under an acceptable licence.

### 5. Decals, atmosphere, fonts
| Item | Link | Licence | DL | Note |
|---|---|---|---|---|
| ambientCG Leaking012-019 decals, PaintedPlaster, Smear007 | https://ambientcg.com/list?type=Decal | CC0 (https://docs.ambientcg.com/license/) | yes | streaks, peeling paint; no blood or handprint decals |
| Cobwebs / bumstrum | https://sketchfab.com/3d-models/cobwebs-941c92fcf27b44caafbf6d690ba9593f | CC BY (API) | account | 163 faces, 1 texture |
| Simple Spider Web / Syntaxxor | https://opengameart.org/content/simple-spider-web | CC0 | yes nv | very simple |
| WW1 posters / Library of Congress | https://www.loc.gov/pictures/collection/wwipos/ | public domain in the US per an archived LoC rights page; live page refused us: nv | browser | check each item |
| Cyrillic fonts (google/fonts METADATA.pb): handwriting Bad Script, Marck Script, Caveat, Neucha; typed PT Mono, Anonymous Pro; old print Old Standard TT | https://fonts.google.com | OFL | yes | hurried hand: Bad Script; no true Cyrillic typewriter found |
| Latin fonts: Special Elite (Apache 2.0), Cutive Mono, Courier Prime, Stardos/Sirin/Allerta Stencil, Reenie Beanie (OFL) | same | OFL / Apache | yes | stencils are Latin only |
No verified free blood splatter, handprint or lens-dirt set found: generate them as now.

### 6. Sound
| Item | Link | Licence | DL |
|---|---|---|---|
| Zombie breathing / Diramus | https://freesound.org/people/Diramus/sounds/426409/ | CC0 (page) | account |
| Death rattle samples / Moss___6 | https://freesound.org/people/Moss___6/sounds/830016/ | CC0 (page) | account |
| Mosin Nagant bolt cycle / Zott820 | https://freesound.org/people/Zott820/sounds/370345/ | CC0 (page) | account |
| Mosin Nagant bolt / rammbostein | https://freesound.org/people/rammbostein/sounds/263459/ | CC0 (page) | account |
| Freesound CC0 search (33 zombie breathing, 24 cellar ambience hits) | https://freesound.org/search/?f=license%3A%22Creative+Commons+0%22 | CC0 | account |
None listened to. Filter CC0 (or CC BY); skip NC.

### 7. Tools and libraries
Texture compression
- three 0.180 already ships the Basis transcoder: basis_transcoder.wasm 527 KB (245 KB gzip) + .js 58 KB (15 KB gzip); measured in node_modules.
- Encoders: Basis Universal https://github.com/BinomialLLC/basis_universal (Apache 2.0); KTX-Software https://github.com/KhronosGroup/KTX-Software (Apache 2.0, "files unique to this repository generally"); npm ktx2-encoder 0.6.0 (MIT, described as for browsers; Node use nv). Binary releases on GitHub may be blocked here (github.com answers 403).
- Gain is GPU memory and upload time; UASTC keeps normal maps cleaner but files are larger than our WebP (general knowledge, nv).
Mesh and navigation and post
- meshoptimizer 1.3.0 (MIT, npm); decoder already in three (25 KB). recast-navigation 0.44.0 (MIT). three-pathfinding 1.3.0 (MIT). yuka 0.7.8 (MIT, last 2022).
- postprocessing 6.39.6 (Zlib) merges effects into one pass; n8ao 2.1.2 (CC0) ambient occlusion, cost on phone nv.
Co-op servers
- NanoHTTPD 2.3.1: BSD 3-clause, core jar 51 KB + nanohttpd-websocket 22 KB. Last Maven release 2016: effectively unmaintained. https://github.com/NanoHttpd/nanohttpd
- Java-WebSocket 1.6.1: MIT, 144 KB, Maven updated 2026-12-22, needs slf4j-api (MIT). WebSocket only, serves no files. https://github.com/TooTallNate/Java-WebSocket
- We already hand-write a LAN socket (android/LanRoom.java); adding static GET + the WebSocket handshake there is a realistic no-dependency alternative.
Gamepad and plain http
- Chromium source: navigator.getGamepads has no [SecureContext] (third_party/blink/renderer/modules/gamepad/navigator_gamepad.idl, main branch, read today). So Edge/Chrome on the Ally should read the pad over http://192.168.x.x today.
- But MDN lists Gamepad among secure-context features (https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts/features_restricted_to_secure_contexts), Firefox enforces it, and Chromium could later. Test on the real Ally first. Gamepads appear only after a button press on a focused page (MDN).
- Android WebView Gamepad API support with a physical pad: nv. Test.
- Stops working on plain http: AudioWorklet and Screen Wake Lock ([SecureContext] confirmed in Chromium IDL); also per MDN: service workers, crypto.subtle, clipboard, WebCodecs, WebGPU, WebTransport, getUserMedia, device orientation, storage API. In our code only the benchmark's clipboard copy (src/benchmark.js:58) is affected; WebSocket, WebGL, ordinary Web Audio, pointer lock are not on the list.
- The WebView app loads https://appassets.androidplatform.net/, so a ws:// connection from page JS would be mixed content (likely blocked; nv). Keep sockets in Java, as now.

## C. Do not use
- Mixamo: raw files may not be redistributed; a public repo with converted clips is at best unclear (Adobe's FAQ refused us; this rests on Adobe community replies: https://community.adobe.com/questions-696/mixamo-faq-licensing-royalties-ownership-eula-and-tos-589400).
- LaFAN1: CC BY-NC-ND.
- Bandai Namco motion: CC BY-NC (earlier NC-ND).
- Sonniss GDC bundles: licence forbids distributing the sounds "unmodified, modified or re-designed" except as part of a product, and does not cover public repositories (https://sonniss.com/gdc-bundle-license/). Raw or converted audio in a public repo is out.
- 99Sounds: no redistribution of the files on their own (https://99sounds.org/license/).
- Rokoko free packs: commercial use allowed, but no page I could read grants redistribution of the motion data: leave out until confirmed.
- Gallica/BnF images: commercial reuse is a paid licence even for public-domain works (BnF pages via search summary; Gallica terms page refused us: nv).
- Sketchfab "Chauchat (Enlisted)", "CS2 Agent" mask, "left 4 dead 2 Soldier", "Amnesia: The Bunker player model from files": game rips.
- 1Matzh first-person animation packs: built on arms bought/downloaded from RenderHub (stated in the description), whose licence we cannot pass on.
- FPS animation packs by ccransh: CC BY but composites of other people's guns (the pistol pack uses a modern Springfield XD): no period value.
- AITextured cobwebs: own licence restricting redistribution.
- MANO-type research hand models: non-commercial (nv, from general knowledge).

## D. For the owner to download by hand (free Sketchfab account; choose glTF or the original format)
1. First Person arms (bumstrum): https://sketchfab.com/3d-models/first-person-arms-e3c42c05b22944e5839deb8e003f0987
2. Berthier: https://sketchfab.com/3d-models/free-french-berthier-rifle-ww1-ww2-weapon-0c9c743d81f647b6999571aec2e4c3d3
3. Chauchat: https://sketchfab.com/3d-models/chauchat-machine-gun-e2673aacf8554b098f3c2fca7fc4334a
4. Winchester 1897: https://sketchfab.com/3d-models/winchester-model-1897-6194ecd23344442fb23f5820f895a0d8
5. Zombie Male 1 and Female 1: links in table 3
6. Panzergrenadier, Stahlhelm M16, Adrian helmet: links in table 3
7. Optional: MP-18, Lee-Enfield, Nagant, lamps, trench club and knife: table 2
File names are set by Sketchfab at download time (not visible without login).
Everything in A1, A4, A5 and the Blender bundle can be fetched from here without the owner:
- 100STYLE.zip, skins02_cc0.zip, gloves01_cc0.zip, masks02_ccby.zip, universal_animation_librarystandard.zip, universal_animation_library_2standard.zip, human-base-meshes-bundle-v1.4.1.zip

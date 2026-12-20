# Ashline: the world

The Western Front, late 1917. The war is real and grinding. Then it stops making sense.

The game should feel heavy and close: mist, mud, too few men, and a contact that matters. The supernatural stays rare and costly. When something unnatural shows up, it should land like an encounter, not a power-up.

## The Quiet

At 05:40 on All Souls' Day (2 November 1917), every gun on the front fell silent at once. Shells left the barrel and did not burst. Watches stopped. For eleven minutes no one could hear his own voice.

When sound came back, the dead in no man's land began to stand up.

Nobody knows what the Quiet was. Chaplains call it a judgement, doctors call it a contagion, and the men call it the worst eleven minutes of the war. Since then:

- Telegraph lines carry only static and the sound of church bells.
- Brigades and divisions stopped answering. Every company on the line fights for itself.
- Money still means something behind the lines. Parish councils pay bounties for the dead, and villages pay whoever keeps the roads open.

## The Risen ("Lazars")

The Risen are soldiers of every army, still in their uniforms. The men call them Lazars, after Lazarus.

How they work in the game (`src/battle.js`: `ghoul`, `wake`, `corpse`):

- **Hunt by sound.** A rifle shot carries about 40 m, a man walking upright about 24 m, a man crouched or crawling about 12 m. They remember the last noise they heard (about 15 s) and go to it.
- **Slow, then fast.** They shamble at walking pace and lunge within about 9 m. A claw does heavy damage and knocks the target's nerve.
- **Hard to stop.** Body hits do 62% damage; head hits do 150%. They cannot be suppressed.
- **Lying dead.** Many lie in the mud like any other corpse and cannot be seen or targeted. They wake when someone comes close (10 m standing, 5.5 m crouched) or fires within 24 m. One waking stirs the others nearby.
- **No one's allies.** They attack both armies, and both armies shoot them. Only a living Bellringer keeps them off the Concord.
- **Columns.** Some missions send a column of the dead over the Concord parapet later in the fight.

## The Unusuals

The Quiet changed some of the living too. Headquarters files them as Category U. The line calls them Unusuals, and sometimes saints. They are rare, expensive and fragile in their own way: one Unusual changes a fight, but a bullet still kills most of them.

| Gift | Name | Effect in the game |
|---|---|---|
| `ironhide` | Ironhide | Half damage, never suppressed |
| `farsight` | Farsight | Recognises targets through mist and smoke at twice the range |
| `shade` | Shade | Cannot be made out beyond 9 m unless firing |
| `mender` | Mender | Heals allies within 7 m |
| `bugle` | Rally | Allies within 15 m shake off suppression three times faster and aim 15% better |
| `bell` | Bellringer | Every 12 s: wakes the dead within 48 m and turns the walking dead toward the Ashline. Concord only. |

Gifted soldiers show a gold marker on the HUD and a ✦ beside their name.

## Factions

**The Ashline Company (the player).** A composite company: French poilus, British Tommies, Belgians and anyone else who walked out of the Quiet still holding a rifle. The Ashline is their trench, named for the burnt poplars along the parapet. There is no pay from Paris or London. Sergeant Corrigan, the quartermaster, trades with anyone for captured rifles, Lewis guns, trench armour and ammunition.

**The Concord of the Bell (the enemy).** Deserters and survivors of a dozen broken units. They took over a German depot, which is why they carry German kit, and they turned the Quiet into a faith. They believe the bells call the dead to judgement and the living should follow behind. Their Bellringers wake the Lazars and herd them at enemy wire ahead of the riflemen. They are not "the Germans". They are what is left when an army stops answering to anyone.

## Black Ridge

A chalk spine above the road to Sainte-Aube.

- **A, the Quarry.** Cover and a field of fire along the western slope.
- **B, the Relay.** The old signal station at the crest.
- **C, the Mill.** It watches the eastern road.

Whoever holds all three holds the road and the last depot between the Concord and the villages.

## The campaign

The story runs as eight missions on Black Ridge (`src/campaign.js`, `missions`), followed by endless Holding Actions.

1. **The Quiet.** First contact with a Concord patrol. No dead.
2. **Lazarus Ground.** No man's land is full of new bodies. Teaches moving quietly.
3. **The Relay.** The first enemy Unusual, an Ironhide sergeant.
4. **Bell over the Quarry.** The first Bellringer. The dead come at night.
5. **The Mill Road.** Farsight and Shade on the enemy side.
6. **Night of Columns.** A large column of the dead herded ahead of the riflemen.
7. **The Concord's Answer.** Their whole company, led by Unusuals.
8. **Black Ridge.** The last push.

Enemy strength scales with how many soldiers you deploy, so a small company meets a patrol and a big one meets the brigade.

- **Economy.** Pay per mission, bounties per kill (soldiers 6 fr, the dead 3 fr) and 15 fr per flag held at the end. A retreat pays bounties only.
- **Roster.** You start with five riflemen with Lebel M1886s and 150 fr. Recruits cost 45–130 fr. From mission 3 an Unusual may appear at the depot for 240–320 fr.
- **Casualties.** A fallen soldier is wounded (misses one mission) or killed. The chance is better with a living medic and a won field.
- **Veterans.** Survivors earn XP and climb from Private to Sergeant Major. Performance gives small capped gains to aim, nerve, handling, pace and health.

## Writing and art direction

- Plain, dry, soldierly voice. Briefings are orders, not speeches.
- Real places and kit, fictional people and factions. No real units or historical figures.
- The supernatural stays under-explained. No glowing effects, no magic UI. A Shade is a blur in the fog; a Bellringer is a bell you hear before you see anything.
- Horror comes from sound, scarcity and waiting: a moan in the mist, a body that wasn't there, a bell at night.

## Notes for map makers

- Missions read objectives A, B and C from `src/navigation.js` (`objectives`) and the blue deployment zone from `field` (`deployX`, `front`, `rear`). The deployment editor draws terrain from `height()` and the `cover` list, so new cover pieces show up there automatically.
- Lying bodies spawn in no man's land (z about -24 to 12) and columns behind the enemy line (z about -46 to -58). A map with a different layout should expose equivalent zones.
- Good places for the dead: shell-hole fields, wire belts and sunken roads where you can't see far. Good places for a Bellringer: a ruined chapel, a bell on a gallows frame, a church tower.

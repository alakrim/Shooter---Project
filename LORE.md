# Ashline: the world

The Western Front, late 1917. The war is real and grinding, and somewhere under it something is being kept secret.

This file is a **foundation**, not a finished setting. It fixes a few things (the time, the place, the factions, one secret programme) and leaves the rest open on purpose. The battles on the ridge are ordinary war, and the mystery there lives in briefings, the archive and rumours. What Zarnitsa did to people is only seen in one place: under the mill, in the zombies mode.

The game should feel heavy and close: mist, mud, too few men, and a contact that matters. Where the setting turns strange, it should land like an encounter, not a power-up.

The in-game Archive (`src/lore.js`, `codex`) tells the short version of what follows.

## What is fixed

### Autumn 1917

Real history is the backdrop and stays accurate:

- Three years of trench war in France and Belgium have moved the line only a few kilometres.
- Russia is in revolution. The Tsar abdicated in March 1917, and the Russian armies are coming apart.
- In France, the two brigades of the Russian Expeditionary Force mutinied at the La Courtine camp in September 1917. The mutiny was put down and the men were broken up into labour units, the Foreign Legion or internment.
- In June 1908 something exploded over the Tunguska forest in Siberia and flattened about 2,000 km² of trees. In real history nobody investigated the site until 1921.

The fiction starts where these facts leave gaps.

### Zarnitsa (the secret)

*Zarnitsa* is Russian for heat lightning: flashes on the horizon with no thunder.

- From 1915 the Tsar's government ran a secret programme under that name, through a **Special Technical Commission**.
- The story in the Russian brigades is that the Commission studied material quietly taken from the Tunguska forest. Officially, no expedition ever went there.
- The Commission had laboratories, money nobody audited, and "volunteers" from the penal companies.
- When the Tsar fell, the Commission went silent. Its staff scattered and its cargo was sent west by train. Not all of it arrived.
- Since October 1917, pieces of that cargo, and people connected to it, have been turning up around Black Ridge.

**Kept deliberately vague:** what the material is, what the Commission was trying to make, what happened to the volunteers, and who sent the train west.

### Factions

**The Ashline Company (the player).** A composite company detached to the Bureau: French poilus, British Tommies, Belgians, a few Legionnaires, and lately some Russians from the broken brigades who would rather fight than dig. The Ashline is their trench, named for the burnt poplars along the parapet. Sergeant Corrigan, the quartermaster, trades for captured rifles, Lewis guns, Italian carbines and trench armour.

**The Bureau of Special Liaison (the employer).** A small Allied office with no clear chain of command and a lot of money. Orders arrive by motorcycle courier, signed with one initial. The Bureau pays the company by results, in francs, and wants everything found on the ridge handed over unopened. It does not say why. It may know much more than it lets on, or much less.

**Sonderabteilung Nordlicht (the enemy).** Until October the Germans opposite were ordinary line infantry. Then a special detachment arrived with picked men, scoped rifles, light machine guns and engineers. Prisoners will only give its name. Nordlicht is not trying to break through. It is on the ridge for the same reason the Bureau is, and seems to know more about that reason. In the game it carries German issue and grows better equipped as the story goes on (`tier` in `src/campaign.js`).

### Black Ridge

A chalk spine above the road to the village of Sainte-Aube, in Picardy.

- **A, the Quarry.** Cover and a field of fire along the western slope. The crates were found here.
- **B, the Relay.** The old signal station at the crest. It picks up a tone at night.
- **C, the Mill.** It watches the eastern road. It has a cellar nobody has been allowed to see.

## The campaign

The story runs as eight missions on Black Ridge (`src/campaign.js`, `missions`), followed by night after night of the same war. Each briefing is a normal military order with one strange detail in it.

1. **First Light.** The company takes over the Ashline. Hold our command post against a German patrol.
2. **The Quarry Crates.** Lead-sealed crates stencilled in Cyrillic are found in the quarry. Hold it while they are carried out.
3. **The Relay.** The signal station hears a transmission on a wavelength nobody uses. Take it intact.
4. **Lights at the Mill.** Lights in the mill every night, and no sound. Take it, with machine guns on the road.
5. **Nordlicht.** The special detachment arrives, with a command post of its own. Two flags: take theirs, keep ours.
6. **The Russian.** A captain of the Russian Expeditionary Force crosses the wire with a map of the ridge and asks for the Bureau by name. Nordlicht wants him back. Hold.
7. **Counterstroke.** Nordlicht brings up everything it has. Two flags again, and heavier.
8. **Black Ridge.** A raid. The only key to the mill cellar hangs in Nordlicht's command post. Get in, lower the flag, get the key. The campaign stops at the cellar door.

Enemy strength scales with how many soldiers you deploy, so a small company meets a patrol and a big one meets the whole detachment.

- **Economy.** Pay per mission, 6 fr for every enemy put down and 15 fr per flag. A retreat pays bounties only.
- **Roster.** You start with five riflemen with Lebel M1886s and 150 fr. Recruits cost 45 fr and up. From the third mission a corporal back from hospital sometimes waits at the depot, at a higher price.
- **Casualties.** A fallen soldier is wounded (misses one mission) or killed. The odds are better with a living medic and a won field.
- **Veterans.** Survivors earn XP and climb from Private to Sergeant Major. Performance gives small capped gains to aim, nerve, handling, pace and health.

## Under the mill

The zombies mode (`src/cellar/`) is the other side of the cellar door. What it shows is fixed. What it means is not.

- **The place.** A closed hospital under the mill, run by the Commission: a ward, a theatre, a wash room, cells, a morgue, a boiler room, a chapel. Eighty-one volunteers walked in on their own feet. Somebody nailed the drains shut and sent the lift key up without them.
- **Ward 9.** The patients. They stopped sleeping on the ninth day and turn over all at the same moment. Some had their eyes bandaged and still turn their heads toward the chapel.
- **The orderlies.** One of them has learned to step aside before you fire.
- **The river company.** They went into the drains and come along walls and ceilings.
- **The stoker.** Told to keep the engine going whatever he heard. He still does.
- **Sister Agathe.** She would not leave the ward. She comes when nobody looks at her.
- **Number nine.** His bed was empty and not cold. He touches nobody. He walks to where something is missing and does not like to be stared at.
- **The machine in the chapel.** It gives the tone the relay hears at night. While it plays, they walk. If it stops they do not lie down. They look for it.

- **The sugar works.** Next door, joined to the cellar by a drain and an ice cellar: presses, boiling pans, a railway siding, a pay office, a laboratory, a kiln for bone charcoal. The Commission took it over because of the kiln. The books say they brought down eighty-one and carried ninety-three back up.
- **The slots.** Lockers, doors, bottles, a workbench: down there everything has a slot for coins. The Bureau pays for every tag. Nobody has seen who empties the slots, and the coins do not land.
- **The hatch.** A dumb waiter with a clock instead of a floor number. You ring, and something is sent up from a floor that is on no plan: a gun, a gun nobody has written down, nothing, sometimes a hand. When the rope breaks a lantern lights over another shaft.
- **The telephone.** The Bureau rings and wants small things: a file unopened, a while in the dark, standing still with your back to a room. It pays. It is not always the Bureau that is on the line.

- **Two of them.** The Bureau does not mind if two go down. It pays each of them for the tags, and when one does not get up again it pays the other for his. He wakes up where he came in, with a tag on his toe. Nobody has told him how he got there. What one of them has seen the other has not always seen.

Papers lie about in the drawers (`src/cellar/notes.js`). They are the only voice down there and nobody explains anything. Keep it so.

**Still open:** what the machine is for and who built it, what number nine is, who came up with the last lift, why the Bureau wants the place, who carries the ones who fall back to the lift, who works the hatch, and whether the crates and the machine belong together.

## In the quarry

The second place of the zombies mode (`src/cellar/maps/quarry.js`) lies under objective A. For two winters both armies lived in the same chalk quarry, the French in the south galleries and the Germans in the north, each behind a wall of its own with four metres between them.

- **The walls** were built against each other. Later both sides put wire on them, on the inside.
- **The chapel.** A sculptor of the French company carved his platoon into the chalk, forty-one faces. They were counted again. There are more.
- **The covered carts** came in at night by the cart road. Each side was told they were for the other.
- **The counting room.** Behind the German gallery somebody counts coins, politely, and never gets a name wrong. He can be asked to give some back. He starts again from the beginning.
- **The deep gallery.** A listening post with a copper horn as high as a man and a second machine. It hears digging that comes from neither side, and stops when somebody writes it down.
- **They** wear both uniforms and do not fight each other.
- **The way out** was closed by both sides together, with three charges they could not agree about.

**Still open:** who sent the carts, what the count is for, and what was between the walls before there were walls.

## Open threads

These are rumours the game already mentions. **None of them is decided.** They are hooks to develop later, and any of them can turn out to be false.

- **The crates** are heavier than lead should be, and the men who carried them say they were warm.
- **The tone** on the relay at night is not Morse and not speech. It rises and falls. It comes from under the mill. Why is not told.
- **The volunteers.** The Russians say Zarnitsa took men from the penal companies and none came back the same. They will not say what that means.
- **The cellar.** In the campaign nobody has opened it yet. The company does not know what the zombies mode shows.
- **The captain** from mission 6 carried a map. What it shows, and why he wanted the Bureau, is not yet told.
- **The Bureau's initial.** Nobody in the company knows who signs the orders.

Possible directions, none of them committed:

- The volunteers, or men exposed to the cargo, are changed: soldiers with unusual abilities.
- The tone reaches further than the cellar.
- Other powers have their own programmes. Nordlicht may be the German one.

### Code hooks for later

- A first version of the dead and of soldiers with special abilities was built and then taken out. It is in the git history at commit `8b1c8ea` (simulation in `src/battle.js`, rendering in `src/world.js` and `src/infantry.js`, campaign and depot in `src/campaign.js`). It can serve as a reference, or be ignored.
- The campaign briefings, the Archive (`src/lore.js`) and the depot are the places to reveal more without changing the fighting.

## Writing and art direction

- Plain, dry, soldierly voice. Briefings are orders, not speeches.
- Real events, places and kit as the backdrop. The people, programmes and units at the centre of the story are fictional (Zarnitsa, the Bureau, Nordlicht, the Ashline Company). No real historical figures as characters.
- Keep the mystery under-explained. One strange detail per briefing is enough. No glowing effects and no magic UI.
- Tension comes from sound, scarcity and waiting: a light with no sound, a tone on the wire, a crate that is warm.

## Notes for map makers

- Missions read objectives A, B and C from `src/navigation.js` (`objectives`) and the blue deployment zone from `field` (`deployX`, `front`, `rear`). The deployment editor draws terrain from `height()` and the `cover` list, so new cover pieces show up there automatically.
- The story is written around three places: a quarry, a signal station on high ground and a mill with a cellar. A new map can rename them, but the briefings in `src/campaign.js` and the Archive in `src/lore.js` will need the new names.

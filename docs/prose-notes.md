# Prose notes: what the best-written text games do

Research notes behind the DM's Output rules (`src/prompt-lean.ts`).

## The games and writers worth studying

| Work | Why its prose works |
|---|---|
| **Fallen London / Sunless Sea** (Failbetter) | A house style made of hard caps: a root description is at most 30 words and a result at most 100. Vocabulary is simple ("says", not "utters"). Atmosphere comes from a few props (a ticking clock, a dusty curtain) rather than paragraphs. Characters get a descriptor ("the Scarred Naturalist") until they matter. |
| **Cultist Simulator** (Alexis Kennedy) | "Go short. Value pithiness over lushness." Its word count is about 25% of Sunless Sea's, and its style is close to poetry. "Get in late, leave early." |
| **So Far** (Plotkin, XYZZY Best Writing 1996), **Photopia**, **Anchorhead** | Classic IF. A room description leads with the one salient thing and puts "the cherries on top". The real failure is describing too many objects. |
| **The Moonlit Tower** (Yoon Ha Lee, Best Writing 2002) | Each image is exact and does a lot of work, so a few are enough. |
| **Blue Chairs** (Klimas, 2004), **Cryptozookeeper** (Sherwin, 2011) | A strong voice, with characters who sound like themselves. |
| **With Those We Love Alive** (Porpentine, 2014), **Take** (Morayati, 2016) | Second person and present tense, in short lines with strange specific nouns. The reader fills the gaps. |
| **80 Days** (inkle, Meg Jayanth) | Each beat is a short paragraph and ends on a choice. People are drawn by what they want, not how they look. |
| **Disco Elysium** | Description comes through a point of view and an attitude, never as an inventory. |
| **Discworld MUD, Achaea** | These are the MUDs most praised for writing. Their room descriptions are rich, but they appear only once, on arrival. After that the player sees short "brief mode" text. |

## Craft rules from GMs and editors

- **Two or three details, then stop.** Monte Cook Games suggests about 3 vivid terms and DMDavid suggests 2 evocative details. The Alexandrian uses "three of five senses" plus "two cool details", and "a handful of evocative images" works better than long description.
- **Lead with what matters.** Put the most salient thing first. End on whatever the player has to respond to (Nerdarchy, the Alexandrian).
- **Name concrete nouns.** Write "goblet", not "cup". Don't stack adjectives (Gnome Stew). Kennedy's warning example is "bright as a mirror, bright as fresh snow, bright as the migraine moon", because an artist can't tell what to draw.
- **One action per beat.** If a result strings several actions together, simplify it (Failbetter).
- **Show the senses, not the verdict.** "Don't tell them they're scared; scare them." Use active voice.
- **Readers track about three people at once.** Stagger introductions, introduce groups as a group, and cut anyone who isn't needed.
- **Description doesn't stop.** Weave setting into the results of actions, such as glass crunching underfoot as they cross the room, instead of re-describing the room.

## What was wrong with our DM

A lean transcript from T6 to T12 (`saves/play-lean`) introduced 5 to 8 new nouns or hooks each turn: notices, a Parish card, a token, a listing, a sailmaker, a stall-dresser test, a cradle parlour and a job board. There was no anchor image, and NPCs arrived with several descriptors at once. The reader couldn't picture the scene or remember what mattered.

## Rules adopted for the DM

1. **One anchor image per scene.** On arrival, give the single thing that makes this place this place. Add 1 or 2 details in other senses, and nothing more. Don't re-describe a place the player is already in.
2. **At most one new thing per turn**, whether it's a named person, a place or a hook. Everything else stays as background texture without names.
3. **People get one tag** ("the woman with the burn scar"). After that, show them through what they want and what they say.
4. **Lead with what matters, and end on what the player must answer.**
5. **Write short.** Use 60 to 150 words in short paragraphs. Use plain verbs and "says", and no adjective stacks.
6. **One action or exchange per beat.** Don't chain consequences.

## Sources

- https://www.failbettergames.com/news/fallen-london-writer-guidelines-part-iii
- https://www.failbettergames.com/news/points-of-light-pools-of-shadow-part-ii
- https://gamedaily.biz/?p=1750
- https://thealexandrian.net/?p=39227
- https://www.montecookgames.com/?p=128594
- https://dmdavid.com/tag/how-to-make-descriptions-vivid-and-evocative/
- https://gnomestew.com/elements-of-description/
- https://nerdarchy.com/doling-out-descriptive-details-as-a-dungeon-master/
- https://intfiction.org/t/how-to-write-good-room-descriptions/9237
- https://emshort.blog/2007/12/25/three-room-description-styles/
- https://ifwiki.org/Best_Writing
- https://www.helpingwritersbecomeauthors.com/large-casts-of-characters/
- https://forums.achaea.com/discussion/2719/how-descriptive-is-achaea

## Result (blind A/B, 3 runs of the 25-turn play script, 2 judges)

The new prose won 5 of 6 verdicts against the previous lean prompt. Judge 2 scored it 7.7 for quality and 7.0 for clarity, against 5.0 and 6.0 for the old prose.

What improved: the old narrator denied places and people the player named and merged its NPCs together. The new one plays along, money stays correct, NPC voices are distinct, and scenes are sparer.

What was still wrong: new leads and news were tacked onto closing beats (the Deep Parish, the Cartographers' Lodge, Liquid Ward news). The director's WORLD EVENTS line said "bring one or two in", which contradicts the one-new-thing rule. It now says at most one, in a quiet beat, never as a lead and never at the end of a turn.

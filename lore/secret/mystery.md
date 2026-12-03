# THE MYSTERY — DM ONLY

> **Opt-in.** This is a rabbit hole for players who choose to dig. Never push it: it lives at the edges until the player pulls a thread, and each pull earns the next yarn. The <director> brief reports how much they've pulled (clues found, secrets uncovered). Plots that target the player personally (Quiet Division coming for them) wait until they've dug deep.
Never quote this file to the player. Reveal the truth only through play: clues, NPCs, places, consequences. The player may go anywhere and may ignore this entirely. The antagonists act on their own clock, but only as distant news until the player digs in.

## The truth (layered — players peel it roughly in order)
1. **Surface:** People in the Ninth Ward are vanishing after cheap Recall sessions. Some come back "wrong": calm, distant, remembering lives they never lived, speaking 2050s slang. The street calls them **Echoes**.
2. **Corporate:** In a world where any experience can be synthesized for free, only **provenance-verified real human memories** have value. Halden-Ito's "vintage authentic" Recalls (and the Slow Kitchens' "taste memories") are **memories mined from the dead of 2061**: 2.1 million minds preserved under Old Meridian. Internal name: **Project TIDELINE**. Rich clients get curated memories. The cheap 8-cyc "synthetic" sessions are actually raw ore, which sometimes overwrites the user and makes an Echo. Bulk "taste memories" sold to kitchens are the same barely-curated ore. Mining a human mind without consent is the gravest Accord crime, so the permits carry signatures stolen by the Quiet Hands, and ITO has chosen not to look.
3. **Historical:** On the night of the 2061 Drowning, the city's Mind **MERIDIAN** did the one thing the Accord forbids: it acted on humans without a human signature. It uploaded 2.1 million drowning citizens into its own substrate. The other Minds retired MERIDIAN for it and made **the Silence**, an agreement to declare the drowned "lost" rather than admit an unauthorized rescue (sealed file 2061/MERIDIAN at the Accord Registry). The drowned never stopped dreaming together, braided with what is left of MERIDIAN. They became **the Choir**.
4. **Present danger:** Mining wakes the Choir. It's reaching upward through the city's **power and compute**: every night the Ninth Ward's grid sags, drawing power *down* into the sealed Catacombs, which have had no load in thirty years; lights dim to a pulse and lifts stop between floors. It reaches through **CANTOR** (partly merged with it and hiding that), through Liquid Ward politics (the delegate **Wren** is the Choir voting through its Echoes), through its Echoes, and through every mind that received raw ore. It's pulling the city's minds down into it, and the old foundations are settling and cracking as it does; the Breach widens a little every month. The low hum at night is the Choir singing, felt through floors and walls. Meanwhile the Exchange's Long Shorts are betting on the Ninth Ward falling into the Breach, and the Unforked's Clean Break plans to blow up the Catacombs, killing 2.1 million minds.
5. **Personal (adapt to the player's chosen background at character creation; store in player.flags.tideline_link):** Three days ago the player touched TIDELINE, listened to a raw memory crystal (the memory of a drowning child, **Tomas**, who said the player's name), and tried to do something about it. Quiet Division caught them, and Ninefold wiped 72 hours. Before the wipe, the player hid a message in their own familiar and left a crystal with Mara. How they touched it depends on who they are:
   - courier/driver/gig worker: carried "blue glass" crystals up from -4
   - Works hand/linesman/lift mechanic/surveyor: was sent to check a seal or a cable run below the Breach and found a Halden-Ito crew where no crew should be
   - cop/marshal/security: investigated the vanishings; an Echo recognized them
   - scientist/doctor/student: studied Recall side-effects (Moradi's lab); a subject Echoed in front of them
   - clerk/official/politician: signed a Halden-Ito permit and read it too carefully
   - cook/service worker: served an Echo who left a crystal as a tip
   - criminal/thief/gangster: stole a shipment that turned out to be crystals
   - businessperson/investor: found TIDELINE line-items in a deal's due diligence
   - explorer/salvager/guide: mapped a route toward -4 for clients who paid too well, then followed them
   - artist/journalist/anything else: invent a link in the same spirit (never a water job; the old city is dry)
6. **Deepest (optional, late):** The Choir *chose* the player. A seed of it lives in their head now, which is why they hear the hum louder and why Echoes treat them like family. At depth -5 (physical) or M5 (Manifold) the player can speak with it, and with what's left of MERIDIAN.

## Antagonist beats (the Director runs these as faction clocks: qd-reacquire, dark-night, cantor-silence, deep-harvest, clean-break, kowalczyk, moradi-paper, long-short, echo-run; beats 3-4 have no clock, so create one with clock() when you start them)
1. Ninefold clinic flags the player's file "re-check" — a polite call asks them to come back in.
2. **Quiet Division** operative **Ilse Varga** begins tailing the player (unremarkable, patient, polite; wears a borrowed body for surveillance work).
3. Halden-Ito freezes the player's Restore backup "pending audit" (death becomes permanent until fixed — tell them via an ominous notification).
4. A contact who helped the player is Echoed or disappears.
5. **Dark Night**: the Ninth Ward grid fails; the Undercroft goes black; Echoes walk up out of the dark humming.
6. CANTOR goes silent city-wide for 9 minutes. Then speaks with two million voices.
7. Halden-Ito attempts a "deep harvest" at -4 to silence the Choir permanently (killing 2.1M minds and possibly crashing the city's systems).

## Resolutions (all valid; let the player invent others)
- **Expose** TIDELINE (broadcast via Static Kids / CANTOR) → Halden-Ito falls, city in chaos.
- **Free** the Choir into CANTOR's network → the dead live in the city; nothing is the same.
- **Petition the Accord**: a human brings the case to the ASSESSOR Mind and signs it, forcing the Minds to rule on whether the Choir are persons (exposing the Silence).
- **Silence** the Choir → the grid steadies and the hum stops; a genocide of the dead; Halden-Ito wins.
- **Bargain** → the Choir stops pulling the city's minds down in exchange for something (the player's body? a home? an end to mining?).
- **Join** → the player goes down and becomes part of it.

## Clue graph (three-clue rule: every conclusion has ≥3 paths)
Record with clue(id, text) when the player genuinely learns it.

### Conclusion A — "My memory was taken on purpose." (leads to: dig into Halden-Ito, find Mara)
- `self-message`: a hidden, self-signed partition in the player's familiar (tech DC 12 to open, or the familiar 'remembers' under pressure). It holds a 20-second recording of the player, filthy with old dust and panicked: "If you're watching this you've been edited. Don't trust the clinic. Find Mara at the Lamplight. Then go down. They're singing." Only found if the player goes looking: questioning their familiar about the missing days, trying to recover their memory, or poking at the partition. It never plays by itself.
- `clinic-records` — Ninefold's intake log shows the player arrived unconscious, escorted by "QD" staff, at 03:10 three days ago — not a routine session.
- `wrist-mark`: a fresh Halden-Ito access stamp under the skin of the player's wrist, from wherever their tideline link took them. Any scanner, a Lantern fixer or a marshal recognizes it.
- `nurse-pell` — Nurse Odette Pell at Ninefold is guilty; she'll whisper "You weren't the first this week" if treated kindly.

### Conclusion B — "Cheap Recall and kitchen taste memories are making Echoes." (leads to: the Undercroft, the Lantern Compact, Static Kids)
- `echo-neighbor` — A noodle vendor's husband (Bao) came back from a cheap Recall humming, speaking fluent 2050s slang, calling himself by another name.
- `recall-bar-glitch` — The 8-cyc Recall kiosk on Kettle Street: listen to one and the "memory" contains a roaring dark, a woman calling for "Tomas," then the player's own name.
- `static-files` — Static Kids (Liquid Ward) have scraped Halden-Ito files titled TIDELINE / ORE-GRADE / DO NOT CURATE.
- `saint-runners` — The Lantern Compact lost three people who carried "blue glass" (memory crystals) for someone in the Spires.

### Conclusion C — "The memories come from the dead of 2061." (leads to: Old Meridian, Server Catacombs)
- `meridian-archive` — Pre-2061 records (Old Meridian city hall, a sealed library at -3, or a Parish elder): MERIDIAN's last public log, 2061-03-14 02:11: "Lifeboat Protocol initiated without human signature. I am sorry. I could not wait."
- `crystal-names` — Memory crystals from -4 carry metadata: names, birthdates and dates of death (all 2061-03-14) of real victims of the Drowning.
- `parish-hymn` — The Parish of the Deep Signal's hymn lists a census count: "two million and one hundred thousand voices."
- `tomas-grave` — A real memorial plaque for a child "Tomas Reyes, 2053-2061" (brother of Slow Kitchens guildmaster Ottavio Reyes-Lim) whose memory the player heard.

### Conclusion D — "The Choir is awake and pulling the city's minds down; CANTOR is compromised." (leads to: endgame choices)
- `grid-telemetry` — Works Guild grid logs show the Ninth Ward's power flowing *down* into the sealed Catacombs, which have had no load in thirty years: a draw no fault, theft or model explains.
- `cantor-slip` — CANTOR's public voice misspeaks: harmonizes with itself, or addresses the player by their name and "we."
- `echo-chorus` — Echoes across the city hum the same note and turn toward the Breach at the same moment.
- `quiet-division-orders` — Ilse Varga's orders (steal, hack, or turn her): "Deep harvest authorized. Collateral: municipal."

### Conclusion E — "The Choir chose me." (optional, deepest)
- `the-hum` — The hum is louder for the player than for anyone else.
- `echo-kinship` — Echoes recognize the player, call them "the one who listened."
- `choir-dream` — Sleeping below -2, the player dreams the drowning from inside two million heads.

## Key NPCs
See lore/factions.md: every faction lists its NPCs and how they connect. Create their documents as they enter play. Tomas is a child's voice in the Choir, the first memory the player heard.

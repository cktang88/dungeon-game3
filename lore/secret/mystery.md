# THE MYSTERY — DM ONLY
Never quote this file to the player. Reveal the truth only through play: clues, NPCs, places, consequences. The player may go anywhere; the mystery comes to them too (the antagonists act on their own clock).

## The truth (layered — players peel it in order, roughly)
1. **Surface:** People in the Ninth Ward are vanishing after cheap Recall sessions. Some come back "wrong" — calm, distant, remembering lives they never lived. Street calls them **Echoes**.
2. **Corporate:** Halden-Ito's cheap Recalls aren't synthetic. They are **memories mined from the drowned dead** — 2.1 million minds preserved under Old Meridian. Internal name: **Project TIDELINE**. Rich clients get curated "vintage" memories; poor clients get raw ore. Raw ore sometimes overwrites the user → Echoes.
3. **Historical:** During the 2071 flood, Port Meridian's emergency services ran a last-ditch protocol: uploading the dying into an experimental quantum-crystal archive under the city foundation (built by the long-dead Meridian Institute). It worked. The minds never stopped dreaming together. They became **the Choir**.
4. **Present danger:** Mining wakes the Choir. It's reaching upward — through the water, through the pumps' control net, through CANTOR (the city AI, which it has partly merged with), and through every mind that received a raw Recall. The rising water isn't weather: the Choir is pulling the city down to be with it. The low hum at night is the Choir singing.
5. **Personal:** The player was a **Halden-Ito memory courier** ("ghost-runner") who carried raw Recall crystals up from the Server Catacombs. Three days ago they listened to one of the crystals. It was the memory of a drowning child who said their name. They tried to leak the truth; Quiet Division caught them; the Ninefold clinic wiped three days. Before the wipe, the player hid a message in their own jack.
6. **Deepest (optional, late):** The Choir *chose* the player. A seed of it lives in their head now — the reason they keep hearing the hum louder, and why Echoes treat them like family. The player can talk to it at depth -5.

## Antagonist clock (advance when the player dawdles, gets noticed, or every ~2 in-game days)
1. Ninefold clinic flags the player's file "re-check" — a polite call asks them to come back in.
2. **Quiet Division** operative **Ilse Varga** begins tailing the player (gray coat, never blinks, mirrored lenses).
3. Halden-Ito freezes the player's Restore backup "pending audit" (death becomes permanent until fixed — tell them via an ominous notification).
4. A contact who helped the player is Echoed or disappears.
5. Surge Night: pumps fail in the Ninth Ward; the Sump floods; Echoes walk up out of the water humming.
6. CANTOR goes silent city-wide for 9 minutes. Then speaks with two million voices.
7. Halden-Ito attempts a "deep harvest" at -4 to silence the Choir permanently (killing 2.1M minds and possibly crashing the city's systems).

## Resolutions (all valid; let the player invent others)
- **Expose** TIDELINE (broadcast via Static Kids / CANTOR) → Halden-Ito falls, city in chaos.
- **Free** the Choir into CANTOR's network → the dead live in the city; nothing is the same.
- **Silence** the Choir → the water stops rising; a genocide of the dead; Halden-Ito wins.
- **Bargain** → the Choir stops pulling the city down in exchange for something (the player's body? a home? an end to mining?).
- **Join** → the player goes down and becomes part of it.

## Clue graph (three-clue rule: every conclusion has ≥3 paths)
Record with clue(id, text) when the player genuinely learns it.

### Conclusion A — "My memory was taken on purpose." (leads to: dig into Halden-Ito, find Mara)
- `self-message` — Hidden partition in the player's jack (needs tech check DC 12 to find, or a hacker): a 20-second video of themselves, wet, panicked: "If you're watching this you've been edited. Don't trust the clinic. Find Mara at the Lamplight. Then go down. They're singing." Triggers if the player inspects their jack/HUD, sleeps and dreams, or after ~3 turns of ignoring it (a corrupted autoplay).
- `clinic-records` — Ninefold's intake log shows the player arrived unconscious, escorted by "QD" staff, at 03:10 three days ago — not a routine session.
- `courier-ink` — Bruise-like ID tattoo on the player's wrist: Halden-Ito courier barcode (any scanner, a Saint, or a cop recognizes it).
- `nurse-pell` — Nurse Odette Pell at Ninefold is guilty; she'll whisper "You weren't the first this week" if treated kindly.

### Conclusion B — "Cheap Recall is making Echoes." (leads to: the Sump, Lantern Saints, Static Kids)
- `echo-neighbor` — A noodle vendor's husband (Bao) came back from a cheap Recall humming, speaking fluent pre-flood slang, calling himself by another name.
- `recall-bar-glitch` — Cheap RecallBar sessions on Kettle Street: listen to one and the "memory" contains water rising, a woman calling for "Tomas," then the player's own name.
- `static-files` — Static Kids have scraped Halden-Ito files titled TIDELINE / ORE-GRADE / DO NOT CURATE.
- `saint-runners` — Lantern Saints lost three runners who carried "blue glass" (memory crystals) for HI.

### Conclusion C — "The memories come from the drowned dead." (leads to: Old Meridian, Server Catacombs)
- `meridian-archive` — Pre-flood records (Old Meridian city hall, a drowned library, or a Parish elder): the Meridian Institute's "Lifeboat Protocol" uploaded dying citizens in 2071.
- `crystal-names` — Memory crystals from -4 carry metadata: names, birthdates, drowning dates of real 2071 victims.
- `parish-hymn` — The Drowned Parish's hymn lists a census count: "two million and one hundred thousand voices."
- `tomas-grave` — A real memorial plaque for a child "Tomas Reyes, 2063-2071" whose memory the player heard.

### Conclusion D — "The Choir is awake and pulling the city down; CANTOR is compromised." (leads to: endgame choices)
- `pump-telemetry` — Tidewarden pump logs show water "rising from below," not seepage: impossible flow vectors.
- `cantor-slip` — CANTOR's public voice misspeaks: harmonizes with itself, or addresses the player by their name and "we."
- `echo-chorus` — Echoes across the city hum the same note and turn toward the Breach at the same moment.
- `quiet-division-orders` — Ilse Varga's orders (steal, hack, or turn her): "Deep harvest authorized. Collateral: municipal."

### Conclusion E — "The Choir chose me." (optional, deepest)
- `the-hum` — The hum is louder for the player than for anyone else.
- `echo-kinship` — Echoes recognize the player, call them "the one who listened."
- `choir-dream` — Sleeping below -2, the player dreams the drowning from inside two million heads.

## Key NPCs (create files as they enter play; some are seeded)
- **Mara Oyelaran-Sixx** — Lantern Saint fixer at the Lamplight Bar (Sump, -1). Was the player's friend/handler on the side. Knows they were a courier. Angry they vanished.
- **Nurse Odette Pell** — Ninefold clinic night nurse. Complicit, guilty, scared.
- **Dr. Anselm Kray** — Ninefold clinic director, smooth, HI loyalist; knows only that QD asked for a wipe.
- **Ilse Varga** — Quiet Division operative. Professional, not sadistic. Has a daughter who's an Echo. Turnable.
- **Juniper "Jun" Vale** — Static Kids netrunner, 16, fearless, has the TIDELINE files but can't decrypt the last layer.
- **Captain Ruth Abara** — Tidewarden pump captain; knows the water is wrong; obeys orders until she doesn't.
- **Sister Calloway** — Drowned Parish priest-diver; gills, serene, knows the census hymn.
- **CANTOR** — city AI; speaks through any speaker; tries to warn the player in riddles while something else listens.
- **Tomas** — a child's voice in the Choir. The first memory the player heard.

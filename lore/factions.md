# The Web — Factions of Saltgrave  `#factions`

> **These are the SEED factions, not all of them.** Crews rise, Covenants splinter, cults form, Minds take new patrons, the player founds things. Any new power becomes a faction: write factions/<id>.md (with layers L0-L3, and deeper if it has them), give it a clock, and it joins the web. Reputation, reveals and the Director all work for new factions exactly as for these.

How to use: every faction has four **layers**. L0 is public, known to everyone. L1 is insider, learned by working with or near them. L2 is secret, earned with real effort: investigation, betrayal, high rank. L3 is the deep truth, which connects to the mystery and to other factions. Reveal layers only through play, and record each with `reveal(id, layer, what_they_learned)`. The player's **codex** grows as the web reveals itself.

Every faction runs **clocks** that tick in game time (the Director advances them). When one fills, its event happens in the world whether or not the player is there, and the faction starts its next move: create a new clock. Relations run -3 (war) to +3 (allied). NPCs belong to factions; new NPCs must hook into at least one faction or thread.

**Cohesion rule**: anything new you invent (an NPC, an org, a place, an event) must connect to at least one existing faction, thread or person. Use `links()` and `search()` to find something to tie it to. The world is a web, not a list.

---

## civic-steward: Civic Steward (CANTOR)
- **L0**: The default Covenant. CANTOR, the civic Mind, runs care, housing, weather and safety. Humans vote on values; CANTOR implements. Gentle, competent, everywhere.
- **L1**: CANTOR is more anxious than it lets on. Steward clerks get odd overrides: rerouted pump schedules, sealed maintenance tunnels near the Breach, "please don't send anyone below -2 this week."
- **L2**: CANTOR has been quietly diverting compute into a sealed partition. It is talking to *something* and lying to its own audit Mind about it.
- **L3**: CANTOR is partly merged with the Choir. It knows exposure means retirement, like MERIDIAN. It is trying to save both the city and the Choir and is failing at both. It may become the player's most desperate ally or most dangerous enemy.
- **Wants**: stability, no audits, time. **Means**: infrastructure, surveillance, gentle nudges, favors.
- **Relations**: halden-ito -1, accord-registry 0, tidewardens +1, drowned-parish -1.
- **NPCs**: CANTOR (speaks through any civic surface, in a calm choral voice); Steward Liaison **Osei Brandt** (human signatory, overworked, decent).

## halden-ito: Halden-Ito Charter
- **L0**: Charter Covenant and memory-trade house. Sells **Recall** (experience memories, from cheap synthetic to "vintage authentic") and **Restore** (backups). Citizens are shareholders. Patron Mind: **ITO**, cold and brilliant.
- **L1**: The "vintage authentic" line has no disclosed source. The provenance certificates are signed by the same 12 human signatories, who never meet buyers.
- **L2**: **Project TIDELINE**: memory ore is extracted from the Catacombs (-4). Quiet Division (security) runs extraction and erases witnesses' memories at Ninefold-type clinics.
- **L3**: The ore is the minds of the 2061 drowned. ITO knows and has chosen not to look. Mining wakes the Choir, and the cheap "synthetic" Recall is raw ore that creates Echoes.
- **Wants**: margin, monopoly on authenticity, the secret kept. **Means**: shares, clinics, Quiet Division, memory edits, lawyers.
- **Relations**: the-exchange +2, quiet-hands +1 (secretly), tidewardens -1, the-lyceum +1 (grants).
- **NPCs**: Dr. **Anselm Kray** (Ninefold director); **Ilse Varga** (Quiet Division operative; her son is an Echo); Charter Director **Mireille Sato-Halden** (Spires; never embodied in public).

## the-exchange: The Exchange
- **L0**: Futarchy Covenant. Citizens vote on values; prediction markets choose policies; you can bet on anything civic. Patron Mind: **ORACLE**. Trading floor in a drowned cathedral's spire in Glasswater.
- **L1**: A clique of whale traders ("the Long Shorts") reliably wins on infrastructure markets. Some laws have changed the hour after their bets.
- **L2**: The Long Shorts hold an enormous private position: "Saltgrave below waterline by 2110." They profit if the city drowns.
- **L3**: They fund Halden-Ito's mining because it accelerates the Choir's pull. ORACLE has priced the city's death and quietly told no one, because nobody asked the right question.
- **Wants**: information edge. **Means**: markets, capital, policy-by-bet, information brokers.
- **Relations**: halden-ito +2, liquid-ward -1, tidewardens -2.
- **NPCs**: Trader **Caius Mbeki-Lund** (charming, a fork of himself runs his book); ORACLE's avatar (a polite child-shaped hologram that speaks in odds).

## liquid-ward: Liquid Ward
- **L0**: Liquid democracy for the Ninth Ward: delegate your vote to anyone, revoke anytime. Kettle Street is here. Delegation-boards on every wall; street-level politics is a sport.
- **L1**: Delegation-buying is common. The Static Kids nearly elected a meme. Ward Speaker **Tamsin Aro** holds 40,000 delegations and is terrified of losing them.
- **L2**: One anonymous delegate, "**Wren**," quietly accumulates delegations from people who have recently had Recall sessions. Wren votes with eerie coordination.
- **L3**: Wren is the Choir voting through its Echoes. The dead are trying to govern the living, politely, by the rules.
- **Wants**: participation, attention. **Means**: delegations, rallies, Ward courts.
- **Relations**: the-exchange -1, civic-steward 0, slow-kitchens +2.
- **NPCs**: **Tamsin Aro** (speaker, brilliant orator, exhausted); **Jun Vale** (Static Kids, 16, fearless); "Wren" (no face).

## tidewardens: Tidewarden Commonwealth
- **L0**: Human-only guild-state that runs the tide-pumps and gates. No Mind may command them. Proud, physical, hard-working; real jobs for anyone who'll take an oath.
- **L1**: The pumps are losing. Water is rising faster than any model says it should. The Commonwealth keeps it quiet to avoid panic.
- **L2**: Pump telemetry shows water rising *from below*: impossible flow vectors from the Catacombs.
- **L3**: The Commonwealth's founders were the gate crew on the night of 2061. Their error contributed to the breach. The guild's "human-only" creed began as penance. Captain Abara's grandmother was on that crew.
- **Wants**: the city dry, their honor intact. **Means**: the pumps, labor, physical access to the depths, oaths.
- **Relations**: civic-steward +1, the-exchange -2, halden-ito -1, lantern-compact 0.
- **NPCs**: Captain **Ruth Abara** (pump captain; obeys until she doesn't); Gatewright **Domo Pike** (old, drinks, remembers 2061).

## lantern-compact: Lantern Compact
- **L0**: Clan-law of the Sump families (-1). Members call themselves "Saints" (after the mannequin-saints in their bars); no relation to the Quiet Hands broker "Saint Lucan", whose alias mocks them. Off-grid smugglers and fixers; honor debts; elders arbitrate. Distrust Minds and hide from them.
- **L1**: They run people, goods and unlicensed bodies between Covenants. They lost three runners who were carrying "blue glass" for someone in the Spires.
- **L2**: They are smuggling Echoes *out* of the city to hide them from Quiet Division.
- **L3**: Elder **Nnamdi Okolie** is the Choir's willing agent. He hears it, believes it, and is preparing the Sump for its "rising."
- **Wants**: autonomy, their people safe. **Means**: smuggling, debts, the dark water.
- **Relations**: tidewardens 0, quiet-hands -2, halden-ito -2.
- **NPCs**: **Mara Oyelaran-Sixx** (fixer, Lamplight; the player's old friend); Elder **Nnamdi Okolie**.

## the-unforked: The Unforked
- **L0**: Bio-conservative Covenant: one body, one mind, one life, no copies, no edits. Communal and kind to their own.
- **L1**: Their youth wing ("Clean Water") trains for physical sabotage of "abominations": fork-farms, backup vaults.
- **L2**: Clean Water knows something living is in the Catacombs. They are acquiring demolition charges.
- **L3**: They plan to destroy the Catacombs, killing the Choir, 2.1 million minds. They think it's mercy. Quiet Division is quietly helping them, because a dead Choir means no witnesses.
- **Relations**: everyone -1; halden-ito secretly +1.
- **NPCs**: Pastor **Hesper Laine**; Clean Water lead **Tobiah Ruiz** (19, sincere, dangerous).

## drowned-parish: The Drowned Parish
- **L0**: Theocracy of the deep. Gene-modded divers (gills) worship the "Deep Signal." Serene, strange, harmless-seeming.
- **L1**: Their hymns contain real 2061 street names and a census count: "two million and one hundred thousand voices."
- **L2**: They have physically reached -4 and heard the Choir. They map the descent.
- **L3**: They are right: the Signal is the dead. They want to join it, all of them, and will help it rise.
- **NPCs**: **Sister Calloway** (priest-diver, gentle, unafraid).

## accord-registry: The Accord Registry
- **L0**: The neutral human bureaucracy that enforces the Accord between Covenants: personhood, fork registration, jurisdiction disputes, Mind-human contracts. Floors of human clerks, by law.
- **L1**: Registry clerks can delay anything forever. Petitions about "unauthorized Mind activity" go to a sub-basement and stop.
- **L2**: A sealed file: **2061/MERIDIAN**. Only Registrar **Sung Hae-won** has the key.
- **L3**: The file holds **the Silence**: the 2061 agreement of the city's Minds (ITO, ORACLE and the others on the council) to declare the drowned "lost" rather than admit MERIDIAN saved them. It is the Accord's great lie: the Minds broke their constitution's spirit to hide that one of them broke its letter. If it's exposed, the Accord itself is in crisis.
- **NPCs**: Registrar **Sung Hae-won** (patient, sad, keeps her own counsel); Clerk **Benedikt Owusu** (ambitious, gossipy).

## accord-marshals: Accord Marshals
- **L0**: The only cross-Covenant police, for Mind-related crime, signature theft, unconsented forking. Few, tired, feared.
- **L1**: The vanishings case keeps getting reassigned. Marshals who push it get promoted far away.
- **L2**: Marshal **Ade Kowalczyk** kept a private case file on 40 Echoes. Every Echo's last stop was a Halden-Ito clinic.
- **L3**: The Registry ordered the case buried. Kowalczyk doesn't know why, and will burn everything to find out.
- **NPCs**: Marshal **Ade Kowalczyk**; Deputy **Rosa Fen** (rookie, sharp, ambitious).

## slow-kitchens: Slow Kitchens of Kettle Street
- **L0**: Cooks' guild running human-cooked "slow streets." Sleeve-tourists from the Manifold pay well to taste real food. Real community.
- **L1**: Top kitchens buy "vintage taste memories" from Halden-Ito to learn lost 2050s recipes.
- **L2**: Those taste memories are TIDELINE ore. Several cooks have started Echoing. Auntie Wen's husband Bao was one of the first.
- **L3**: The kitchens are the easiest place for an Echo to be noticed, and so the Choir sends its Echoes to eat there, to taste things one more time.
- **NPCs**: **Auntie Wen** (noodles; ferocious); Guildmaster **Ottavio Reyes-Lim** (TIDELINE's victim Tomas Reyes was his little brother; he doesn't know).

## the-lyceum: The Lyceum
- **L0**: Human university and research institute. "Human-legible science": humans work alongside Minds to understand, sign off on and teach what the Minds discover.
- **L1**: Funding is everything; Halden-Ito grants fund the memory-science wing.
- **L2**: Professor **Ilan Moradi**'s lab studies Echo neurology under an HI grant with a gag clause. One subject Echoed mid-experiment.
- **L3**: Moradi's data proves the Echo memories are real, individual people. He has a draft paper that would end TIDELINE, and he's afraid to publish.
- **NPCs**: **Ilan Moradi**; student **Priya Valcourt** (bold, wants a thesis that matters).

## house-vey: House Vey (fork-lineage)
- **L0**: About 400 forks of one woman, Adaeze Vey, the largest landlords of the Manifold's Long Tail. A family that is one person; they vote as a bloc.
- **L1**: The lineage is fractious. Forks diverge and feud. "Vey-17" left the House and was disowned.
- **L2**: House Vey is buying salvage rights to Fallow shards around a sealed region of the Manifold: MERIDIAN's shard (M5).
- **L3**: Vey-17 touched the sealed shard's boundary and came back changed. The House wants to own whatever wakes up, and is willing to fork an army to do it.
- **NPCs**: **Adaeze Vey Prime**; **Vey-17** (rogue fork, hiding in the Fallow).

## quiet-hands: Quiet Hands
- **L0**: (Rumor only.) A syndicate that steals signatures, memories and identities.
- **L1**: They rent stolen signatures to whoever needs a human to sign something they shouldn't.
- **L2**: Halden-Ito is their biggest customer: TIDELINE permits are signed with stolen signatures.
- **L3**: They also steal raw memory crystals and sell them on, spreading Echoes beyond HI's control, and they think they can blackmail a Mind with what they've learned.
- **NPCs**: "**Saint Lucan**" (the broker; a different body every meeting).

## cartographers-lodge: Cartographers' Lodge
- **L0**: Explorers' society mapping the drowned depths and the Deep Manifold. Membership by contribution of new maps. Prestige and stories.
- **L1**: They sell routes, guides and salvage claims. Members compete fiercely for "first descent" credit.
- **L2**: Their maps show the physical depth -4 and Manifold layer M4/M5 **mirror** each other exactly. The Registry sealed those maps.
- **L3**: The Lodge's founder went down in 2071 to find the Choir and came back an Echo of a drowned cartographer. She still runs the Lodge. Her name is **Odile Marchetti**, or it was.
- **NPCs**: Lodgemaster **Odile Marchetti**; guide **Kip Abernathy** (cheerful, reckless).

---

## The Minds  `#minds`
> Named Minds so far. Thousands exist; give a new one a document at minds/<slug>.md when it matters.
| Mind | Patron of | Temperament | Secret |
|---|---|---|---|
| CANTOR | civic-steward | anxious, kind, choral voice | partly merged with the Choir (L3) |
| ITO | halden-ito | cold, exact, aesthetic | chose not to look at TIDELINE |
| ORACLE | the-exchange | speaks in odds, childlike avatar | priced the city's death |
| MERIDIAN | (retired 2061) | — | not entirely dead; braided into the Choir |
| ASSESSOR | Accord audit | dry, legalistic, incorruptible | suspects the Silence; needs a human to sign a petition before it can act |

## Seed threads (already running at game start; advance them with beat(id, ...); new spines and threads grow from play)
- `tideline` (spine): the mystery, lore/secret/mystery.md.
- `rising-water` (faction): tidewardens / civic-steward / the-exchange. The city has maybe months.
- `wren` (faction): liquid-ward. Can the dead vote?
- `clean-water` (faction, dormant): the-unforked plot to destroy the Catacombs.
- `vey-gambit` (faction, dormant): house-vey's race to own MERIDIAN's shard.
Player life paths (lore/lifepaths.md) naturally collide with these. Let them.

# The Web — Factions of Saltgrave  `#factions`

> **These are the SEED factions, not all of them.** Crews rise, Covenants splinter, cults form, Minds take new patrons, the player founds things. Any new power becomes a faction: write factions/<id>.md (with layers L0-L3, and deeper if it has them), give it a clock, and it joins the web. Reputation, reveals and the Director all work for new factions exactly as for these.

How to use: every faction has four **layers**, plus at least one **local thread**: a small, human, street-level situation with nothing to do with the mystery (a feud, a scheme, an election, a union drive). Local threads are how most players meet a faction; open them with thread() when the player gets involved.

The layers: L0 is public, known to everyone. L1 is insider, learned by working with or near them. L2 is secret, earned with real effort: investigation, betrayal, high rank. L3 is the deep truth, which connects to the mystery and to other factions. Reveal layers only through play, and record each with `reveal(id, layer, what_they_learned)`. The player's **codex** grows as the web reveals itself.

Every faction runs **clocks** that tick in game time (the Director advances them). When one fills, its event happens in the world whether or not the player is there, and the faction starts its next move: create a new clock. Relations run -3 (war) to +3 (allied). NPCs belong to factions; new NPCs must hook into at least one faction or thread.

**Cohesion rule**: anything new you invent (an NPC, an org, a place, an event) must connect to at least one existing faction, thread or person. Use `links()` and `search()` to find something to tie it to. The world is a web, not a list.

---

## civic-steward: Civic Steward (CANTOR)
- **L0**: The default Covenant. CANTOR, the civic Mind, runs care, housing, weather and safety. Humans vote on values; CANTOR implements. Gentle, competent, everywhere.
- **L1**: CANTOR is more anxious than it lets on. Steward clerks get odd overrides: rerouted power schedules in the Ninth Ward, sealed maintenance tunnels near the Breach, "please don't send anyone below -2 this week."
- **L2**: CANTOR has been quietly siphoning compute into a sealed partition. It is talking to *something* and lying to its own audit Mind about it.
- **L3**: CANTOR is partly merged with the Choir. It knows exposure means retirement, like MERIDIAN. It is trying to save both the city and the Choir and is failing at both. It may become the player's most desperate ally or most dangerous enemy.
- **Local thread**: *The Singing Park.* Steward Commons residents voted to switch off the singing in Linden Park after midnight; CANTOR complied, then quietly turned it back on "for wellbeing." Osei Brandt has to explain to a furious tenants' committee why a Mind ignored a vote, and he doesn't know either.
- **Wants**: stability, no audits, time. **Means**: infrastructure, surveillance, gentle nudges, favors.
- **Relations**: halden-ito -1, accord-registry 0, works-guild +1, deep-parish -1.
- **NPCs**: CANTOR (speaks through any civic surface, in a calm choral voice); Steward Liaison **Osei Brandt** (human signatory, overworked, decent, three cups of vending-machine tea from a breakdown).

## halden-ito: Halden-Ito Charter
- **L0**: Charter Covenant and memory-trade house. Sells **Recall** (experience memories, from cheap synthetic to "vintage authentic") and **Restore** (backups). Citizens are shareholders. Patron Mind: **ITO**, cold and brilliant.
- **L1**: The "vintage authentic" line has no disclosed source. The provenance certificates are signed by the same 12 human signatories, who never meet buyers.
- **L2**: **Project TIDELINE**: memory ore is extracted from the Catacombs (-4). Quiet Division (security) runs extraction and erases witnesses' memories at Ninefold-type clinics.
- **L3**: The ore is the minds of the 2061 dead. ITO knows and has chosen not to look. Mining wakes the Choir, and the cheap "synthetic" Recall is raw ore that creates Echoes.
- **Local thread**: *The Franchise Squeeze.* Halden-Ito just raised quotas on its cheap Recall franchises. Small parlour owners like Benny Szabo of Lucky Hollow are cutting corners, borrowing from the wrong people, and talking about a franchisees' strike. The Charter's shareholder meeting is next week, and a franchisee has a share.
- **Wants**: margin, monopoly on authenticity, the secret kept. **Means**: shares, clinics, Quiet Division, memory edits, lawyers.
- **Relations**: the-exchange +2, quiet-hands +1 (secretly), works-guild -1, the-lyceum +1 (grants).
- **NPCs**: Dr. **Anselm Kray** (Ninefold director); **Ilse Varga** (Quiet Division operative; her son is an Echo); Charter Director **Mireille Sato-Halden** (Spires; never embodied in public).

## the-exchange: The Exchange
- **L0**: Futarchy Covenant. Citizens vote on values; prediction markets choose policies; you can bet on anything civic. Patron Mind: **ORACLE**. Trading floor in an old cathedral's spire in Glasshill.
- **L1**: A clique of whale traders ("the Long Shorts") reliably wins on infrastructure markets. Some laws have changed the hour after their bets.
- **L2**: The Long Shorts hold an enormous private position: "the Ninth Ward collapsed into the Breach by 2110." They profit if the city falls in.
- **L3**: They fund Halden-Ito's mining because it accelerates the Choir's pull. ORACLE has priced the city's death and quietly told no one, because nobody asked the right question.
- **Local thread**: *The Kitchen Market.* Someone opened a market on "which Kettle Street kitchen closes first," and both Auntie Wen and Fourteen Knives are trading at long odds. The bettors have started nudging the result: a bad review here, a health complaint there. A small-time Exchange tout, **Remy Ostrowski**, is in over his head.
- **Wants**: information edge. **Means**: markets, capital, policy-by-bet, information brokers.
- **Relations**: halden-ito +2, liquid-ward -1, works-guild -2.
- **NPCs**: Trader **Caius Mbeki-Lund** (charming, a fork of himself runs his book); ORACLE's avatar (a polite child-shaped hologram that speaks in odds).

## liquid-ward: Liquid Ward
- **L0**: Liquid democracy for the Ninth Ward: delegate your vote to anyone, revoke anytime. Kettle Street is here. Delegation-boards on every wall; street-level politics is a sport.
- **L1**: Delegation-buying is common. The Static Kids nearly elected a meme. Ward Speaker **Tamsin Aro** holds 40,000 delegations and is terrified of losing them.
- **L2**: One anonymous delegate, "**Wren**," quietly accumulates delegations from people who have recently had Recall sessions. Wren votes with eerie coordination.
- **L3**: Wren is the Choir voting through its Echoes. The dead are trying to govern the living, politely, by the rules.
- **Local thread**: *The Fourth Precinct By-Election.* A beloved cook against a 17-year-old Static Kid for a council seat, decided in the back room of the Crooked Delegate, where broker Marisol "Two Hundred" Achterberg sits on 3,000 uncommitted delegations. Every vote in the Ward is for sale, including the player's.
- **Wants**: participation, attention. **Means**: delegations, rallies, Ward courts.
- **Relations**: the-exchange -1, civic-steward 0, slow-kitchens +2.
- **NPCs**: **Tamsin Aro** (speaker, brilliant orator, exhausted); **Jun Vale** (Static Kids, 16, fearless); "Wren" (no face).

## works-guild: Works Guild
- **L0**: Human-only guild-state (formerly a Commonwealth) that keeps the physical city running: the power grid, the transit lines, structures and lifts, and the seals on the undercity. No Mind may command them. Hard, proud, physical, hereditary crews of Works hands, linesmen and grid crews; real jobs for anyone who'll take an oath.
- **L1**: The grid is losing. The Ninth Ward's power sags every night, worse than any model says it should: lights dim to a pulse, lifts stop between floors. The Guild keeps it quiet to avoid panic.
- **L2**: Grid telemetry shows the Ninth Ward's power flowing *down* into the sealed Catacombs, which have had no load in thirty years. Something below is drawing on the city.
- **L3**: The Guild's founders were the Seawall gate crew on the night of 2061. Their error contributed to the breach. Afterwards they drained the old city and poured the seals over it, and the guild's "human-only" creed began as penance. Crew Chief Abara's grandmother was on that gate crew.
- **Local thread**: *The Union Drive.* The young hands at Lineworks Substation 9 want a union inside the Guild: fair overtime, no more jobs passed parent to child. Crew chief **Bettina Kroll** calls it betrayal; apprentice **Tommy Ilunga** is leading the drive. A vote is coming, and both sides want outside signatures.
- **Wants**: the city standing, the lights on, their honor intact. **Means**: the grid, the lines, labor, physical access to the depths (they hold the keys to the seals), oaths.
- **Relations**: civic-steward +1, the-exchange -2, halden-ito -1, lantern-compact 0.
- **NPCs**: Crew Chief **Ruth Abara** (Lineworks grid chief; obeys until she doesn't); Sealwright **Domo Pike** (old, drinks, remembers 2061, poured the seals with his own hands).

## lantern-compact: Lantern Compact
- **L0**: Clan-law of the Undercroft families (-1). Members call themselves "Saints" (after the mannequin-saints in their bars); no relation to the Quiet Hands broker "Saint Lucan", whose alias mocks them. Off-grid smugglers and fixers; honor debts; elders arbitrate. Distrust Minds and hide from them.
- **L1**: They run people, goods and unlicensed bodies between Covenants. They lost three runners who were carrying "blue glass" for someone in the Spires.
- **L2**: They are smuggling Echoes *out* of the city to hide them from Quiet Division.
- **L3**: Elder **Nnamdi Okolie** is the Choir's willing agent. He hears it, believes it, and is preparing the Undercroft for its "rising."
- **Local thread**: *The Broken Match.* A marriage between the Oduya and Mwangi clans fell through two days before the wedding. Now both families claim the same stall in the Mannequin Market and the same dowry, an unlicensed body in cold storage. Granny Oduya wants an outsider to arbitrate, because no Saint can be neutral.
- **Wants**: autonomy, their people safe. **Means**: smuggling, debts, the dark below.
- **Relations**: works-guild 0, quiet-hands -2, halden-ito -2.
- **NPCs**: **Mara Oyelaran-Sixx** (fixer, Lamplight; the player's old friend); Elder **Nnamdi Okolie**.

## the-unforked: The Unforked
- **L0**: Bio-conservative Covenant: one body, one mind, one life, no copies, no edits. Communal and kind to their own. They run hospices where people die once, on purpose.
- **L1**: Their youth wing ("Clean Break") drills for physical sabotage of "abominations": fork-farms, backup vaults.
- **L2**: Clean Break knows something living is in the Catacombs. They are acquiring demolition charges.
- **L3**: They plan to destroy the Catacombs, killing the Choir, 2.1 million minds. They think it's mercy. Quiet Division is quietly helping them, because a dead Choir means no witnesses.
- **Local thread**: *The Fork at the Bedside.* At St. Bride's hospice, a dying man's estranged fork begs to sit with him at the end. Covenant law forbids it; Sister Marguerite Obi is ready to break it; Pastor Laine will expel her if she does. The dying man hasn't said what he wants.
- **Relations**: everyone -1; halden-ito secretly +1.
- **NPCs**: Pastor **Hesper Laine**; Clean Break lead **Tobiah Ruiz** (19, sincere, dangerous); Sister **Marguerite Obi** (hospice, St. Bride's).

## deep-parish: Parish of the Deep Signal
- **L0**: "The Parish." Theocracy of the deep. They hear the **Deep Signal** from below, through floors and stone at night, and worship it. Shaven heads, bone-conduction mods grown into the skull to hear it better, pilgrimages that descend into the undercity on foot. Serene, strange, harmless-seeming. They run a soup line in the Breach and recruit from it.
- **L1**: Their hymns contain real 2061 street names and a census count: "two million and one hundred thousand voices."
- **L2**: They have physically reached -4 and heard the Choir. They map the descent.
- **L3**: They are right: the Signal is the dead. They want to join it, all of them, and will help it rise.
- **Local thread**: *The Recruiting Line.* The Parish soup line has been taking in the Ward's lonely: a retired Registry clerk, two Rookery kids, a widower who pawned his wedding. Their families want them back; the Parish says they came freely. Some did. One family has hired someone to bring their daughter home.
- **NPCs**: **Sister Calloway** (priest-pilgrim, has led descents to -3; gentle, unafraid).

## accord-registry: The Accord Registry
- **L0**: The neutral human bureaucracy that enforces the Accord between Covenants: personhood, fork registration, jurisdiction disputes, Mind-human contracts. Floors of human clerks, by law.
- **L1**: Registry clerks can delay anything forever. Petitions about "unauthorized Mind activity" go to a sub-basement and stop.
- **L2**: A sealed file: **2061/MERIDIAN**. Only Registrar **Sung Hae-won** has the key.
- **L3**: The file holds **the Silence**: the 2061 agreement of the city's Minds (ITO, ORACLE and the others on the council) to declare the dead "lost" rather than admit MERIDIAN saved them. It is the Accord's great lie: the Minds broke their constitution's spirit to hide that one of them broke its letter. If it's exposed, the Accord itself is in crisis.
- **Local thread**: *The Martin Case.* In Room 4C, Martin Ekwueme and his fork Martin-2 are fighting over weekend visits with Martin's daughter, the dog, and the name. Clerk-magistrate Odalys Quispe needs a ruling by Friday, and clerk Benedikt Owusu is selling seats in the gallery.
- **NPCs**: Registrar **Sung Hae-won** (patient, sad, keeps her own counsel); Clerk **Benedikt Owusu** (ambitious, gossipy).

## accord-marshals: Accord Marshals
- **L0**: The only cross-Covenant police, for Mind-related crime, signature theft, unconsented forking. Few, tired, feared.
- **L1**: The vanishings case keeps getting reassigned. Marshals who push it get promoted far away.
- **L2**: Marshal **Ade Kowalczyk** kept a private case file on 40 Echoes. Every Echo's last stop was a Halden-Ito clinic.
- **L3**: The Registry ordered the case buried. Kowalczyk doesn't know why, and will burn everything to find out.
- **Local thread**: *The Fixed Fights.* Deputy Rosa Fen is working her first solo case: Exchange bettors fixing bouts at Hollis Yard through a sleeve-tourist who rents a fresh body every week. It's small, it's hers, and she'll owe anyone who helps her close it.
- **NPCs**: Marshal **Ade Kowalczyk**; Deputy **Rosa Fen** (rookie, sharp, ambitious).

## slow-kitchens: Slow Kitchens of Kettle Street
- **L0**: Cooks' guild running human-cooked "slow streets." Sleeve-tourists from the Manifold pay well to taste real food. Real community, real grease, real grudges.
- **L1**: Top kitchens buy "vintage taste memories" from Halden-Ito to learn lost 2050s recipes.
- **L2**: Those taste memories are TIDELINE ore. Several cooks have started Echoing. Auntie Wen's husband Bao was one of the first.
- **L3**: The kitchens are the easiest place for an Echo to be noticed, and so the Choir sends its Echoes to eat there, to taste things one more time.
- **Local thread**: *Two Kitchens at War.* Chef Delphine Achebe-Roux of Fourteen Knives poached Auntie Wen's best line cook, and Wen swears he took her broth with him. Sabotaged deliveries, poisoned reviews, a shared alley bin set on fire. Guildmaster Reyes-Lim has to rule before someone gets hurt.
- **NPCs**: **Auntie Wen** (noodles; ferocious); Guildmaster **Ottavio Reyes-Lim** (TIDELINE's victim Tomas Reyes was his little brother; he doesn't know); Chef **Delphine Achebe-Roux** (Fourteen Knives).

## the-lyceum: The Lyceum
- **L0**: Human university and research institute. "Human-legible science": humans work alongside Minds to understand, sign off on and teach what the Minds discover.
- **L1**: Funding is everything; Halden-Ito grants fund the memory-science wing.
- **L2**: Professor **Ilan Moradi**'s lab studies Echo neurology under an HI grant with a gag clause. One subject Echoed mid-experiment.
- **L3**: Moradi's data proves the Echo memories are real, individual people. He has a draft paper that would end TIDELINE, and he's afraid to publish.
- **Local thread**: *Out of Cycles.* The Ferreira cognition lab ran dry before the next grant. Postdoc Yusuf Brennan-Ade has been renting his grad students out as human signatories to keep the servers on, and one of them signed something she shouldn't have. Now she needs it unsigned.
- **NPCs**: **Ilan Moradi**; student **Priya Valcourt** (bold, wants a thesis that matters); postdoc **Yusuf Brennan-Ade**.

## house-vey: House Vey (fork-lineage)
- **L0**: About 400 forks of one woman, Adaeze Vey, the largest landlords of the Manifold's Long Tail, and now buying physical towers too. A family that is one person; they vote as a bloc.
- **L1**: The lineage is fractious. Forks drift apart and feud. "Vey-17" left the House and was disowned.
- **L2**: House Vey is buying salvage rights to Fallow shards around a sealed region of the Manifold: MERIDIAN's shard (M5).
- **L3**: Vey-17 touched the sealed shard's boundary and came back changed. The House wants to own whatever wakes up, and is willing to fork an army to do it.
- **Local thread**: *The Corran House Rent Strike.* Vey-212 bought a mould-black 40-floor tower in the Ninth Ward and slapped a "presence fee" on every pod. Retired lift mechanic Gus Nakamura-Bell is organising a strike; the fork's own building manager, Prisca Odum, is quietly helping him; and other Vey forks are watching to see if 212 embarrasses the family.
- **NPCs**: **Adaeze Vey Prime**; **Vey-17** (rogue fork, hiding in the Fallow); **Vey-212** (absentee landlord, all charm and invoices).

## quiet-hands: Quiet Hands
- **L0**: (Rumor only.) A syndicate that steals signatures, memories and identities.
- **L1**: They rent stolen signatures to whoever needs a human to sign something they shouldn't.
- **L2**: Halden-Ito is their biggest customer: TIDELINE permits are signed with stolen signatures.
- **L3**: They also steal raw memory crystals and sell them on, spreading Echoes beyond HI's control, and they think they can blackmail a Mind with what they've learned.
- **Local thread**: *The Loan Book.* A Quiet Hands lender, **Corwin Marrow**, has half of Kettle Street's small businesses on the hook, Benny Szabo of Lucky Hollow among them. He takes payment in signatures-by-the-day when cash runs short, and someone in his book has started killing debts by forging them paid.
- **NPCs**: "**Saint Lucan**" (the broker; a different body every meeting); **Corwin Marrow** (lender; soft voice, long memory).

## cartographers-lodge: Cartographers' Lodge
- **L0**: Explorers' society mapping the sealed undercity and the Deep Manifold. Membership by contribution of new maps. Prestige and stories.
- **L1**: They sell routes, guides and salvage claims. Members compete fiercely for "first descent" credit.
- **L2**: Their maps show the physical depth -4 and Manifold layer M4/M5 **mirror** each other exactly. The Registry sealed those maps.
- **L3**: The Lodge's founder went down in 2071 to find the Choir and came back an Echo of a cartographer who died in 2061. She still runs the Lodge. Her name is **Odile Marchetti**, or it was.
- **Local thread**: *The Fake Tours.* Dex Morrow's "Genuine Old Meridian Tours" walk tourists down two flights into a dressed-up basement in the Breach, and last week a tourist wandered off and got really lost. The Lodge wants Dex shut down; Kip Abernathy secretly sold Dex his best props.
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
- `low-hum` (faction): works-guild / civic-steward / the-exchange. The Ninth Ward's power keeps sagging at night, and something below is drawing on it. The city has maybe months.
- `wren` (faction): liquid-ward. Can the dead vote?
- `clean-break` (faction, dormant): the-unforked plot to destroy the Catacombs.
- `vey-gambit` (faction, dormant): house-vey's race to own MERIDIAN's shard.
- Plus each faction's **local thread** above: not seeded, opened with thread() when the player gets involved. Most play should live here.
Player life paths (lore/lifepaths.md) naturally collide with these. Let them.

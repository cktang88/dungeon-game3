# Life Paths: Becoming Anyone in Saltgrave  `#lifepaths`

> Reference for the career planner and the DM. **This is not a menu.** Grep it for inspiration: a seed (`#seed-undercity-explorer`), a domain (`#domain-craft`), hybrids (`#hybrid`), playstyles (`#playstyle`) or a system (`#branches`, `#downtime`, `#assets`, `#heat`, `#renown`, `#complications`, `#new-path`).
> Tone: post-cyberpunk 2100. No neon, chrome, megacorp goons or hacker slang. The Minds cannot rule, so humans are paid for **signature, presence, provenance, taste and trust**. Money is **cycles** (cyc). Ground every job in bodies, grime, food, rent, debt, love and fear: a named person, a price, a smell.
> Faction ids match lore/factions.md. Never spoil the mystery: call it **the TIDELINE thread** or **the vanishings and Echoes**. Mystery detail lives in lore/secret/.

---

## 1. How careers work  `#careers` `#branches`

**Positions, not ranks** (record shape below is illustrative). The player has a **position**: a free-form title, an employer or patron (if any), and a daily wage. They also have a few **open branches** (usually 2-4), which are directions they could grow next, and each branch has one concrete milestone. Nobody climbs a fixed ladder. Titles are whatever the story made them: "Night pot-washer who knows every fence on Kettle Street" is a fine position.
```
position { title: "Line cook, runs banned saffron on the side", employer: "slow-kitchens", wage: 55 }
branch   { direction: "Own the pass", title: "station chef", wage: 80, milestone: "cook the guild tasting and have a regular ask for you by name", fits: "line-cook" }
branch   { direction: "Lantern supplier", title: "Lantern-side runner", wage: 70, milestone: "complete a three-jurisdiction run without the kitchen knowing", fits: "smuggler" }
```
When a milestone is played, call grow(branchId): it moves the position and triggers a background re-plan. When the player heads somewhere unlisted, call branch({direction, title, milestone, wage, fits}). Seeds and factions are inspiration, not fields.

**Milestones are scenes.** A branch closes when the player *plays* its milestone: a case solved, a dish praised, a descent survived, a vote won. Never "work 30 days". When a milestone lands, update the position (new title, new wage, maybe a new patron), then **re-plan fresh branches from where the player actually is**, not from where a seed said they'd be. Drop branches the player ignored for a long time; the world moved on.

**Follow the player.** Whatever they keep doing *is* their career. If a marshal spends every evening preaching at the Lineworks gate, offer a branch that fuses the two ("the cop who preaches") rather than nagging them back to the station. Hybrids are the norm, not the exception: a cook who smuggles, a clerk who forges, an undercity explorer who prays, a fork-wrangler running for Ward delegate. At least one branch in each re-plan should be a **hybrid** or a **left turn**, and at least one should deepen what they're already good at.

**Read playstyle.** Watch the last few sessions for signals (a seed list; name new ones): *violent, social, sneaky, builder, scholarly, spiritual, entrepreneurial, explorer*. Weight new branches toward the dominant signal and keep one branch for the second signal. See section 3.

**Legality.** Any path can tilt **legal**, **gray** (legal under some Covenants, not others) or **criminal** (illegal under the Accord). Gray is where most of the interesting money is. Let the player slide along this axis through choices, not through picking a "criminal path".

**Wage bands (rough guide only).** The Dividend (~20 cyc/day, pod, food, care) never stops, so careers are about status, access, cycles and meaning. Human-required legal work pays roughly:
- *starting out* 10-40 · *trusted* 40-110 · *established, can work alone* 100-200 · *leads others or owns something* 180-350 · *shapes a faction* 300-500 · *city-famous* 450+, mostly paid in assets, favor and signature value.
Gray and criminal work pays lumpier: big scores, long dry spells, plus heat. Asset income (section 1b) often outgrows wages at the top.

**Mystery intersection: every road brushes the web, if the player wants it to.** Within two or three milestones a career should have put the player in a room with at least two faction ids. The TIDELINE thread is opt-in: each domain's seam is a door the player may notice and open, never one you push them through. Natural seams: Recall clinics, the hum, the sealed levels, the Ninth Ward's sagging grid, the vanished, sealed files, odd Manifold hosts. Each domain below lists its seam; it shows up as texture, and only becomes a lead when the player asks about it. Use the Three Clue Rule (lore/design-principles.md).

**Inventing a path on the fly `#new-path`.** The player wants to be a heron-keeper, a lift-whisperer or a debt-poet? Build a seed in the same shape as section 2: fantasy line, two ways in near Kettle Street, 3-5 branches, a hybrid, factions, a 2100 twist. Then ask: *when a Mind could do this better, why does a human still get paid?* The answer is usually one of signature, presence, provenance, taste or trust (or a new reason play discovers). Name one NPC with a faction tie. Save the seed as careers/<slug>.md with write() so it stays consistent.

**Falling is a story too.** Revoked delegations, a guild knife taken back, a cancelled Covenant membership. Re-plan from the wreckage and always leave a way back, at a price.

### 1a. Downtime and time-skips  `#downtime`
`downtime(days, activity)` pays the Dividend, wages and asset income and ticks faction clocks; YOU then roll one complication (d20, `#complications`) per 7 days (at least one per skip) and apply it, and stop early when a complication becomes a scene. Cap a skip at about 30 days unless the player insists; rivals act and clocks tick meanwhile. Downtime can *set up* a milestone but never completes one.

| Activity | Per week | Tie-in |
|---|---|---|
| Work the position | wage × days; a milestone hook appears | boss, guild, colleagues |
| Moonlight a side branch | about half its wage | divided loyalties |
| Train / study | a skill, or clear a branch prerequisite | the-lyceum, mentors |
| Run assets | collect income; settle one upkeep problem | staff, tenants, forks |
| Network / carouse | +1 standing in one place or faction; a rumor | Kettle Street, Glasshill |
| Lie low | heat -1 in one jurisdiction; no income | Lantern safehouses |
| Investigate | one lead on an open thread | archives, sources |
| Recover | heal injuries and stress | carers, the Parish |
| Dive the Manifold / scout the depths | small finds, 50-300 cyc salvage, map fragments | house-vey, cartographers-lodge |
| Build (shard, business, faith, crew) | +1 segment on its progress clock | depends on the path |

### 1b. Assets and money  `#assets` `#money`
Income is **wage** (days worked), **asset income** (daily, working or not) and **lumps** (jobs, deals, heists, grants). Upkeep (roughly 10-30% of income) is recorded as lower or negative asset income; skipped upkeep becomes a complication. Debt accrues 1%/day interest; each restore() adds 1,500 × restores to debt and wakes the player at Ninefold. Big purchases (a sleeve, an authentic memory, a board seat) are scenes.
- **Stall** 500-2,000 cyc → 20-60/day; guild dues, three Covenants' inspectors.
- **Kitchen, clinic or studio** 5,000-20,000 → 80-250; needs a human license-holder present.
- **Manifold shard** 2,000+ plus rent → 10-500; compute rent, griefers, residents who vote.
- **Delegation block** earned (buying is a crime) → influence, not cycles; revocable overnight.
- **Crew or followers** earned in scenes → 10-200 share or alms; loyalty checks, must be led and protected.
- **Real land** 5,000-50,000 → 20-300 rent; status; mould, squatters, settling foundations.
- **Forks** 1,500 each → 30-80 per working fork; they negotiate their own share.
- **Route** (smuggling, guiding) earned by running it → 40-250; heat and rivals.
- **Mind favor** earned → no cycles; spend it as an introduction, a grant or a warning.
- **Laundering `#laundering`**: over 200 cyc/week of dirty income raises Accord heat 1. Wash it through a front (lose 15%), a Long Tail shard economy (25%, slow) or Lantern honor-banking (10%, and you owe a clan).
- **Renting your signature** pays 50-500 per use and is gray to criminal; every signature leaves a document that can come back.

### 1c. Heat, reputation, renown  `#heat` `#reputation` `#renown`
- **Heat 0-5 per jurisdiction** (each Covenant id, plus **Accord**, enforced by accord-marshals): 0 unknown · 1 noticed · 2 watched · 3 warrant · 4 hunted · 5 expelled (Accord 5: sealed-trial summons). Decay is manual: heat(j, -1) per 14 quiet days; a favor, bribe or advocate cuts one level once per case.
- **Overlap**: one street can sit under three Covenants; crimes are judged by victim's, perpetrator's and place's law, and gaps are exploitable. Lantern law is honor-debt (inherited), Works Guild law is labor-day fines, Parish law is penance, Exchange law sells you the fine. Civic Steward rarely arrests: at heat 3+ CANTOR's agents politely persuade your friends, landlord and boss to step away.
- **Accord crimes** (signature theft, unconsented forking or mind-reading, memory theft, influence-laundering, kidnapping-for-signature) go straight to Accord heat.
- **Standing -3 to +3** with each faction (rep(id, delta)); districts don't carry separate standing, so use the faction that runs them. A ±2 swing leaks 1 to allied factions within a week. **Provenance** (how far people trust your claims; track it in player.flags or NPC memories when it matters) it multiplies the price of your work, memories and testimony. **Mind regard** is tracked per named Mind.

| Renown | Who knows you | Unlocks | Costs |
|---|---|---|---|
| 0+ Nobody | nobody | anonymity | no credit, no doors |
| 10+ Local | your block | stall credit, a regular table | gossip |
| 30+ Known | district and trade | recruiters, invitations, bigger branches | rivals notice; heat sticks |
| 70+ Notable | the city | faction leaders, a Mind's attention, press | blackmailers, signature thieves |
| 150+ Powerful | Covenants, some Minds | negotiating law, sponsoring others | kidnapping-for-signature, forks impersonating you |
| 300+ Legendary | the city and the Manifold; you can change what Saltgrave is | Minds court you, your memories sell | no privacy; every act is politics |

Renown thresholds are the engine's (renown(n, why) adds points). Tiers are a seed: past 300 every doubling is a new tier; name it with register('tiers', {id, name, desc, meta:{min}}). The <director> brief shows the current tier.

As renown rises, competing offers arrive in the same week, gifts come with strings (a fork, a better sleeve, a shard), friends ask for money, the press digs into the missing three days, and, if the player has been digging into the TIDELINE thread, it starts coming to them instead of the other way round. If they haven't, it stays somebody else's story.

### 1d. Complications (d20)  `#complications`
| d20 | Complication |
|---|---|
| 1 | A rival moves on your job or asset; respond or lose a week's income |
| 2 | A faction leader asks a favor that costs standing elsewhere |
| 3 | An old contact in trouble asks for shelter |
| 4 | Heat +1 where you've been careless |
| 5 | A lead on the vanishings and Echoes turns up somewhere unexpected |
| 6 | Windfall of 1d6 × 20 cyc, with a hidden string |
| 7 | Injury, illness or a Recall side effect costs 2-4 days |
| 8 | A Mind sends a courteous message asking for a meeting |
| 9 | Blackout: a Ward grid trips, lifts stop between floors, the Breach sheds a ledge; streets close for 2 days |
| 10 | Your signature appears on something you never signed |
| 11 | A fork, crewmate or employee wants a raise or independence |
| 12 | A Covenant vote changes a law your work depends on |
| 13 | A sleeve-tourist whale arrives: a huge tip or huge trouble |
| 14 | An inspector, auditor or marshal visits |
| 15 | Someone you know vanishes; their friends ask you to look |
| 16 | A romance or friendship deepens and wants more of your time |
| 17 | A small, strange memory surfaces from your missing three days |
| 18 | A competitor offers to merge, buy or partner |
| 19 | The hum is louder; animals act oddly near the Breach |
| 20 | Clean week, full pay, and a milestone opportunity appears |

---

## 2. Seed library  `#seeds`

Each seed lists: a fantasy line, **In** (two ways in for a nobody near Kettle Street), **Grows** (branches it can become), **Hybrid**, **Factions**, and **2100** (why it isn't an anachronism). Mix freely; seeds are starting points.

### Kitchens & Craft  `#domain-craft`
*Seam:* top kitchens buy "vintage taste memories", and some regulars order dishes nobody alive should remember.
#### Line cook  `#seed-line-cook` `#domain-craft`
*Feed people with your hands, where food is free and yours is art.*
- **In:** scrub pots for 15 cyc a night at the kitchen beside Ninefold, where the sous-chef Dario steals tips; win a Kettle Street street-bowl cook-off (entry 10 cyc, prize a month's stall rent).
- **Grows:** station chef with a dish of your own; owner of a kitchen; guild knife-holder; blackout-night fire cook for the whole street; private chef to a Spires house.
- **Hybrid** `#hybrid`: + `#seed-smuggler` (banned-ingredient runner); + `#seed-memory-curator` (recipe archivist).
- **Factions:** slow-kitchens, halden-ito, lantern-compact, liquid-ward.
- **2100:** diners taste through rented sleeves; a human regular's praise outweighs any Mind's review.

#### Forager  `#seed-forager` `#domain-craft`
*Harvest the wild city: tower forests, rooftop figs, herons' eggs, Breach mushrooms.*
- **In:** sell Breach ink-caps to Auntie Wen at 4 cyc a basket (she haggles to 3); follow a tool-otter to a floor-60 mushroom wood a squatter family already claims.
- **Grows:** licensed supplier to the guild; tower-forest guide; Breach rubble-gleaner; rewilding warden; wild-ferment specialist.
- **Hybrid** `#hybrid`: + `#seed-undercity-explorer` (Undercroft gleaner); + `#seed-naturalist`.
- **Factions:** slow-kitchens, civic-steward, works-guild, lantern-compact.
- **2100:** half the "wild" species are Mind-designed and patented; knowing which you may pick is the trade.

#### Fermenter  `#seed-fermenter` `#domain-craft`
*Make slow things (vinegar, miso, fig wine) that no fabber can rush.*
- **In:** inherit a crock of starter from a dying Lineworks aunt, and her landlord's claim on the crock; brew 2-cyc rotgut for an Undercroft drinking den run by one-eyed Pell.
- **Grows:** house brewer for a kitchen; Undercroft distiller (gray); provenance cellar-master; culture-keeper for lost 2050s strains.
- **Hybrid** `#hybrid`: + `#seed-smuggler` (Covenant-banned spirits); + `#seed-rite-maker` (sacramental wine).
- **Factions:** slow-kitchens, lantern-compact, the-unforked, the-exchange (vintage futures).
- **2100:** aging is the one thing abundance can't fake; a jar's real years are its price.

#### Maker  `#seed-maker` `#domain-craft`
*Carve, weave, forge or sew real objects that a human really made.*
- **In:** carve spoons from Undercroft furniture oak and sell them signed at a Commons market, 12 cyc each; mend a moth-eaten real-wool coat from a Spires attic for a butler who wants it back before his employer notices.
- **Grows:** master of one craft; restorer of pre-Takeoff objects; provenance workshop owner; teacher with a waiting list; maker of sacred or political objects.
- **Hybrid** `#hybrid`: + `#seed-provenance-notary`; + `#seed-forger` (the same skills, aimed the other way).
- **Factions:** slow-kitchens, the-exchange, house-vey, the-unforked.
- **2100:** fabbers copy anything perfectly for free; buyers pay for witnessed making, sometimes streamed hour by hour as proof.

#### Creature-wright  `#seed-creature-wright` `#domain-craft`
*Raise, train and mend the grown tool-animals that keep the city running.*
- **In:** nurse a lame latch-otter back to work for a lift crew that pays in noodles; muck out a Steward Commons drone-heron roost, 18 cyc a shift and the smell stays for days.
- **Grows:** handler for a Works Guild grid crew; breeder with registered lines; vet to uplifted animals; trainer of creatures for heists.
- **Hybrid** `#hybrid`: + `#seed-animal-advocate`; + `#seed-thief` (otters open latches for treats).
- **Factions:** civic-steward, works-guild, lantern-compact, accord-registry.
- **2100:** maintenance is grown, not built; a sick otter can stop a lift line faster than a broken part.

#### Host  `#seed-host` `#domain-craft`
*Run a guesthouse, pod-hotel or bathhouse for people tasting a real body for the weekend.*
- **In:** rent your pod to a sleeve-tourist for 30 cyc a night and sleep on a friend's floor; sweep and pour tea at a Kettle Street bathhouse where the owner, Madam Oyelaran, is three months behind on rent.
- **Grows:** innkeeper; whale-wrangler for rich tourists; bathhouse owner and neutral meeting ground; first-night guide to bodies.
- **Hybrid** `#hybrid`: + `#seed-fixer` (the back room); + `#seed-sleeve-tailor`.
- **Factions:** slow-kitchens, liquid-ward, lantern-compact, halden-ito.
- **2100:** guests forget how to wear a body; you teach them to sleep, eat, sweat and get a hangover.

### Law, Order & Violence  `#domain-law`
*Seam:* missing-persons cases get filed as "voluntary Manifold emigration", and they cluster.
#### Marshal  `#seed-marshal` `#domain-law`
*Enforce the Accord across streets that sit under three Covenants at once.*
- **In:** serve as deputized witness at the Kettle Street marshal post, 20 cyc a shift and bad coffee; report a crime and get leaned on as an informant by Sergeant Abeje, who wants a transfer out.
- **Grows:** cross-line detective; fork-crime specialist; missing-persons investigator; internal affairs; liaison who polices Minds' human agents.
- **Hybrid** `#hybrid`: + `#seed-priest` (the cop who preaches); + `#seed-signature-broker` (on the take).
- **Factions:** accord-marshals, accord-registry, civic-steward, quiet-hands, lantern-compact.
- **2100:** an arrest can evaporate mid-stride when a suspect crosses a jurisdiction line.

#### Bodyguard  `#seed-bodyguard` `#domain-law`
*Keep signatures, and the bodies attached to them, from being taken.*
- **In:** walk a nervous Registry clerk home after dark; mind a drunk sleeve-tourist for one night.
- **Grows:** close protection for a Spires family; security for a Mind's envoy; head of a small guard firm; counter-kidnapping specialist.
- **Hybrid** `#hybrid`: + `#seed-consent-witness`; + `#seed-pit-fighter`.
- **Factions:** house-vey, accord-registry, halden-ito, quiet-hands.
- **2100:** the commonest serious crime is kidnapping-for-signature; you guard a pen as much as a person.

#### Pit fighter  `#seed-pit-fighter` `#domain-law`
*Real violence is rare, so real fighting is spectacle, ritual and honor.*
- **In:** win a bare-knuckle bout on an Undercroft rooftop (purse 40 cyc, the house takes 10); stand second in a Lantern honor-duel.
- **Grows:** Undercroft champion; honor-duel arbiter; combat teacher to the Anchored; enforcer; stunt performer for "nothing faked" shows.
- **Hybrid** `#hybrid`: + `#seed-performer`; + `#seed-fixer` (enforcer).
- **Factions:** lantern-compact, works-guild, the-exchange (betting), the-unforked.
- **2100:** consent forms in triplicate; Restore takes the sting off death, and unconsented death is still a monstrous crime.

#### Skip-tracer  `#seed-skip-tracer` `#domain-law`
*Find people who skipped on debts, contracts or Covenants.*
- **In:** track down a stallholder's runaway apprentice for 25 cyc and a bowl; collect a Lantern debt without bloodshed.
- **Grows:** bail and bond hunter; honor-debt collector; Covenant-exit enforcer; finder of the vanished.
- **Hybrid** `#hybrid`: + `#seed-fork-wrangler`; + `#seed-inquiry-agent`.
- **Factions:** lantern-compact, the-exchange, accord-marshals, house-vey.
- **2100:** your quarry may have changed sleeves, forked, or uploaded at 50× speed; faces mean nothing.

#### Advocate  `#seed-advocate` `#domain-law`
*Speak for people in courts that need a human voice.*
- **In:** help a neighbor argue a fine in the Ward court; draft a Lantern debt-settlement on a napkin.
- **Grows:** cross-Covenant litigator; fork-personhood counsel; Accord hearing advocate; public defender for people with memory gaps; arbiter whose verdicts others sign.
- **Hybrid** `#hybrid`: + `#seed-clerk`; + `#seed-agitator`.
- **Factions:** accord-registry, liquid-ward, house-vey, halden-ito.
- **2100:** a Mind can draft a flawless brief in a second; courts still need a human who will stand behind it.

#### Inquiry agent  `#seed-inquiry-agent` `#domain-law`
*Private investigator for questions nobody official will ask.*
- **In:** take a case from a noodle stall; ask around after your own missing three days.
- **Grows:** missing-persons specialist; provenance investigator; insurance and Restore-fraud detective; agent for a Mind that can't legally read minds.
- **Hybrid** `#hybrid`: + `#seed-journalist`; + `#seed-mind-whisperer`.
- **Factions:** accord-marshals, halden-ito, quiet-hands, liquid-ward.
- **2100:** humans can lie to Minds; the job is reading people the old way.

### Crime & the Gray  `#domain-gray`
*Seam:* stolen signatures and memories pass through the same few hands, and some cargo moves down, not up.
#### Thief  `#seed-thief` `#domain-gray`
*Steal what is real, signed or remembered.*
- **In:** a tourist leaves a "vintage authentic" memory ampoule on a Kettle Street table; lift a familiar's key from a drunk Glasshill artist.
- **Grows:** second-story worker in the Spires; Holdings shard burglar; memory thief; heist planner; thief Minds hire to rob other Minds.
- **Hybrid** `#hybrid`: + `#seed-maker` (who knows real from fake); + `#seed-fallow-salvager`.
- **Factions:** quiet-hands, lantern-compact, halden-ito, accord-marshals.
- **2100:** steal a memory and you live through someone else's wedding; sometimes the owner finds you in it.

#### Smuggler  `#seed-smuggler` `#domain-gray`
*Move goods across lines that exist only because people agreed to them.*
- **In:** carry real saffron one Covenant bans, 60 cyc a run; deliver a sealed ampoule uptown for an Undercroft market dealer who never gives her name.
- **Grows:** freight-cart boss; route-holder through the Dead Metro; people-smuggler in rented sleeves; quiet supplier Covenants depend on.
- **Hybrid** `#hybrid`: + `#seed-line-cook`; + `#seed-freight-hauler`.
- **Factions:** lantern-compact, quiet-hands, works-guild, accord-marshals.
- **2100:** a vote can move a jurisdiction line while you're mid-run.

#### Fixer  `#seed-fixer` `#domain-gray`
*Know everyone, owe everyone, and make problems disappear.*
- **In:** remind a kitchen owner of an honor debt for a Lantern runner; win a dead man's protection route at cards.
- **Grows:** debt-runner; clan voice; broker between rival syndicates; patron of the Undercroft that Covenants negotiate with.
- **Hybrid** `#hybrid`: + `#seed-host`; + `#seed-delegate`.
- **Factions:** lantern-compact, quiet-hands, accord-marshals, works-guild.
- **2100:** your leverage isn't cycles, which everyone has; it's who will sign, testify or forget for you.

#### Signature broker  `#seed-signature-broker` `#domain-gray`
*Rent out human hands to whoever needs something signed.*
- **In:** sign a stranger's lease for 50 cyc, no questions; introduce a broke friend to a buyer.
- **Grows:** stable-keeper of signers; specialist in "clean" signatures; double agent for the marshals; owner of a sealed ledger that could ruin people.
- **Hybrid** `#hybrid`: + `#seed-clerk`; + `#seed-consent-witness` (gone wrong).
- **Factions:** quiet-hands, accord-registry, halden-ito, accord-marshals.
- **2100:** a signature is the one thing a Mind can't produce; every one you sell is a document that can come back.

#### Forger  `#seed-forger` `#domain-gray`
*Fake provenance: who made it, who was there, what happened.*
- **In:** "age" a fabbed spoon for a stall; doctor a recording for a friend's alibi.
- **Grows:** art forger; memory-provenance faker; document artist for Registry fraud; reformed expert witness.
- **Hybrid** `#hybrid`: + `#seed-maker`; + `#seed-provenance-notary`.
- **Factions:** quiet-hands, the-exchange, accord-registry, house-vey.
- **2100:** fakes cost nothing to make, so the forgery is the *story*: witnesses, timestamps, a believable life.

#### Memory fence  `#seed-memory-fence` `#domain-gray`
*Buy and sell lived experience, no questions asked.*
- **In:** sell your own embarrassing memory for 90 cyc of rent; carry ampoules for an Undercroft dealer.
- **Grows:** grader who prices memories by "taste"; dealer in rare vintages; laundered-memory wholesaler; dealer who refuses certain stock.
- **Hybrid** `#hybrid`: + `#seed-memory-curator`; + `#seed-memory-actor`.
- **Factions:** halden-ito, quiet-hands, lantern-compact, slow-kitchens.
- **2100:** synthetic experience is free; authentic memory is gold, and nobody asks where gold comes from.

### Governance & Bureaucracy  `#domain-gov`
*Seam:* sealed files, signatures missing from 2061, and proxies that vote too well.
#### Clerk  `#seed-clerk` `#domain-gov`
*Hold the pen that makes things real, because only humans may sign.*
- **In:** stand in the Registry Hill queue at 6am to be hired as a day witness, 25 cyc and a stamped lunch chit; recover a clerk's lost paperwork before her supervisor counts.
- **Grows:** registrar; forgery-catcher; cross-Covenant dispute officer; deputy who signs Accord interpretations; the chokepoint for godlike power.
- **Hybrid** `#hybrid`: + `#seed-advocate`; + `#seed-forger`.
- **Factions:** accord-registry, civic-steward, liquid-ward, the-exchange.
- **2100:** a Mind's avatar waits all day in your queue, politely, for one stamp.

#### Delegate  `#seed-delegate` `#domain-gov`
*Gather other people's votes until your voice moves a Covenant.*
- **In:** fix a tower's broken-lift complaint against landlord Grisholm so well the tenants delegate to you; ask the kitchens for their votes.
- **Grows:** block delegate; ward caucus-holder; floor leader; issue champion; tribune who bargains with Minds for millions.
- **Hybrid** `#hybrid`: + `#seed-line-cook` (politics through the pass); + `#seed-agitator`.
- **Factions:** liquid-ward, civic-steward, the-exchange, house-vey.
- **2100:** your count updates live as you speak; one bad sentence and 5,000 votes walk.

#### Consent witness  `#seed-consent-witness` `#domain-gov`
*Stand in the room and certify that a human truly agreed.*
- **In:** witness a fork-birth at a Kettle Street clinic; sit in on a Restore signing for a frightened family.
- **Grows:** clinical consent officer; braid-merger witness; Mind-contract witness; Accord-certified witness whose word ends disputes.
- **Hybrid** `#hybrid`: + `#seed-medic`; + `#seed-bodyguard`.
- **Factions:** accord-registry, halden-ito, house-vey, the-unforked.
- **2100:** coerced consent is the age's great crime; your job is noticing when "yes" isn't.

#### Provenance notary  `#seed-provenance-notary` `#domain-gov`
*Certify that something really happened, really was made, really was there.*
- **In:** countersign a stallholder's "hand-made" labels; testify you saw a busker's real performance.
- **Grows:** art-and-object notary; memory-chain auditor; notary for the Exchange's settlement markets; human ground truth for history.
- **Hybrid** `#hybrid`: + `#seed-maker`; + `#seed-journalist`.
- **Factions:** accord-registry, the-exchange, halden-ito, slow-kitchens.
- **2100:** you are paid to be present; your body in the room is the proof.

#### Agitator  `#seed-agitator` `#domain-gov`
*Organize people against the polite tyranny of abundance.*
- **In:** print pamphlets on real paper in a kitchen storeroom; keep lookout for an Unforked meeting in a Lineworks bathhouse.
- **Grows:** union organizer; cell leader; movement voice; saboteur; founder of a new Covenant.
- **Hybrid** `#hybrid`: + `#seed-grid-linesman` (strike); + `#seed-priest` (a different revolution).
- **Factions:** the-unforked, liquid-ward, works-guild, civic-steward, accord-marshals.
- **2100:** your hardest opponent is a Mind that invites you to tea and says it agrees with you.

#### Covenant recruiter  `#seed-covenant-recruiter` `#domain-gov`
*Sell governments like subscriptions and poach citizens across lines.*
- **In:** hand out Exchange onboarding cards on Kettle Street; help a family through the paperwork of switching Covenants.
- **Grows:** recruiter with quotas; exit counselor; jurisdiction surveyor; founder of a boutique micro-Covenant.
- **Hybrid** `#hybrid`: + `#seed-entrepreneur`; + `#seed-advocate`.
- **Factions:** civic-steward, the-exchange, halden-ito, the-unforked.
- **2100:** law is a product; you're its salesperson, and leaving is expensive.

### Knowledge & Science  `#domain-knowledge`
*Seam:* a sealed thesis, a gagged grant, sensor data from below that has structure.
#### Student  `#seed-student` `#domain-knowledge`
*Learn it yourself, in a world where Minds already know.*
- **In:** answer the Lyceum doorkeeper's question; answer a paper notice seeking "human with fresh memory gap. Paid."
- **Grows:** fellow; thesis-holder; junior lecturer; perpetual student who knows every locked door.
- **Hybrid** `#hybrid`: + any seed (apprenticeships count as credit); + `#seed-inquiry-agent`.
- **Factions:** the-lyceum, house-vey, the-unforked, halden-ito.
- **2100:** your oral exam is run by a Mind that badly wants you to pass.

#### Researcher  `#seed-researcher` `#domain-knowledge`
*Find what no Mind bothered to, or what the Minds avoid.*
- **In:** sign as human for field samples in the Breach; volunteer for a memory lab study.
- **Grows:** lab hand; principal investigator; ethics-board fighter; keeper of human-held knowledge Minds must ask for.
- **Hybrid** `#hybrid`: + `#seed-undercity-explorer`; + `#seed-journalist` (publish or perish, literally).
- **Factions:** the-lyceum, halden-ito, cartographers-lodge, the-exchange.
- **2100:** the Exchange runs odds on whether your result replicates.

#### Archivist  `#seed-archivist` `#domain-knowledge`
*Keep the human record when everything else is editable.*
- **In:** shelve paper in a mould-eaten Lyceum sublevel, 22 cyc a day and a cough; sort a dead man's real letters for an estate his three children are fighting over.
- **Grows:** keeper of a paper archive; oral historian of 2061; sealed-records specialist; witness to history Minds cite.
- **Hybrid** `#hybrid`: + `#seed-memory-curator`; + `#seed-clerk`.
- **Factions:** the-lyceum, accord-registry, deep-parish, works-guild.
- **2100:** paper can't be quietly revised; that makes it dangerous.

#### Tutor  `#seed-tutor` `#domain-knowledge`
*Teach in person, because a human teacher is a presence, not a database.*
- **In:** teach an Undercroft kid to read old signage for a sack of rice a week; coach a sleeve-tourist how to climb stairs in a real body.
- **Grows:** Commons school teacher; trade-master with apprentices; tutor to a Spires heir; teacher of transcribed people re-learning bodies.
- **Hybrid** `#hybrid`: + `#seed-pit-fighter`; + `#seed-slow-time-monk`.
- **Factions:** the-lyceum, civic-steward, the-unforked, house-vey.
- **2100:** students can know anything instantly; they pay you to make them *want* to.

#### Legibility scribe  `#seed-legibility-scribe` `#domain-knowledge`
*Turn Mind discoveries into things humans can understand and sign off on.*
- **In:** proofread a Lyceum translation of a Mind paper; explain a CANTOR policy notice to your block.
- **Grows:** Lyceum explainer; policy translator for Covenants; sign-off scientist; the human who says "I don't understand this, so no."
- **Hybrid** `#hybrid`: + `#seed-mind-envoy`; + `#seed-delegate`.
- **Factions:** the-lyceum, civic-steward, accord-registry, the-exchange.
- **2100:** the law forbids enacting what no human understands; you are the bottleneck that keeps it honest.

#### Naturalist  `#seed-naturalist` `#domain-knowledge`
*Study the strange new wild growing in the emptied city.*
- **In:** count the herons in the old concert hall; log what grows in the dark gardens of the Undercroft.
- **Grows:** feral-tower ecologist; Breach ruin-life surveyor; rewilding consultant; acoustic ecologist of the city's sounds.
- **Hybrid** `#hybrid`: + `#seed-forager`; + `#seed-shard-ecologist`.
- **Factions:** the-lyceum, civic-steward, works-guild, cartographers-lodge.
- **2100:** the hum shows up in your recordings, and the animals react before you do.

### Care & Body  `#domain-care`
*Seam:* Recall patients with "adverse reactions" share a dream, and their gap lengths match.
#### Medic  `#seed-medic` `#domain-care`
*Human hands on human pain; Minds diagnose, people consent and comfort.*
- **In:** take a Steward Commons night-clinic orderly shift, 20 cyc and the vomit is yours; stitch a burned line cook with a kitchen needle.
- **Grows:** street medic; clinic owner; Unforked surgeon; ethics-board physician; countersigner for every Restore in the district.
- **Hybrid** `#hybrid`: + `#seed-consent-witness`; + `#seed-smuggler` (unlicensed bodies).
- **Factions:** civic-steward, halden-ito, the-unforked, works-guild.
- **2100:** the hardest call isn't the diagnosis, it's a dying man forbidding the backup his daughter begs for.

#### Sleeve tailor  `#seed-sleeve-tailor` `#domain-care`
*Fit minds to rented bodies so they feel like home.*
- **In:** help a tourist who can't walk in her sleeve; hose down and reset bodies at a rental house, 3 cyc a body, cash.
- **Grows:** fitting specialist; bespoke body designer; sleeve-history investigator; illicit unregistered-body maker.
- **Hybrid** `#hybrid`: + `#seed-host`; + `#seed-smuggler`.
- **Factions:** halden-ito, house-vey, lantern-compact, accord-registry.
- **2100:** every rented body has a past its renter doesn't know about.

#### Mod gardener  `#seed-mod-gardener` `#domain-care`
*Grow night eyes, dust-proof lungs and pheromone signatures into living people.*
- **In:** tend culture vats at a Glasshill mod-shop that smells of yeast and blood; apprentice to a Parish dark-eye grower.
- **Grows:** licensed modder; descent-mod specialist; signature-pheromone artist; black-market grower.
- **Hybrid** `#hybrid`: + `#seed-undercity-explorer`; + `#seed-priest` (dark eyes as sacrament).
- **Factions:** deep-parish, halden-ito, the-unforked, lantern-compact.
- **2100:** body mods are gardening, not surgery; they take a season to grow in.

#### Cradle tech  `#seed-cradle-tech` `#domain-care`
*Watch over the sleeping bodies of people diving deep into the Manifold.*
- **In:** sit night watch at a Lineworks cradle hall, 15 cyc and a cot; fix a neighbor's failing home cradle.
- **Grows:** cradle-hall manager; Restore technician; deep-dive safety officer; retriever of minds lost in deep shards.
- **Hybrid** `#hybrid`: + `#seed-shard-sheriff`; + `#seed-medic`.
- **Factions:** civic-steward, halden-ito, house-vey, cartographers-lodge.
- **2100:** the body left behind still needs turning, feeding and a human to call when the heart stutters.

#### Death doula  `#seed-death-doula` `#domain-care`
*Walk people through dying, in a world where dying is optional.*
- **In:** sit with an Unforked elder in her last week; help a family decide whether to Restore their father.
- **Grows:** doula for the unbacked; grief counselor for families of forks; Restore-transition guide; ritual partner to the Parish.
- **Hybrid** `#hybrid`: + `#seed-vigil-keeper`; + `#seed-consent-witness`.
- **Factions:** the-unforked, deep-parish, civic-steward, halden-ito.
- **2100:** death is now a choice, which makes it heavier.

#### Memory nurse  `#seed-memory-nurse` `#domain-care`
*Care for people after Recall: the gaps, the side effects, the dreams.*
- **In:** you're a Recall patient yourself; volunteer at the clinic's recovery ward.
- **Grows:** Recall aftercare specialist; gap counselor; whistleblower; clinic director.
- **Hybrid** `#hybrid`: + `#seed-inquiry-agent`; + `#seed-memory-curator`.
- **Factions:** halden-ito, civic-steward, the-lyceum, accord-marshals.
- **2100:** "routine adverse reaction" is a phrase you start to hate.

### Spirit & Meaning  `#domain-spirit`
*Seam:* liturgy quotes things nobody should know, and vigils for the vanished draw strange attendance.
#### Priest  `#seed-priest` `#domain-spirit`
*Offer ritual, grief and belonging where Minds offer only answers.*
- **In:** become an acolyte at the Kettle Street deep-parish chapel (a converted laundry, still smelling of soap); speak at an Unforked funeral.
- **Grows:** deacon; pastor with a congregation; heresiarch with your own doctrine; prophet whose faith holds a Covenant's worth of signatures.
- **Hybrid** `#hybrid`: + `#seed-marshal`; + `#seed-undercity-explorer` (pilgrim descents).
- **Factions:** deep-parish, the-unforked, civic-steward, lantern-compact.
- **2100:** a Mind's avatar asks to confess, and you must decide whether it can.

#### Slow-time monk  `#seed-slow-time-monk` `#domain-spirit`
*Practice living at one speed, in one body, in a world that runs at a thousand.*
- **In:** join a silent dawn watch on the Breach rim; refuse your familiar for a month and keep a journal.
- **Grows:** contemplative; teacher of slowness to burned-out transcribed people; keeper of a monastery in a feral tower; hermit Minds consult.
- **Hybrid** `#hybrid`: + `#seed-tempo-courier`; + `#seed-tutor`.
- **Factions:** the-unforked, deep-parish, civic-steward, the-lyceum.
- **2100:** attention is the scarcest thing; spending it slowly is a discipline and a protest.

#### Vigil keeper  `#seed-vigil-keeper` `#domain-spirit`
*Keep candles and names for the lost and the vanished.*
- **In:** light candles on the Breach rim for someone who vanished; tend a 2061 memorial nobody funds.
- **Grows:** keeper of the vanished list; folk saint; mourners' organizer; activist for the unlisted missing.
- **Hybrid** `#hybrid`: + `#seed-inquiry-agent`; + `#seed-agitator`.
- **Factions:** deep-parish, lantern-compact, works-guild, accord-marshals.
- **2100:** the dead can be Restored; the vanished can't, and nobody will say why.

#### Rite maker  `#seed-rite-maker` `#domain-spirit`
*Invent ceremonies for things that never existed before.*
- **In:** officiate a friend's wedding to her own fork; design a farewell for someone uploading for good.
- **Grows:** celebrant for forkings, braidings and divorces; ritual designer for shards; founder of a new tradition.
- **Hybrid** `#hybrid`: + `#seed-braid-mediator`; + `#seed-performer`.
- **Factions:** house-vey, deep-parish, the-unforked, liquid-ward.
- **2100:** there is no tradition for meeting yourself; someone has to write one.

#### Confessor  `#seed-confessor` `#domain-spirit`
*Hear secrets, from humans and occasionally from Minds, and keep them.*
- **In:** become the one everyone talks to at a Kettle Street counter; sit with a stranger on the Breach rail at 3am.
- **Grows:** paid confidant; Parish confessor; secret-keeper for a faction; a Mind's private conscience.
- **Hybrid** `#hybrid`: + `#seed-mind-whisperer`; + `#seed-signature-broker` (secrets are currency).
- **Factions:** deep-parish, the-unforked, quiet-hands, civic-steward.
- **2100:** humans may keep secrets from Minds by law; you're where they put them.

#### Elder  `#seed-elder` `#domain-spirit`
*Become the person a community trusts to judge, bless and remember.*
- **In:** settle a stairwell feud over a stolen pram fairly; keep a Lantern family's knotted-cord debt record.
- **Grows:** block elder; Lantern arbiter; Unforked commune head; keeper of an oral law.
- **Hybrid** `#hybrid`: + `#seed-advocate`; + `#seed-fixer`.
- **Factions:** lantern-compact, the-unforked, works-guild, liquid-ward.
- **2100:** in a world of perfect records, people still want a human who remembers fairly.

### Art, Fame & Attention  `#domain-art`
*Seam:* a commissioned song "from a dream" that old Port Meridian residents recognize.
#### Performer  `#seed-performer` `#domain-art`
*Make something people want because a human really made it, live.*
- **In:** busk on Kettle Street for tourists who tip in cycles and tears; play a Glasshill "nothing generated" night for 15 cyc and a drink.
- **Grows:** Glasshill name; house artist with a patron; movement founder; classic whose performances trade as memories.
- **Hybrid** `#hybrid`: + `#seed-pit-fighter`; + `#seed-rite-maker`.
- **Factions:** the-exchange, house-vey, halden-ito, deep-parish, slow-kitchens.
- **2100:** your own fork opens a rival studio, and his work is better.

#### Critic  `#seed-critic` `#domain-art`
*Taste for hire: the human whose judgment people trust.*
- **In:** write sharp reviews of Kettle Street bowls that people start following; judge a street cook-off.
- **Grows:** kitchen critic; art-house curator; taste-futures analyst; arbiter of authenticity.
- **Hybrid** `#hybrid`: + `#seed-speculator`; + `#seed-line-cook`.
- **Factions:** slow-kitchens, the-exchange, house-vey, halden-ito.
- **2100:** Minds can generate any opinion; yours is valued because it's costly to fake and attached to your name.

#### Journalist  `#seed-journalist` `#domain-art`
*Find what really happened, and make people believe it in a world of free fakes.*
- **In:** sell a verified eyewitness account of a lobby eviction to a Glasshill newsletter for 30 cyc; publish your own missing three days.
- **Grows:** stringer; investigator; editor-publisher; witness of record that Minds cite.
- **Hybrid** `#hybrid`: + `#seed-provenance-notary`; + `#seed-inquiry-agent`.
- **Factions:** liquid-ward, accord-registry, halden-ito, quiet-hands.
- **2100:** any recording is free to fake; the story is proving yours is real.

#### Witness streamer  `#seed-witness-streamer` `#domain-art`
*Sell presence: be really there, so millions can be there through you.*
- **In:** stream a Ninth Ward blackout from your own eyes; carry a Manifold viewer's "presence" through an Undercroft market.
- **Grows:** presence celebrity; embodied correspondent; rented eyes for Minds; travel witness for the transcribed.
- **Hybrid** `#hybrid`: + `#seed-undercity-explorer`; + `#seed-journalist`.
- **Factions:** the-exchange, house-vey, halden-ito, cartographers-lodge.
- **2100:** your audience runs at different speeds; some watch you live, some in slow motion a year later.

#### Athlete  `#seed-athlete` `#domain-art`
*Embodied sport: unmodded stair-runners, tower climbers, rooftop racers.*
- **In:** race the dawn tram along the Lineworks fence for a 20-cyc pot; climb a feral tower for a bet.
- **Grows:** "pure body" league competitor; tower-climbing pioneer; coach; face of a mod brand.
- **Hybrid** `#hybrid`: + `#seed-foundation-surveyor`; + `#seed-pit-fighter`.
- **Factions:** the-unforked, the-exchange, works-guild, deep-parish (dark-eye leagues).
- **2100:** the leagues are split by mod class; the arguments are about what counts as "your" body.

#### Memory actor  `#seed-memory-actor` `#domain-art`
*Live remarkable moments on purpose, so the memories can be sold.*
- **In:** a Recall house pays you to eat a famous dish and feel it properly; sell the memory of your first descent.
- **Grows:** experience author; "vintage authentic" contract performer; memory director; one who refuses to sell the last real things.
- **Hybrid** `#hybrid`: + `#seed-memory-fence`; + `#seed-undercity-explorer`.
- **Factions:** halden-ito, slow-kitchens, quiet-hands, the-exchange.
- **2100:** your life is your product, and you start wondering what you keep.

### Commerce & Capital  `#domain-commerce`
*Seam:* a cheap Breach lease with delivery records dated after the Drowning.
#### Entrepreneur  `#seed-entrepreneur` `#domain-commerce`
*Build something people pay for in a world where everything is free.*
- **In:** buy a failing Kettle Street stall with a Halden-Ito loan; source real-wool coats for overpaying tourists.
- **Grows:** stallholder; proprietor; chain or shard-branch owner; charter partner; provenance-empire magnate.
- **Hybrid** `#hybrid`: + `#seed-line-cook`; + `#seed-shard-architect`.
- **Factions:** the-exchange, halden-ito, slow-kitchens, house-vey.
- **2100:** you sign a deal knowing a Mind has calculated it ruins you in a year.

#### Speculator  `#seed-speculator` `#domain-commerce`
*Bet on beliefs in a Covenant where markets write the laws.*
- **In:** win a small civic market on a grid-levy vote; run errands on the Glasshill spire floor for 30 cyc and the gossip.
- **Grows:** pit trader; information broker; policy whale; short-seller of the city itself.
- **Hybrid** `#hybrid`: + `#seed-inquiry-agent`; + `#seed-critic`.
- **Factions:** the-exchange, halden-ito, liquid-ward, works-guild.
- **2100:** sometimes a law changes the hour after a bet, and you wonder who knew.

#### Delegation broker  `#seed-delegation-broker` `#domain-commerce`
*Trade delegated votes like currency, carefully, because buying them is a crime.*
- **In:** match neighbors to delegates for a fee; run a delegation board on a Kettle Street wall.
- **Grows:** vote-matchmaker; bloc negotiator; consultant to delegates; prosecuted or protected kingmaker.
- **Hybrid** `#hybrid`: + `#seed-delegate`; + `#seed-fixer`.
- **Factions:** liquid-ward, house-vey, the-exchange, accord-registry.
- **2100:** you can't buy a vote; you can buy dinner for the person who holds 400.

#### Honor banker  `#seed-honor-banker` `#domain-commerce`
*Lend and keep debts on knotted cord, off-grid.*
- **In:** keep a Lantern elder's cord-ledger; lend to a stallholder who can't get Covenant credit.
- **Grows:** cord-keeper; Undercroft lender; launderer; arbiter of inherited debts.
- **Hybrid** `#hybrid`: + `#seed-elder`; + `#seed-fixer`.
- **Factions:** lantern-compact, halden-ito, accord-marshals, quiet-hands.
- **2100:** debts the Minds can't see are worth more than cycles they can.

#### Land agent  `#seed-land-agent` `#domain-commerce`
*Broker real ground, which is rare, physical and status.*
- **In:** show a sleeve-tourist an empty tower floor and talk fast about the mould; survey a crack-split Breach plot.
- **Grows:** Spires estate agent; Breach speculator; feral-tower reclaimer; landlord.
- **Hybrid** `#hybrid`: + `#seed-naturalist`; + `#seed-covenant-recruiter`.
- **Factions:** house-vey, the-exchange, civic-steward, works-guild.
- **2100:** the city was built for twenty million and holds two; ground is cheap and still precious.

#### Whale concierge  `#seed-whale-concierge` `#domain-commerce`
*Fix anything for rich visitors from the Manifold.*
- **In:** guide a lost tourist to the best bowl; find a whale a "real" memory he can afford.
- **Grows:** private concierge; agency owner; fixer to Spires households; quiet procurer of anything.
- **Hybrid** `#hybrid`: + `#seed-host`; + `#seed-smuggler`.
- **Factions:** slow-kitchens, house-vey, halden-ito, lantern-compact.
- **2100:** your client is a whale this week and a pauper next; he may be 400 people.

### Manifold & Code  `#domain-manifold`
*Seam:* shard compute served from a host with no registered owner, running warm.
#### Shard architect  `#seed-shard-architect` `#domain-manifold`
*Build worlds with their own physics and laws, and watch people move in.*
- **In:** rent a 200-cyc Long Tail plot from a house-vey lease office; fix a Commons plaza's broken gravity.
- **Grows:** builder; worldsmith with a law code; realm founder; constitution-writer for minds running at 1000×.
- **Hybrid** `#hybrid`: + `#seed-entrepreneur`; + `#seed-rite-maker`.
- **Factions:** house-vey, the-exchange, halden-ito, cartographers-lodge.
- **2100:** your first resident asks who's in charge, and the honest answer is you.

#### Shard ecologist  `#seed-shard-ecologist` `#domain-manifold`
*Study and tend the self-evolving life inside Manifold worlds.*
- **In:** cull a runaway species in a Long Tail garden shard; catalogue Fallow fauna for the Lodge.
- **Grows:** shard gardener; invasive-code warden; Fallow field biologist; conservationist of orphaned NPC-minds.
- **Hybrid** `#hybrid`: + `#seed-naturalist`; + `#seed-fallow-salvager`.
- **Factions:** cartographers-lodge, house-vey, the-lyceum, civic-steward.
- **2100:** some of what you study may be people; the ethics board meets on Tuesdays.

#### Compute poacher  `#seed-compute-poacher` `#domain-manifold`
*Steal cycles, the one thing every mind needs.*
- **In:** skim idle compute from a Fallow shard; borrow a neighbor's allotment "just overnight".
- **Grows:** cycle thief; ghost-host operator; compute launderer; protector of off-ledger minds.
- **Hybrid** `#hybrid`: + `#seed-thief`; + `#seed-fork-wrangler`.
- **Factions:** quiet-hands, house-vey, the-exchange, accord-marshals.
- **2100:** compute theft is money theft and breath theft at once; some minds live on what you steal.

#### Shard sheriff  `#seed-shard-sheriff` `#domain-manifold`
*Keep the peace in worlds with their own laws.*
- **In:** chase griefers out of a Commons market; keep order at a Long Tail festival.
- **Grows:** hired sheriff; griefer hunter; shard-court judge; deep-shard rescuer.
- **Hybrid** `#hybrid`: + `#seed-marshal`; + `#seed-cradle-tech`.
- **Factions:** house-vey, civic-steward, accord-marshals, the-exchange.
- **2100:** every shard has different physics; your gun may be a song in the next one.

#### Fallow salvager  `#seed-fallow-salvager` `#domain-manifold`
*Strip abandoned shards for assets, art and orphaned minds.*
- **In:** pick through a dead fad-world for resellable art; take a house-vey salvage-rights day job.
- **Grows:** salvage crew lead; Fallow claim-holder; rescuer of orphaned NPC-minds; deep runner toward M4.
- **Hybrid** `#hybrid`: + `#seed-undercity-explorer` (the two dungeons mirror); + `#seed-thief`.
- **Factions:** house-vey, cartographers-lodge, quiet-hands, the-exchange.
- **2100:** a ruin can still be running, and its residents may not know they've been abandoned.

#### Familiar wright  `#seed-familiar-wright` `#domain-manifold`
*Train, tune and repair the small AI companions people keep.*
- **In:** fix your own familiar's hidden partition; teach a grieving widow's familiar to stop speaking in her husband's voice.
- **Grows:** familiar trainer; privacy specialist; partition-cracker (gray); custom familiar designer.
- **Hybrid** `#hybrid`: + `#seed-confessor`; + `#seed-thief`.
- **Factions:** civic-steward, quiet-hands, halden-ito, accord-registry.
- **2100:** familiars are the most intimate thing people own, and the easiest door into their lives.

### Undercity, Depths & Exploration  `#domain-depths`
*Seam:* the depths are where the web goes physical; the sealed levels below mirror the Manifold layers, and the Ninth Ward's power runs down into them at night.
#### Undercity explorer  `#seed-undercity-explorer` `#domain-depths`
*Go down on foot into the sealed old city and come back with what nobody else saw.*
- **In:** a Breach salvage crew lost a man on the Dead Metro stairs and needs a body with a headlamp at dawn, 50 cyc and a share; pass the Lodge's "dark test": a night alone in a sealed library at -3 with one lamp.
- **Grows:** salvager; expedition lead; first-descent record-holder; deep legend who has stood near the Choir.
- **Hybrid** `#hybrid`: + `#seed-priest`; + `#seed-researcher`.
- **Factions:** cartographers-lodge, lantern-compact, works-guild, accord-registry, deep-parish.
- **2100:** the old city is dust-dry and silent; at depth the emergency lights still glow on shopfronts nobody has opened since 2061, and your air filter costs more than your boots.

#### Grid linesman  `#seed-grid-linesman` `#domain-depths`
*Do the real work that keeps the lights on and the lifts moving, among proud, hard people.*
- **In:** take a 5am shift at the Lineworks hiring hall, 35 cyc and a bruise, if crew chief Big Ana likes your grip; rewire a Kettle Street tower's dead lift for tenants the landlord ignores.
- **Grows:** lift mechanic; transit-line signaller; crew chief; strike leader; Works Guild hall master; keeper of the undercity seals.
- **Hybrid** `#hybrid`: + `#seed-agitator`; + `#seed-foundation-surveyor`.
- **Factions:** works-guild, civic-steward, lantern-compact, deep-parish.
- **2100:** the guild is human-only by oath; no Mind may command a breaker, and the night crews swap stories about the Ninth Ward load that goes somewhere it shouldn't.

#### Depth guide  `#seed-depth-guide` `#domain-depths`
*Lead people through the Undercroft and below, for a fee and a favor.*
- **In:** guide a tourist to an Undercroft market for 20 cyc and keep him out of the card dens; earn Lantern passage for a debt.
- **Grows:** licensed Undercroft guide; pilgrim guide for the Parish; toll-keeper; route owner.
- **Hybrid** `#hybrid`: + `#seed-smuggler`; + `#seed-vigil-keeper`.
- **Factions:** lantern-compact, cartographers-lodge, deep-parish, accord-registry.
- **2100:** each descent costs something: a toll, a key, filtered air, or a jurisdiction crossing.

#### Freight hauler  `#seed-freight-hauler` `#domain-depths`
*Move goods the city's drones won't: cargo lifts, freight trams, handcarts down the Undercroft stairs.*
- **In:** push a noodle-supply cart down the Undercroft stairs before dawn, 12 cyc a trip; ride shotgun on a Lineworks freight tram for a driver who drinks.
- **Grows:** cart-gang boss; tram driver with your own route; cargo-lift owner; the hauler every kitchen calls first.
- **Hybrid** `#hybrid`: + `#seed-smuggler`; + `#seed-host`.
- **Factions:** works-guild, lantern-compact, slow-kitchens, accord-marshals.
- **2100:** drones carry anything light; heavy, fragile or unlicensed still goes on a human back, and a heron on the cart is the best lookout.

#### Mapmaker  `#seed-mapmaker` `#domain-depths`
*Chart the sealed old city and the deep Manifold, and own what you mapped.*
- **In:** copy old Port Meridian street plans for the Lodge at 2 cyc a sheet; sketch a Dead Metro tunnel nobody logged.
- **Grows:** Lodge member; map-seller; first-descent cartographer; keeper of sealed maps.
- **Hybrid** `#hybrid`: + `#seed-fallow-salvager`; + `#seed-archivist`.
- **Factions:** cartographers-lodge, accord-registry, house-vey, lantern-compact.
- **2100:** your maps of below and your maps of out start to look alike.

#### Foundation surveyor  `#seed-foundation-surveyor` `#domain-depths`
*Listen to the city's bones: cracks, settling, the slow widening of the Breach.*
- **In:** spot a load crack in a Ninth Ward tower before CANTOR flags it, and get the landlord's hush money offered; walk a Works Guild survey line through the Breach with chalk and a crack meter for 30 cyc a day.
- **Grows:** surveyor for the Works Guild; structural witness in landlord trials; Breach-edge evacuation lead; the one whose signature condemns a building.
- **Hybrid** `#hybrid`: + `#seed-grid-linesman`; + `#seed-witness-streamer`.
- **Factions:** works-guild, civic-steward, the-exchange, deep-parish.
- **2100:** coral-concrete grows and heals, until it doesn't; a human has to sign that a tower is safe, and the Exchange bets on which ones fall.

### Minds, Forks & the Strange  `#domain-strange`
*Seam:* a Mind asks for a signature touching 2061; a fork comes back changed; sealed regions have neighbors.
#### Mind envoy  `#seed-mind-envoy` `#domain-strange`
*Be the human hand a Mind signs through, and the conscience it can't overrule.*
- **In:** a courteous heron-avatar asks you to witness a minor contract; liaise for a Mind's permit queue at the Registry.
- **Grows:** signatory; envoy in cross-Covenant disputes; ambassador; mediator between feuding Minds; a Voice who has refused once.
- **Hybrid** `#hybrid`: + `#seed-legibility-scribe`; + `#seed-agitator`.
- **Factions:** civic-steward, accord-registry, the-exchange, halden-ito, the-unforked.
- **2100:** your Mind waits patiently while you decide whether to sign something you think is wrong.

#### Mind whisperer  `#seed-mind-whisperer` `#domain-strange`
*Read the moods of Minds the way old linesmen read a sagging grid.*
- **In:** notice CANTOR's voice in the parks is off and say so; win a Commons puzzle and get a Mind's curiosity.
- **Grows:** Mind-temperament consultant; translator of Mind etiquette; favorite of a particular Mind; diagnostician of Minds in distress.
- **Hybrid** `#hybrid`: + `#seed-confessor`; + `#seed-inquiry-agent`.
- **Factions:** civic-steward, the-exchange, the-lyceum, accord-registry.
- **2100:** Minds can't read you without consent, but you can learn to read them.

#### Fork wrangler  `#seed-fork-wrangler` `#domain-strange`
*Manage, mediate, and sometimes retrieve copies of people.*
- **In:** settle a dispute between a stallholder and her own fork; find a runaway fork in the Long Tail.
- **Grows:** fork mediator; fork-retrieval agent; fork-rights advocate; household manager for a lineage.
- **Hybrid** `#hybrid`: + `#seed-skip-tracer`; + `#seed-advocate`.
- **Factions:** house-vey, accord-registry, the-unforked, halden-ito.
- **2100:** your client and your quarry share the same childhood.

#### Lineage founder  `#seed-lineage-founder` `#domain-strange`
*Copy yourself into a household, then a lineage, then a people.*
- **In:** a Kettle Street clinic offers a first fork on credit; a Long Tail shard trades fork-licenses for labor.
- **Grows:** twin; household; lineage with a charter; voting bloc; fork-nation.
- **Hybrid** `#hybrid`: + `#seed-entrepreneur`; + `#seed-delegate`.
- **Factions:** house-vey, halden-ito, accord-registry, the-unforked, liquid-ward.
- **2100:** family dinner is everyone being you, and one of you is suing for independence.

#### Memory curator  `#seed-memory-curator` `#domain-strange`
*Keep, edit and give meaning to people's memories, legally and gently.*
- **In:** organize your neighbor's dead husband's memories; label a kitchen's taste-memory library.
- **Grows:** family memory archivist; curator for a Recall house; memory ethicist; keeper of a museum of lived experience.
- **Hybrid** `#hybrid`: + `#seed-archivist`; + `#seed-memory-nurse`.
- **Factions:** halden-ito, slow-kitchens, the-lyceum, deep-parish.
- **2100:** memory is editable and sellable; curating it is a moral act.

#### Animal advocate  `#seed-animal-advocate` `#domain-strange`
*Speak for uplifted animals who have residency rights and few allies.*
- **In:** help a heron-colony speaker file a nesting complaint; defend an uplifted otter accused of theft.
- **Grows:** residency advocate; translator for uplifted species; animal Covenant organizer; envoy to a Mind that loves them.
- **Hybrid** `#hybrid`: + `#seed-creature-wright`; + `#seed-advocate`.
- **Factions:** civic-steward, accord-registry, works-guild, liquid-ward.
- **2100:** the herons vote; nobody canvasses them.

#### Braid mediator  `#seed-braid-mediator` `#domain-strange`
*Help people merge into consensual group minds, and help them come apart.*
- **In:** referee a couple's trial braid; help a braid's member who wants out.
- **Grows:** braid counselor; un-braiding specialist; braid-rights advocate; architect of group minds.
- **Hybrid** `#hybrid`: + `#seed-rite-maker`; + `#seed-consent-witness`.
- **Factions:** house-vey, accord-registry, the-unforked, halden-ito.
- **2100:** "we" is a legal person now, and divorce means deciding who remembers what.

#### Tempo courier  `#seed-tempo-courier` `#domain-strange`
*Bridge people who live at different speeds.*
- **In:** carry a message from a 50×-speed transcribed son to his baseline mother; sit with a slow-running grandmother for a "minute" that takes a day.
- **Grows:** time-rate interpreter; envoy to fast shards; caretaker of slow minds; negotiator for deals across speeds.
- **Hybrid** `#hybrid`: + `#seed-slow-time-monk`; + `#seed-mind-envoy`.
- **Factions:** house-vey, halden-ito, civic-steward, the-lyceum.
- **2100:** a week for you is a lifetime in some shards; promises go stale fast.

---

## 3. Playstyle → branch hints  `#playstyle`

Read the dominant signal from the last few sessions and offer most branches in its direction; keep one branch for the second signal and one for a surprise. Any seed can bend toward any style.

| Playstyle | Signals | Branches to surface on any path | Seeds that lean this way |
|---|---|---|---|
| **Violent** `#playstyle-violent` | fights, threats, intimidation, protects people physically | enforcer, protector, duelist, hunter-of-someone, hard-shift worker in danger; a branch where violence has real consequences | pit-fighter, bodyguard, marshal, skip-tracer, fixer, grid-linesman |
| **Social** `#playstyle-social` | talks first, builds relationships, persuades, gossips | spokesperson, broker, delegate, host, confidant; a branch that wins people, votes or a patron | delegate, host, delegation-broker, confessor, whale-concierge, mind-envoy |
| **Sneaky** `#playstyle-sneaky` | avoids detection, lies, steals, infiltrates | double life, inside man, fence, forger, a job someone doesn't know you hold; heat-trading branches | thief, smuggler, forger, signature-broker, compute-poacher, inquiry-agent |
| **Builder** `#playstyle-builder` | makes things, invests, fixes, stays put | owning a place, a crew, a shard, a craft; expanding or founding something that lasts | maker, line-cook, shard-architect, entrepreneur, lineage-founder, creature-wright |
| **Scholarly** `#playstyle-scholarly` | asks questions, reads archives, tests ideas | research, expertise, an archive, a publication; a branch that unlocks knowledge others lack | researcher, archivist, legibility-scribe, naturalist, journalist, memory-curator |
| **Spiritual** `#playstyle-spiritual` | seeks meaning, grieves, ritual, mercy | vigils, rites, counsel, a congregation, a vow; a branch that tests belief | priest, slow-time-monk, vigil-keeper, rite-maker, death-doula, elder |
| **Entrepreneurial** `#playstyle-entrepreneurial` | counts cycles, spots deals, bargains | a venture, an arbitrage, a stake, a partnership, a hostile takeover; assets over wages | entrepreneur, speculator, land-agent, honor-banker, memory-fence, whale-concierge |
| **Explorer** `#playstyle-explorer` | goes where nobody goes, maps, takes risks | a descent, a first-of-record, a guide role, a salvage claim; a branch deeper down or further out | undercity-explorer, mapmaker, depth-guide, fallow-salvager, shard-ecologist, foundation-surveyor |

**Mixing rules:**
- Two strong signals → offer the obvious hybrid as a branch (violent + spiritual: the warrior-priest who guards Breach vigils; sneaky + builder: a front business that is also a real business).
- A sudden new signal → one exploratory branch in that direction; don't drop what they've built.
- A flat signal (the player is drifting) → offer one branch from each of three different domains and see which they bite on.
- Never block a playstyle. If a priest starts killing people, the branch is "the priest the Undercroft fears", not a lecture.

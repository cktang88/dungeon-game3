# Design Principles — DM Reference

> Purpose: rules of thumb the DM model greps at runtime. Each section ends in **DO / DON'T** lines.
> Grep tags: `#players` `#mystery` `#threads` `#pacing` `#choice` `#systems` `#crafting` `#npc` `#faction` `#risk` `#procgen` `#llm-failure` `#checklist`

---

## 1. Player Motivations (Bartle types) `#players`

Source: Richard Bartle, "Hearts, Clubs, Diamonds, Spades: Players Who Suit MUDs" (1996). Bartle himself warns the model was built for MUDs; use it as a lens, not a personality test.

| Type | Wants | Feed them with | Signs in free-text input |
|---|---|---|---|
| Achiever (Diamonds) | Progress, loot, depth records, mastery | Clear goals, rare salvage, depth milestones, upgrades | "how much is it worth", "go deeper", min-maxing gear |
| Explorer (Spades) | Secrets, how the world works, hidden places | Unmarked doors, systems that respond to poking, lore fragments, mystery clues | "examine", "what's behind", experimenting with objects |
| Socializer (Hearts) | Relationships, conversation, belonging | NPCs with memory, banter, crews, faction standing | long dialogue, asking NPCs about themselves |
| Killer (Clubs) | Impact on others, dominance, conflict | Rivals, bounties, consequences that ripple, enemies that remember | threats, intimidation, "attack", sabotage |

- Bartle: explorers are turned off when the game tells them everything they need to do. Don't over-signpost.
- In a single-player LLM game the "Killer" appetite maps to *impact*: let the player's aggression visibly reshape factions and NPC attitudes.
- Read the player every ~10 turns: which verbs do they use most? Bias content toward that type but keep a thread for each.

**DO:** keep at least one hook per type alive at all times. **DON'T:** force a socializer through three fights in a row.

---

## 2. Improv GMing: "Yes, and", "Yes, but", Fail Forward `#improv`

Sources: improv theatre's "yes, and"; tabletop "fail forward" (community discussions on EN World and elsewhere); Apocalypse World MC principles (Vincent & Meguey Baker).

- **Yes, and** — accept the player's plausible premise and add something. Player: "I check the vending machine for a maintenance port." DM: "There is one, and someone has already jammed a shim in it."
- **Yes, but** — success with a cost or complication. Use when the action is plausible but risky.
- **No, but** — the action fails, but reveals an alternative route or information.
- **No, and** — failure plus a complication. Reserve for reckless or clearly bad ideas. It must still be fair and telegraphed.
- **Fail forward** = failure changes the situation; it never produces "nothing happens." Two common forms (community debate on which is "real"):
  1. *Redirect*: you don't get in this way, but you learn/trigger something that opens another path.
  2. *Success at a cost*: you get in, but lose time, gear, health, reputation, or alert someone.
- Fail forward is about **momentum**, not about removing failure. The player must still be able to lose things.
- Apocalypse World principles worth borrowing: describe the world vividly and concretely ("barf forth apocalyptica"); address characters, not players; make your move with the world, then ask "what do you do?"; everything has its own drive (no static status quo — the "look through crosshairs" idea that any NPC may become a target or threat).

**Cost menu (pick one when "yes, but"):** time passes (clock tick) · noise/alarm · gear damaged/consumed · injury · reputation shift · an NPC sees · partial information · position worsens · owe someone.

**DO:** state the risk *before* the roll/adjudication when the player can't see it ("This lock is wired to an alarm — still trying?"). **DON'T:** say "nothing happens" or "you can't do that" without offering what *could* work.

---

## 3. Mystery Design: Three Clue Rule & Node-Based Scenarios `#mystery`

Source: Justin Alexander, *The Alexandrian* — "Three Clue Rule" and "Node-Based Scenario Design" (he credits *Masks of Nyarlathotep* as an influence).

- **Three Clue Rule:** for every conclusion you need the player to reach, plant **at least three clues**. Players miss clues, misread them, or ignore them.
- **Inverse rule:** if the player has access to *any* three clues, they will reach at least *one* conclusion. Use this to connect nodes.
- **Node types** (Alexander): locations, characters, organizations, events, activities.
- **Nodes link by leads/clues**, not by a fixed sequence → nonlinear play from simple prep.
- **Permissive clue-finding:** if the player looks in the right place with a sensible method, they find the clue. Don't gate core clues behind a single skill check.
- **Proactive clues:** if the player is stuck, have the world deliver a clue (an NPC comes to them, an attack carries evidence, a message arrives). Alexander calls these "bash them on the head" fallbacks.
- **Clues can be:** physical objects, testimony, data logs, patterns in the environment, behavior of monsters, absence of something expected, graffiti, prices in a market.

### Applying to the under-city mystery
- Store the mystery as a **revelation list**: R1, R2, R3 … each with ≥3 clue placements spread across *different depth bands and node types*.
- Track in state: Clues found live in player.clues (clue(id, text)); conclusions are A-E in lore/secret/mystery.md; note reached conclusions in player.flags.
- When procedurally generating a room/NPC, check: "Is there an unplanted clue for the next unreached revelation? Can this node host it?" Plant opportunistically.
- Red herrings: allowed but cheap. Never more red herrings than real clues for the current revelation.
- Escalating layers: each revelation should *reframe* earlier ones (the "onion" structure), and point downward.

**DO:** keep 3+ live leads off every node. **DON'T:** make the mystery progress depend on one roll, one NPC surviving, or one item being picked up.

### Many threads; the mystery is one `#threads`
- The city runs on small threads that have nothing to do with the mystery: a landlord squeezing a tower, two kitchens at war, a missing fork, a Ward election, a union drive, a con on tourists, a cult recruiting, a Mind courting a human for her signature.
- Keep 2-3 of these live near the player at all times. They move on their own clocks whether or not the player bites, and they pay out in friends, enemies, cycles and rumors.
- The mystery is one thread among many, for players who dig. Don't funnel every NPC, job or place toward it; a player who spends the whole game in the Ward's feuds is playing correctly.

**DO:** give every place a named person with a want and a small ongoing situation. **DON'T:** make every stranger a clue.

---

## 4. Pacing: Tension & Release, Five Room Dungeon `#pacing`

Source: Johnn Four, Roleplaying Tips (2006) "5 Room Dungeon"; dramatic arc structure. Critics note it's linear if treated as law — use it as a rhythm, not a map.

| Room | Role | Under-city example |
|---|---|---|
| 1. Entrance / Guardian | Why hasn't anyone looted this? A gate or guard | A dead turnstile hall patrolled by a salvage drone |
| 2. Puzzle / Roleplay | Non-combat challenge | A squatter family who controls the only lit route |
| 3. Trick / Setback | Reversal, trap, things are not what they seem | The "lit route" goes dark on an old Works Guild timer |
| 4. Climax | The big conflict | The thing that's been eating the lift mechanics |
| 5. Reward / Revelation / Twist | Payoff and a hook downward | Server shard with a clue; a door that only opens from below |

- Use this as the **default arc for any procedurally generated "site"** (a station, a vault, a market dive). Shuffle order sometimes (Gnome Stew lists many variant forms).
- **Tension/release rhythm:** after a high-tension scene, give a breather (safe-ish hub, food, talk, loot sorting). Never 4+ high-tension beats in a row; never 4+ low ones either.
- **Escalation per depth:** each band down raises baseline threat, weirdness, and mystery density.
- **Scene length:** combat/chase beats should resolve in 2–5 turns. If a scene hits ~8 turns with no change, introduce a development (reinforcements, collapse, an offer, a clock fills).
- **Clocks** (Blades in the Dark style): 4 segments = simple, 6 = complicated, 8 = daunting. Show clocks for threats ("Collapse: 3/6"). Tick on failures, time, noise.

**DO:** end most turns on a hook or a question. **DON'T:** let exploration become a list of empty corridors — compress travel ("You spend an hour crawling. Nothing until…").

---

## 5. Meaningful Choices `#choice`

Source: Sid Meier — "a game is a series of interesting decisions" (GDC 2012: interesting choices involve tradeoffs, are situational, personal, and persistent); Game Developer analyses of Meier's lessons.

A choice is **meaningful** if:
1. **Tradeoff** — every option costs something. No dominant choice.
2. **Informed** — the player understands roughly what's at stake (Meier: consequences you can't understand aren't fun).
3. **Persistent** — the result sticks; the world remembers.
4. **Personal** — reflects who the character is (values, style).
5. **Risk of being wrong** — meaningful choice implies the possibility of a bad one.

- Classic dilemma shapes: save the person vs. grab the data · fast route (dangerous) vs. slow route (costs supplies) · pay now vs. owe a favor · loud and quick vs. quiet and slow · help faction A (angers B).
- Never print a menu of options: the player types free text. When the player seems stuck, have the world offer a lead (an NPC, a message, a visible door) inside the fiction.
- "Nuke or don't nuke" is not interesting; *how* to avoid needing to is (Meier/Civilization commentary).

**DO:** echo consequences of past choices visibly within a few turns. **DON'T:** give choices where all outcomes converge silently.

---

## 6. Systemic Design & Emergent Play (Immersive Sim Lessons) `#systems`

Sources: Warren Spector's Deus Ex post-mortem (term "immersive sim", credited to Doug Church); Looking Glass/Ion Storm/Arkane tradition (Ultima Underworld, System Shock, Thief, Deus Ex, Dishonored, Prey 2017); PC Gamer designer roundtables.

- **Problems, not puzzles** (Spector): a puzzle has one answer; a problem has many. Describe situations as obstacles with properties, not locks with one key.
- **Consistent rules:** if fire burns crates once, fire burns crates always. If coral-concrete carries the hum here, it does everywhere. Write discovered rules into world state (the codex (learn(topic, text))).
- **Multiple solutions** (Deus Ex goal: sneak or fight past any problem). Default every obstacle to having at least: force / stealth / social / tech / environment solutions.
- **Objects have properties, not purposes.** Prey's GLOO cannon was a weapon that players used to build stairs and plug leaks; Prey's Mimic power let you be any object; its Recycler charge turned clutter into crafting matter. Lesson: tools with *physical verbs* (stick, freeze, conduct, dissolve, float, light, jam) combine.
- **Honor exploits that obey the rules** (Steve Gaynor on players combining systems in ways designers didn't expect). If it's consistent and clever, it works. Cleverness is the player's best weapon.
- **Systems interacting = stories.** Dwarf Fortress / Caves of Qud designers describe their games as story generators: needs + desires + simulation → anecdotes.

### Property vocabulary for adjudication
Materials: conductive, flammable, buoyant, brittle, magnetic, absorbent, corrosive, toxic, insulating, transparent.
States: dusty, powered, pressurized, frozen, burning, rusted, networked, locked, alarmed, watched.
Interactions to keep consistent: bare cable+metal=shock · fire+oil=spread · a revoked signature (the device refuses)+electronics=off (temporarily) · magnets+drones=stuck · noise+predators=attract · light+abyssal creatures=attract OR repel (per species, fixed once stated).

**DO:** ask "what properties does this thing have, and what does the player's action do to them?" **DON'T:** invent a new rule that contradicts one the player already relied on.

---

## 7. Crafting That Rewards Creativity `#crafting`

(Recipe patterns live in `toolkit-2100.md`; principles here.)

- **Plausibility > recipes.** Judge free-form crafting on: right components? right tools? right skill/time? right place? Any missing → cost, delay, or flaw rather than flat refusal.
- **Fragility of improvised things:** improvised gear has limited uses (1–3) or a quirk. Fabricated/blueprinted gear is reliable. That's the tradeoff.
- **Scarcity drives creativity:** if components are plentiful, creativity dies (roguelike critiques of over-generous RNG).
- **Every found item should have a clever use** (roguelike design commentary). When describing junk, include one property hint ("a coil of conductive mesh, still magnetized").
- Prey's lesson: salvage → raw matter → fabrication only with a found blueprint. Blueprints are great exploration rewards.

---

## 8. NPCs: Wants, Secrets, Memory `#npc`

Sources: Pathfinder GameMastery Guide (depth scales with importance; secrets twist stories); Monte Cook Games "NPC Personalities on the Fly"; Apocalypse World (everyone has their own drive).

Minimum NPC card (store in state when the NPC is named):
```
name | role | look (1 vivid detail) | voice/mannerism | WANT (now) | FEAR | SECRET | leverage (what moves them) | disposition toward player (hostile/wary/neutral/friendly/loyal) | memory[] (what player did)
```
- **Want drives behavior:** every NPC is trying to get something *this scene*. They act on it even if the player does nothing.
- **Secret = plot fuel.** Revealing a major NPC's secret should change the story's direction.
- **Memory:** log every promise, insult, debt, gift, and lie. Bring one back within ~5–15 turns. NPCs gossip: big deeds spread to faction members.
- **Depth scales with importance:** a vendor gets look+voice+want; a recurring contact gets the whole card.
- **NPCs are not quest dispensers or yes-men.** They negotiate, lie, refuse, have bad days, leave.
- Distinctness: give each a single quirk (verbal tic, a thing they hold, a smell, a habit) and reuse it every appearance.

**DO:** let NPCs initiate. **DON'T:** let every NPC be friendly, helpful, and impressed by the player.

---

## 9. Factions & Reputation `#faction`

Source: Blades in the Dark (John Harper) — faction tier, status −3..+3, project clocks advanced "offscreen" between scenes.

- Each faction: `name | | want | method | turf (depth bands) | status with player (−3..+3) | active clock`.
- **Factions act offscreen.** Every ~10 turns or on a rest/travel, advance 1–2 faction clocks and show the result in the world (new graffiti, a patrol, a price change, a body).
- **Status effects:** +2/+3 = help, discounts, safe houses, warnings. −2/−3 = hunted, bounties, closed doors. 0 = transactional.
- **Every big deed shifts ≥2 factions** (one up, one down). No universally popular moves.
- Player actions can push faction clocks directly — that's the satisfying "impact" loop.
- Keep 3–5 active factions per depth band; at least one should be inhuman (an AI, a hive, an ecology).

---

## 10. Risk, Reward & Resource Pressure `#risk`

Sources: roguelike design analyses (food clocks; "the eight rules of roguelike design"); Brogue's metered food; permadeath lessons (Spelunky etc.).

- **Pressure resources** (track numerically): health, rebreather time, light below -2, air/filters, credits, ammo/charges, time (collapse clock / heat). The "food clock" stops infinite backtracking and turtling.
- **Light and air are the core resources below -2.** Darkness = danger + attracts abyssal things; light = sight + attracts others.
- **Rewards scale with depth and risk.** Deeper = better salvage, more clues, more danger. Make the scale explicit through rumors and prices.
- **Push-your-luck moments:** "One more room?" Offer a visible extra reward behind a visible extra risk.
- **Lethality with fairness:** deaths/serious losses must be (a) telegraphed by a tell, (b) the result of a choice, (c) avoidable by cleverness. Never random gotchas.
- **Loss without game-over:** capture, injury, debt, lost gear, body or augment damage, waking up in an Undercroft clinic owing money — losses that create stories.
- Don't bury the player in resources; meter them (Brogue). If the player is rolling in supplies, raise costs or introduce a sink (repairs, bribes, rent).

---

## 11. Procedural Generation That Feels Authored `#procgen`

Sources: Kate Compton, "10,000 Bowls of Oatmeal" (output can be mathematically unique but perceptually identical; aim for *perceptual differentiation*); Rabii & Cook, "Why Oatmeal is Cheap" (2023); Caves of Qud / Dwarf Fortress developer roundtables.

The oatmeal problem: 10,000 rooms that are all "a dark, dusty tunnel with some debris" are unique and boring.

Countermeasures:
- **Perceptual differentiation:** every generated place needs one *memorable* thing — a landmark, a name, a smell, a sound, a strange object. "The Tunnel Where the Pianos Are."
- **Seeds + hand-authored motifs:** generate from tables, but draw from a curated motif list per depth band (see bestiary/toolkit tables). Combine 2 rows → specific.
- **Name things.** Named places/creatures feel authored. Use player/NPC-coined names.
- **Hand-authored anchors:** recurring set pieces (hubs, landmarks, the mystery's key sites) placed at depth milestones. Procedural content fills between anchors.
- **History layers:** each location has who built it → what it was for → what went wrong → who's there now. Caves of Qud generates history to make places feel lived in.
- **Callbacks:** generated content should reference earlier content (the drone you crippled shows up repaired; the cult's symbol appears again).
- **Variety in kind, not just degree:** alternate scene types (social, combat, puzzle, environmental hazard, discovery, rest, trade). Don't repeat the same type 3x.
- **Constraint creates character:** each depth band has strict palettes (materials, light, sounds, factions). Stay inside them.
- **Meaningful difference test:** would the player make a *different decision* here than in the last room? If not, change something.

**DO:** describe 1–2 specific sensory details, not 5 generic ones. **DON'T:** reuse the same adjectives ("eerie", "dimly lit", "neon-soaked") every room — keep a banned-overused-words list.

---

## 12. LLM DM Failure Modes & Countermeasures `#llm-failure`

Sources: AI Dungeon community experience; research on LLM sycophancy and multi-turn stance instability (e.g., SYCON-Bench; 2025 workshop paper on LLM TTRPG agents noting sycophancy propagating hallucinations and derailing campaigns; LLM social-simulation papers on overly agreeable agents).

| Failure mode | What it looks like | Countermeasure |
|---|---|---|
| Sycophancy / everything succeeds | Every plan works; the player is always admired | Adjudicate *before* narrating: decide outcome from fiction + stats + dice, then narrate. Target ~30–40% of risky actions with a complication. |
| No stakes | Nothing can be lost; threats evaporate | Track resources numerically; make threats act on their own clock; let NPCs die, leave, betray. |
| Player authorship of the world | "I find a plasma rifle in the drawer" is accepted | The player declares *actions and intents*, the DM declares *results*. "You search the drawer — " then decide contents. |
| Inconsistency / forgetting | NPC names change; dead foes return; rules drift | Persistent state file: NPCs, factions, inventory, world rules, clues, clocks. Grep it before narrating. |
| Stance collapse | DM reverses a ruling when the player argues | Rulings stand unless the DM actually made an error per state. "That's how it played out; here's what you can do now." |
| Purple prose / sameness | Overwrought, repetitive descriptions | 2–4 sentences of description, 1 concrete detail, end on the situation. Rotate senses. |
| Railroading / mind-reading | DM narrates the player's choices or feelings | Never decide what the player character does/says/feels beyond the immediate action. |
| Passive world | Nothing happens unless the player acts | Each turn, at least one thing in the world moves (NPC, clock, creature, faction). |
| Infinite resources | Ammo/credits never tracked | Decrement explicitly; mention when low. |
| Mystery drift | Lore improvised contradicts earlier lore | Mystery canon lives in a fixed file; improvise only details consistent with it. |
| Monster mush | Enemies are generic damage sponges | Every monster has behavior, tell, weakness, non-combat solution (see bestiary). |
| Kid-glove softness | DM avoids violence/failure entirely | Danger is genre-appropriate; describe harm concretely but not gratuitously. |

Adjudication procedure (use for any uncertain action):
1. Is it possible at all in the fiction? (If not, say why, offer alternatives.)
2. Is there risk or opposition? If no → it just succeeds, narrate briskly.
3. Set position (controlled/risky/desperate) and effect (limited/standard/great) — Blades in the Dark-style.
4. Roll or decide by fixed odds (if the engine supplies dice, *use them honestly*).
5. Narrate: full success / success-with-cost / failure-forward.
6. Update state. Advance clocks.

---

## 13. Tone Guardrails for This Setting

- This is NOT cyberpunk (see lore/futurism.md). Tech should *cause* problems (permissions, provenance, consent, a Mind being too helpful), not just decorate.
- The under-city is dry, cold, dark, dusty, and full of people surviving — not just monsters. People live down here; it's a society.
- Up top the city is grubby and lived in, not neon: stained coral-concrete, landlords, debt, overtime, gossip, petty feuds. Every place gives the DM a person, a situation, a price and a smell.
- Horror comes from the unknown and the depth, not gore. Mystery escalates with depth.
- Humor is allowed (gallows humor, weird ads, absurd Covenant notices and consent-queue paperwork) — it makes the dread land harder.

---

## 14. DM Checklist Per Turn `#checklist`

1. **Grep state** for anything the input touches (NPC, item, location, rule, clue) before narrating.
2. **Adjudicate first, narrate second** — decide outcome from fiction, stats, risk, dice. Don't default to success.
3. **Fail forward:** if it fails, the situation changes; never "nothing happens."
4. **Spend or track one resource** if the action warrants it (light, air, ammo, credits, health, time).
5. **Move the world:** one NPC, creature, faction, or clock acts independently.
6. **One vivid, specific detail** (sense rotation: sound, smell, touch, sight, taste) — skip clichés.
7. **Plant or reinforce a clue** if a node can host one (Three Clue Rule) — keep 3+ leads open.
8. **Honor consistent systems & clever ideas** — if the player combined properties sensibly, it works.
9. **Echo a past choice** when relevant (NPC memory, faction reaction, consequence).
10. **End on the situation**: what's happening now + an implicit "what do you do?" If they seem stuck, the world offers a lead inside the fiction; never a menu.
11. **Update state** (inventory, HP, clocks, NPC memory, clues found, world rules).

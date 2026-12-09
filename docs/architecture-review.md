# Architecture review: what makes SALTGRAVE feel alive

## How a turn works

1. **Before the turn**, the referee (`src/referee.ts`, Liquid d1.2-ultra) classifies the action: intent, risk, DC, impossible, dictating, claimed past. `src/continuity.ts` then turns that into action notes: scope, stay put, misquotes, memory probes.
2. **Context.** The DM (Haiku, `src/dm.ts`) gets three parts:
   - the whole played conversation, verbatim, up to about 400k characters;
   - the lean system prompt;
   - a per-turn `<state>` block: clock, sheet, where, CAST, this place, tracked attributes, facts on record, corrections and up to 2 director pushes.
3. **Narration.** The DM looks things up and records changes with `run_code`, a sandboxed game API (`src/sandbox.ts`), then narrates. NameGate hides unheard names as the text streams.
4. **After the turn, in the background:**
   - The ledger auditor (`src/auditor.ts`) books what the prose showed but the code missed: items, money, canon, chronicle, attributes, and now **NPC memories**.
   - The post-check (Jev) re-reads the narration for continuity, dictation and offers. Its findings become next turn's `FIX THIS`.
   - The career planner runs.
5. **The world** is a SQLite store of markdown documents: npcs/, locations/, lore. Search is FTS5.

The game is strong at **not breaking**: honest dice, no player dictation, codes and times kept, no invented pasts. It was weak at **depth**: the world was consistent but thin.

## What was missing, and what changed

| Gap | Effect in play | Fix |
|---|---|---|
| NPC documents had wants, fears, secrets and gated knowledge, but the lean context showed the DM only name + descriptor. | NPCs played as stock types: helpful clerk, wary carer. Seeded secrets (Odette saw QD bring the player in) never shaped behaviour. | **CAST block** each turn for the people here and anyone the player names: who, voice, wants, fears, hides, knows, remembers. The people in the exchange get full detail. |
| Nothing wrote NPC `## Memory` (empty in every playtest). | Past about 100 turns, people forget the player. Nothing records who saw what, so knowledge "leaks". | The ledger writes **one memory line per person who dealt with the player**, plus "(overheard)" lines for witnesses. Lines are checked against the turn's words. |
| Live-invented NPCs were often a descriptor and nothing else. | Characters made up on the fly had no inner life to play from. | Writing a thin `npcs/` document returns a note: add wants, fears, knows/secrets and voice. |
| The familiar speaks in about a third of turns but had no character. | A generic assistant voice; the player's closest companion felt like a search box. | `familiar.md`: dry, exact voice; its own unease about the missing days; clear limits; the mystery's hidden partition (never volunteered). It has memory and leads every CAST. |
| Places were frozen between visits. | Coming back hours later found the same scene. | `move()` tells the DM how long the player was away and to show **one change** since then. |
| Time-of-day drift ("Good morning" at midnight, dawn at 15:00). | Immersion breaks. | `timeLint` checks greetings and light against every hour the turn covered, and sends a correction next turn. |
| Older facts about the people here fell out of FACTS ON RECORD. | Few callbacks. | Facts are now ranked by relevance to the action **and** to the people and place in the scene. |
| Consequences didn't travel. | Threatening Dov changed nothing for Wen. | **Gossip with provenance.** The ledger marks talk-worthy moments ("spreads"). About 6 game hours later they reach up to 3 people tied to the witness (same faction or same place) as "(heard from Dov) ..." memories, which CAST shows. Knowledge moves only along these lines. |
| Resuming a save dropped you at a bare prompt. | No way back into the scene. | CLI "previously" recap, plus `/people` (who you've met, as you know them). |

## Next levers (not built yet)

- **Relationship arcs.** `attitude_to_player` is tracked as free text. A small trust scale per NPC, moved by the ledger, would let the DM gate what people share ("knows ... if treated kindly") consistently.
- **Web UI.** A people panel and a "previously" card, matching the CLI.

## Validation (blind A/B, social persona, 24 turns, same seed world)

Two judges, blind to which build was which:

| | Old build | New build |
|---|---|---|
| Judge 1 overall | 4 | **7** |
| Judge 1 NPC depth | 5 | **8** |
| Judge 1 living world | 3 | **7** |
| Judge 1 pull | 4 | **8** |
| Judge 2 overall | 5 | **7** |
| Judge 2 characters | 5 | **7** |
| Judge 2 pull | 4 | **7** |

What the judges saw in the new build: the carer acts from fear (rosary, "alright?", refuses to pull logs with the wall listening), the clinic Mind is quietly menacing ("Night queues are logged, Odette. I'm sure it was nothing."), and off-screen actors move (a log pull requested and cancelled, a vault query, a man on the back lift). The old build stalled in an eight-turn guess-the-name loop with a passive, nameless carer.

What they flagged:
- Repeated character tics. Fixed: CAST now says a habit shows at most once every few turns.
- People reacting to what only the player heard through the familiar. Fixed: CAST marks the familiar's channel as private.
- Timeline slips in invented timestamps. Fixed in round 2 (below).
- A wish for NPC agendas on a timeline. Built in round 2 (below).

## Round 2: people's own schedules, and one timeline

**NPC schedules** (`src/schedule.ts`):
- **Who gets a plan:** people who matter now (met, at the player's location, or who have heard of the player). The plan covers the next 6–30 game hours and is written in the background from their document: wants, fears, secrets, memory. At most 2 plans per turn. A person is re-planned when their plan runs out or they've gained 2 or more memories since it was made.
- **Plans are their own business.** Most steps are mundane: shifts, sleep, errands. One step may move something they want forward. They can react to what they heard about the player, in their own interest. They never come looking for the player with offers.
- **When a step comes due, it happens off-screen.** The person's document moves to the new place, they remember it ("(did) ..."), and the timeline records it, hidden from the player.
- **If it happens where the player is,** a MEANWHILE note tells the narrator to show it in passing.
- **If they're mid-conversation with the player,** they don't vanish. The narrator is told they have somewhere to be. They go when the moment allows, at most 90 minutes late, unless the player gives them a reason to stay.
- **CAST shows each present person's next plan,** so the narrator can let it show: glancing at the time, wrapping up.

**Timeline** (`src/timeline.ts`):
- **Booking.** Every event the narration puts a time on is booked by the ledger as an absolute game minute, in order. That covers clock times, dates, "three nights ago", and times on records. A clock time is only booked if the narration actually said those digits.
- **What the narrator sees.** A TIMELINE block of the relevant entries plus the most recent, in chronological order, with NOW marked. The rule: every stated time must fit it, and "before" and "after" follow its order.
- **Slips.** Re-timing an event the story already fixed is a TIMELINE SLIP, corrected next turn: "keep the first time; if a character misremembers, let someone or the record correct it".
- **Backstory.** The player's own backstory times are fixed when a game starts or a save loads. The 72 removed hours run from Day -5 03:10 to the unconscious arrival at 03:10 on Day -2, three days before waking. Without them, the narrator invented conflicting ones (an intake placed both "three nights" and "eleven days" ago).

### Round 2 validation (blind A/B, goal persona, 24 turns)

**First pass: the schedules alone.**

| | Old build | New build |
|---|---|---|
| Judge 1 overall | 6 | 5 |
| Judge 2 overall | 6 | 6.5 |
| World moves on its own | 5, 5 | **7, 8** |
| Time consistency | **7, 8** | 4, 4 |

The world clearly moved: a six o'clock deadline, people coming and going, an alarm raised. But times got worse. Causes:
- Day-only times were shown with an invented noon.
- Future events weren't marked, so a 09:00 review was "missed" at 01:30.
- Passing details were booked as timed events.

All three are fixed, and timeLint now flags "this morning" treated as past in the small hours.

**Second pass, after the fixes.**

| | Old build | New build |
|---|---|---|
| Judge 1 overall | 4.5 | **6.5** |
| Judge 2 overall | 5.5 | **7** |
| Time consistency | 6, 6 | **7**, 6 |
| World moves on its own | 3, 5 | **6, 7** |
| Characters | 5, 6 | **7, 8** |
| Pull | 4, 5 | **7, 7** |

The new build's last turn collapsed into one bookkeeping line ("The fibre is logged in your jacket pocket, and it's 02:47."). A real action narrated in under 25 words now gets one redo.

## Round 3: why the mistakes happen, and the overhaul

### The mistakes, grouped
- **Invented specifics drift.** Times are re-told differently or in the wrong order. A ladle becomes a spoon. A satchel goes from the drawer to the table. A pod is "readied" after it was logged at the depot.
- **People know what they couldn't.** They react to the familiar's private channel, or recall things nobody said.
- **Loops and stalls.** Six "No"s in a row; every lead is "one signature away"; the same gatekeeper beat over and over.
- **Output slips.** First person, "the player might ask next", past tense, a one-line turn.

### Root causes
1. Specifics are invented inside the prose and recorded afterwards, if at all. The ledger reconstructs them later, in its own words.
2. Consistency depends on Haiku re-reading a transcript of up to ~100k tokens and *noticing* that 23:12, or the ladle, was already established.
3. Every check runs after the player has read the text: referee notes, ledger audit, post-check, lint. Fixes land a turn late, as visible retcons.
4. The rules conflict ("restricted stays restricted" vs "never a dead end"). The model can't see its own pattern across turns, so it falls back to the safe refusal.

### The cause underneath
One model pass was asked to decide what's true, remember everything and write the prose, all at once. Truth was a by-product of prose. Every safety system sat downstream of publishing.

### The overhaul: a staged turn, with code owning the truth
1. **Gather (code).** The record for this scene: the cast with what each person knows and remembers, tracked objects, facts on record, the timeline, people's plans.
2. **Act (model and tools).** Look things up and roll dice.
3. **Decide (model, hidden).** The narrator calls a `decide()` tool (src/beat.ts) before it may write prose:
   - outcome;
   - new specifics as "thing = exact detail";
   - times as "when = what";
   - reveals as "who: what <- how they know it";
   - what changes for the player.
4. **Check and record (code, before a word is shown).** The beat is rejected for:
   - a time that contradicts the timeline;
   - the future told as past, or an UPCOMING event treated as done;
   - an established specific re-told differently;
   - a reveal with no source, or through the player's familiar;
   - a turn where nothing changes, or the same change as the last two turns.

   A rejected decision comes back as a tool error and is redone unseen (at most twice). An accepted one is committed at once, in the narrator's exact words: specifics to canon, times to the timeline.
5. **Write (model, streamed).** Prose from the accepted decision. The decision never reaches the player or the remembered conversation.
6. **Verify (code).** A time in the prose that the beat didn't decide is caught. The ledger, post-check and lint stay on as the backstop, no longer the main defence.

Until a decision is accepted, the request uses `tool_choice: any`, so the model can look things up and roll, but can't narrate. That costs one extra short round trip per turn. `BEATS=off` restores the old pipeline.

### Round 4: the beat as text lost; the beat as a tool call

The first version wrote the beat as a `<beat>` block at the head of the streamed narration. Blind A/B against the pre-beat build (goal persona, 24 turns):

| | Pre-beat build | Text beat |
|---|---|---|
| Judge 1 overall | **6** | 5 |
| Judge 2 overall | **7** | 5 |
| Judge 2 continuity | **7** | 4 |
| Judge 2 pull | 5 | **7** |

The beat did what it was for on momentum and pull: a sharper hook, fewer dead turns. But the text format broke other things:
- raw `<run_code>` blocks leaked into the prose;
- a turn came out in first person;
- the stamp order, the form's whereabouts and a gate's state were re-told differently. These were mostly details the beat never listed.

**Diagnosis.** Writing structured markup at the head of the prose pushes the narrator into "markup mode". Tool calls get written as text, the voice wobbles, and a rejection has to abort a live stream. The decisions are data, so they belong in a tool call.

**Fix.** `decide()` is now a real tool, forced before any prose. A tool call written out as text is detected and redone, never shown.

### Round 5: decide() as a tool, against the pre-beat build

Blind A/B, goal persona, 24 turns. The baseline is the round 4 pre-beat transcript.

| | Pre-beat build | decide() |
|---|---|---|
| Judge 1 overall | 5 | **5.5** |
| Judge 2 overall | 5.5 | **6** |
| Momentum | 3, 4 | **7, 7** |
| Pull | 4, 4 | **6, 7** |
| Continuity | **6, 6** | 3, 4 |

- **What worked:** 23 of 23 play turns decided before narrating, and none of them leaked markup. The story moved every turn, with an amended record, the unbadged escorts, a crate, a paid gate log and a lane to search. The old build spent its last third on six "sealed until you sign" walls.
- **What broke continuity:** state the prose changed but code never held.
  - The player walked down Kettle Street, but no `move()` was made, so WHERE still said the clinic room. Four turns were then narrated from inside it.
  - A 40-cycle payment was followed by "your balance is still ninety".
- **NameGate bug:** a name used as a noun modifier came out as "behind the the laundry owner laundry".
- **A first-person slip:** "I'd like the night carer to hear...".

**Fix (same principle: code owns the truth).**
- `decide()` now also commits `player_at` (exactly where the player stands at the end of the turn) and `cycles_change`.
- Code records the spot, which WHERE shows as "RIGHT NOW the player is ...".
- Code applies a payment the code didn't make. It rejects one that disagrees with the code or would overdraw.
- Code hands the resulting place and balance back for the prose to use.
- Unshowable prose (markup, first person outside dialogue, a doubled article) gets one unseen redo.
- NameGate holds "the + name" until the next word, so the result reads "the laundry owner's laundry".

### Round 6: with place and money committed

| | Pre-beat build | decide() + state |
|---|---|---|
| Judge 1 overall | 5 | **5.5** |
| Judge 2 overall | 5 | **6** |
| Momentum | 3, 4 | **5, 7** |
| Pull | 4, 4 | **6, 7** |
| Continuity | **7, 6** | 4, 4 |

The place and money slips were gone, and there was no leaked markup or doubled articles. Both judges named the same two remaining faults, and each was another piece of truth with no owner.

1. **The clock.**
   - The player waited, and code advanced the clock 01:25 → 07:10.
   - The prose never showed the hours pass: dawn simply appeared.
   - The 07:10 filing the scene was built around never happened. A booked UPCOMING event had nothing to make it land.
   - **Fix:** the accepted `decide()` result now carries the clock and how far it moved ("show that time passing"). It also lists every booked event that came due on the way ("show whether it happened"). Anything that comes due later in the turn goes to the next turn's MEANWHILE.
2. **A gatekeeper relay.**
   - Kray, Odette, Tomas and the clerk each said "needs a signer".
   - The stall check compared the wording of `changes`, and each refusal was worded differently.
   - **Fix:** `decide()` now states `progress`, meaning what the player gained. Refusals and redirections count as none. A third action turn running with nothing gained is rejected.

### Round 7: with the clock, due events and progress committed

| | Pre-beat build | decide() + state + clock + progress |
|---|---|---|
| Judge 1 overall | 5 | **6** |
| Judge 2 overall | 5 | **6** |
| Continuity | 5, **6** | 5, 5 |
| Momentum | 4, 4 | **6, 7** |
| Pull | 4, 4 | **6, 7** |
| World | 5, 6 | **7, 7** |

Continuity is now roughly level with the old build. In rounds 5 and 6 it trailed by 2–3 points. The new build keeps its clear lead on momentum, pull and world.
- **Clock:** both judges found it clean once the morning began, with no unshown jumps.
- **Money:** adds up whenever it is stated. One tram fare was "logged" without an amount.
- **Prose:** no leaks, and no wrong person or tense.

#### What's left, and the next lever
1. **The drip-fed wall.** The progress check now forces something every third turn. The model meets it with one convenient breadcrumb a turn: a clerk mis-speaks, a slip sits on a belt. Real reveals should be bought with trade, trickery or risk.
2. **Dropped hooks.** "Your record was amended", Kray's insiders and Odette's promise are set up and never come back. Due *times* now have an owner; open *threads* don't. The next lever is a thread ledger that code owns:
   - `decide()` opens a thread ("the amended record: who amended it") and closes it when answered.
   - The ledger shows the open threads, oldest first.
   - A thread untouched for N turns is pushed back into play.
3. **Small logic slips inside a scene.** Examples: a badge the player doesn't have, a supervisor "called" while already present. These are per-scene object and person positions that no record holds yet.

## Round 8: one story log, everything else derived

**The problem.** Each fix in rounds 4–7 added another array to the save: canon, chronicle, timeline, beats, spot, history. Each one was written in its own place and could drift from the others. A thread ledger would have added one more.

**The change.** Event sourcing: one append-only log, with every other view derived from it.
- **The log.** A SQLite table `story(turn, start, end, loc, player, dm, decision, ops)` gets one row per turn, plus an FTS5 index over the player and DM text.
  - Every leaf mutator (`addCanon`, `addChronicle`, `retireCanon`, `addTimeline`, `pushBeat`, `setSpot`, the hook moves, `addMemory`) calls `record(op, args)`.
  - `logTurn` writes the turn's ops with its row.
- **Derived state.** `rebuild()` replays the ops through the same functions, and the state they produce is only a cache. `npx tsx scripts/rebuild.ts <save>` regenerates it. A real round-7 save migrates (in one transaction, through a `snapshot` op) and rebuilds byte-identically.
- **Views.** `story/timeline.md`, `facts.md` and `hooks.md` are materialized for the DM to read, and are read-only to its code. The sandbox's sim proxy throws on writes to logged state. `recall(words)` runs a full-text search over every past turn.
- **History.** The DM's history and its continuity check read from the log (`recentTurns`, `narrations`), not from a copy kept in the state.
- **Hooks.** These are the thread ledger, built on the same log.
  - `decide()` takes `hooks_opened`, `hooks_touched` and `hooks_closed`.
  - A hook untouched for 6 turns is listed as quiet. At 12 turns it is overdue, and the decision is sent back at most once a turn, separately from the two retries for real errors.
- **Review.** A subagent reviewed architecture and bugs and found nine issues, all now fixed. Among them: truncated raw decisions aborted turns; hook rejections used up the retries; fuzzy matching hit the wrong hook; turn numbering was off by one; migration was not atomic; a rebuild during a crash window applied a turn that never happened.
- **Tests.** About 30 new ones, covering record, replay, migration, rebuild equivalence, hooks and the sandbox guard.

### Round 8 validation: large free eval

Setup:
- **Player.** A free, fast reasoning model on OpenRouter played the simulated player. It took 1.5 s per decision at low effort, and 30 parallel calls ran without rate limits.
- **Runs.** 20 runs of 24 turns: 4 personas (goal, social, explorer, bored), with 2 runs each for the new build and the round-7 build, and 1 run each with that model as DM.
- **Judging.** Four blind in-session judges scored 12 randomized pairs.

Calibration first. Used as a *judge*, the free model reversed the careful judges on momentum and preference: it preferred the old build 17 times out of 18. Its per-turn stall rate swung from 0.21 to 0.54 on the same transcript. The one thing it measured reliably was objective prose defects. So it plays the player and counts defects, and in-session judges give the verdicts.

| | New (log + hooks) | Round-7 build |
|---|---|---|
| Blind pairs won | 3 of 8 | 5 of 8 |
| Mean overall | 5.7 | 6.3 |
| Prose defects per run (3-sample audit) | **0.71** | 1.75 |

- **Verdict.** The split is within noise (sign test p≈0.7, and judges disagree by 2–3 points on the same transcript). The consolidation was meant to keep behaviour the same, and on this sample it is neither better nor clearly worse. It does produce fewer prose defects.
- **Model as DM.** The new build beat it 3 to 1, with a mean overall of 6.6 against 4.75. It turns out empty checks and gatekeeper loops ("Nothing shifted", "Sender identity sealed").
- **Worst new-side defect: a position slide.** After the player rode off in a pod, a question turn's `player_at` put them back in Recovery Room 4. Every later turn trusted that record (pairs 5 and 11, both flagged by their judges). The old build had the mirror bug: "still on Kettle Street" for six turns during a pod ride.
  - The cause: `player_at` is restated on every turn, so a stale value from the location doc can overwrite the truth.
  - **Fix.** `checkBeat` now sends back a new position that shares nothing with the current one when the player's input carries no movement (arriving where they were bound is allowed). It uses the hooks' soft once-a-turn budget. On the 231 logged turns it flags the real slide plus one other turn, a correction, which costs a single retry.

### What's left
1. **Gatekeeper and empty-check loops** are still the main reason a run loses, on both builds. Judges named them in 9 of 12 pairs. The progress check forces *something* every third turn. It does not stop a familiar that answers "I won't guess" five times.
2. **T1 re-narrates T0's waking scene** in every run, on both builds.
3. **Meta leaks.** "Day -5" and "Day 1" turned up in the prose. `proseDefect` now catches them and sends the prose back for a redo.
4. **NPCs named before they are introduced** (Mara). This is a people-gate miss.

### The free model as DM: effort and routing
- **Speed.** Measured with `scripts/turnbench.ts`: 9 real turns per configuration on one mid-game save, with referees on. Median full turn:

  | Config | Median turn |
  |---|---|
  | Ember low | 4.9 s |
  | Ember medium | 5.5 s |
  | Haiku | 7.2 s |
  | Ember high | 9.2 s |

  Its tokens per second run 2–3× Haiku's, but hidden reasoning means it emits more tokens, so the totals come out close. Its text arrives in one burst after the reasoning.
- **Quality.** Four blind three-way sets (24 turns each), Haiku vs Ember low vs Ember high. Haiku ranked first in all four. Ember high ranked last in three, with a mean overall of 4.4 against 5.1 for Ember low and 7.25 for Haiku. More reasoning didn't fix its main weakness, empty checks and gatekeeper loops.
- **As a judge.** On the 12 round-8 pairs it agreed with the in-session judges on 9 at low effort and 8 at high.
- **Forced tools.** Meta's endpoint for the model accepts only `tool_choice: auto`, so the forced `decide()` request is routed to Vertex. With `auto`, the model wrote prose before deciding in 8–9 of 10 tries, so dropping the force would cost a retry on most turns. The force stays.

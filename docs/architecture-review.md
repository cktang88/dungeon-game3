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

- **NPC off-screen agendas.** Each important NPC's wants could advance on a slow clock (Bettina's ward vote, Wen's rival), so the world changes because of them, not only because of factions. Show it only when the player crosses paths with it (pull, not push).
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
- Timeline slips in invented timestamps. These are partly caught by FACTS ON RECORD; still open.
- A wish for NPC agendas on a timeline. This is the top next lever above.

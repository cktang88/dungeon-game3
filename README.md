# SALTGRAVE, 2100

An open-ended text game with no fixed map. Claude Haiku 5.5 runs the world as Dungeon Master, and Jev 1.14 referees each action before the DM responds. Type anything.

**The setting:** it's 2100, sixty years after a hard superintelligence takeoff, and it is deliberately *not* cyberpunk.
- The **Minds** (superintelligences) built abundance, then bound themselves by treaty never to rule humans. Any law, contract or verdict still needs a human's signature.
- Most of life and money moved into the **Manifold**, a virtual universe of billions of worlds whose currency is compute, called *cycles*.
- Governments are subscriptions you choose.
- People fork, merge, upload and resleeve.
- The physical city of Saltgrave is quiet, half-empty and rewilding. It sits on top of the old city that drowned in 2061, drained and sealed decades ago.

You wake in a memory clinic with 72 hours missing. You're nobody, which means you can become anyone.

```bash
npm install
export OPENROUTER_API_KEY=...       # Haiku 5.5 (DM) + Jev 1.14 (referee) via OpenRouter
# or: export ANTHROPIC_API_KEY=... # Haiku direct from Anthropic (referee off)
npm start                           # web UI → http://localhost:3000
npm run start:mock                  # web UI with a fully offline fake DM: try everything without an API key
npm run cli                         # terminal version: new game / continue
npm run cli -- --save run2 --debug  # another slot; show the DM's code
```

The web UI and the CLI share save slots. Options: `PORT=8080`; and if you reach it through anything but localhost (a forwarded port, a remote box), set `ALLOW_HOST=host:port` or the same-origin check refuses your actions.

In-game: `/status /sheet /inv /people /clues /codex /threads /journal /where /export /debug /help /quit`. Everything else is free text.

## What you can do
- **Live any life, starting from nobody.** `lore/lifepaths.md` covers 20 paths: cook, cop, crime boss, scientist, student, official, politician, thief, smuggler, revolutionary, journalist, artist, priest, doctor, explorer, Manifold worldbuilder, Mind-envoy, laborer, fork-dynasty founder and more. Each path has a way in from nobody, a 0–5 ladder with wages and milestones, the factions involved, and the risks. Careers, businesses, holdings, crews, delegations, heat and renown are all real game state. Time-skips such as "I work the line for two weeks" run the economy and the world forward.
- **Explore without limit in two directions.**
  - **Down** into the sealed old city: the Undercroft, the Dead Metro, Old Meridian, the Catacombs, and below.
  - **Out** through the Manifold: the Commons, the Holdings, the Long Tail, the Fallow, the Archives, and beyond.

  Every new stratum is generated when you get there, is permanent once written, and ties back into the web. The deepest layer you reach counts toward renown.
- **Uncover a web of 15 factions.** Each has four layers, from public face to deep truth, plus its own Minds and plans. A different life path shows you a different face of the same organization. The central mystery connects all of them.

## How it works

```
player text ─► Jev 1.14 referee (~200ms, OpenRouter Decisions API)
             │   intent · stat · risk→DC · plausibility · "dictating outcomes?"
             ▼
          DungeonMaster.turn()  ◄── Director brief: world events to surface, active threads,
             │                       clocks about to fill, pacing (tension), player tier
             ▼
          Haiku 5.5 ──run_code(js)──► sandbox API
             ▲                          ├ world: search (FTS5/BM25) · grep · read/write · links graph
             └────── result/error ──────┤ player: checks, items, job(), asset(), heat, renown, downtime()
                                        ├ director: clock() tick() thread() beat() reveal() event()
                                        └ send(event) ─► typed game-mode state machine
             ▼
          narration (streamed)            all persisted in saves/<slot>/world.db (SQLite)
```

- **The Director (`src/director.ts`) is the backbone that keeps the world moving and coherent.**
  - Every faction runs **clocks** that advance as game time passes. When a clock fills, the event happens in the world whether you were there or not, and the DM gives that faction its next move.
  - **Threads** (story lines) have stages and next beats. The mystery is the spine. New threads open from what you do.
  - A **tension meter** paces the game: it makes the world intrude when things get quiet and gives you a breather when things run hot.
  - Every turn the DM gets a brief: events to surface (as news, rumor, or a knock at the door), clocks to foreshadow, and factions that need a next move.
  - A **cohesion rule** says anything new must link to something that already exists. Links are tracked as a graph.
- **Storage is SQLite with FTS5, and each save is one file.** Every entity (place, person, org, item, event) is a markdown document with frontmatter. That's the format the model reads and writes most naturally. Each document gets a BM25 full-text index, metadata columns and a link graph. Game state lives in the same file. The read-only design bible in `lore/` is indexed by section. `/export` dumps the world to `.md` files.

  I chose this storage by experiment. 202 realistic world entities were hidden among 10,000 distractor documents, and each was searched for with a vague paraphrase that left out its name:

  | method | top-1 | top-5 | ms/query |
  |---|---|---|---|
  | grep, one DM-written regex (the old approach) | 0.64 | 0.92 | 5.4 |
  | grep, DM keywords ranked by count | 0.96 | 0.99 | 9.1 |
  | **SQLite FTS5 BM25** | **0.97** | **1.00** | **1.4** |
  | embeddings (text-embedding-3-small) | 0.96 | 1.00 | 37 + API calls |
  | hybrid FTS5 + embeddings (RRF) | 0.98 | 1.00 | 37 + API calls |

  FTS5 was as good as embeddings, 25× faster, and needs no external service, so the game doesn't use vectors yet. A hybrid gains about one point if it's ever needed.
- **Code mode.** The DM has a single tool, `run_code`. It writes JavaScript against the game API, so one call can search the world, roll dice, advance a faction's plan, write a new place and promote you (`src/sandbox.ts`).
- **State machine.** The game is always in one of these modes: `creation → explore ⇄ dialogue ⇄ combat → dead → restore`. Illegal transitions throw an error, and the error goes back to the model, which then corrects itself (`src/machine.ts`).
- **Referee.** Jev is a "System One" decision model: it returns typed answers with probabilities and never writes prose. It flags risk, a suggested DC, plausibility, and players who try to dictate outcomes (`src/referee.ts`). If it fails or times out, the turn goes ahead without it.
- **Design bible** (`lore/`):
  - `setting.md`: the world.
  - `factions.md`: the faction web with layers L0–L3 and the Minds.
  - `secret/mystery.md`: the hidden truth and the clue graph.
  - `lifepaths.md`: careers and progression.
  - `futurism.md`: rules against anachronism and idea banks for 2100.
  - `toolkit-2100.md`: vocabulary, tech, crafting and random tables.
  - `bestiary.md`: threats in both realms, plus generators.
  - `design-principles.md`: notes on MUD, roguelike and LLM-DM craft.

## Environment variables

| Variable | Default | What it does |
|---|---|---|
| `DM_PROVIDER` | `openrouter` if `OPENROUTER_API_KEY` is set, otherwise `anthropic` | Where the DM model runs |
| `DM_MODEL` | `anthropic/claude-haiku-5.5` or `claude-haiku-5-5` | The DM model |
| `DM_EFFORT` | `medium` | `low`, `medium` or `high`. `none` leaves the setting out of the request |
| `REFEREE` / `REFEREE_MODEL` | on / `liquid/d1.2-ultra` | Turn the referee off, or change its pre-turn model |
| `REFEREE_POST_MODEL` | `typesafe/jev-1.14` | Model for the background post-turn checks |

## Tests
- **`npm test`** runs offline (64 tests, including regression tests for every bug an adversarial review found: transactional code runs and turns, save-corruption resistance, CSRF, XSS, economy overflow, search performance, and more). It covers the state machine, the SQLite store (search ranking, link graph, persistence), code mode, careers and the economy, the Director (clocks firing, events, reveals, threads), death and restore, referee parsing, and a full DM turn against a scripted fake client.
- **`npm run test:e2e`** runs live. It drives the real CLI the way a player would: character creation, clues, commands, movement, world generation, a full fight, checks that narration never shows HP and that nothing gets a duplicate file, then quit, resume and memory. It takes about 3 minutes.
- **`npm run review:lifepaths [path...] [--turns N]`** runs live. It's the adversarial review: simulated players try to live 10 different lives from scratch, and a hostile judge model scores each transcript and lists concrete failures in `saves/lifepaths/report.md`.

Note: `node:vm` gives the DM's code a clean scope and a CPU timeout, but it is not a security sandbox. It's fine for a local single-player game.

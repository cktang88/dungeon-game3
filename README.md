# SALTGRAVE

A text game with no fixed map. Claude Haiku 5.5 is the Dungeon Master, and you can type anything you want to do. A second model, Jev 1.14, referees each action before the DM responds.

2119. Saltgrave is a cyberpunk megacity built on top of Port Meridian, a coastal city that drowned in 2071. You wake up in a memory clinic on Kettle Street with three days missing. The under-city goes down forever, and the deeper you go, the stranger it gets. People who use cheap memory implants are coming back as someone else. It's raining.

```bash
npm install
export OPENROUTER_API_KEY=...       # Haiku 5.5 + Jev referee via OpenRouter
# or: export ANTHROPIC_API_KEY=... # Haiku direct from Anthropic (referee off)
npm start                           # new game / continue
npm start -- --save run2            # separate save slot
npm start -- --debug                # watch the DM's code as it runs
```

In-game commands: `/sheet /inv /clues /journal /where /save /debug /help /quit`. Everything else is free text.

Environment variables:

| Variable | Default | What it does |
|---|---|---|
| `DM_PROVIDER` | `openrouter` if `OPENROUTER_API_KEY` is set, otherwise `anthropic` | Where the DM model runs |
| `DM_MODEL` | `anthropic/claude-haiku-5.5` (OpenRouter) or `claude-haiku-5-5` (Anthropic) | The DM model |
| `DM_EFFORT` | `medium` | `low`, `medium` or `high`. `none` leaves the effort setting out of the request |
| `REFEREE_MODEL` | `typesafe/jev-1.14` | The referee model |
| `REFEREE` | on | Set to `off` to turn the referee off |

`npm run playtest` plays five scripted turns against the real APIs and prints the referee's calls, each piece of DM code and the narration.

## How it works

```
player text ─► Jev 1.14 referee (~200ms, OpenRouter Decisions API)
             │  intent · stat · risk→DC · plausibility · "dictating outcomes?"
             ▼
             DungeonMaster.turn()
                 │ fresh request: cached system prompt + scene context
                 │ (sheet, current location file, NPC file, journal tail, last 6 exchanges)
                 ▼
             Haiku 5.5 ──run_code(js)──► sandbox (node:vm)
                 ▲                         │ grep/read/write markdown world
                 └──── result / error ─────┤ dice, checks, inventory, clues, clock
                                           └ send(event) ─► typed state machine
                 ▼
             narration (streamed)
```

- **The referee.** Jev is a "System One" decision model. It doesn't write text. It returns typed answers with probabilities. Before each turn it reads the scene and the player's action, then reports:
  - what kind of action it is (talk, sneak, hack, craft, and so on);
  - which stat should govern it;
  - how risky it is, which becomes a suggested DC;
  - whether it's plausible given what the character actually carries;
  - whether the player is declaring outcomes instead of attempting them.

  The DM treats this as advice, which works against the usual LLM-DM habit of saying yes to everything. In a playtest, "I pull a plasma rifle out of my pocket and everyone surrenders" was flagged as dictating (p=0.91) with plausibility 0.0, and the DM played it as a failed bluff. If the referee errors or times out, the turn goes ahead without it (`src/referee.ts`).
- **Infinite state in markdown.** The world is a folder of `.md` files: `locations/`, `npcs/`, `journal.md`, `clues.md`. When you go somewhere new, the DM writes that place's file first and then describes it. After that, the file is canon. The DM never loads the whole world into its context. It greps for what it needs, so the world can keep growing while each turn's prompt stays small. NPCs have `## Memory` sections, so they remember what you did.
- **Code mode.** The DM has a single tool, `run_code`. With it, the model writes JavaScript against a small game API. One call can search the world, roll a check, move you, generate a room and update an NPC (`src/sandbox.ts`).
- **State machine.** The game is always in one of these modes: `creation → explore ⇄ dialogue ⇄ combat → dead → (restore)`. The DM changes mode by sending typed events, and the machine refuses illegal transitions. The error goes back to the model, which then corrects itself (`src/machine.ts`).
- **Death.** If you die, a Halden-Ito backup of you wakes up in a vat. You owe them for it, and you forget one clue you had found.
- **Design bible** (`lore/`), which the DM greps during play:
  - `setting.md`: the city, its factions and its depth bands.
  - `secret/mystery.md`: the hidden truth, a clue graph built on the three-clue rule, the antagonist's timeline, and five possible endings.
  - `design-principles.md`: notes on MUDs, roguelikes, immersive sims and LLM-DM failure modes, plus a per-turn checklist.
  - `bestiary.md`: 30 original monsters across the depth bands, plus encounter-twist tables and a monster generator.
  - `cyberpunk-toolkit.md`: slang, cyberware, crafting rules and city random tables.
- **Saves.** Each slot is `saves/<slot>/state.json` plus a copy of the world folder. A new game copies `seed/world`.

`npm run test:e2e` is the end-to-end test. It runs the real CLI as a child process and types at its prompt against the live APIs. It covers the cold open, character creation, finding a clue, the slash commands, movement, generating new places, a full fight through the state machine, checks that the narration doesn't mention HP and that no character gets a duplicate file, then quit, relaunch and resume. A run takes about 2 minutes and costs a few cents.

`npm test` covers the state machine, the world store, the sandbox, death and restore, and one full DM turn against a scripted fake client. These tests don't call the API.

Note: `node:vm` gives the DM's code a clean scope and a CPU timeout, but it is not a security sandbox. It's fine for a local single-player game. Don't expose it as a server.

# SALTGRAVE

A text game with no fixed map. Claude Haiku 5.5 is the Dungeon Master, and you can type anything you want to do.

2119. Saltgrave is a cyberpunk megacity built on top of Port Meridian, a coastal city that drowned in 2071. You wake up in a memory clinic on Kettle Street with three days missing. The under-city goes down forever, and the deeper you go, the stranger it gets. People who use cheap memory implants are coming back as someone else. It's raining.

```bash
npm install
export ANTHROPIC_API_KEY=...        # or `ant auth login`
npm start                           # new game / continue
npm start -- --save run2            # separate save slot
npm start -- --debug                # watch the DM's code as it runs
```

In-game commands: `/sheet /inv /clues /journal /where /save /debug /help /quit`. Everything else is free text.

Env: `DM_MODEL` (default `claude-haiku-5-5`), `DM_EFFORT` (`low` | `medium` default | `high`).

## How it works

```
player text ─► DungeonMaster.turn()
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

`npm test` covers the state machine, the world store, the sandbox, death and restore, and one full DM turn against a scripted fake client. These tests don't call the API.

Note: `node:vm` gives the DM's code a clean scope and a CPU timeout, but it is not a security sandbox. It's fine for a local single-player game. Don't expose it as a server.

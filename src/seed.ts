/**
 * Opening state of the world: the player, faction clocks and story threads.
 * Prose for every faction lives in lore/factions.md; this is the machine side.
 */
import { FACTIONS, seedRegistry, type Clock, type GameState, type Thread } from "./state.js";

const clock = (c: Omit<Clock, "filled"> & { filled?: number }): Clock => ({ filled: 0, ...c });

export function seedClocks(): Clock[] {
  return [
    clock({ id: "qd-reacquire", faction: "halden-ito", name: "Quiet Division re-acquires the player", segments: 6, perDay: 0.6, visibility: "hidden", gate: 3,
      onFill: "Quiet Division operative Ilse Varga makes contact with the player — a polite 'follow-up appointment', a tail, or a visit to someone close to them." }),
    clock({ id: "deep-harvest", faction: "halden-ito", name: "Deep harvest preparations at -4", segments: 12, perDay: 0.3, visibility: "hidden",
      onFill: "Halden-Ito launches a deep harvest in the Catacombs: extraction crews go down, the hum spikes city-wide, Echoes collapse in the streets." }),
    clock({ id: "surge-night", faction: "tidewardens", name: "Ninth Ward pumps failing", segments: 8, perDay: 0.6, visibility: "rumored",
      onFill: "Surge Night: Ninth Ward pumps fail, the Sump floods, and Echoes walk up out of the water humming." }),
    clock({ id: "cantor-silence", faction: "civic-steward", name: "CANTOR's hidden partition grows", segments: 8, perDay: 0.25, visibility: "hidden",
      onFill: "CANTOR goes silent city-wide for nine minutes, then speaks through every surface in many voices at once." }),
    clock({ id: "wren-rises", faction: "liquid-ward", name: "Wren gathers delegations", segments: 6, perDay: 0.5, visibility: "rumored",
      onFill: "The anonymous delegate Wren wins a Liquid Ward vote outright; the Ward's Speaker Tamsin Aro demands an inquiry." }),
    clock({ id: "clean-water", faction: "the-unforked", name: "Clean Water arms itself", segments: 6, perDay: 0.35, visibility: "hidden",
      onFill: "Clean Water steals demolition charges from a Pumpline depot; a Tidewarden is hurt; the Unforked deny everything." }),
    clock({ id: "vey-claim", faction: "house-vey", name: "House Vey buys the Fallow", segments: 6, perDay: 0.4, visibility: "rumored",
      onFill: "House Vey files salvage claims on a whole Fallow sector of the Manifold; hundreds of Vey forks move in overnight." }),
    clock({ id: "long-short", faction: "the-exchange", name: "The Long Shorts' play", segments: 5, perDay: 0.4, visibility: "hidden",
      onFill: "An Exchange market suddenly prices Ninth Ward waterfront property near zero; residents panic; someone made a fortune." }),
    clock({ id: "kowalczyk", faction: "accord-marshals", name: "Marshal Kowalczyk's buried case", segments: 6, perDay: 0.3, visibility: "hidden", gate: 2,
      onFill: "Marshal Ade Kowalczyk is reassigned off-world — and instead goes rogue, looking for anyone who knows about the clinics." }),
    clock({ id: "cook-echo", faction: "slow-kitchens", name: "Kitchens buying taste memories", segments: 4, perDay: 0.5, visibility: "rumored",
      onFill: "Another Kettle Street cook becomes an Echo mid-service, cooking a dish nobody has made since 2061." }),
    clock({ id: "echo-run", faction: "lantern-compact", name: "Lantern smuggling of Echoes", segments: 5, perDay: 0.5, visibility: "hidden",
      onFill: "The Lantern Compact moves a boatload of Echoes out through the Sump; Quiet Division intercepts half of them." }),
    clock({ id: "pilgrimage", faction: "drowned-parish", name: "Parish pilgrimage to the deep", segments: 8, perDay: 0.3, visibility: "rumored",
      onFill: "Forty Drowned Parish divers descend toward -4 singing; only thirty come back, and they won't say what they heard." }),
    clock({ id: "sig-theft", faction: "quiet-hands", name: "Signature theft spree", segments: 4, perDay: 0.6, visibility: "rumored",
      onFill: "A wave of stolen-signature fraud hits the Liquid Ward: people find they've 'signed' contracts they never saw." }),
    clock({ id: "moradi-paper", faction: "the-lyceum", name: "Moradi's paper", segments: 6, perDay: 0.2, visibility: "hidden",
      onFill: "Professor Ilan Moradi either posts his Echo paper to the Commons — or vanishes from the Lyceum." }),
  ];
}

export function seedThreads(): Thread[] {
  const t = (x: Omit<Thread, "beats" | "stage" | "lastTurn">): Thread => ({ beats: [], stage: 0, lastTurn: 0, ...x });
  return [
    t({ id: "tideline", title: "Three Missing Days", kind: "spine", status: "dormant", known: true,
      next: "Only if the player gets curious about the missing days: their familiar holds something they hid from themselves.", involves: ["halden-ito", "lantern-compact"] }),
    t({ id: "rising-water", title: "The Rising Water", kind: "faction", status: "dormant", known: false,
      next: "Ambient only until pulled: a gauge needle a little high, a pump crew working late.", involves: ["tidewardens", "civic-steward", "the-exchange"] }),
    t({ id: "wren", title: "The Wren Question", kind: "faction", status: "dormant", known: false,
      next: "Ambient only until pulled: a name, Wren, climbing on a delegation-board.", involves: ["liquid-ward"] }),
    t({ id: "clean-water", title: "Clean Water", kind: "faction", status: "dormant", known: false,
      next: "Unforked youths are seen near the Breach with Tidewarden tools.", involves: ["the-unforked", "halden-ito"] }),
    t({ id: "vey-gambit", title: "The Vey Gambit", kind: "faction", status: "dormant", known: false,
      next: "A Vey fork offers to buy something the player owns — anything — in the Fallow.", involves: ["house-vey"] }),
  ];
}

export function newGame(): GameState {
  return {
    version: 2,
    player: {
      name: "",
      pronouns: "they/them",
      background: "",
      hp: 10,
      maxHp: 10,
      credits: 40,
      debt: 0,
      stats: { body: 1, reflex: 1, tech: 1, wits: 1, nerve: 1, charm: 1 },
      location: "locations/saltgrave/ninefold-clinic.md",
      realm: "physical",
      covenant: "liquid-ward",
      occupation: null,
      assets: [],
      inventory: [],
      augments: ["familiar (basic, Dividend-issue, named by the player)", "lenses (glance into the Manifold)"],
      conditions: ["72 hours missing from memory"],
      reputation: Object.fromEntries(FACTIONS.map((f) => [f, 0])),
      heat: {},
      renown: 0,
      frontier: {},
      clues: {},
      arc: { compass: { mercy: 0, honesty: 0, loyalty: 0, means: 0 }, moments: [] },
      flags: {},
      restores: 0,
    },
    mode: { kind: "creation" },
    clock: { day: 1, minute: 23 * 60 + 40 },
    turn: 0,
    sim: { registry: seedRegistry(), clocks: seedClocks(), threads: seedThreads(), events: [], tension: 3, quiet: 0, reveals: {}, nextId: 1, sceneTurns: 0, sceneLoc: "", offscreen: [] },
    recent: [],
  };
}

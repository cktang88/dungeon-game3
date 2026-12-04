/**
 * Game-mode state machine.
 *
 * The DM (the model) never sets the mode directly: it sends typed events from
 * inside its code, and this machine decides whether the transition is legal.
 * Illegal events throw, and the error goes back to the model as a tool error,
 * so it has to correct itself instead of drifting into an impossible state.
 */

export type Mode =
  | { kind: "creation" }
  | { kind: "explore" }
  | { kind: "dialogue"; npc: string } // path of the NPC's markdown file
  | { kind: "combat"; enemies: Enemy[]; round: number }
  | { kind: "dead"; cause: string }
  | { kind: "scene"; type: string; participants: string[]; guidance?: string }; // any registered scene type: chase, negotiation, heist, trial, ritual, montage, or new ones

export interface Enemy {
  name: string;
  hp: number;
  maxHp: number;
  threat: number; // 1-5, see lore/bestiary.md
  notes?: string; // tell / weakness / behaviour, for the DM
}

export type GameEvent =
  | { type: "BEGIN" } // character creation finished
  | { type: "TALK"; npc: string }
  | { type: "END_TALK" }
  | { type: "START_COMBAT"; enemies: Array<Omit<Enemy, "maxHp"> & { maxHp?: number }> }
  | { type: "HIT_ENEMY"; name: string; damage: number }
  | { type: "DEFEAT"; name: string; how: "surrendered" | "unconscious" | "fled" | "dead" | "other" }
  | { type: "NEXT_ROUND" }
  | { type: "PARLEY"; npc: string } // combat -> dialogue (surrender, bargain, talk down)
  | { type: "END_COMBAT"; outcome: "won" | "fled" | "resolved" }
  | { type: "DIE"; cause: string }
  | { type: "RESTORE" } // respawn from backup at a Restore clinic
  | { type: "START_SCENE"; sceneType: string; participants?: string[] }
  | { type: "END_SCENE" };

export type ModeKind = Mode["kind"];

/** Which events each mode accepts. Everything else is rejected. */
const ALLOWED: Record<ModeKind, ReadonlyArray<GameEvent["type"]>> = {
  creation: ["BEGIN"],
  explore: ["TALK", "START_COMBAT", "START_SCENE", "DIE"],
  dialogue: ["END_TALK", "TALK", "START_COMBAT", "START_SCENE", "DIE"],
  combat: ["HIT_ENEMY", "DEFEAT", "NEXT_ROUND", "PARLEY", "END_COMBAT", "START_COMBAT", "START_SCENE", "DIE"],
  scene: ["END_SCENE", "START_SCENE", "TALK", "START_COMBAT", "DIE"],
  dead: ["RESTORE"],
};

export class TransitionError extends Error {}

function num(v: unknown, what: string, min = -Infinity): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min) throw new TransitionError(`${what} must be a number >= ${min} (got ${JSON.stringify(v)})`);
  return Math.round(n);
}

export function transition(mode: Mode, ev: GameEvent): Mode {
  if (!ev || typeof ev !== "object" || typeof ev.type !== "string") throw new TransitionError("an event object like {type:'BEGIN'} is required");
  if (!ALLOWED[mode.kind]) throw new TransitionError(`unknown mode "${String((mode as { kind?: unknown }).kind)}"`);
  // The last enemy going down already ended the fight: a following END_COMBAT is harmless.
  if (ev.type === "END_COMBAT" && mode.kind === "explore") return mode;
  if (!ALLOWED[mode.kind].includes(ev.type)) {
    throw new TransitionError(
      `Event ${ev.type} is not allowed in mode "${mode.kind}". Allowed: ${ALLOWED[mode.kind].join(", ")}`,
    );
  }
  switch (ev.type) {
    case "BEGIN":
      return { kind: "explore" };
    case "TALK":
    case "PARLEY":
      if (!ev.npc || typeof ev.npc !== "string") throw new TransitionError(`${ev.type} needs an npc file path`);
      return { kind: "dialogue", npc: String(ev.npc) };
    case "END_TALK":
      return { kind: "explore" };
    case "START_COMBAT": {
      if (!Array.isArray(ev.enemies) || ev.enemies.length === 0) {
        throw new TransitionError("START_COMBAT needs at least one enemy");
      }
      const enemies = ev.enemies.map((e) => {
        if (!e || !e.name) throw new TransitionError("every enemy needs a name");
        const hp = num(e.hp, `enemy ${e.name} hp`, 1);
        return {
          name: String(e.name),
          hp,
          maxHp: Math.max(hp, e.maxHp === undefined ? hp : num(e.maxHp, `enemy ${e.name} maxHp`, 1)),
          threat: Math.max(1, e.threat === undefined ? 1 : num(e.threat, "threat")), // no upper cap: the deep keeps getting deadlier
          ...(e.notes ? { notes: String(e.notes) } : {}),
        };
      });
      // START_COMBAT during a fight = reinforcements join it
      if (mode.kind === "combat") return { ...mode, enemies: [...mode.enemies, ...enemies] };
      return { kind: "combat", enemies, round: 1 };
    }
    case "HIT_ENEMY":
    case "DEFEAT": {
      const m = mode as Extract<Mode, { kind: "combat" }>;
      const target = m.enemies.find((e) => e.name.toLowerCase() === String(ev.name).toLowerCase());
      if (!target) {
        throw new TransitionError(
          `No enemy named "${ev.name}". Enemies: ${m.enemies.map((e) => e.name).join(", ")}`,
        );
      }
      // DEFEAT takes an enemy out of the fight regardless of hp.
      const dmg = ev.type === "DEFEAT" ? Infinity : num(ev.damage, "damage", 0);
      const enemies = m.enemies
        .map((e) => (e === target ? { ...e, hp: e.hp - dmg } : e))
        .filter((e) => e.hp > 0);
      // Last enemy down ends the fight automatically.
      if (enemies.length === 0) return { kind: "explore" };
      return { ...m, enemies };
    }
    case "NEXT_ROUND": {
      const m = mode as Extract<Mode, { kind: "combat" }>;
      return { ...m, round: m.round + 1 };
    }
    case "END_COMBAT":
      return { kind: "explore" };
    case "DIE":
      return { kind: "dead", cause: ev.cause || "unknown" };
    case "RESTORE":
      return { kind: "explore" };
    case "START_SCENE":
      if (!ev.sceneType) throw new TransitionError("START_SCENE needs a sceneType (any registered scene type, or register a new one)");
      return { kind: "scene", type: String(ev.sceneType), participants: Array.isArray(ev.participants) ? ev.participants.map(String) : [] };
    case "END_SCENE":
      return { kind: "explore" };
  }
}

/** Per-mode guidance injected into the DM's turn context. */
export function modeGuidance(mode: Mode): string {
  switch (mode.kind) {
    case "creation":
      return "CHARACTER CREATION. This is NOT a questionnaire: the clinic asked who they are once, in character; whatever they answer is enough. Never ask follow-up questions about a vice, who they'd die for, their goals or their past; the rest of who they are comes out in play. After their FIRST reply (even just a name), finish creation this turn, filling every gap yourself from what they said: set player.name, player.pronouns (only if the player stated or clearly implied them, e.g. 'Mr.' or 'she'; otherwise keep they/them), player.background, stats (each -1..+3, total 6), fitting starting gear, and an occupation if they had one (job(), at a NEW employer you name in the background, never at an existing NPC's place such as Auntie Wen's, unless you also write that relationship into canon with fact() and into that NPC's ## Memory so they know the player). Choose how they touched TIDELINE from lore/secret/mystery.md (layer 5) to fit their background and store it in player.flags.tideline_link (secret: don't mention it to the player). Store their ambition in player.flags.ambition IN THEIR OWN WORDS if they gave one (if not, leave it empty and title the thread after what they did before, e.g. 'find work again') (keep a dark start: 'ruthless enforcer who later turns' stays exactly that) and open thread({id:'ambition', kind:'path', title:<their goal in a few words>, next:<where a first step could be found if they go looking>, involves:[relevant faction ids]}). Then send({type:'BEGIN'}) and narrate the recovery room calmly. Make it clear they're free to leave whenever they like; don't push the missing days on them.";
    case "explore":
      return "EXPLORE. Describe, react, generate new places on demand (write them BEFORE describing them). Offer hooks, never railroads. Check the <director> brief: surface a world event or advance a thread when it fits. If violence breaks out (someone attacks or is attacked and the other side can fight back), send START_COMBAT first and resolve it round by round in combat mode, never as a single check.";
    case "dialogue":
      return `DIALOGUE with the NPC in ${mode.npc}. Voice them per their file: wants, fears, secrets, how they talk. They remember past conversations (their ## Memory section) — append what happened. END_TALK when the conversation ends.`;
    case "combat":
      return `COMBAT round ${mode.round}. Enemies: ${mode.enemies.map((e) => `${e.name} ${e.hp}/${e.maxHp}hp threat${e.threat}${e.notes ? ` (${e.notes})` : ""}`).join("; ")}. Resolve the player's action with check(); enemies act back (damage() on a miss/consequence). Use HIT_ENEMY / NEXT_ROUND. The state is the truth: if your narration takes an enemy out of the fight (knocked out, surrenders, flees, broken), send DEFEAT{name, how} in the same turn — never narrate "he's done" while they still stand in the state. Badly hurt enemies (≤ a quarter hp) usually break and surrender or run instead of fighting to the death. Most fights end within 3-4 rounds: enemies get what they came for and leave, break and run, surrender, or beat the player down (a beaten player is robbed, captured or left bleeding — END_COMBAT with outcome 'resolved'; death only when the stakes truly were lethal). Reward clever environmental play, allow PARLEY or fleeing (END_COMBAT outcome 'fled'). Keep it fast and visceral.`;
    case "scene":
      return `SCENE: ${mode.type}${mode.participants.length ? ` with ${mode.participants.join(", ")}` : ""}. ${mode.guidance ?? ""} Run it beat by beat; every participant wants something; END_SCENE when it resolves (or switch with START_SCENE / START_COMBAT / TALK).`;
    case "dead":
      return `DEAD (${mode.cause}). If the player wants to continue: they wake in a Halden-Ito Restore clinic vat as a backup — call restore() (it handles debt and memory loss) and narrate the eerie awakening. Otherwise give them a short epitaph.`;
  }
}

/** The system turn that starts every new game (CLI, web server and review scripts share it). */
export const OPENING =
  "New game. Open with a short cold open: night, a quiet Halden-Ito recovery room on Kettle Street, the city's night sounds through the wall (wind between half-empty towers, a delivery drone, a kitchen's last pans), a gentle clinic Mind-voice, the feeling of 72 hours missing. Make it feel like 2100, not cyberpunk. Then, in character (the clinic voice or the player's own familiar waking up), ask one simple question: their name for the discharge. Nothing about vices, goals, the past or who they would die for: the rest comes out in play.";

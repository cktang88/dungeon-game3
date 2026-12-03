/**
 * Offline mock DM (DM_MOCK=1): a scripted stand-in for the Messages API so
 * the web UI and CLI can be developed and demoed without spending tokens.
 * Each turn it runs one real code call (a roll, a little time, maybe an
 * item) through the real sandbox, then streams a short canned narration.
 */
import type Anthropic from "@anthropic-ai/sdk";

const LINES = [
  "The fig trees drip. Somewhere down the street a cook laughs at something a Mind said, and the smell of broth rolls out over the stones.",
  "A delivery drone drifts past at head height, patient as a fish. On the delegation-board, the name Wren has climbed again.",
  "Your familiar hums a half-note, the way it does when it wants to tell you something and has decided not to.",
  "Somewhere above, a delivery drone ticks past. The tower settles around you with a sound like knuckles.",
];

export function mockClient(): Pick<Anthropic, "messages"> {
  let n = 0;
  const firstUserText = (params: Anthropic.MessageCreateParams) => {
    const first = params.messages[0];
    return typeof first.content === "string" ? first.content : first.content.map((b) => ("text" in b ? b.text : "")).join("");
  };
  const stream = (params: Anthropic.MessageCreateParams) => {
    const handlers: Array<(d: string) => void> = [];
    const hasToolResult = params.messages.length > 1;
    const ctx = firstUserText(params);
    const action = /<player_action>\n([\s\S]*?)\n<\/player_action>/.exec(ctx)?.[1] ?? "";
    const creating = /<mode>CHARACTER CREATION/.test(ctx);
    let content: Anthropic.ContentBlock[];
    if (!hasToolResult) {
      // Name the player and BEGIN only during character creation (any reply ends creation).
      const name = /(?:[Mm]y name is|[Cc]all me|[Ii]'?m|[Ii] am)\s+([A-Z][\w'-]*(?:\s+[A-Z][\w'-]*)?)/.exec(action)?.[1] ?? "Wren";
      const code = action.startsWith("New game")
        ? "return mode.kind"
        : creating
          ? `player.name = ${JSON.stringify(name.slice(0, 40))}; player.flags.ambition = ${JSON.stringify((/what i want now:\s*([^.]+)/i.exec(action)?.[1] ?? "find my footing").slice(0, 80))}; send({type:'BEGIN'}); thread({id:'ambition', kind:'path', title:'Find my footing', next:'look for work on Kettle Street'}); return 1`
          : `check(pick(['wits','charm','tech','reflex']), 12); advance(15); ${Math.random() < 0.3 ? "give('fig from the tree', 1, 'still warm from the sun');" : ""} return 1`;
      content = [{ type: "tool_use", id: `mock_${n++}`, name: "run_code", input: { code }, caller: { type: "direct" } } as unknown as Anthropic.ToolUseBlock];
    } else {
      const opener = action.startsWith("New game")
        ? "You wake to the city through a shell-ridged wall: wind between towers, a kitchen's last pans. A soft voice from the room itself says, \"Easy. You're safe. You've been with us a little while.\" Seventy-two hours are missing, and you can feel the shape of them like a tooth gone.\n\n\"Before we discharge you,\" the clinic voice says, \"who are you?\""
        : creating
          ? `(offline mock DM) "Welcome back, then," the clinic voice says. You're free to go whenever you like. ${LINES[n % LINES.length]}`
          : `(offline mock DM) You ${action.replace(/^i /i, "").replace(/\.$/, "").slice(0, 200)}. ${LINES[n % LINES.length]}`;
      content = [{ type: "text", text: opener, citations: null }];
    }
    return {
      on(ev: string, fn: (d: string) => void) {
        if (ev === "text") handlers.push(fn);
        return this;
      },
      async finalMessage() {
        for (const b of content) {
          if (b.type !== "text") continue;
          for (const word of b.text.split(/(?<= )/)) {
            handlers.forEach((h) => h(word));
            await new Promise((r) => setTimeout(r, 12));
          }
        }
        return { content, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" } as Anthropic.Message;
      },
    };
  };
  return {
    messages: {
      stream,
      create: async () => ({ content: [{ type: "text", text: "{}" }] }),
    },
  } as unknown as Pick<Anthropic, "messages">;
}

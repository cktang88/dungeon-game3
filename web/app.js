// Saltgrave web client. No framework; one file.
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let state = null;
let busy = false;

// A wide pool of starting sparks. They're only examples: the career grows
// in whatever direction you actually play, and the free-text field takes anything.
const SPARKS = [
  "cook my way to my own kitchen", "street cop who actually solves things", "crime boss with a loyal crew", "legendary thief",
  "build a business from nothing", "Lyceum student with a thesis that matters", "scientist who discovers something real",
  "climb the Accord Registry", "Liquid Ward politician with a million delegations", "investigative journalist", "Manifold worldbuilder",
  "undercity explorer mapping the sealed old city", "smuggler between Covenants", "doctor for people the system forgot", "priest of a new faith",
  "Mind-whisperer: a human a Mind trusts", "fork-wrangler: herd runaway copies", "provenance notary: certify what's real",
  "consent witness for Mind contracts", "sleeve tailor fitting bodies", "delegation broker", "shard ecologist", "memory curator",
  "advocate for uplifted animals", "slow-time monk", "Works Guild grid boss", "bounty hunter of rogue forks", "revolutionary",
  "musician people cross the Manifold to hear", "duelist in a Long Tail arena", "salvage king of the Fallow", "spy for a Mind",
  "heron-keeper of the tower forests", "fixer who knows everyone", "found a fork dynasty", "teacher of feral kids in the Undercroft",
  "chef to the Spires' rich", "Exchange trader", "Accord Marshal", "Echo-whisperer", "lift-and-line mechanic", "courier who never fails",
  "con artist", "assassin who's tired", "union organizer for human work", "cartographer of the deep Manifold", "rogue biologist",
  "landlord of a crumbling tower", "tattooist of living ink", "ghostwriter for Minds", "pilgrim to the Deep Signal", "just survive, honestly",
];
const pickSparks = (n) => [...SPARKS].sort(() => Math.random() - 0.5).slice(0, n);

// ---------- API ----------
async function api(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

async function streamTurn(body, onEvent) {
  const r = await fetch("/api/turn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, slot: currentSlot }) });
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error || `HTTP ${r.status}`);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) onEvent(JSON.parse(line));
    }
  }
}

// ---------- title ----------
const titleNote = (msg) => {
  $("save-list").querySelector(".notice")?.remove();
  if (msg) $("save-list").insertAdjacentHTML("afterbegin", `<p class="notice">${esc(msg)}</p>`);
};
const onTitle = (v) => {
  try {
    v ? sessionStorage.setItem("sg-title", "1") : sessionStorage.removeItem("sg-title");
  } catch {}
};
async function showTitle() {
  $("game").hidden = true;
  $("title").hidden = false;
  document.title = "Saltgrave";
  onTitle(true);
  let saves;
  try {
    ({ saves } = await api("/api/saves"));
  } catch (err) {
    titleNote(`Can't reach the game server (${err.message}). Is it running?`);
    return;
  }
  $("save-list").innerHTML = saves.length
    ? `<p class="label">Continue</p>` +
      saves
        .map((s) => `<button data-slot="${esc(s.slot)}"><span class="s-name">${esc(s.name)}</span><span class="s-meta">${esc(s.clock)} · turn ${s.turn} · ${esc(s.slot)}</span></button>`)
        .join("")
    : "";
  $("save-list").querySelectorAll("button").forEach((b) => (b.onclick = () => openGame(b.dataset.slot, false)));
}

/** On reload, go straight back into the game that's open on the server. */
async function boot() {
  let wantTitle = false;
  try {
    wantTitle = sessionStorage.getItem("sg-title") === "1";
  } catch {}
  const { current } = await api("/api/saves");
  if (current && !wantTitle) {
    const r = await api("/api/state");
    if (r.state) {
      currentSlot = current;
      $("title").hidden = true;
      $("game").hidden = false;
      showTranscript(r);
      // reloaded while a turn was still running: wait for it, then show it
      if (r.busy) await waitForTurn();
      else if (r.state.turn === 0 && !r.transcript.length) await turn({ opening: true });
      else watchLedger(r);
      return;
    }
  }
  await showTitle();
}
function showTranscript(r) {
  $("story").innerHTML = "";
  for (const e of r.transcript) addEntry(e);
  render(r.state);
  scrollStory(true);
}
/** A turn is finishing on the server (we reloaded or lost the stream): poll, then show the result. */
async function waitForTurn() {
  busy = true;
  setBusy(true);
  const note = document.createElement("div");
  note.className = "entry dm";
  note.innerHTML = `<div class="working"><i></i>a turn is finishing…</div>`;
  $("story").appendChild(note);
  scrollStory(true);
  let r = null;
  try {
    for (let i = 0; i < 300; i++) {
      await new Promise((res) => setTimeout(res, 1000));
      r = await api("/api/state").catch(() => null);
      if (r && !r.busy) break;
    }
  } finally {
    note.remove();
    busy = false;
    setBusy(false);
  }
  if (r?.state && (!r.state.slot || r.state.slot === currentSlot)) {
    showTranscript(r);
    watchLedger(r);
  }
  return r;
}
/** The ledger/career pass runs after each turn; poll until it lands so the HUD isn't stale. */
let ledgerTimer = null;
function watchLedger(r) {
  clearTimeout(ledgerTimer);
  if (r && r.ledger === false) return;
  let n = 0;
  const tick = async () => {
    if (busy || ++n > 30) return;
    const s = await api("/api/state").catch(() => null);
    if (!s || busy) return;
    if (s.state && s.state.slot && s.state.slot !== currentSlot) return otherSave();
    if (s.state) render(s.state);
    if (s.ledger) ledgerTimer = setTimeout(tick, 2000);
  };
  ledgerTimer = setTimeout(tick, 1500);
}
let otherNoted = false;
function otherSave() {
  if (otherNoted) return;
  otherNoted = true;
  addEntry({ role: "system", text: "Another save was opened in a different tab. Reload this page to continue there, or go back to the title." });
}

let opening = false;
$("new-game").onclick = () => {
  if (opening) return;
  const slot = `life-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`;
  openGame(slot, true);
};
$("to-title").onclick = () => !busy && showTitle();

let currentSlot = null;
async function openGame(slot, fresh) {
  if (opening) return;
  opening = true;
  document.querySelectorAll("#title button").forEach((b) => (b.disabled = true));
  let r;
  try {
    r = await api("/api/open", { slot, fresh });
  } catch (err) {
    titleNote(err.message);
    return;
  } finally {
    opening = false;
    document.querySelectorAll("#title button").forEach((b) => (b.disabled = false));
  }
  currentSlot = slot;
  otherNoted = false;
  onTitle(false);
  $("title").hidden = true;
  $("game").hidden = false;
  showTranscript(r);
  if (r.needsOpening) await turn({ opening: true });
  scrollStory(true);
}

// ---------- story ----------
function paragraphs(text) {
  return String(text)
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>").replace(/(“[^”]*”|&quot;(?:(?!&quot;).)*&quot;)/g, '<span class="q">$1</span>')}</p>`)
    .join("");
}
function rollChips(rolls) {
  if (!rolls?.length) return "";
  return `<div class="rolls">${rolls
    .map((r) => {
      const ok = /✓/.test(r);
      return `<span class="roll ${ok ? "ok" : "no"}">${esc(r.replace(/^(\w)/, (m) => m.toUpperCase()))}</span>`;
    })
    .join("")}</div>`;
}
function addEntry(e) {
  const div = document.createElement("div");
  div.className = `entry ${e.role}`;
  if (e.role === "dm") div.innerHTML = paragraphs(e.text) + rollChips(e.rolls);
  else div.textContent = e.role === "player" ? e.text : `⚠ ${e.text}`;
  $("story").appendChild(div);
  return div;
}
function scrollStory(force) {
  const s = $("story");
  if (force || s.scrollHeight - s.scrollTop - s.clientHeight < 240) s.scrollTop = s.scrollHeight;
}

// ---------- turns ----------
async function turn(body) {
  if (busy) return;
  busy = true;
  setBusy(true);
  const playerEntry = body.text ? addEntry({ role: "player", text: body.text }) : null;
  if (playerEntry && state?.mode === "creation") render(state);
  const out = document.createElement("div");
  out.className = "entry dm";
  out.innerHTML = `<div class="working"><i></i>the world is moving…</div>`;
  $("story").appendChild(out);
  scrollStory(true);
  let text = "";
  const rolls = [];
  let finished = false;
  let lost = false;
  const turnBefore = state?.turn ?? -1;
  $("story").setAttribute("aria-busy", "true");
  const restoreInput = () => {
    if (body.text && !$("input").value) {
      $("input").value = body.text;
      autosize();
    }
  };
  try {
    await streamTurn(body, (ev) => {
      if (ev.type === "reset") {
        text = "";
        out.innerHTML = `<div class="working"><i></i>the world is moving…</div>`;
      } else if (ev.type === "text") {
        text += ev.d;
        out.innerHTML = paragraphs(text) + rollChips(rolls);
        out.lastElementChild?.classList.add("caret");
        scrollStory();
      } else if (ev.type === "roll") {
        rolls.push(`${ev.stat} ${ev.total} vs ${ev.dc} ${ev.ok ? "✓" : "✗"}`);
        if (!text) out.innerHTML = `<div class="working"><i></i>the world is moving…</div>` + rollChips(rolls);
      } else if (ev.type === "done") {
        finished = true;
        out.innerHTML = paragraphs(text || "…") + rollChips(rolls);
        render(ev.state);
        watchLedger(null); // pick up the background ledger / career planner when it lands
      } else if (ev.type === "error") {
        finished = true;
        out.remove(); // a failed turn is rolled back: nothing it narrated happened
        playerEntry?.classList.add("unsent");
        addEntry({ role: "system", text: `${ev.message} Nothing from that turn was applied; your action is back in the box.` });
        restoreInput();
        if (ev.state) render(ev.state);
      }
    });
    if (!finished) lost = true;
  } catch (err) {
    lost = err;
  }
  if (lost) {
    // The stream broke. The server may still finish (and save) the turn: never let the player send it twice.
    out.remove();
    const r = await api("/api/state").catch(() => null);
    if (r?.busy || (r?.state && r.state.turn > turnBefore)) {
      busy = false;
      if (r.busy) await waitForTurn();
      else showTranscript(r);
    } else {
      playerEntry?.classList.add("unsent");
      addEntry({ role: "system", text: r ? `Connection lost; that turn didn't happen. Your action is back in the box.${lost instanceof Error && lost.message !== "network error" && !/fetch/i.test(lost.message) ? ` (${lost.message})` : ""}` : "Can't reach the game server. Your action is back in the box; try again once it's running." });
      restoreInput();
      if (state) render(state);
    }
  }
  {
    $("story").setAttribute("aria-busy", "false");
    busy = false;
    setBusy(false);
    scrollStory();
    // on phones, don't pop the keyboard over the new narration
    if (!window.matchMedia("(pointer: coarse)").matches) {
      if (!$("creator").hidden) $("creator").querySelector("input")?.focus();
      else $("input").focus();
    }
  }
}

function setBusy(b) {
  $("send").disabled = b;
  for (const id of ["next", "skip"]) {
    $(id).disabled = b;
    $(id).hidden = state?.mode === "creation";
  }
  $("creator").querySelector("button[type=submit]").disabled = b;
  $("input").placeholder = b ? "…" : state?.mode === "creation" ? "Or answer the clinic in your own words…" : "What do you do?";
}

async function refresh() {
  if (busy) return;
  try {
    const r = await api("/api/state");
    if (r.state && r.state.slot && r.state.slot !== currentSlot) return otherSave();
    if (r.state) render(r.state);
  } catch {}
}

$("composer").onsubmit = (e) => {
  e.preventDefault();
  const text = $("input").value.trim();
  if (!text || busy) return;
  $("input").value = "";
  autosize();
  turn({ text });
};
for (const id of ["next", "skip"]) $(id).onclick = () => !busy && turn({ text: `/${id}` });
$("input").addEventListener("keydown", (e) => {
  if (e.isComposing || e.keyCode === 229) return; // IME composition (CJK input): Enter picks a candidate
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
});
const autosize = () => {
  const t = $("input");
  t.style.height = "auto";
  t.style.height = Math.min(160, t.scrollHeight) + "px";
};
$("input").addEventListener("input", autosize);

// ---------- character creator ----------
// Starting people: a few whole characters to start from (edit anything), and
// parts to roll endless new ones. Only seeds; the form takes anything.
const PRESETS = [
  { tag: "the cook", name: "Tobiah Quill", pronouns: "he/him", before: "a laundry-hall attendant in Steward Commons who spends his nights chasing a good meal", vice: "cheap synth-coffee", dear: "my younger sister, Mira", ambition: "cook my way to my own kitchen" },
  { tag: "the fixer", name: "Vesna Kade", pronouns: "she/her", before: "a Dividend nobody who fixes maintenance creatures for tips", vice: "betting on Exchange markets", dear: "my sister Ilka", ambition: "become a real scientist" },
  { tag: "the crook", name: "Dario Venn", pronouns: "he/him", before: "a debt collector for an Undercroft crew who stopped asking questions", vice: "winning fights I should walk away from", dear: "the old woman who raised me, Nan Okoro", ambition: "crime boss with a loyal crew, or the man who finally gets out" },
  { tag: "the builder", name: "Ines Okafor", pronouns: "she/her", before: "a records clerk who builds tiny worlds in the Manifold after hours", vice: "never finishing anything", dear: "my brother Tunde", ambition: "Manifold worldbuilder people cross shards to visit" },
  { tag: "the climber", name: "Corin Ashby", pronouns: "they/them", before: "a floor runner at the Accord Registry who reads everything they carry", vice: "flattery", dear: "my partner, Sef", ambition: "climb the Accord Registry until my signature matters" },
  { tag: "the thief", name: "Wren Halloway", pronouns: "she/her", before: "a lift mechanic with quick hands and a lot of keys", vice: "taking things just to see if I can", dear: "my best friend Pip, who owes the wrong people", ambition: "legendary thief" },
  { tag: "the delver", name: "Teodor Lisk", pronouns: "he/him", before: "an undercity salvager who knows the Dead Metro by touch", vice: "the hum; I go down just to hear it", dear: "my daughter, Ana", ambition: "map the sealed old city deeper than anyone" },
  { tag: "the organizer", name: "Priya Sandoval", pronouns: "she/her", before: "a night-shift grid linesman in the Works Guild", vice: "starting arguments in bars", dear: "my crew on the night shift", ambition: "union organizer for human work" },
  { tag: "the nobody", name: "Sam Ellery", pronouns: "they/them", before: "nobody in particular, living on the Dividend in a pod above Kettle Street", vice: "Recall sessions, more than I should", dear: "my cat, Biscuit", ambition: "just survive, honestly, and find out what I'm good at" },
];
const FIRST = ["Ada", "Bao", "Cass", "Dima", "Eli", "Femi", "Gale", "Hana", "Ivo", "Jun", "Kit", "Lio", "Mae", "Nico", "Oona", "Pell", "Quinn", "Rafe", "Sol", "Tamsin", "Uri", "Vale", "Wynn", "Yara", "Zev", "Mika", "Rosa", "Theo", "Noor", "Aki"];
const LAST = ["Achebe", "Brandt", "Castell", "Duarte", "Eskildsen", "Fairweather", "Grieve", "Hale", "Ishikawa", "Juarez", "Kowal", "Lindqvist", "Marrow", "Nakamura", "Osei", "Petrov", "Quell", "Reyes", "Strand", "Tallis", "Umber", "Varo", "Whitlock", "Yilmaz", "Zane", "Mbeki", "Sato", "Delacroix"];
const PRONOUNS = ["she/her", "he/him", "they/them"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
/** A fresh random person: parts mixed from the presets plus a new name. */
function randomPerson() {
  return {
    name: `${pick(FIRST)} ${pick(LAST)}`,
    pronouns: pick(PRONOUNS),
    before: pick(PRESETS).before,
    vice: pick(PRESETS).vice,
    dear: pick(PRESETS).dear.replace(/\b(Mira|Ilka|Nan Okoro|Tunde|Sef|Pip|Ana|Biscuit)\b/, () => pick(FIRST)),
    ambition: pick(SPARKS),
  };
}
const FIELDS = ["name", "pronouns", "before", "vice", "dear", "ambition"];
function fillForm(person) {
  const f = $("creator").elements;
  for (const k of FIELDS) f[k].value = person[k] ?? "";
  syncChips();
}
let presetPage = 0;
function renderPresets() {
  const box = $("presets");
  const n = 3;
  const page = PRESETS.slice((presetPage * n) % PRESETS.length).concat(PRESETS).slice(0, n);
  box.innerHTML =
    `<span class="label">Start as</span>` +
    page.map((p, i) => `<button type="button" class="preset" data-i="${PRESETS.indexOf(p)}"><b>${esc(p.name)}</b><span>${esc(p.tag)}</span></button>`).join("") +
    `<button type="button" class="preset alt" id="surprise"><b>Surprise me</b><span>someone new</span></button>` +
    `<button type="button" class="preset more" id="more-presets" title="Show other people" aria-label="Show other people"><b>↻</b><span>others</span></button>`;
  box.querySelectorAll(".preset[data-i]").forEach((b) => (b.onclick = () => fillForm(PRESETS[Number(b.dataset.i)])));
  $("surprise").onclick = () => fillForm(randomPerson());
  $("more-presets").onclick = () => {
    presetPage++;
    renderPresets();
  };
}
function syncChips() {
  const v = $("creator").elements.ambition.value.trim();
  $("path-chips").querySelectorAll(".chip:not(#more-sparks)").forEach((c) => c.setAttribute("aria-pressed", String(c.textContent === v)));
}
function renderChips() {
  const box = $("path-chips");
  box.innerHTML =
    pickSparks(12)
      .map((p) => `<button type="button" class="chip" aria-pressed="false">${esc(p)}</button>`)
      .join("") + `<button type="button" class="chip" id="more-sparks" title="Show other ideas">↻ other ideas</button>`;
  box.querySelectorAll(".chip:not(#more-sparks)").forEach((c) => {
    c.onclick = () => {
      $("creator").elements.ambition.value = c.textContent;
      syncChips();
    };
  });
  $("more-sparks").onclick = () => {
    renderChips();
    syncChips();
  };
}
renderPresets();
renderChips();
$("creator").elements.ambition.addEventListener("input", syncChips);
$("clear-form").onclick = () => {
  for (const k of FIELDS) $("creator").elements[k].value = "";
  syncChips();
  $("creator").elements.name.focus();
};
let creatorFilledFor = null; // the slot we've pre-filled the form for

$("creator").onsubmit = (e) => {
  e.preventDefault();
  if (busy) return;
  const f = Object.fromEntries(new FormData($("creator")));
  // anything left blank is filled in, so Wake up always works
  const fill = randomPerson();
  for (const k of FIELDS) if (!String(f[k] ?? "").trim()) f[k] = fill[k];
  fillForm(f);
  const t = (k) => String(f[k]).trim().replace(/\.$/, "");
  const parts = [
    `My name is ${t("name")} (${t("pronouns")}).`,
    `Before the missing days I was ${t("before")}.`,
    `My vice: ${t("vice")}.`,
    `I'd die for ${t("dear")}.`,
    `What I want now: ${t("ambition")}.`,
    "That's who I am. Let's begin.",
  ];
  turn({ text: parts.join(" ") });
};
/** The form is for the first answer only: once the player has answered (form or free text), the clinic conversation takes over. */
function showCreator(creating) {
  const answered = !!$("story").querySelector(".entry.player:not(.unsent)");
  $("creator").hidden = !creating || answered;
  if (creating && !answered && creatorFilledFor !== currentSlot) {
    creatorFilledFor = currentSlot;
    const f = $("creator").elements;
    if (FIELDS.every((k) => !f[k].value.trim())) fillForm(pick(PRESETS));
  }
}

// ---------- render HUD ----------
const phrase = (v, words) => words[Math.max(0, Math.min(words.length - 1, v))];
function hpWord(hp, max) {
  const f = hp / max;
  return f >= 1 ? "whole" : f > 0.7 ? "bruised" : f > 0.4 ? "hurt" : f > 0.15 ? "badly hurt" : f > 0 ? "barely standing" : "down";
}

const openNotes = new Set(); // expanded inventory notes / career branches survive re-renders
function render(s) {
  if (!s) return;
  if (currentSlot && s.slot && s.slot !== currentSlot) return otherSave();
  state = s;
  const p = s.player;
  const creating = s.mode === "creation";
  showCreator(creating);
  const banner = $("mode-banner");
  banner.hidden = !(creating || s.mode === "combat" || s.mode === "dead" || s.mode === "dialogue" || s.mode === "scene");
  banner.textContent = creating
    ? ($("creator").hidden ? "Character creation: answer the clinic below" : "Character creation: tell the clinic who you are (the form above), or just type")
    : s.mode === "combat"
      ? "Fight: describe what you do; every round counts"
      : s.mode === "dead"
        ? "You died. Ask to wake from your backup, or say goodbye"
        : s.mode === "scene"
          ? `${s.scene?.type ?? "scene"}${s.scene?.participants?.length ? `: ${s.scene.participants.join(", ")}` : ""}`
          : "In conversation";
  $("input").placeholder = creating ? "Or answer the clinic in your own words…" : "What do you do?";

  $("loc-name").textContent = s.location.name;
  $("clock").textContent = s.clock;
  $("phase").textContent = s.phase;
  document.title = p.name ? `${p.name} · Saltgrave` : "Saltgrave";

  $("hud-name").textContent = p.name || "Unnamed";
  $("hud-pronouns").textContent = p.pronouns && p.pronouns !== "they/them" ? p.pronouns : "";
  $("hud-job").textContent = p.occupation ? `${p.occupation.title}${p.occupation.employer && p.occupation.employer !== "self" ? `, ${p.occupation.employer}` : ""}` : creating ? "not yet anyone" : "no work yet";
  const hpf = Math.max(0, p.hp / p.maxHp);
  $("hp-bar").style.width = `${hpf * 100}%`;
  $("hp-bar").parentElement.parentElement.classList.toggle("hp-low", hpf < 0.4);
  $("hp-word").textContent = hpWord(p.hp, p.maxHp);
  $("cycles").textContent = `${p.cycles.toLocaleString()} cyc`;
  $("debt-row").hidden = !p.debt;
  $("debt").textContent = `${p.debt.toLocaleString()} cyc`;
  $("renown").textContent = `${s.renown.tier}`;
  $("renown").title = s.renown.reach;
  const span = s.renown.next ? s.renown.next.at - s.renown.from : 1;
  $("renown-bar").style.width = `${s.renown.next ? ((s.renown.value - s.renown.from) / span) * 100 : 100}%`;
  const deepest = Object.entries(p.frontier).filter(([, l]) => l > 0).map(([r, l]) => `${r === "physical" ? "depth" : r} ${l}`);
  $("realm").textContent = `${s.realmName}${deepest.length ? ` · ${deepest.join(", ")}` : ""}`;

  const en = $("enemies");
  en.hidden = !s.enemies.length;
  en.innerHTML = s.enemies.map((e) => `<div class="row"><span class="label">${esc(e.name)}</span><div class="bar"><i style="width:${e.frac * 100}%"></i></div></div>`).join("");

  // career: where you are, where you've been, where you could go
  const c = s.career;
  $("career").innerHTML = c
    ? `<div class="pos"><span class="label">Now</span> ${esc(c.position.title)}</div>` +
      (c.history.length ? `<ol class="trail">${c.history.map((h) => `<li>${esc(h.split(":")[0])}</li>`).join("")}</ol>` : "") +
      (c.firstRung ? `<div class="next"><b>First step</b>${esc(c.firstRung.who)}: ${esc(c.firstRung.task)}</div>` : "") +
      `<p class="label" style="margin:12px 0 4px">Could grow toward</p><ul class="branches">${c.branches
        .map((b) => `<li><button type="button" data-k="b:${esc(b.direction)}" aria-expanded="${openNotes.has(`b:${b.direction}`)}"><span class="b-dir">${esc(b.direction)}</span><span class="b-to">→ ${esc(b.title)}</span></button><div class="b-more"${openNotes.has(`b:${b.direction}`) ? "" : " hidden"}>${esc(b.milestone)}${b.fits ? `<span class="fits">grows from ${esc(b.fits)}</span>` : ""}</div></li>`)
        .join("")}</ul><p class="fine-print">Or anywhere else. Your career follows what you actually do.</p>`
    : `<p class="empty">${creating ? "Who you become starts with who you say you are." : "Your direction is still taking shape. Do something."}</p>`;
  $("career").querySelectorAll(".branches button").forEach(toggler);

  // inventory with expandable notes
  $("inv-count").textContent = p.inventory.length || "";
  $("inventory").innerHTML = p.inventory.length
    ? p.inventory
        .map((i) => `<li><button type="button" data-k="i:${esc(i.name)}"${i.notes ? ` aria-expanded="${openNotes.has(`i:${i.name}`)}"` : ""}><span class="qty">${i.qty > 1 ? `×${i.qty}` : ""}</span><span>${esc(i.name)}</span></button>${i.notes ? `<div class="note"${openNotes.has(`i:${i.name}`) ? "" : " hidden"}>${esc(i.notes)}</div>` : ""}</li>`)
        .join("")
    : `<li class="empty">Empty pockets.</li>`;
  $("inventory").querySelectorAll("button").forEach(toggler);

  // self: stats, compass, augments, conditions, assets
  const st = Object.entries(p.stats).map(([k, v]) => `<div class="stat"><span class="label">${esc(k)}</span><span class="v">${Number(v) >= 0 ? "+" : ""}${esc(Number(v))}</span></div>`).join("");
  const axes = [
    ["mercy", "ruthless", "kind"],
    ["honesty", "deceptive", "truthful"],
    ["loyalty", "self", "others"],
    ["means", "any means", "by the rules"],
  ];
  const compass = axes
    .map(([k, lo, hi]) => {
      const v = s.arc.compass[k];
      return `<div class="axis"><span class="lo">${lo}</span><div class="track"><i style="left:${((v + 5) / 10) * 100}%"></i></div><span class="hi">${hi}</span></div>`;
    })
    .join("");
  $("self").innerHTML =
    `<div class="stats">${st}</div>` +
    `<p class="label" style="margin:4px 0">Compass: <span class="arc-label">${esc(s.arc.label)}</span></p>${compass}` +
    (s.arc.moments.length ? `<ul class="list small moments">${s.arc.moments.slice(-4).reverse().map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : "") +
    (p.augments.length ? `<p class="label" style="margin:12px 0 4px">Augments</p><div class="tags">${p.augments.map((a) => `<span class="tag">${esc(a)}</span>`).join("")}</div>` : "") +
    (p.conditions.length ? `<p class="label" style="margin:8px 0 4px">Conditions</p><div class="tags">${p.conditions.map((a) => `<span class="tag cond">${esc(a)}</span>`).join("")}</div>` : "") +
    (p.assets.length ? `<p class="label" style="margin:8px 0 4px">Holdings</p>${p.assets.map((a) => `<div class="rep"><span>${esc(a.name)}</span><span class="num">${a.income >= 0 ? "+" : ""}${a.income}/day</span></div>`).join("")}` : "");

  // standing: reputation, heat
  const dots = (v) => (v > 0 ? `<span class="dots pos">${"●".repeat(v)}</span>` : `<span class="dots neg">${"●".repeat(-v)}</span>`);
  $("standing").innerHTML =
    (p.reputation.length ? p.reputation.map((r) => `<div class="rep"><span>${esc(r.faction.replace(/-/g, " "))}</span>${dots(r.value)}</div>`).join("") : `<p class="empty">Nobody has an opinion of you yet.</p>`) +
    (p.heat.length ? `<p class="label" style="margin:10px 0 4px">Heat</p>${p.heat.map((h) => `<div class="rep"><span>${esc(h.who.replace(/-/g, " "))}</span><span class="dots neg">${"▲".repeat(h.value)}</span></div>`).join("")}` : "");

  $("thr-count").textContent = s.threads.length || "";
  $("threads").innerHTML = s.threads.length
    ? s.threads.map((t) => `<li><span class="t">${esc(t.title)}</span><span class="k">${esc(t.kind)} · ${esc(t.status)}</span><span class="d">${esc(t.last)}</span></li>`).join("")
    : `<li class="empty">Nothing yet.</li>`;
  const codex = [...s.codex, ...p.clues.map((c) => `**${c.id}**: ${c.text}`)];
  $("codex-count").textContent = codex.length || "";
  $("codex").innerHTML = codex.length ? codex.slice().reverse().map((l) => `<li>${esc(l).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</li>`).join("") : `<li class="empty">You know only what everyone knows.</li>`;
  $("journal").innerHTML = s.journal.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join("") || `<li class="empty">—</li>`;
  $("here").innerHTML = `<p>${esc(s.location.text).replace(/\n- /g, "<br>· ").replace(/\n/g, "<br>")}</p>`;
}

function toggler(b) {
  b.onclick = () => {
    const more = b.nextElementSibling;
    if (!more) return;
    more.hidden = !more.hidden;
    b.setAttribute("aria-expanded", String(!more.hidden));
    more.hidden ? openNotes.delete(b.dataset.k) : openNotes.add(b.dataset.k);
  };
}

// ---------- HUD drawer (narrow screens) ----------
const narrow = () => window.matchMedia("(max-width: 900px)").matches;
const setDrawer = (open) => {
  $("hud").classList.toggle("open", open);
  $("scrim").hidden = !open;
  $("hud-toggle").setAttribute("aria-expanded", String(open));
  // closed off-canvas drawer: not focusable, not read out
  $("hud").inert = narrow() && !open;
  // while the drawer is open, nothing behind it takes focus
  for (const el of document.querySelectorAll(".topbar, .story-wrap")) el.inert = open;
  if (open) $("hud-close").focus();
  else if (narrow()) $("hud-toggle").focus();
};
$("hud-close").onclick = () => setDrawer(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("hud").classList.contains("open")) setDrawer(false);
});
const syncInert = () => {
  // widened past the drawer breakpoint with the drawer open: close it (no stuck scrim)
  if (!narrow() && $("hud").classList.contains("open")) {
    $("hud").classList.remove("open");
    $("scrim").hidden = true;
    $("hud-toggle").setAttribute("aria-expanded", "false");
    for (const el of document.querySelectorAll(".topbar, .story-wrap")) el.inert = false;
  }
  $("hud").inert = narrow() && !$("hud").classList.contains("open");
};
window.matchMedia("(max-width: 900px)").addEventListener("change", syncInert);
syncInert();
$("hud-toggle").onclick = () => setDrawer(!$("hud").classList.contains("open"));
$("scrim").onclick = () => setDrawer(false);

// remember which HUD sections are open
document.querySelectorAll("#hud details").forEach((d) => {
  try {
    const v = localStorage.getItem(`sg-${d.id}`);
    if (v !== null) d.open = v === "1";
  } catch {}
  d.addEventListener("toggle", () => {
    try {
      localStorage.setItem(`sg-${d.id}`, d.open ? "1" : "0");
    } catch {}
  });
});

boot().catch((e) => {
  $("title").hidden = false;
  $("save-list").innerHTML = `<p class="entry system">${esc(e.message)}</p>`;
});

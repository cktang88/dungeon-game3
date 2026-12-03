/**
 * What technology exists in Saltgrave, 2100 (from lore/toolkit-2100.md and
 * lore/futurism.md), in three tiers:
 *
 *  - 2100: what people actually use. Cheap, invisible, everywhere, and every
 *    useful thing has a catch (permissions, provenance, a Mind watching).
 *  - OLD (2026-era and earlier): phones, cash, email, laptops, drives, cars.
 *    They survive only as antiques and junk (R15: 2100 contains 2026 the way
 *    2026 contains 1950). A player who reaches for one almost always means the
 *    2100 equivalent they actually have: read it that way. The physical
 *    antique only exists if they own one.
 *  - BEYOND 2100: what even this world can't do: teleporting, FTL, force
 *    fields, antigravity, matter from nothing (fabbers need feedstock and
 *    patterns), reading minds without consent hardware, time travel. These
 *    can't happen, whatever the roll.
 *
 * Used by the DM prompt, the per-turn action notes (deterministic floor) and
 * Jev's `era` question (the judgment call).
 */

/** For Jev and the DM: one compact paragraph per tier. */
export const TECH_2100 = [
  "EXISTS IN 2100: familiars (personal AI in ear/eye: messages, calls, schedules, translation, memory, payments), lenses (vision overlay: names, rep, provenance tags), sig seals (biometric signing key), presence rings, rep badges, cycle balances moved by glance or signature (no cash), slates, handheld and kiosk fabbers (print common things from feedstock + a pattern; refuse restricted patterns like weapons and keys without a permission), utility and delivery drones, trams and pods, med patches, air filters, rebreathers, provenance scanners, permission keys, the Manifold (drop in from a couch or chair; shards, clock passes), forks (licensed), backups and Restores, grown bodies and animal sleeves, rented biological augments (night retina, steady hands, filter lung, speed reflex, memory lattice, mood loom, translator throat), Minds bound by the Accord (they can't sign; humans must consent). Weapons exist but are permission-gated and logged.",
  "OLD ERA (2026 and before; antiques and junk only, no networks run for them): smartphones, phone calls and texts, email, websites and search engines, laptops and keyboards, USB sticks and hard drives (a 'pre-2061 drive' is a rare antique), cash, coins, banknotes and bank cards, passwords and PINs, plastic ID cards, petrol cars and driving licences, TVs. When a player reaches for one they usually mean the 2100 equivalent they actually have: phone/text/email -> a message or call through their familiar; cash/card -> a cycle transfer; laptop/search -> their familiar or a slate; ID -> sig seal or lens tag; car/taxi -> tram, pod or drone.",
  "BEYOND 2100 (does not exist; can't happen at any roll): teleportation, faster-than-light anything, time travel or stopping time, force fields and personal shields, antigravity and flight packs for walking people, energy or laser weapons, invisibility cloaks, matter from nothing (fabbers need feedstock, a pattern and permission), instant uploads or copying a mind without a clinic and a Mind's consent process, reading or controlling minds without consent hardware (mind-braids need both parties wired and willing), raising the dead without a backup, controlling a Mind or the whole city's systems.",
].join("\n");

/** Old-era tech named in the action (deterministic floor; Jev makes the call on everything else). */
export const OLD_TECH_RE = /\b(smart ?phones?|cell ?phones?|mobile phones?|my phone|(phone|ring|call) (him|her|them|it|someone|my|the)|text (him|her|them|my)|texts? message|send (him|her|them|an?) (text|email)|e-?mails?|websites?|google|search engine|laptops?|keyboards?|usb|flash ?drives?|thumb ?drives?|hard ?drives?|cash(?! in)|coins?|banknotes?|(credit|debit|bank) cards?|pin code|(my|an?|the) id card|driver'?s licen[cs]e|(my|a|the) car\b|taxi|uber|tv|television)\b/i;

/** Beyond-2100 tech named in the action. */
export const FUTURE_TECH_RE = /\b(teleport\w*|warp drive|ftl|faster[- ]than[- ]light|time machine|time[- ]travel\w*|stop(ping)? time|force ?fields?|energy shields?|personal shield|anti-?grav\w*|jet ?pack|laser (gun|pistol|rifle|sword)|ray ?gun|phaser|blaster|lightsaber|invisibility cloak|replicat(e|or)\w* .{0,20}(from|out of) (nothing|thin air)|read (her|his|their|its|your|someone's) mind|mind control|control (her|his|their) mind)\b/i;

/** The note the DM sees when the action leans on another era's tech. */
export function eraNotes(input: string): string[] {
  const out: string[] = [];
  if (FUTURE_TECH_RE.test(input))
    out.push("BEYOND 2100: the action relies on tech this world doesn't have (teleporters, FTL, force fields, antigravity, energy weapons, mind control...). It can't happen at any roll: the attempt meets 2100 reality (nothing happens, or the nearest real thing does); the player stays where they are; no lecture.");
  else if (OLD_TECH_RE.test(input))
    out.push("OLD-ERA TECH: phones, cash, email, laptops, drives and cars are 2026 antiques; no network runs for them. Read the player's intent as the 2100 equivalent they actually have (phone/text/email -> a message or call through their familiar; cash or card -> a cycle transfer; laptop or search -> familiar or slate; car or taxi -> tram, pod or drone) and narrate it in 2100 terms, without correcting them. Only if they clearly mean the physical object: it exists only if they own the antique.");
  return out;
}

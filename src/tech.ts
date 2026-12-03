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
 * Used by the DM prompt and Jev's `era` question, which makes the call each turn
 * (the old word lists are gone: Jev reads intent, e.g. "cash in a favour" isn't cash).
 */

/** For Jev and the DM: one compact paragraph per tier. */
export const TECH_2100 = [
  "EXISTS IN 2100: familiars (personal AI in ear/eye: messages, calls, schedules, translation, memory, payments), lenses (vision overlay: names, rep, provenance tags), sig seals (biometric signing key), presence rings, rep badges, cycle balances moved by glance or signature (no cash), slates, handheld and kiosk fabbers (print common things from feedstock + a pattern; refuse restricted patterns like weapons and keys without a permission), utility and delivery drones, trams and pods, med patches, air filters, rebreathers, provenance scanners, permission keys, the Manifold (drop in from a couch or chair; shards, clock passes), forks (licensed), backups and Restores, grown bodies and animal sleeves, rented biological augments (night retina, steady hands, filter lung, speed reflex, memory lattice, mood loom, translator throat), Minds bound by the Accord (they can't sign; humans must consent). Weapons exist but are permission-gated and logged.",
  "OLD ERA (2026 and before; antiques and junk only, no networks run for them): smartphones, phone calls and texts, email, websites and search engines, laptops and keyboards, USB sticks and hard drives (a 'pre-2061 drive' is a rare antique), cash, coins, banknotes and bank cards, passwords and PINs, plastic ID cards, petrol cars and driving licences, TVs. When a player reaches for one they usually mean the 2100 equivalent they actually have: phone/text/email -> a message or call through their familiar; cash/card -> a cycle transfer; laptop/search -> their familiar or a slate; ID -> sig seal or lens tag; car/taxi -> tram, pod or drone.",
  "BEYOND 2100 (does not exist; can't happen at any roll): teleportation, faster-than-light anything, time travel or stopping time, force fields and personal shields, antigravity and flight packs for walking people, energy or laser weapons, invisibility cloaks, matter from nothing (fabbers need feedstock, a pattern and permission), instant uploads or copying a mind without a clinic and a Mind's consent process, reading or controlling minds without consent hardware (mind-braids need both parties wired and willing), raising the dead without a backup, controlling a Mind or the whole city's systems.",
].join("\n");

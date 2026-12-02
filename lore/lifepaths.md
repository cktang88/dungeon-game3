# Life Paths: Becoming Anyone in Saltgrave  `#lifepaths`

> Runtime reference for the DM. Grep a path tag (`#path-cop`, `#path-thief` ...) or a system tag (`#ladder`, `#heat`, `#renown`, `#downtime`, `#assets`, `#new-path`).
> Tone check: this is post-cyberpunk 2100. No neon, chrome, megacorp goons or street slang. Crime is about signatures, memories, provenance and compute; power is about consent, delegation and Mind favor. Ground every scene in bodies, weather, food, debt, love and fear.
> Faction ids match lore/factions.md. Never reveal the mystery here; call it **the TIDELINE thread** and **the vanishings and Echoes**. Mystery detail lives in lore/secret/.

---

## 1. How life paths work  `#lifepaths-rules`

**Earn it, don't grind it.** Promotion comes from *milestones*: a scene the player plays and resolves (a case closed, a dish praised by a critic, a shard that draws a crowd, a crew that survives a job). Never "work 30 days to rank up." Time-skips cover the boring part; milestones are the story. One milestone per rank is the default; rank 4-5 needs two, one of which involves a faction choice.

**Time-skips.** Use `downtime(days, activity)`. Working pays the occupation's daily wage per day worked, minus upkeep. During a skip roll once per 7 days (minimum once) on the Downtime table (section 4). Skips end early when something interesting happens. Cap a single skip at 30 days unless the player insists; the world moves meanwhile (rivals act, clocks tick, leads cool).

**Occupation record.** Store the career as:
```
occupation { path: "cop", title: "Patrol Marshal", employer: "accord-marshals", rank: 2, wage: 110 }
```
A player may hold one primary occupation plus side paths stored in `player.flags.side_paths` (rank only, no wage, or a smaller wage for part-time). The Dividend (~20 cyc/day, pod, food, care) continues regardless; nobody starves, so careers are about status, access, cycles and meaning.

**The ladder `#ladder`.** Every path has ranks 0-5:
- **0 Outsider**: hanging around, unpaid or paid per task. **1 Entry**: someone vouches for you. **2 Established**: you can do the job alone. **3 Respected**: you lead others or own something. **4 Power**: you shape a faction's choices. **5 Apex**: the city (and some Minds) know your name.
- Wage bands for human-required legal work: rank 1 30-60, rank 2 60-120, rank 3 120-220, rank 4 220-400, rank 5 400+ (often paid as assets and favor, not salary). Gray and criminal paths pay lumpier: bigger jobs, longer dry spells, plus heat.

**Combine, switch, mix legality.** A cook who smuggles, a priest who is also a delegate-collector, a marshal on a syndicate retainer. Switching keeps *renown* and *contacts* but resets rank to 0-1 in the new path (rank 2 if the skills clearly transfer, DM's call). Paths are tagged **legal**, **gray** (legal in some Covenants, illegal in others) or **criminal** (illegal under the Accord itself). Gray is where most of the interesting money is.

**Every road leads to the factions and the mystery.** By rank 2 every path should have put the player in a room with at least two faction ids. By rank 3 the path should have surfaced a clue tied to the TIDELINE thread or the vanishings and Echoes. Each entry's *Mystery intersection* line shows the natural seam; use it, then follow lore/design-principles.md's Three Clue Rule.

**Inventing a new path `#new-path`.** The player wants to be a tailor, a cradle-tech, a bounty-hunter of runaway forks, a heron-keeper? Build an entry on the fly with the same template:
1. **Fantasy** in one line. 2. **Three ways in** within walking distance of Kettle Street or one session's travel. 3. **Ladder 0-5**: titles, wage from the bands above, one concrete milestone per rank. 4. **Factions**: pick two that care (one patron, one rival) and one NPC with a name. 5. **Core verbs**: three to five things done each turn. 6. **Heat**: who objects. 7. **Three signature scenes**. 8. **Mystery seam**: what in this job touches the drowned city, MERIDIAN, memory, the hum, or missing people? 9. **Late game**: what does the top of this look like when Minds can do the work better? (Answer: humans are paid for *signature, presence, provenance, taste or trust*.) Save the new entry as a document at careers/<slug>.md (write()) so it stays consistent and searchable.

---

## 2. Path entries  `#paths`

### Crime boss / gangster  `#path-gangster` (criminal)
- **Fantasy**: Run the people who run the Sump's quiet trades, and make every Covenant need you.
- **Way in**: (1) A Lantern Compact debt-runner in the Kettle Street back alley needs someone to "remind" a kitchen owner of an honor debt. (2) Quiet Hands recruit at the Ninefold Recall Clinic's side door, looking for people with fresh gaps in their memory and nothing to lose. (3) Win a card game in a Sump tea-barge and inherit a dead man's protection route.
- **Ladder** `#ladder`:
  - **0** Hanger-on (10/day, tips)
  - **1** Runner (40): collect three debts without violence going public
  - **2** Enforcer (90): settle a dispute between two clans so both keep face
  - **3** Crew Boss (180 + crew income): own a route or racket and keep it through one raid
  - **4** Underboss / Clan Voice (350): broker a truce between quiet-hands and lantern-compact, or break one
  - **5** Patron of the Sump (600 + assets): a Covenant openly negotiates with you.
- **Factions**: lantern-compact, quiet-hands, accord-marshals (enemy), tidewardens (uneasy). Know: *Mother Imbali Roe*, Lantern matriarch who keeps debts in knotted cord; *Sef Calder*, Quiet Hands fixer with a borrowed face.
- **Core verbs**: collect, protect, threaten, broker, launder (cycles through Long Tail shards), recruit, punish.
- **Risks & heat**: accord-marshals, rival clans, the people you squeezed, a Mind who decides you are a public-health problem and starts persuading your crew to leave.
- **Signature scenes**: an honor-debt hearing on a pumped-dry rooftop under lantern light; a negotiation where both sides bring Restore-backed hostages; your own lieutenant forks himself and one copy sells you out.
- **Mystery intersection**: protection routes run through the drowned levels, and your people start vanishing on the same nights; the Lantern clans know old songs about it.
- **Late game**: a shadow Covenant in all but name; your signature is worth more than a councillor's. Minds court you as the only way to reach the Sump.

### Businessperson / entrepreneur  `#path-business` (legal, often gray)
- **Fantasy**: Build something real that people pay for in a world where everything is free.
- **Way in**: (1) Buy out a failing stall on Kettle Street with a loan from a Halden-Ito broker. (2) Spot an arbitrage: sleeve-tourists overpay for "authentic" rain gear; source real-wool coats from the Spires' attics. (3) Pitch an idea to the Exchange's prediction pits and win seed money if the market believes you.
- **Ladder** `#ladder`:
  - **0** Hustler (per sale)
  - **1** Stallholder (45): first profitable week
  - **2** Proprietor (100): survive a competitor's attack or a Covenant inspection
  - **3** Owner of a Chain / Shard (200 + business income): open a second site or a Manifold branch
  - **4** Charter Partner (380): take a seat on a Halden-Ito board or list on the-exchange
  - **5** Magnate (500 + assets): your venture shapes a district's economy.
- **Factions**: the-exchange, halden-ito, slow-kitchens, house-vey (landlords). Know: *Odile Marchetti-Kwan*, Exchange market-maker who bets against everyone; *Tobiah Fenn*, Halden-Ito loan officer who is kind until he isn't.
- **Core verbs**: buy, sell, negotiate, hire, pitch, bet on markets, read contracts.
- **Risks & heat**: provenance fraud audits by the accord-registry, competitors hiring quiet-hands, Covenant tax fights, a Mind launching a free version of your product.
- **Signature scenes**: a pitch in the drowned cathedral spire as live odds scroll across the stone; a supplier turns out to be a fork of your rival; you sign a deal knowing a Mind has calculated it ruins you in a year.
- **Mystery intersection**: you buy a cheap Long Tail lease or a Breach warehouse; its records show deliveries to an address in Old Meridian dated after the Drowning.
- **Late game**: provenance empires; you sell "made by humans who were really there." Minds treat you as a peer negotiator.

### Thief  `#path-thief` (criminal)
- **Fantasy**: Take what is real, signed or remembered, from people who think nothing can be stolen anymore.
- **Way in**: (1) A sleeve-tourist leaves a "vintage authentic" memory ampoule at a Kettle Street table. (2) Quiet Hands test you: lift a familiar's key from a drunk Glasswater artist. (3) A Spires butler-avatar is distracted by a heron in the garden; the window is open.
- **Ladder** `#ladder`:
  - **0** Pickpocket (per job)
  - **1** Lifter (35 avg): fence three items without getting traced
  - **2** Second-Story (90): rob a Spires estate or a Holdings shard
  - **3** Crew Lead (200): plan a heist with three specialists
  - **4** Master (350): steal a signature or a sealed memory and keep it
  - **5** Legend (500 + favors): Minds hire you to steal from other Minds.
- **Factions**: quiet-hands, lantern-compact (fences), halden-ito (victim and buyer), accord-marshals. Know: *Wren Osei-Laurent*, fence who prices memories by smell; *Pell*, a tool-otter that opens latches for fish.
- **Core verbs**: case, slip, lift, forge provenance, fence, disappear, swap sleeves.
- **Risks & heat**: accord-marshals, victims' Covenant police, Quiet Hands taking their cut by force, the owner of a stolen memory finding *you* in it.
- **Signature scenes**: a heist during a managed-weather failure; stealing a memory and living through someone else's wedding; your fence is arrested and her familiar knows your face.
- **Mystery intersection**: the stolen Recall archive you lift contains other people's missing three-day blocks, including yours.
- **Late game**: you steal provenance itself, rewriting what "really happened." Legends say the best thief alive is a woman nobody remembers.

### Underground revolutionary / saboteur  `#path-revolutionary` (criminal or gray)
- **Fantasy**: Expose the polite tyranny under abundance and break the machinery of consent.
- **Way in**: (1) Pamphlets printed on real paper in a Kettle Street kitchen's storeroom. (2) An Unforked cell meets at a Pumpline bathhouse and needs a lookout. (3) A Liquid Ward delegate quietly asks you to "lose" a vote ledger.
- **Ladder** `#ladder`:
  - **0** Sympathizer (0)
  - **1** Courier (25 from the cell): deliver three messages unseen
  - **2** Cell Member (60): sabotage something without anyone hurt
  - **3** Cell Leader (120 + followers): recruit and protect five people
  - **4** Movement Voice (200): a public action that changes a Covenant vote
  - **5** Founder (mostly followers and favors): your movement becomes a Covenant or is crushed trying.
- **Factions**: the-unforked, liquid-ward, tidewardens (sympathetic), civic-steward (target), accord-marshals. Know: *Tamsin Achterberg*, Unforked organizer with a printing press; *Brother Okwe*, Parish deacon who wants a different revolution.
- **Core verbs**: organize, agitate, hide, sabotage, leak, speak, recruit.
- **Risks & heat**: accord-marshals, CANTOR's gentle persuasion campaigns aimed at your friends, infiltrators, factions who use you and drop you.
- **Signature scenes**: shutting a tide-gate for one hour to make a point and realizing who it endangers; a Mind invites you to tea to say it agrees with you; your cell votes to expel you.
- **Mystery intersection**: the movement's founding grievance is the official story of the Drowning, and someone in the cell has proof it is incomplete.
- **Late game**: you rewrite a clause of a Covenant or the Accord itself, or become what you fought.

### Student  `#path-student` (legal)
- **Fantasy**: Learn from humans, in a world where Minds know everything, because knowing it yourself still matters.
- **Way in**: (1) The Lyceum's open lecture hall on Registry Hill admits anyone who can answer the doorkeeper's question. (2) A Slow Kitchens apprenticeship counts as Lyceum credit. (3) A professor posts a paper notice: "Seeking human with fresh memory gap for study. Paid."
- **Ladder** `#ladder`:
  - **0** Auditor (0)
  - **1** Enrolled (30 stipend): pass a seminar defense
  - **2** Fellow (60): co-author a paper or win a debate
  - **3** Graduate (110): thesis on a real question, defended in person
  - **4** Junior Lecturer (180): a student of your own
  - **5** Chair-candidate (switch to scientist rank 3-4).
- **Factions**: the-lyceum, the-unforked (patrons of "human learning"), house-vey (donors). Know: *Professor Ilse Mbatha-Rhee*, historian of the Vertigo; *Kip Arneson*, a perpetual student who knows every locked door.
- **Core verbs**: study, ask, argue, research in archives, network, cram.
- **Risks & heat**: academic rivals, expulsion, professors who use students as deniable field agents.
- **Signature scenes**: an oral exam conducted by a Mind avatar that wants you to win; a library stack in a flooded sublevel; a dorm party in a fifty-floor feral forest.
- **Mystery intersection**: a sealed Lyceum thesis from 2060 on Seawall loads; its author is listed among the vanished.
- **Late game**: the Student path feeds into scientist, politician, envoy or journalist with strong contacts.

### Scientist / researcher  `#path-scientist` (legal)
- **Fantasy**: Discover something no Mind has bothered to, or one the Minds are avoiding.
- **Way in**: (1) The Lyceum's tide-ecology lab needs a human signatory for field samples in the Breach. (2) A Cartographers' Lodge expedition needs someone to log readings. (3) A Halden-Ito memory lab pays volunteers, then hires the curious ones.
- **Ladder** `#ladder`:
  - **0** Volunteer Subject (15)
  - **1** Lab Hand (50): a clean field collection
  - **2** Researcher (110): a reproducible finding
  - **3** Principal Investigator (210): win a grant (Mind-sponsored or Covenant) and run a team
  - **4** Institute Fellow (350): a result that changes policy
  - **5** Name on a Law or Theorem (500): Minds cite you.
- **Factions**: the-lyceum, halden-ito, cartographers-lodge, the-exchange (betting on your results). Know: *Dr. Yusuf Halvorsen*, Echo-curious neuroscientist; *ORRERY*, a teaching Mind who loves a good wrong idea.
- **Core verbs**: hypothesize, sample, test, publish, ask a Mind (and check it), get ethics sign-off.
- **Risks & heat**: grant politics, Covenant ethics boards, a sponsor who wants a result, accord-registry if you touch sealed material.
- **Signature scenes**: a sample from the Catacombs is warm; a Mind politely declines to review your paper; replicating your result requires going back down.
- **Mystery intersection**: sensors in the drowned levels pick up structured signal in the hum, correlated with the vanishings and Echoes.
- **Late game**: you hold human knowledge the Minds must ask for, because you kept it secret, legally.

### Cook / restaurant worker  `#path-cook` (legal)
- **Fantasy**: Feed people with your hands in a city where food is free and your food is art.
- **Way in**: (1) Wash pots at the kitchen next to the Ninefold Clinic. (2) Win a Kettle Street "street bowl" cook-off. (3) Forage seaweed and herons' eggs in the Breach and sell to a chef.
- **Ladder** `#ladder`:
  - **0** Pot-washer (20 + meal)
  - **1** Line Cook (45): survive a full sleeve-tourist rush
  - **2** Station Chef (90): a dish of your own on the menu
  - **3** Head Chef / Owner (180 + business): a critic (human or Mind) reviews you
  - **4** Guild Master of Slow Kitchens (300): a seat on the guild table
  - **5** Legendary Kitchen (450 + bookings): a waiting list of Minds asking to taste through a sleeve.
- **Factions**: slow-kitchens, halden-ito (memory-of-taste trade), lantern-compact (suppliers), house-vey (diners in borrowed bodies). Know: *Nana Thao Brennan*, guild elder with a cleaver older than the Accord; *Marco Ilunga*, rival chef who buys recipes as memories.
- **Core verbs**: forage, prep, cook, plate, serve, gossip, hire, source.
- **Risks & heat**: recipe theft via Recall, hygiene inspectors from three Covenants, supplier smuggling, guild politics.
- **Signature scenes**: a storm night when the power is out and every kitchen cooks on fire for the whole street; a diner in a rented sleeve weeps at a bowl their dead mother made; a guild vote by the number of knives laid on the table.
- **Mystery intersection**: old diners order a Port Meridian dish nobody should know; the regulars who order it are the ones who later disappear.
- **Late game**: your food is remembered (and sold as memories). Kettle Street's politics run through your pass.

### Government official / bureaucrat  `#path-bureaucrat` (legal)
- **Fantasy**: Hold the pen that makes things real, because the Accord says only humans can sign.
- **Way in**: (1) Registry Hill's queue: the accord-registry hires temporary witnesses by the day. (2) Civic Steward needs a human co-signer for Kettle Street permits. (3) Help a clerk recover lost paperwork and get noticed.
- **Ladder** `#ladder`:
  - **0** Day Witness (30)
  - **1** Junior Clerk (55): process a hundred signatures with no fraud passing
  - **2** Registrar (100): catch a forgery or survive an audit
  - **3** Section Chief (190): rule on a cross-Covenant dispute
  - **4** Deputy Commissioner (330): sign a binding Accord interpretation
  - **5** Commissioner of the Registry (450 + immense signature value).
- **Factions**: accord-registry, civic-steward, liquid-ward, the-exchange. Know: *Clerk Philomena Achebe-Strand*, who stamps everything twice; *Deputy Aurel Szabo*, who has signed things he regrets.
- **Core verbs**: sign, refuse, witness, file, audit, delay, interpret.
- **Risks & heat**: bribes (offers are constant), signature theft targeting you, Minds lobbying you, the press.
- **Signature scenes**: a Mind's avatar waits all day in your queue for one signature; a document arrives signed by someone dead since 2061; you are asked to retire a Mind.
- **Mystery intersection**: the 2061 file on MERIDIAN's retirement is missing one human signature, and the clerk who would have signed it is gone.
- **Late game**: you are the human chokepoint for godlike power. Every Mind is polite to you.

### Cop / marshal  `#path-cop` (legal)
- **Fantasy**: Enforce law across overlapping Covenants, where every street has three jurisdictions.
- **Way in**: (1) The accord-marshals post on Kettle Street needs a deputized human witness. (2) Report a crime and get conscripted as informant. (3) A Tidewarden patrol takes volunteers for pump-guard shifts.
- **Ladder** `#ladder`:
  - **0** Informant (per tip)
  - **1** Deputy (50): a lawful arrest across a jurisdiction line
  - **2** Patrol Marshal (110): solve a case on your own
  - **3** Inspector (200): run a squad and a case board
  - **4** Marshal-Captain (340): take down a syndicate cell
  - **5** High Marshal (450): rule on cross-Covenant crimes involving Minds.
- **Factions**: accord-marshals, accord-registry, civic-steward, quiet-hands (prey), lantern-compact (no-go). Know: *Inspector Rosalind Adeyemi-Thorne*, honest and very tired; *Constable Benedikt Haas*, who is on the take but only from one side.
- **Core verbs**: investigate, interview, arrest, warrant, negotiate jurisdiction, protect.
- **Risks & heat**: criminals, corrupt colleagues, Covenants who resent you, being asked to look away.
- **Signature scenes**: chasing a suspect across three Covenant lines and losing jurisdiction midstep; interrogating a fork who has your suspect's memories but not his guilt; a missing-persons case that nobody will file.
- **Mystery intersection**: the missing-persons files are filed under "voluntary Manifold emigration" and they cluster.
- **Late game**: you police Minds' agents and humans equally; people call you when the Accord is breaking.

### Politician (Liquid Ward delegate-collector)  `#path-politician` (legal, gray at the top)
- **Fantasy**: Gather other people's votes until your voice moves a Covenant.
- **Way in**: (1) You are a Liquid Ward citizen: delegate yourself and ask the Kettle Street kitchens for theirs. (2) A retiring delegate wants a successor. (3) Fix a pump-noise complaint so well that the block delegates to you.
- **Ladder** `#ladder`:
  - **0** Voter (0)
  - **1** Block Delegate (35 from stipend): hold 20 delegations a week
  - **2** Ward Delegate (90): hold 500 and win a vote
  - **3** Caucus Holder (180 + delegation weight): 5,000 and a coalition
  - **4** Floor Leader (320): pass a law
  - **5** Tribune (450 + immense weight): your delegations rival a Covenant's leadership.
- **Factions**: liquid-ward, the-exchange, civic-steward, house-vey (who vote in blocks of 400). Know: *Delegate Hollis Mwangi-Park*, who holds 40,000 votes and owes everyone; *Saoirse Tamm*, vote-broker.
- **Core verbs**: canvass, promise, deliver, trade delegations, speak, revoke.
- **Risks & heat**: instant recall (delegations vanish overnight), scandal, vote-buying charges, Minds sponsoring your opponents.
- **Signature scenes**: watching your count drop live during a speech; buying House Vey's 400 votes and discovering what they want; a Mind offers a free campaign.
- **Mystery intersection**: delegations held by vanished citizens are still voting, all for the same proxy.
- **Late game**: you bargain with Minds as a representative of millions; you can make or block law.

### Journalist / investigator  `#path-journalist` (legal, gray methods)
- **Fantasy**: Find out what really happened, and make people believe it in a world of free fakes.
- **Way in**: (1) An independent Glasswater newsletter pays for verified human eyewitness accounts. (2) Hire out as a private investigator from a Kettle Street noodle stall. (3) Write up your own missing three days; people respond.
- **Ladder** `#ladder`:
  - **0** Stringer (per story)
  - **1** Correspondent (45): a verified scoop
  - **2** Investigator (100): a story that forces a correction
  - **3** Bureau Chief (190 + subscribers): your outlet has provenance trust
  - **4** Editor-Publisher (320): a story topples someone
  - **5** Witness of Record (450): Minds cite you as ground truth.
- **Factions**: liquid-ward, accord-registry, halden-ito (sources and enemies), quiet-hands. Know: *Mira Castellanos-Obi*, investigative veteran who records only on film; *Ibrahim Solak*, a source in the Registry.
- **Core verbs**: interview, verify, dig, publish, protect sources, refuse a bribe.
- **Risks & heat**: lawsuits, memory erasure of your sources, provenance attacks, quiet-hands.
- **Signature scenes**: proving a recording is authentic in a world where any recording is free; a source dies in a Restore and comes back not remembering talking to you; a Mind offers you the full truth if you don't print it.
- **Mystery intersection**: every thread you pull (Recall clinics, vanished people, the Drowning) knots at the TIDELINE thread.
- **Late game**: you are the human verifier of history; provenance law bends around your archive.

### Artist / performer  `#path-artist` (legal)
- **Fantasy**: Make something people want *because a human really made it*, in a world where synthetic beauty is free.
- **Way in**: (1) Busk on Kettle Street for sleeve-tourists who tip in cycles and tears. (2) A Glasswater canal art house hires live human performers for its "nothing generated" nights. (3) Carve spoons from Breach driftwood and sell them with signed provenance in a Commons market.
- **Ladder** `#ladder`:
  - **0** Busker (15)
  - **1** Working Artist (40): a first paid commission from a stranger
  - **2** Glasswater Name (90): a show reviewed by a critic whose taste people trust
  - **3** House Artist (170 + patronage): win a patron (a house, a Covenant or a Mind) without losing your voice
  - **4** Movement Founder (300): others imitate you and you denounce or bless them publicly
  - **5** Classic (450 + royalties): recordings of your performances trade as authentic memories.
- **Factions**: the-exchange (art futures), house-vey (patrons in bulk), halden-ito (sells memories of your shows), drowned-parish (sacred commissions), slow-kitchens (dinner theater). Know: *Lucien Abara*, performance artist who never repeats a piece; *VELLUM*, a Mind who collects human art and is hurt when you refuse to sell.
- **Core verbs**: create, perform, rehearse, sell, sign provenance, court patrons, feud with critics.
- **Risks & heat**: provenance forgers, plagiarism by forks, patrons who own your future work, quiet-hands stealing memories of your shows.
- **Signature scenes**: an unamplified concert in a flooded hall where herons nest in the boxes; your own fork opens a rival studio and his work is better; a Mind commissions a piece and cannot say what it is for.
- **Mystery intersection**: a patron commissions a song transcribed "from a dream"; old Port Meridian residents recognize it, and some of them later vanish.
- **Late game**: you shape taste for millions; your signature on a work is a small currency, and Minds study why your work moves people.

### Doctor / carer  `#path-doctor` (legal)
- **Fantasy**: Put human hands on human pain; Minds can diagnose anything, but consent and touch still need a person.
- **Way in**: (1) The Ninefold Recall Clinic is short an overnight orderly and you already know the building. (2) A Civic Steward care rota in Steward Commons pays humans to sit with the dying who refuse a Mind at the bedside. (3) Stitch a burned line cook on Kettle Street with a kitchen needle; the guild notices.
- **Ladder** `#ladder`:
  - **0** Sitter (15)
  - **1** Care Aide (40): a month of night shifts with no complaint
  - **2** Medic (90): keep someone alive through a crisis before help arrives
  - **3** Physician (180, or own a clinic): treat a case a Mind referred to you because it needed a human
  - **4** Chief of Care (320): run a clinic and win an ethics hearing
  - **5** Healer of Saltgrave (450 + favors): Covenants write your judgment into their consent law.
- **Factions**: civic-steward, halden-ito (Restore and Recall), the-unforked (who refuse backups), tidewardens (crush injuries). Know: *Dr. Ama Kowalczyk*, Unforked surgeon who refuses to back up; *Sister Hesper Lund*, Parish nurse who sings to patients in the old tongue of Port Meridian.
- **Core verbs**: diagnose, treat, comfort, obtain consent, refer, keep confidences, refuse.
- **Risks & heat**: malpractice boards in three Covenants, families who want a Restore you won't sign, patients whose enemies want their bodies, halden-ito if you question Recall safety.
- **Signature scenes**: an Unforked pump worker dying and forbidding a backup while his daughter begs you to sign one anyway; treating a sleeve-tourist whose rented body has a history the renter doesn't know; a patient you lost walks back into your clinic and doesn't know you.
- **Mystery intersection**: Recall patients with "adverse reactions" describe the same dream of cold water and a choir; their gap lengths match yours.
- **Late game**: you are the human gate on bodies and minds; no Restore, fork or merge in your district happens without your countersignature.

### Priest / spiritual leader  `#path-priest` (legal)
- **Fantasy**: Offer ritual, grief and belonging where the Minds offer only answers.
- **Way in**: (1) The drowned-parish chapel on Kettle Street (a converted bathhouse with the tide marked on its walls) takes acolytes without questions. (2) Light candles on the Breach seawall for the vanished; mourners start coming. (3) An Unforked circle in Pumpline needs someone to speak at a funeral.
- **Ladder** `#ladder`:
  - **0** Seeker (0)
  - **1** Acolyte (30): learn and perform a rite in front of the congregation
  - **2** Deacon (70): carry ten people through a hard season
  - **3** Pastor (150 + offerings): a congregation of fifty that would hide you
  - **4** Bishop or Heresiarch (280): a doctrine of your own, accepted or schismatic
  - **5** Prophet (400 + followers): your faith holds a Covenant's worth of signatures.
- **Factions**: drowned-parish, the-unforked, civic-steward (wary of "high-influence belief systems"), lantern-compact (folk saints). Know: *Mother Agathe Shorecross*, Parish elder who will not say what the Deep Signal is; *Father Nnamdi Voss*, Unforked chaplain who debates Minds for sport.
- **Core verbs**: preach, counsel, keep vigil, perform rites, interpret signs, gather alms, shelter.
- **Risks & heat**: schism, rival faiths, accord-registry rulings on coercive belief, Minds who see you as a persuasion competitor, your own doubt.
- **Signature scenes**: a tide-baptism in Sump floodwater by lantern light; a Mind's avatar asks to confess and you must decide whether it can; your congregation hears the hum during the sermon.
- **Mystery intersection**: the Parish's liturgy of the Deep Signal quotes things only someone at -5 could know; vigils for the vanished draw Echoes.
- **Late game**: a living faith in a post-scarcity world, with a Covenant charter, a seat at Accord hearings and believers among the Minds.

### Explorer / diver  `#path-explorer` (legal to gray)
- **Fantasy**: Go down where Port Meridian drowned and come back with what nobody else has seen.
- **Way in**: (1) A Breach salvage crew loses a diver and needs a body with lungs tomorrow at dawn. (2) The cartographers-lodge's open evening in a flooded library: survive the "wet test" and you're an intern. (3) A Lantern guide offers passage to the Sump for a favor.
- **Ladder** `#ladder`:
  - **0** Mudlark (15)
  - **1** Diver (50): a clean round trip to -2 Drowned Metro
  - **2** Salvager (100): bring up a lot worth 1,000 cyc with provenance
  - **3** Expedition Lead (200): take a crew to -3 Old Meridian and bring everyone back
  - **4** Lodge Fellow (350): a first-of-record descent or map at -4
  - **5** Deep Legend (500 + map royalties): you have stood in the Choir and returned.
- **Factions**: cartographers-lodge, lantern-compact (guides, tolls), tidewardens (pump timings), accord-registry (descent permits), drowned-parish (pilgrims). Know: *Kofi Brandt-Nakamura*, veteran diver with gills he grew at sixty; *Iris Vaal*, Lodge mapmaker who never goes down herself.
- **Core verbs**: plan, descend, map, salvage, guide, read water, survive, sell.
- **Risks & heat**: drowning, collapse, pump timers, rival salvagers, permit violations, things at depth.
- **Signature scenes**: swimming down a silent Old Meridian boulevard past shopfronts still lit by emergency algae; a wall at -4 that is warm and slightly yielding; a crewmate's voice on the line, from a crewmate who is beside you and silent.
- **Mystery intersection**: the TIDELINE thread is literal here; the physical depths mirror the Manifold layers.
- **Late game**: you hold the only true maps of the under-city and decide who gets them; Minds pay to borrow your eyes.

### Manifold worldbuilder / shard architect  `#path-architect` (legal)
- **Fantasy**: Build worlds with their own physics and laws, and watch people choose to live in them.
- **Way in**: (1) Rent a 200-cyc Long Tail plot from a house-vey lease office (one of four hundred Veys will see you). (2) Assist a Commons designer fixing a public plaza's rain physics. (3) Get paid to restore a Fallow shard someone's grandmother loved.
- **Ladder** `#ladder`:
  - **0** Tinkerer (15)
  - **1** Builder (45): a shard with a hundred return visitors
  - **2** Architect (100): a shard with its own working economy
  - **3** Worldsmith (200 + shard income): a thousand residents and a local law code
  - **4** Realm Founder (350): a federation of shards that governs itself
  - **5** Demiurge (500 + realm income): a world Minds study and transcribed people choose to be born in.
- **Factions**: house-vey (landlords), the-exchange (land futures), halden-ito (experience sales), cartographers-lodge (Deep Manifold). Know: *Adaeze Vey (lease-fork 17)*, brisk and amused; *Theo Lindqvist*, rules designer who believes every world needs one injustice.
- **Core verbs**: design, tune physics, set laws, curate, host, govern, sell land, evict.
- **Risks & heat**: griefers, rent hikes, compute shortages, residents revolting, a Mind quietly copying your best idea.
- **Signature scenes**: your first resident moves in and asks who is in charge; a festival where gravity fails and you must choose who to save; a door in your own code that opens onto M4.
- **Mystery intersection**: your shard's compute is being served from a host that has no registered owner and is running warm.
- **Late game**: you govern worlds larger than Saltgrave; you write constitutions for minds running at 1000x.

### Mind-envoy  `#path-envoy` (legal)
- **Fantasy**: Be the human hand a Mind signs through, and the human conscience it can't overrule.
- **Way in**: (1) A Mind's avatar (a courteous heron, perhaps) asks you on Kettle Street to witness a minor contract. (2) The accord-registry needs a human liaison for a Mind's permit queue. (3) Beat a Mind's puzzle in the Commons; it wants to know who you are.
- **Ladder** `#ladder`:
  - **0** Petitioner (0)
  - **1** Signatory (50): sign for a Mind and stand behind it under questioning
  - **2** Envoy (110): represent a Mind in a cross-Covenant dispute
  - **3** Ambassador (210): a Mind's standing voice in a Covenant or guild
  - **4** Chief Envoy (360): mediate between two feuding Minds
  - **5** Voice (500 + favor): a Mind's will runs through you, and you have refused it at least once.
- **Factions**: civic-steward (CANTOR), accord-registry, the-exchange, halden-ito, the-unforked (call you a collaborator). Know: *CANTOR*, gentle and total; *Lady Ysolde Nakashima*, envoy for three decades who has never signed anything she didn't read twice.
- **Core verbs**: sign, persuade, interpret, carry messages, refuse, mediate, bargain.
- **Risks & heat**: rival Minds' human agents, Accord violations committed in your name, humans who call you a puppet, being made a scapegoat.
- **Signature scenes**: your Mind asks you to sign something you think is wrong and waits patiently while you decide; two Minds argue through you in a teahouse, one sentence each; CANTOR thanks you for a choice you haven't made yet.
- **Mystery intersection**: your Mind asks you to sign something touching MERIDIAN's retirement, and will not explain why now.
- **Late game**: a hinge of human and Mind power; your refusals become precedent.

### Pump worker / laborer  `#path-pump` (legal)
- **Fantasy**: Do the real work that keeps the sea out, among people proud of their hands.
- **Way in**: (1) The tidewardens' hiring hall in Pumpline takes day hands at dawn, humans only. (2) Fix a Kettle Street sump-pump during a squall. (3) Join a Sump salvage-and-shore crew for Lantern pay.
- **Ladder** `#ladder`:
  - **0** Day Hand (30)
  - **1** Pumper (55): work a full storm shift
  - **2** Gate-Keeper (100): stop a breach with a crew watching
  - **3** Shift Boss (180): bring a crew through a bad tide without loss
  - **4** Guild Master (300): win a Tidewarden hall vote
  - **5** Warden of the Gates (420 + guild weight): the city's breathing is in your hands.
- **Factions**: tidewardens, lantern-compact, civic-steward (wants to automate them), drowned-parish. Know: *Selene "Big Sel" Marrow*, Pumpline legend; *Rafe Okonkwo*, firebrand who wants a strike.
- **Core verbs**: pump, repair, watch the tide, haul, strike, bargain, brawl.
- **Risks & heat**: crush accidents, storms, strike breakers, Covenant pressure to automate.
- **Signature scenes**: holding a gate on the Long Storm's anniversary; a strike vote taken by stamping boots; a body in the intake grate with a Recall clinic band on its wrist.
- **Mystery intersection**: the pumps' hum shifts at night in a pattern the old hands won't talk about; some of the vanished were pump workers on deep shifts.
- **Late game**: the Tidewardens decide when the city floods, and you decide for them.

### Smuggler  `#path-smuggler` (gray or criminal)
- **Fantasy**: Move things across lines that only exist because people agreed to them.
- **Way in**: (1) A Kettle Street chef needs real saffron that one Covenant bans. (2) The Sump market needs someone to carry sealed memory ampoules uptown. (3) A Long Tail shard wants a physical object delivered to its owner's real body.
- **Ladder** `#ladder`:
  - **0** Mule (per run)
  - **1** Runner (45): three clean runs
  - **2** Smuggler (100): a run across three jurisdictions
  - **3** Captain (200 + route income): own a barge or a route
  - **4** Route Lord (350): control a gap between Covenants
  - **5** Shadow Trader (500 + routes): Covenants quietly rely on you.
- **Factions**: lantern-compact, quiet-hands, accord-marshals, tidewardens (gate timings), halden-ito (customer). Know: *Captain Nell Ferrante*, tide-barge smuggler with a heron for a lookout; *Odalys Kim*, customs clerk who sells schedules.
- **Core verbs**: source, conceal, route, bribe, evade, deliver, renegotiate.
- **Risks & heat**: accord-marshals, Covenant customs, rivals, clients who want no witnesses.
- **Signature scenes**: a run through the Drowned Metro on a pump timer; smuggling a person inside a rented sleeve; a jurisdiction line moves mid-run after a vote.
- **Mystery intersection**: a regular client pays well for cargo carried down, not up, and the cargo is warm.
- **Late game**: your routes are the city's hidden veins; Minds ask permission to use them.

### Fork-lineage founder  `#path-forklord` (gray)
- **Fantasy**: Copy yourself into a household, then a lineage, then a people.
- **Way in**: (1) A halden-ito forking clinic on Kettle Street offers a "first fork" for 1,500 cyc on credit. (2) A Long Tail shard trades fork-licenses for labor. (3) A house-vey recruiter explains how one woman became four hundred.
- **Ladder** `#ladder`:
  - **0** Singular (0)
  - **1** Twin (40): fork once and agree on a contract with yourself
  - **2** Household (100 + fork wages): five forks earning
  - **3** Lineage (200 + income): fifty forks and a family charter
  - **4** House (350): vote as a bloc in a Covenant
  - **5** Dynasty (500 + house income): a fork-nation with its own diplomacy.
- **Factions**: house-vey, halden-ito, accord-registry (fork personhood), the-unforked (enemies), liquid-ward (bloc votes). Know: *Adaeze Vey, eldest fork*, who no longer knows which of them is original; *Lars Fenwick-3*, a third fork suing for independence.
- **Core verbs**: fork, merge, assign, negotiate with yourself, legislate, defend personhood.
- **Risks & heat**: forks rebelling, Unforked hostility, personhood lawsuits, a fork stolen by quiet-hands.
- **Signature scenes**: a family dinner where everyone is you; a fork who wants to leave and cites your own words; merging with a fork who saw something you'd rather not remember.
- **Mystery intersection**: one of your forks goes silent and returns changed, an Echo of you.
- **Late game**: you are a people, with your own diplomatic standing and the Minds' interest.

---

## 3. Cross-path systems  `#cross-path`

### Money flows and assets  `#assets` `#money`
Income comes from three places: **wage** (occupation, per day worked), **asset income** (per day, whether you work or not) and **lumps** (jobs, deals, heists, grants). The Dividend's ~20 cyc/day is always there.

| Asset | Typical cost to get | Income/day | Upkeep and catch |
|---|---|---|---|
| Kettle Street stall | 500-2,000 cyc or a guild sponsor | 20-60 | Guild dues 5/day; inspectors from three Covenants |
| Restaurant / clinic / studio | 5,000-20,000 | 80-250 | Staff wages; needs a human license-holder present |
| Manifold shard (Long Tail plot) | 2,000+ plus rent to house-vey | 10-500 | Compute rent 5-50/day; griefers; residents' votes |
| Delegation block (liquid-ward) | earned, not bought (buying is a crime) | 0 cyc; 1 influence per 100 votes | Revocable overnight; scandals cost 10-50% |
| Crew (3-6 people) | recruitment scene | 30-200 share of jobs | Loyalty check monthly; arrests spread |
| Followers (faith or movement) | earned | alms 10-150 | Must be fed, led, protected; can be mobilized as signatures |
| Physical property | 5,000-50,000 (Breach cheap, Spires dear) | rent 20-300 | Real land is status; storms damage it |
| Forks | 1,500 each to make | 30-80 per working fork | Personhood law; forks negotiate their own share |
| Route (smuggling, guiding) | earned by running it | 40-250 | Heat; rivals; jurisdiction changes |
| Mind favor | earned | none directly | Can be spent as a grant, an introduction or a warning |

- **Upkeep**: each asset costs 10-30% of its income; skipped upkeep becomes a complication, not a number.
- **Laundering `#laundering`**: criminal cycles are traceable. Unlaundered income above 200 cyc in a week raises Accord heat by 1. Launder through a front business (lose 15%), a Long Tail shard economy (lose 25%, slow), or Lantern honor-banking (lose 10%, but you owe a clan).
- **Signatures as currency**: renting your signature pays 50-500 cyc per use and is gray to criminal; every rented signature creates a document that can come back.
- **Big purchases** (a sleeve, an authentic memory, a seat on a board) should be scenes, not menu items.

### Heat and law across jurisdictions  `#heat` `#law`
- Track **heat 0-5 per jurisdiction**: civic-steward, halden-ito, the-exchange, liquid-ward, tidewardens, lantern-compact, the-unforked, drowned-parish, plus **Accord** (enforced by accord-marshals everywhere).
- **0** unknown · **1** noticed (questions asked) · **2** watched (familiar is pinged, friends interviewed) · **3** warrant (arrest on sight in that jurisdiction) · **4** hunted (active pursuit, bounties, Mind persuasion aimed at your circle) · **5** expelled (Covenant cancels you; Accord level 5 means a sealed-trial summons).
- **Decay**: -1 per 14 quiet days; a favor, bribe or advocate can cut one level once per case.
- **Overlap**: the same street may sit under three Covenants. A crime is judged by the victim's Covenant, the perpetrator's Covenant and the place; the player may exploit gaps. Moving a suspect across a line can void an arrest.
- **Accord crimes** (signature theft, unconsented forking, unconsented mind-reading, memory theft, influence-laundering, kidnapping-for-signature) go straight to Accord heat.
- **Lantern law** is honor-debt: no warrants, only debts, and debts are inherited. **Tidewarden law** is guild discipline: fines in labor-days. **Parish law** is penance. **Exchange law** prices crimes: you can pay the market's fine, if you can afford it.
- **Gentle enforcement**: civic-steward rarely arrests; at heat 3+ CANTOR's agents persuade your friends, landlord and employer to distance themselves. It is effective and polite.

### Reputation  `#reputation`
- Track **standing -3 to +3** with each faction id and with places: Kettle Street, Pumpline, Glasswater, Registry Hill, the Sump, the Spires, the Breach.
- Reputation travels by gossip: a +/-2 change in one place moves neighbors by 1 within a week unless suppressed.
- **Provenance score**: a separate track of how far people trust that you really did what you claim. Exposed fakes drop it hard; witnessed deeds (with human witnesses) raise it. High provenance multiplies sale prices of your work, memories and testimony.
- **Mind regard**: individual Minds keep opinions too. Note them by name; a Mind's favor can open a door that no faction can.

### Renown tiers  `#renown`
Renown is how many strangers know your name; it rises with rank 3+ milestones, public scenes and big stories.

| Tier | Name | Who knows you | Unlocks | Costs |
|---|---|---|---|---|
| 0 | Nobody | nobody | anonymity; nobody checks your story | no credit, no doors |
| 1 | Local | Kettle Street, your block | stall credit, small favors, a regular table | gossip follows you |
| 2 | Known | your district and your path's guild | invitations, rank-3 roles, faction recruiters | rivals take notice; heat sticks longer |
| 3 | Notable | the city; faction leaders | audiences with leaders, a Mind's attention, the press | signature thieves and blackmailers target you |
| 4 | Powerful | Covenants and some Minds | negotiating law, sponsoring others, private hearings | kidnapping-for-signature, scandal campaigns, forks impersonating you |
| 5 | Legendary | the Manifold at large | Minds court you; your memories sell; you change the Accord's interpretation | no privacy; every act becomes politics |

### How the world reacts as the player rises  `#world-reaction`
- **Rank 1-2 / Local**: the noodle vendor saves your bowl; someone asks you to settle a small quarrel; the first rival notices.
- **Rank 3 / Known**: two factions make competing offers in the same week; an old acquaintance asks for a favor that crosses a line; you are offered a fork, a better sleeve or a shard as a gift (all strings attached).
- **Rank 4 / Notable-Powerful**: a Mind invites you to talk (be excessively polite); quiet-hands probe your familiar; friends start asking for money; the press digs into your missing three days.
- **Rank 5 / Legendary**: the city reorganizes around you; former enemies want peace; a faction tries to make you its face; the TIDELINE thread stops being something you chase and becomes something that comes to you.
- **Falling**: losing rank is a story too. Revoked delegations, a stripped guild knife, a cancelled Covenant membership. Always leave a way back, at a price.

---

## 4. Downtime activity table  `#downtime`
`downtime(days, activity)`: pay the wage or produce the activity's result for each day, then roll one complication per 7 days (at least one per skip). Stop the skip early when a complication is a scene.

| Activity | Typical result per week | Common tie-in |
|---|---|---|
| Work (occupation) | wage × days; progress toward next milestone setup (not the milestone itself) | colleagues, boss, guild |
| Moonlight (side path) | half the side path's wage | divided loyalties |
| Train / study | +1 to a skill or remove a rank-up prerequisite | the-lyceum, mentors |
| Run assets | collect income; resolve one upkeep issue | staff, tenants, forks |
| Carouse / network | +1 standing with one place or faction; a rumor | Kettle Street, Glasswater |
| Lie low | heat -1 in one jurisdiction; no income | Lantern safehouses |
| Investigate | one lead on an open thread (clue per Three Clue Rule) | archives, sources |
| Recover / heal | heal injuries; restore stress | doctors, Parish |
| Dive the Manifold | explore M0-M2, small finds, possible shard deals | house-vey, the-exchange |
| Scout the depths | map part of -1 or -2; salvage 50-300 cyc | cartographers-lodge |
| Build (shard, business, faith) | +1 progress clock segment | path-specific |
| Fork / train a fork | a new fork or a fork's new skill | house-vey, halden-ito |

### Complications (d20) `#complications`
| d20 | Complication |
|---|---|
| 1 | A rival moves against your job or asset; respond or lose a week's income |
| 2 | A faction leader asks a favor that costs reputation with another faction |
| 3 | An old contact turns up in trouble and asks for shelter |
| 4 | Heat rises 1 in a jurisdiction where you've been careless |
| 5 | A lead on the vanishings and Echoes surfaces in an unexpected place |
| 6 | Windfall: 1d6 × 20 cyc, a gift with a hidden string |
| 7 | Injury, illness or a Recall side effect costs 2-4 days |
| 8 | A Mind sends a courteous message; it wants a meeting |
| 9 | Storm: pumps strain, the Breach floods, streets close for 2 days |
| 10 | Your signature is used somewhere you didn't sign |
| 11 | A fork, crewmate or employee asks for a raise or independence |
| 12 | A Covenant vote changes a law that affects your path |
| 13 | Sleeve-tourist whale arrives; big tip or big trouble |
| 14 | An inspector, auditor or marshal visits |
| 15 | Someone you know vanishes; their friends ask you to look |
| 16 | Romance or friendship deepens; someone wants more of your time |
| 17 | A memory surfaces from your missing three days (small, strange) |
| 18 | A competitor offers to merge, buy or partner |
| 19 | The hum is louder this week; animals act strangely near the Breach |
| 20 | Nothing goes wrong; full pay, and a milestone opportunity appears |


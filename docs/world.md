# The world: an archipelago that opens island by island

Agreed with the user on 2026-11-22. This is the spine of progression: the main menu is a world map of floating islands. You start on one island. The others sit in fog with their outlines visible, so the next goal is always in sight.

## Islands

| # | Island | What it opens | Concept it teaches |
|---|---|---|---|
| 1 | Mint Island (start) | The Citadel map: four tasks, the Consensus bar | Ecash notes, blind signatures |
| 2 | Signing Isle | Signing ceremonies, forged withdrawals | Threshold signatures |
| 3 | Council Isle | Council meetings, voting, rotating a guardian out | The 1/3 rule (BFT) |
| 4 | Lightning Reef | A dock map variant, harder routing | Lightning payments |
| 5 | Watchtower Peaks | Partitions: bridges between areas break and must be repaired | Network partitions |
| 6 | Beach Town | The social hub: shops, home plot, courier jobs | Spending ecash |
| ★ | Event islands | Appear around the halving, Pizza Day, Genesis Day and Whitepaper Day, and return every year | Bitcoin history |

## Every island has the same five parts

1. Three or four solo Academy levels with stars.
2. One new match rule or map.
3. A tab in the Seal Book.
4. Cosmetics themed on the island.
5. A Codex page about the real concept.

## How islands open

- **Two routes, so nobody has to grind.** An island opens when the player earns enough Academy stars on the previous island, or reaches a Guardian Rank. Solo learners take the first route, social players the second.
- **Locks never split friends.** If anyone in a private room has opened an island, the whole room can play it. Inviting a friend to an island you opened is a reason to invite them.
- **New players meet one idea at a time.** Quick-match for low ranks uses only the rules a player has opened: tasks first, then signing, then councils, then partitions. Everyone in a match plays the same rules.
- **No edge in a match.** Islands unlock content, maps and looks, never power. Play money only; nothing is for sale.

## Match pacing: three acts on the block clock

| Act | What happens |
|---|---|
| Calm | Tasks only. Players spread out and learn who is where. |
| Proposals | Withdrawal proposals start to appear. Signing decisions build suspicion. |
| Final blocks | A countdown. A missed signature or a partition can decide the match. |

## What each island has today (23 Nov 2026)

| Island | Opens at | Built |
|---|---|---|
| Mint Island | start | The citadel match, Academy levels 1–5, Chronicle prologue and chapter 1 |
| Signing Isle | Rank 2 or 3 stars | Signing ceremonies, audits, Academy levels 8–9 (Threshold Hall, Audit Desk), a Seal Book tab, the Signet Robe, the threshold-signatures Codex page, chapter 2 |
| Council Isle | Rank 4 or 6 stars | Councils and rotation, Academy levels 10–11 (One-Third Rule, Council Evidence), a Seal Book tab, the Verdict Shades, chapter 3 |
| Watchtower Peaks | Rank 6 or 9 stars | Its own match map (mountain tops on rope bridges; a partition cuts the bridges between the ranges), Academy levels 12–13 (Split Network, Night Watch), a Seal Book tab, the Alpine Robe, the network-partitions Codex page, chapter 4 |
| Lightning Reef | Rank 8 or 12 stars | Its own match map (islets, plank bridges, tight Gateway Harbour routes), Academy levels 6–7 (Reef Currents, Gateway Rush), a Seal Book tab, Pearl Diver Goggles and the Reef Board, chapter 5 |
| Beach Town | Rank 3 or 4 stars | The hub (below); chapter 6 at Rank 10, the epilogue at Rank 12 |
| Event islands | while an event is live | Appear on the map with the event's story; a match during the event earns its hidden seal |

Beach Town opens early on purpose: it is where play sats are spent, so new players find a reason to earn them.

### The island Academy

- Every Academy level belongs to an island and opens with it (by rank or stars); after that, an island's levels open one
  after another. A level once cleared stays open.
- Drills beyond the four stations (`packages/shared/src/drills.ts`): **threshold** (how many signatures n guardians need),
  **quorum** (how many honest guardians can be wrongly rotated out before Byzantines are a third), **council** (rotate out
  the guardian the evidence proves, or skip), and **partition** (which side of a split can still sign). Answers derive
  from the challenge, and the server checks them with the same minimum-time rule as station drills.

### Watchtower Peaks

- **Arena.** Mountain tops over the clouds joined by rope bridges. The west range (Summit Square, the Ice Vault, the
  Signing Lodge, the Deposit Pass) and the east range (the Ledger Crag, the Watchtower Summit, the Gateway Ridge) meet
  only on three bridges.
- **Rule.** While a partition lasts, those three bridges are down: movement on the server, prediction on the client and
  bot paths all use the cut map, and anyone on a bridge steps back to the nearest ledge. Each range holds one relay, so a
  repair needs a guardian on each side.

### Lightning Reef

- **Arena.** A second match map, `packages/shared/src/arena.ts`. It has the same seven rooms and four stations as the
  Citadel, so every rule works unchanged. Its geography is seven sandy islets in a lagoon joined by eight plank bridges:
  Lagoon Square in the middle, the Pearl Vault, the Tide Ledger, the Lighthouse, the Signing Pavilion, the Deposit Pier
  and the Gateway Harbour. The two relays sit at opposite ends of the reef.
- **Harder routing.** Gateway payments on the reef leave thin margins. The working route clears the amount by 5 sats at
  most, and every other route falls short by 8 sats at most.
- **Who can play it.** The host of a private lobby picks the map. Lightning Reef is offered when anyone in the room has
  opened the island, which the server checks from their profile (locks never split friends). If that guest leaves
  before the match starts, the lobby goes back to the Citadel. Quick-match rooms always play the Citadel.
- **Seal Book.** A Lightning Reef tab with two chains: matches finished on the reef (Reef Walker, Tidekeeper, Reef
  Warden) and payments routed at its harbour (Thin Margins, Channel Hopper, Channel Master). They reward the Pearl Diver
  Goggles and the Reef Board.

### Beach Town

- A public hub room (`beach`, up to 16 guardians) on its own map: sand, a lagoon with a pier, seven stalls with
  shopkeepers, palms, umbrellas and a sailboat. Movement is server-checked exactly as in matches.
- **Shops** sell the economy catalogue. A purchase is paid with notes the guardian picks from their wallet; the shared
  wallet rules refuse underpaying and handing over an unneeded note, and the mint reissues change.
- **Wardrobe**: worn hats, eyewear and robe trims show on the guardian in Beach Town and in matches.
- **Courier jobs**: take a parcel at one counter, carry it to another. The server pays only after a walk no faster than
  a guardian can move, once per job (idempotency key), at most 12 paid deliveries a day.
- **Emotes**: six friendly emotes, paced per guardian; no free text.
- **Home plot**: a hut beside the Coconut Stand that every guardian sees as their own, drawn client-side from their
  profile with a pennant per owned item. Its porch opens the wardrobe and the Chronicle. It holds no new server state.

## The Chronicle of Concordia

An original story in eight parts (`apps/client/src/story/chapters.ts`), told as an illustrated book from the island
cards. Each chapter opens with its island and ties its plot to that island's idea: the Old Mint that sank with a
single keeper; the Hollow Seal forging notes; many hands on Signing Isle; the one-third law; storms that split the
network; the Lightning Reef's currents; the town that pays in light; and the Old Mint rising again with many keepers.

## Build order

1. M4 finishes the core rules (signing, councils, partitions, three acts). Islands 2, 3 and 5 depend on these.
2. M5: world map v1, with Mint Island and Signing Isle open and the rest visible but locked. Also progression (`docs/progression.md`) and guest profiles.
3. Later milestones add Beach Town, Lightning Reef, Watchtower Peaks and the event islands.

## Port Concord (open city)

The open-world direction (story bible "The Cold Key") turns the archipelago into one harbour city. Milestone 1 is
the city itself: `packages/shared/src/city/` builds the map deterministically (districts, roads every 16 tiles,
river, harbour, boardwalk, landmarks) and defines interest management; `apps/server/src/city/CityRoom.ts` is one
region room of up to 60 players with server-checked movement and per-player views; `apps/client/src/city/` streams
chunks and draws buildings by district. Nothing is planted on the arrival ground (`ARRIVAL_GROUND`: the spawn ring on
the boardwalk and three tiles ahead of it), so every arrival can walk straight off into the city.

The city is rated Teen: cartoon fights, no blood or realistic guns, and real cases retold only as invented events.

Milestone 2 is street fights (`packages/shared/src/city/combat.ts`):
- Fights only work in the rough districts: Low Tide, the Reef Docks, Gullmoor and the Shallows. Everywhere else,
  including the Saltmarket spawn, is safe.
- The client only sends "punch"; the server picks the nearest guardian it can legally hit (in reach, awake, not
  shielded, both on rough streets). Four punches knock someone out for 3 seconds; they wake at home with full health
  and an 8-second shield, which also covers new arrivals. Health comes back after 6 quiet seconds.
- A knockout drops only the coins in the guardian's pocket as a pile anyone can pick up. Leaving within 10 seconds of
  being hit drops it too. Loose coins (5 to 25) turn up on rough streets only, at most 30 at a time.
- The pocket is session cash and only its owner is sent the amount. Vaulted money (the profile wallet) is untouched;
  carrying coins to the Mint vault is milestone 3.

Milestone 3 is the Mint vault (`packages/shared/src/city/vault.ts`):
- The vault has a gate of its own in the Mint Hall's east wall (`VAULT_GATE`), in the safe Mint district, with a gold
  ring on the pavement before it and a mark on the minimap. Standing within `vaultReach` of it (`tuning/interiors.json`)
  shows "Vault my pocket" (E). The hall's entrance (`MINT_ENTRANCE`), where the stories meet Ivy, only leads inside; at
  the counter there the same deposit is the first choice in the savings window.
- The server empties the pocket first, then credits the profile wallet in one atomic profile change with a fresh
  idempotency key, so the same coins can never be paid twice. Whatever does not fit goes back in the pocket.
- At most 300 play sats a UTC day go into the vault (the `vault` daily counter), because loose coins are new money.
- Guests without a saved profile keep their coins in the pocket.
- Leaving with coins in the pocket (Back to the map, or the ferry, which also starts a new pocket) first asks: "Take me
  to the vault" walks the guardian there, "Leave anyway" or "Stay". The vault is only offered when it can take coins
  (a profile, and room in today's allowance). While the pocket holds coins, closing or reloading the tab asks too.
- That walk, like the one to the Mint Hall, goes round rough streets wherever the way round is at most
  `ROUGH_ROUTE_WEIGHT` (4) tiles longer for each tile it keeps off them; from a rough street it gets off by the nearest
  way, and with no way round it still goes, as briefly as it can.
- Coins carry the ₿ mark (piles and the pocket HUD), drawn as shapes rather than a font glyph. They stay play sats.

Act one of "The Cold Key", The Dump, is the first story mission (`packages/shared/src/city/dump.ts`, `script.ts`,
`mission.ts`; server `apps/server/src/city/MissionRoom.ts`):
- "The Dump" on the menu opens a private `mission` room on the Port Concord map at night, for one to four players. Mr Pell calls,
  Rook finds Dani at St Brigid's Hospital, talks past Mags at the Gullmoor gatehouse, digs the tip while Ivor patrols
  with a torch and Duncan the dog roams, finds the wallet crushed, and gets the twelve words from Dani on paper.
- Scenes are data: nodes of lines, choices (some on a clock, where silence is an answer), and marks that characters
  remember and later lines depend on. `scriptProblems` checks every link, clock and hand-back in the tests.
- Clues live in the talk: answering Dani calmly or staying silent gives "winter 2013"; paying Mags double says
  which winter heap was already dug; a bluff lets Duncan out at once. Wrong heaps turn up junk (and Rook's guitar).
- The server walks the script, times every clock, checks digs by reach and stillness, catches players in the torch
  cone (heaps block it) or by Duncan, and keeps which heap holds the device to itself. The first finish pays 250 play
  sats once per profile; replays save what the characters remember without paying again.
- Buildings between the camera and your guardian fade, in the open city as well as in the story; trees, crates and
  heaps too, and a gold outline shows through anything left over.
- Line of sight (`packages/shared/src/city/sight.ts`): buildings (not market stalls) block sight. The city room
  only sends players and piles a guardian can see, within 1.2 tiles always, with a 600 ms grace at corners; the
  client shades the ground out of sight and hides townsfolk and story characters there.

Ambient life and street toughs:
- `packages/shared/src/city/traffic.ts` derives car lanes from the road grid (left-hand traffic, crossings with
  alternating lights) and fixes ship routes over open water; tests check every lane is road and every route water.
  The client (`apps/client/src/city/traffic.ts`) animates them per screen; they carry no game state.
- Street toughs are server-run `CityPlayer`s with `npc: true`, two per rough district (`TOUGH_*` in `combat.ts`).
  They are hit and seen through the same punch and line-of-sight rules as players, chase only on rough streets,
  drop a purse of 8 to 20 coins when knocked out, and respawn after 30 seconds. Population counts people only.

Drivable cars (`packages/shared/src/city/vehicle.ts`): a fixed fleet at `PARKING` spots (kerbside pavement beside a
road, two per district and two by the arrival point) synced as `CityCar` with the same sight rules as players. The
`ride` message gets in or out; `drive` sends the direction the driver points. `controls` turns that into pedal and
wheel, and `stepCar` moves the car on the server, sliding along glancing walls and stopping head-on.

Story crews (`packages/shared/src/city/crew.ts`): every story room claims a room code like a council room, and the
room lookup now says which kind a code opens (`kind: 'council' | 'story'`), so the one Join box and the `#join=`
invite link work for both. Up to four join (`CREW_MAX`) until the device is found; then the room locks.
- Choices are votes, shown on each choice with the voters' names. The scene moves on once everyone has voted, or 15
  seconds after the first vote (`CREW_VOTE_MS`), or when the clock runs out. The most votes win; a tie goes to the
  lead's vote, then to the choice picked first (`crewChoice`). `said` tells every client which line Rook said.
- A scene without choices moves on when the whole crew has read it, or on its own clock as before.
- Whoever reaches Dani or the gatehouse starts the scene, and anyone more than 3 tiles away is brought beside them;
  the same happens when the device is found. Newcomers start beside the crew.
- Digs and catches are per player: each can dig a different heap, and a catch sends only that player to the gate
  (the crew sees who). Duncan chases the nearest crew member in his yard.
- Everyone in the crew at the end is paid their own first finish (250 play sats once per profile, keyed by room and
  profile); two seats on one profile share one save.
- Carrying on (every act and case): whoever started the night keeps one checkpoint (`progress.storyCheckpoint`),
  saved by the server as each step from the second up to the start of the work begins (`checkpointSteps`): the
  step, the marks so far, where the crew stood and the catch count. Opening that act again asks "Carry on from where
  you left off" or "Start again". Carrying on replays the earlier steps' `onStep` quietly, puts the marks back and
  opens the step afresh; what happens during the work (digs, signatures, a tide) is not kept, so a night left after
  the work began starts that work again. A checkpoint lasts 7 days (`STORY_CHECKPOINT_MS`) and is cleared by a
  finish or by starting again; it never points at a closed step, so the ending and its payment are always played.
  Friends who join by code keep no checkpoint. A dropped connection holds the seat for `reconnectSeconds`.

Act two, The Ransom Call (`packages/shared/src/city/ransom.ts`; server rules `apps/server/src/city/acts/ransomRules.ts`):
- The voice on Teo's phone wants the twelve words by midnight. Asking for proof twice plays Teo's line again with
  the same ferry horn at the same moment; calling it a recording is the clue (`clueRecording`).
- Ivy, on the Mint Hall steps, explains why the words must go into the federation. Five guardians stand round the
  Hall; three signatures (`SIGNATURES_NEEDED`) lock it in, and Wren never signs (a seed for act three). A crew can
  split up to ask them at once.
- With the clue, Rook works out the lighthouse alone (`jump` in the script) and arrives before the second lookout.
  Without it, Detective Brannigan tells them, and two lookouts walk the breakwater. Lookouts catch with the same
  torch cone as Ivor and send you back to the breakwater; a test replays their routes to prove the door can be
  reached with one or two of them.
- Inside: Teo, unbound, eating chips, holding the remote. Brannigan: "Funny kind of kidnapping." First finish pays
  300 play sats once per profile (`progress.story.ransom`).

Story engine: each act is a `StoryAct` (`story.ts`, registry `acts.ts`): steps, the scene each step opens, arrivals
that start the next step, the spots the crew works (heaps, guardians), marks, reward and end-card text. One
`MissionRoom` plays any act; what only an act knows lives in its `ActRules` (`apps/server/src/city/acts/`).
Starting a night picks the act (`MissionJoinSchema`); joining by code plays whatever act the crew is on.

Act three, The Insider (`packages/shared/src/city/insider.ts`; server rules `acts/insiderRules.ts`):
- Brannigan rings: everyone the Locksmith called bought a wallet from one shop, whose customer list leaked.
- Nonce, in a container in the Reef Docks yard, knows where the buyer logged in. Paying him or telling him the truth
  gets "the east side" (`clueEast`); the truth also gets the yacht phone case (`clueYacht`). Pushing gets neither.
- At the dead Gate exchange tower, four lobby terminals; the buyer's login is on one of the east two, chosen by the
  server and never sent until found. Wrong terminals show other frozen accounts. Gus the night watchman walks the
  tower's walls with a torch (a test checks every terminal has time to be searched unseen); a catch sends the
  player back to the front.
- The right terminal shows Teo's frozen account. Teo confesses he phoned the Locksmith himself. Talk him down,
  hand him to Brannigan, or ask what your cut was (`askedCut`, the seed of the Byzantine ending). Ivy calls: Wren
  has called a signing ceremony tonight. First finish pays 350 play sats once (`progress.story.insider`).
- The end card's finale button opens a private council room: the signing ceremony is a live Council match.

The signing ceremony: the act three finale button creates a private council room with `ceremony: true`
(`JoinOptionsSchema`, `CitadelState.ceremony`). Everyone joining is briefed, and when the match ends
`awardMatch` saves `progress.story.ceremony`: whether the honest side held, and which side the player sat on.

Act four, The Founder's Coins (`packages/shared/src/city/founder.ts`; server rules `acts/founderRules.ts`), the end
of season one:
- An act can carry the lead's history in (`carries`, `carriedMarks`): honesty in act one, asking Teo for a cut in
  act three, and how the ceremony went. Choices can be gated on marks (`ScriptChoice.if`), and the server refuses
  votes for choices the crew isn't offered.
- The pizza-night stick holds a sentence signed with the Founder's key. Quint wants to buy it; Sharpe goes on air
  at the Heights radio mast to claim he is the Founder. The Choir blacks out the city; three of four generators
  (`GENERATORS_NEEDED`) put the station back on air while Choir runners comb the mast with phone lights.
- Sharpe can't sign one sentence; Rook can. The crew picks the ending: Guardian (give it to the federation), Burn
  (read the words out live and walk away with Dani), or Byzantine (only if the lead once asked for a cut). Ivy's
  line depends on the ceremony. Every ending cuts to the tip gate at dawn with Mags and Duncan; the FOUNDER mug only
  appears for players honest in act one, and an unsent 2009 voicemail ends the season. First finish pays 500.

Side cases, "ripped from the ledger" (`kind: 'case'` in `StoryAct`; listed by `SIDE_CASES` in `acts.ts`): one-night
stories played from the Casebook tile (`apps/client/src/city/casebook.ts`), on the same mission room and client as
the acts. The profile view's `stories` lists every finished story so the casebook can mark cases solved.
- What used to be per-act client tables now lives on the act: `hint` (said when the work starts), `night` and
  `nights` (how dark each step is), and `catchers` (who catches, where they send you, what they say).
- A spot can open its own scene once worked (`StorySpot.scene`), such as a memory; the scene hands back to the work
  step. An act's rules can refuse a spot for now (`ActRules.refuse`), told only to the one who tried (`note`).
- `Patrols` (`apps/server/src/city/acts/patrols.ts`) walks any act's torch guards on fixed loops and catches in the
  watched steps; `walkPath` walks a route once, for characters with somewhere to be.
- The Popcorn Tin (`popcorn.ts`, `popcornRules.ts`), Low Tide: Brannigan searches the six yard spots in a fixed order
  (`BRANNIGAN_ROUNDS`), skipping any the crew has searched, and takes the tin himself if he reaches the kennel
  first (`beaten`). Biscuit refuses the kennel until someone searches the bins. A test replays Brannigan's whole
  round; another proves a crew using the bins can beat him.
- Borrowed Number (`number.ts`), Saltmarket: three details to find (`DETAILS`), then Kestrel Mobile.
- Follow the Coins (`coins.ts`), Saltmarket market: two chain-reading questions, four tip jars (the server picks the
  one with the reused address), Tiny's ring light on the east lane, the studio on the Reef Docks.
- The Dead Man's Vault (`deadman.ts`), the Heights graveyard: three of five shares (two plaques gone), Mrs
  Bellweather's lantern, the QuayEx tower on Signet Row.
- The Forgotten Password (`password.ts`): three memory spots, each with its own scene; the last marks
  `allMemories`, which jumps the memory to the way home. Three guesses, generated per try left.
- Pizza Night (`pizza.ts`): five topping stalls (anchovies refuse), then three gulls circling the road east, out
  along the road and back over the lane beside it; a test walks the delivery at every start time to prove a gap.

Season two, act one, The Overflow (`packages/shared/src/city/overflow.ts`; rules `acts/overflowRules.ts`):
- Opens at the tip hatch with Mags (carries `pastHonest`), then Ivy at Mint Hall explains the overflow (`clueOverflow`).
- The server picks three of five Saltmarket stalls that took a bad note (`OverflowRules.bad`, never sent until
  checked). The third one found starts the chase.
- Ozzy laps the market stalls (`OZZY_LOOP`): walks, sprints for 4 s when anyone is within 5 tiles (turning back
  first if they're ahead of him), then rests for 3 s. Anyone within a tile catches him; the crew is cut to that spot
  for the last scenes. Tests replay a lone runner catching him, and the turn.

Season two, act two, The Split (`split.ts`; rules `acts/splitRules.ts`): six shopkeepers on Council Hill
(`SHOPKEEPERS`, badges read "With us"). A won shopkeeper can be lost again: Rex heads for the nearest one the crew
won more than `WON_FIRM_MS` ago and nobody stands within `GUARD_RANGE` of (`rexTarget`), and talks them round. Five
at once (`SIGNALS_NEEDED`) starts the count. A test races a lone player against Rex at full and at 60% speed.

Season two, act three, The Old Receipt (`receipt.ts`; rules `acts/receiptRules.ts`): acts can now run a clock
(`MissionState.clock`, seconds left; `StoryAct.clockLabel` says what it counts down to). The tide starts with the
search (`TIDE_MS`); running out goes to `missed`, which still ends the act. The boat with the receipt is picked by
the server; helping Nell remember marks the jetty (`JETTY_MARKS`) only as she says it. Deckhands walk the three
jetties (`DECKHAND_ROUTES`); tests check every boat has time out of their lanterns and that a lone player searching
all six still makes the office with half the tide to spare.

Season two, act four, The Last Alert (`alert.ts`; rules `acts/alertRules.ts`), the end of season two: an escort.
- Mags follows the nearest of the crew within `MAGS_HEAR`, a step (`MAGS_GAP`) behind and slower than a player
  (`follow`, shared so tests replay it). Acts can now move characters in `ActRules.move`, which runs on quiet test
  nights too; `tick` keeps the patrols and catches.
- Rex's volunteers walk six lanes round the north tip and the road (`VOLUNTEER_ROUTES`). A torch on a crew member
  sends them to the gate; a torch on Mags sends her back to the hatch (`MAGS_SPOTTED`). Her reaching the aerial
  (`AERIAL`) starts the last scene; there is no work step.
- `carriedMarks` now also brings in how the lead treated Mags in The Overflow (`pastLeftMags`, `pastPressedMags`).
- Tests prove the hatch and five places to wait are never lit, and that a lone player can walk Mags to the aerial
  unseen in under two minutes, with at least two crossings that need timing.

Season three, act one, The Dust (`dust.ts`; rules `acts/dustRules.ts`): season three is about privacy.
- Tuning lives in a file: `tuning/dust.json` holds the act's places and numbers (doors, the courier's corners,
  speed, glance range and angle, lose distance, reward), checked by `DustTuningSchema` at load. Script text stays in
  code. New acts follow this pattern.
- Three of five doors (`DOORS`, `DOORS_NEEDED`); Mr Adeyemi's (`ADEYEMI`) marks `clueGreyCoat`.
- The tail: Mr Fennick walks `COURIER_ROUTE` (`courierStep`) and at every corner after the first looks back the way
  he came for `GLANCE_S` (`courierSees`; the client draws the cone only while `chasing` is set). Anyone seen, or a
  crew further than `TAIL_LOSE` for `LOSE_S`, restarts the tail from Dee's. His walk runs in `move`, the catches in
  `tick`. A test follows him at steady distances: 8 to 11 tiles arrives, closer is seen, further is lost.

Season three, act two, The Envelope (`envelope.ts`; rules `acts/envelopeRules.ts`): blind signatures.
- Tuning in `tuning/envelope.json` (`EnvelopeTuningSchema`): the desks, write time, the camera's place, sweep ends,
  turn speed, pause, range and angle, and the reward.
- Three desks on the Mint Hall steps (`DESKS`, all three needed). Lumley's camera outside City Hall sweeps between
  two points and back (`cameraFacing`, period `SWEEP_S`); `cameraSees` uses line of sight like every other cone.
- Only someone writing (a desk's `worker`) can be caught: the envelope is lost and they go back to
  `HALL_STEPS_EAST`. Standing in view is fine. The sweep runs in `move` (the client draws the cone while `chasing`),
  the catch in `tick`. A test checks every desk is swept and has a safe start between 20% and 60% of the time.
- Then the counter scene, and the note is spent at Dee's (`DEE_SHOP`). Glass remembers The Dust: `carriedMarks`
  turns its `defendedPrivacy` and `askedJob` into `pastDefendedPrivacy` and `pastAskedJob`.

Season three, act three, The Clock (`clock.ts`; rules `acts/clockRules.ts`): timing and amounts, the anonymity set.
- Tuning in `tuning/clock.json` (`ClockTuningSchema`): the crowd's route, size, speed, gather and linger times,
  spacing and sway; Fennick's seat, the ring's centre and range, and how many shoppers within what distance count
  as cover.
- `crowdAt(t)` is a pure timeline: gather at the Mint door for `GATHER_S`, walk the route in formation for `WALK_S`,
  linger at the olive shop, repeat every `CROWD_CYCLE_S`. The rules move the `shopper` NPCs in `move` and set the
  HUD clock to the next departure (`clockLabel`).
- `clocked` catches anyone inside the ring with fewer than `COVER_COUNT` shoppers within `COVER_RANGE`; the catch
  (`stopwatch`) sends them to `MINT_DOOR`. Tests: walking in the middle of the crowd is never clocked, stepping up
  to the shop while it lingers is safe, and alone or 4 tiles ahead is clocked.
- Acts can now declare a `watch` ring: the client draws it around the named NPC's spot while that NPC's `chasing` is
  set, instead of a cone, and fades buildings in front of the watcher.
- Glass remembers The Envelope: `politeGlass` and `gloatedGlass` carry as `pastPolite` and `pastGloated`.

Season three, act four, The Little Book (`book.ts`; rules `acts/bookRules.ts`), the end of season three: a
federation's threshold, and why blind signing leaves nothing to hand over.
- Tuning in `tuning/book.json` (`BookTuningSchema`, plus `bookTuningProblems` for what the shape can't catch): the
  reading table and its reach, how close and how long taking a letter is, Mr Varnish's round (a loop; points with a
  `guardian` are where he stops to pitch), his speed and pitch time, how long a guardian can be alone with a letter
  (`ALONE_S`), the vote clock (`VOTE_S`), seats for the vote, where Glass arrives, and the reward.
- The new mechanic is carrying: the five guardians from act two (`GUARDIANS`, here `BOOK_POSTS`) are the work
  spots, and a spot is done while its guardian holds no letter. `varnishAt(t)` and `handedBetween` are a pure
  timeline of his round; `postsAfter` ages letters and hands out new ones (never a second to the same guardian).
  Taking a letter (`TAKE_MS`) puts it over the taker's head; one at a time (`BOOK_HANDS_FULL`). Coming within
  `TABLE_REACH` of `READING_TABLE` reads it out; the first read marks `clueTogether`.
- A letter left `ALONE_S` turns red (its `letter` NPC's `chasing`), and the crew is told how many are alone. When
  `MOTION_NEEDED` are alone at once, `threshold(5)` = 4, Varnish calls the vote early (`BOOK_RECALLED`, in `tick`):
  every letter is cleared and the round and the clock start again. Otherwise the vote comes when the clock runs out,
  marking `handsNone` or `handsSome` for the scene. Acts can now set `markers: 'none'` when the characters at the
  spots carry their own markers.
- Tests replay the round with walking crews: oldest-first or nearest-first holds until the vote solo, with two, and
  with four (four never leave a guardian alone); waiting at the table or pocketing a letter lets the vote be called
  early; and looking after only the two guardians on the west wall still holds, with three alone, which is the lesson.
- Glass remembers The Clock: `refusedBook`, `askedBook` and `joinedQueue` carry as `pastRefusedBook`,
  `pastAskedBook` and `pastOlive` (and `pastPolite` from The Envelope). The new speakers are Mr Varnish, Glass's
  lawyer, and the guardians Wren and Marta.

# Bombernova: spec

Source of truth for the game. Owner decisions are marked **(owner)**. Everything else is a design choice made while
building, tunable at any time; change this file when a choice changes.

## Product

- Name: Bombernova **(owner, 2026-12-15; it was Bomber Frenzy)**. Saves made under the old name carry over.
- Fast-paced futuristic arena bomber, inspired by Atomic Bomberman's feel (owner: "the golden example") and
  Bomber Friends' landscape, horizontally scrolling arena **(owner)**.
- A PC game on Steam, the way Vampire Survivors did it **(owner, 2026-12-15)**: Windows first; Steam Deck, Linux and
  Mac if they are not too much hassle **(owner)**. Consoles later **(owner)**. A Steam exclusive on PC **(owner)**; PC and
  console players must be able to play together one day, but that is low priority **(owner)**.
- The CrazyGames web release is dropped **(owner)**: no portal SDK, no ads, no web packaging. The browser build stays
  as the development and test harness (and is what the desktop app runs). Choice: phones are no longer a target (no
  rotate prompt), but touch controls keep working (touchscreen PCs, the Steam Deck's screen).
- Keyboard and controller both first-class, menus included **(owner)**; the mouse works everywhere too.
- No monetization yet; the cadet's suit colour is a parameter so skins can be sold later **(owner)**.
- Public repo, no licence, all rights reserved **(owner)**.

## Look

- 3/4 view like Atomic Bomberman **(owner)**: floor tiles seen from above, walls with a visible front face, upright
  characters. Futuristic, vibrant, kid-friendly; visibility comes first **(owner)**.
- The arena's outer frame lines up with the floor grid **(owner)**: the bottom wall doesn't cover any of the last row,
  and the side walls' panels match the rows. Choice: the top wall keeps its raised look, with its front face (the
  hazard stripe, full width) ending where the first row starts; the side and bottom walls sit flush on their rows,
  with the bottom wall's stripe below the arena. Train tunnels stay as tall as a train, so their mouths reach up into
  the panel above.
- Everything is drawn in code (Canvas 2D painters baked into textures at boot, at device resolution).
- Player: a space cadet in blue power armour; most of it is blue **(owner)**, and it must not read as a Bomberman
  lookalike **(owner)**. Choice: an angular helmet with a chevron visor and swept fins (no antenna, no round white
  helmet), armoured chest with a glowing core, jetpack. Robots: one distinct colour per type **(owner)**.
- Animation **(owner: extremely important)**: fluid, many moving parts, no shared up-and-down bounce. Choice: the
  cadet has jointed arms and legs, limbs swing toward/away from the camera in the up/down views, weight shift, a
  lagging head, jetpack sway and thrusters. Owner (round 3): lean forward more when running, slightly longer arms,
  shoulders that move while running, less rhythmic (choice: stride timing and swing size drift slightly), no scarf,
  and more, slightly funny idles (choice: after a couple of seconds still, the cadet faces the camera and cycles
  look-around-and-shrug, big stretch, hands-on-hips foot tapping, helmet scratch, wave, watch check). Each robot type moves its own way (waddle and
  springy antenna, four-legged gait, spinning wheels and radar, rippling tendrils, jelly wobble with a sloshing
  core). Melee attacks wind up, strike and follow through.
- Blocks **(owner)**: in a level, one look for hard walls and one for breakable blocks, unmistakable at a glance.
  The plain arena has bolted grey steel blocks and lower, cracked orange bricks. Every special level type has its own
  floor, border, solid wall, brick and way of breaking **(owner, 2026-12-29: "make them more distinct"; it was one steel
  and one brick in each type's colours)**; the ice floor and the plain arena stay as they were **(owner)**.
  - A type has **one** breakable block, always the same: variety confuses players **(owner, 2026-12-29)**.
  - No two types break alike **(owner, 2026-12-29)**: each has a script of its own (view/brickBreak.ts), with its own start,
    length, motion and end. It is only a picture: the cell opens when the game says (see bricks and flames), and what comes
    to rest lies on the floor, under cadets, bombs and power-ups.
  - Block and how it breaks / solid wall / floor. Marked (owner): asked for in the 2026-12-29 round; the rest is choice.
    - ice: a plain block of ice, no gems **(owner)**; shatters, its pieces dropping straight down into the lower half of the
      cell, never up **(owner)**, lying about 0.6 s, then melting **(owner, like Diablo 2's frozen deaths)** / glacier rock
      round a steel core / as it was.
    - asteroid: rock with glowing ore; blown into rocks that fly 1 to 2 cells every way, fast **(owner)** / cratered rock / moon dust.
    - laser: a plasma cell, violet glass between pale corners with a bolt on it; some two dozen splinters fly straight out from
      its middle and fade **(owner: no more than that, no falling)** / a smooth dull blast block / scorched tiles.
    - conveyor: a plain wooden crate, no strap or buckle **(owner)**; its planks tumble apart, none stay on the floor **(owner)** /
      a machine's housing, three pressed ribs, no stripes and nothing round **(owner)** / factory plate, without the striped
      marking that looked like a plank left lying.
    - quantum: a cube of golden voxels round a small computer, its screen lit **(owner)**; its rows glitch sideways and the voxels
      blink out one by one **(owner's favourite: keep it)** / containment pylon / plain dark panels **(owner: visibility)**.
    - water: reef with red coral **(owner)**; slumps like a sand castle and washes away, its coral and air drifting up, in
      0.85 s **(owner: slightly faster)** / a sea boulder with barnacles and a starfish **(owner: water related)** / rippled sand.
    - toxic: one drum **(owner)**; torn apart at once in every direction, no lid flying up, in a burst of gas that hurts nobody
      **(owner)** / lead-lined tank / stained grating.
    - train: a mini train wagon that keeps its coal and wheels, in its break too **(owner, 2026-12-29)**, choice: a teal coal
      wagon seen from the side, coal heaped over its rim, wheels inside its own cell, coupled to its neighbours; its rim
      flies up, its side splits in two, the coal spills, the wheels roll off in steam / riveted bridge iron with buffers / smooth dark slabs **(owner: visibility)**.
    - teleport: an eight-sided block of warped space, one green spiral over all of it, no frame or picture in the middle
      **(owner: the case with a window looked like a power-up)**; curls up into a point and is gone **(owner likes the curl)** /
      obelisk / smooth dark stone **(owner: visibility)**.
  - A block must look gone at once: slow breaks read as "not destroyed" **(owner, 2026-12-29)**. Choice: about half a second,
    but for the ice's shards on the floor and the last of the gas and sand.
  - Borders with a direction to them (conveyor, quantum, laser, train, toxic) are turned a quarter down the sides **(owner)**;
    toxic's pipes and the train station's blue line go round the corners.
  - Choice, so what breaks is always plain to see: breakable blocks are lower, inset and bright, solid walls taller, full-tile
    and grey. Break sounds are the same everywhere **(owner)**. The level map's pictures stand on each type's own floor. All of
    them: /dev/blocks.html.
- Bombs **(owner)**: a plain sphere, no ring or band around it; a fuse that is long at first and burns down to nothing as the timer runs out.
- Regular floor: dark teal hex-panel deck with soft glowing seams.
- Death animations: robots break apart and their debris disappears after a short time **(owner)**. The cadet has
  three deaths, by what killed it **(owner)**:
  - Hits, crashes and impacts (robot melee, chargers, phantoms, asteroids, trains, quantum walls, bosses' blows and
    blasts): the suit bursts into metal parts that scatter and crumple on the floor.
  - Its own bomb's fire (and lingering fire): it flares up white-hot, turns black and stands there charred and
    smoking for about a second, then crumbles to ash bit by bit **(owner)**: from the helmet down, small pieces break
    off (some glowing like embers for a moment), fall and turn to grey ash, gathering in a heap at its feet that keeps
    a few dying embers. The level counts as lost 2.8 s after this death instead of 2.2, so the heap is seen (choice).
  - Everything else (lasers, laser bots, sludge, running out of oxygen, bosses' energy shots and beams): the lights
    stutter, then it visibly bends forward at the waist the way it faces **(owner)**, arms hanging limp and knees
    giving a little, while its lights die down; then it stays there, dark. Facing the camera it bows towards you;
    facing away, its helmet sinks behind the backpack. Choice: a 0.42 rad bend in side view, over about a second.

## Arena

- 17 rows tall (border included), every arena alike **(owner, 2026-12-16: 17 for everything, like the Battle arena;
  it was 13, then 15 for a day: more of the arena fits on a PC screen)**. 17 rows fill a 16:9 screen about 31 tiles
  wide. Width grows from 17 columns (level 1) to about 61 (level 100) and about 71 (level 150). Choice: what had fixed
  rows keeps its place counted from the top and the bottom (train tracks on rows 2 and 4 and on the last-but-one and
  last-but-three rows, conveyor loops, boss pillars three rows in from each edge); the start and the boss stand on the
  middle row. Robots per level grow with the extra space (about 36% more than with 13 rows) and scraps per brick and per
  robot shrink by the same factor, so levels are as busy as before and total income stays on the balance curve
  (535,267 scraps over the campaign against 528,569 with 13 rows: +1.3%).
- Hard walls are randomly generated pieces (1x1, 2x1, 1x2, 2x2, L, T, bars), not a checkerboard; open plazas
  wider than 3x3 can occur **(owner)**. Every non-hard cell is reachable from the start (soft bricks ignored); a floor
  cell that a laser gate's end emitter walls off against the steel becomes steel too. Quantum walls are left out of
  this check **(owner)**.
- The camera follows the player horizontally; all 17 rows always fit the screen's height.

## Movement and controls

- Atomic feel **(owner)**: free 8-way movement; pressing two directions moves diagonally across the floor, and
  diagonals are as fast as straight moves **(owner: more fluid and dynamic)**. Pressing into a wall corner glides
  you round it into the open lane **(owner: glide from a bit further than before)**; choice: from up to 0.8 tiles
  off the lane. Sliding along a wall while holding a diagonal keeps full speed.
- Smoother corners **(owner, 2026-12-18)**: heading straight for a corner, you cut across it on a slant at full
  speed and are clear of it just as you get there, instead of walking into the wall and then sliding along it with
  no headway (choice: the slant starts once the corner is nearer than the distance across, 45 degrees or steeper,
  so lanes never tug from far off; it takes you just clear of the wall's lane, as the slide did). Up against the
  wall already, it's the slide along it, and what's left of the step once you're clear goes on forwards (it used to
  be lost). A straight press keeps facing the way pressed while gliding round (it turned to face the wall). On ice
  you keep your speed round a corner (it was lost at every corner, and you crept round it for most of a second).
- A bomb behind you turns solid once you're 70% off it, while a corner of you can still be over its tile. Pressing
  along past it then counts as a corner, and you slide off it the same way **(owner, 2026-12-18: you stood stuck
  against it, more often at low speed, until you let go of the key and pressed again)**.
- Footstep sounds come faster as you get faster: one every 0.3 s at 3 tiles/s, scaling with speed **(owner)**.
- Base speed 3 tiles/s **(owner)**. Speed upgrades give +0.3 tiles/s per level, 10 levels, up to 6.0 **(owner: cap 6)**;
  robots get faster with the level number to compensate **(owner)** (choice: +0.5% per level, x1.75 at level 150).
- Touch: floating joystick on the left half of the screen **(owner)**, action buttons on the right.
- Keyboard **(owner: WASD free, arrows, Space)**: arrows or WASD move, Space/J lays a bomb, Q/K = bomb-type
  special (Remote Control's detonator), Esc/P = pause. No movement key since Wall Passer is always on **(owner,
  2026-12-17: get rid of the activation key)**; nothing else needed one. On touch only Remote Control shows a
  button. Rebindable in Settings > Controls.
- A direction held through a pause, a level's card, the count before GO! or the break between rounds moves the cadet
  the moment play is back, and one pressed while the keys are off counts too (fixed 2026-12-18, owner: movement keys
  now and then did nothing; a direction pressed while they were off was ignored until let go and pressed again, as
  the key's repeats were taken for a key already down). The bomb and special keys held through a pause or card still
  count only once pressed again, so the press that closes a menu never lays a bomb.
- Controllers **(owner: full controller support, menus included)**. Choice: the browser Gamepad API (Steam Input
  presents any controller as an Xbox one, and lets players remap it), every connected controller steers the one
  cadet. Left stick (8 equal 45° slices, 0.3 dead zone) or D-pad moves, like the keyboard's 8 directions; A or RT lays
  a bomb (held keeps laying them), B or RB = bomb special / detonate, Start or Back pauses. A button still held when a menu or card closes counts only once it is released (it never lays a bomb by
  accident). Prompts on screen (HUD hints, the first briefing) show controller buttons while a controller is in use.
  Settings > Controls lists the layout.
- Menus (choice): arrows (or your movement keys), the D-pad or the stick move the focus to the nearest item that way;
  Enter, Space (or your bomb key) or A press it; Esc, Backspace (or your pause key) or B go back; Q/E, PageUp/PageDown
  or LB/RB switch tabs (Settings, Gear Shop, map sectors); Start presses too, and resumes from the pause menu.
  Hovering with the mouse moves the same focus. The focus shows as a pulsing white outline only while keys or a
  controller are in use (the first press only shows it), and the mouse pointer hides until the mouse moves. A screen
  you come back to remembers which item had the focus.
- Any number of keys can be held at once (say, a diagonal and the bomb key). Some keyboards can't send certain
  combinations of three keys (key ghosting), and no game can see a key that was never sent; `/dev/keys.html` on the
  dev server shows what the keyboard actually sends and which diagonal + bomb combinations get through.
- Holding the bomb button keeps laying bombs as you move **(owner)**: after the press, a short wait before the first
  extra bomb, then a bomb on every free cell you reach, straight away **(owner: the delay is for the first one only)**.
  The wait is 0.25 s, 0.01 s less per speed upgrade **(owner)**, so the next tile you walk onto always gets a bomb
  at any speed; choice: also never longer than it takes to walk 0.95 tiles.
  A held button never triggers the line bomb's double tap (that needs a second press; choice).
- Bombs block everyone. Only the bomb you just placed can be walked off **(owner)**. You count as off it once 70%
  of you is outside its square **(owner)**; from then on it blocks you like any bomb. With Kick you can kick it long
  before that: see Kick.

## Bombs and flames

- Flames burn for 0.45 s **(owner: 0.1 s shorter than before)**.
- Fuse 2 s in every mode **(owner, 2026-12-29: it was 2.2; new players kept misjudging it, "it feels like it explodes too
  slowly, even at level 1")**, down to 1 s with the fuse upgrade (Upgrades). Start with 1 bomb; bomb capacity has 10 upgrade levels, so up to 11 **(owner)**. Flame range starts at
  3 (centre + 2) **(owner)** and is a basic upgrade, +1 per level, 10 levels **(owner)**.
- The flame is a cross. Each arm stops at a hard wall, and destroys and stops at the first soft brick. Bombs in the
  path chain-detonate after 0.1 s **(owner)**. The flames go on through the same cadet's bombs to their full reach
  **(owner, 2026-12-17)**, past a bomb without hurting robots or bosses (below), and stop at anyone else's bomb
  **(owner: the classic rule, a bomb shields you from the flame behind it since cadets' flames reach differently; in
  co-op a teammate's bomb blocks yours too)**; a boss's bombs and a cadet's block each other (choice). Flames pass
  through robots **(owner)**, gold and pickups. Battle's bots and the robots that dodge know all of it.
- A brick swallows the flame that breaks it: no fire and no damage on its cell, for anyone **(owner)**. While it
  collapses it keeps absorbing the flames of any number of other bombs **(owner)**; piercing flames go on through it as
  through a standing brick, for one of the bricks they can pierce (2026-12-29: it used to stop them dead). On the plain arena (each special
  level type has its own way of breaking: see Blocks) it turns into a smooth, very bright yellow glow (white
  at the heart, like Atomic Bomberman's own brick animation, which plays on the brick's cell only) and fades out
  evenly everywhere at once, never past its own square
  **(owner)** (visual only; the cell still never hurts anyone). It visibly crumbles and blocks
  the way for about 0.3 s before anyone can walk through **(owner)**.
- Flames hit each unit once per explosion. A cadet hurt by a flame can't be hurt or pushed by another flame of the same
  cadet's (or boss's) bombs for 0.45 s **(owner, 2026-12-18: a line of bombs going off in your face was nearly
  always fatal; it had none)**; someone else's flames hurt at once (see the next point);
  choice: an echo's flames included (one hit from one string of blasts).
- Robots and bosses have no such moment: every bomb whose flames reach them hurts them, whoever laid it, together or one
  after another, **unless another bomb is in between** **(owner, 2026-12-29)**. Four bombs round a robot hurt it four
  times; a line of bombs hurts what is at its end once, since the last bomb blocks all the rest. For robots one cadet's
  bombs only add up from different sides **(owner, 2026-12-29: hurt by one bomb of a row, a robot stepped aside into the
  next one's flame, running beside it, and was hurt again)**; choice: blasts that went off less than 0.45 s apart (a
  flame's life) count as together, an echo is a burst of its own. Not for bosses **(owner, 2026-12-29: the only way to
  hurt them with more than one bomb)**. Choice: a bomb that has
  just gone off (its flames still burning) blocks too, so it doesn't matter which end of a line is lit; a robot standing
  on a bomb's own cell is in front of it; the flames still go on past to break bricks, set bombs off, hurt cadets and the
  cursed portal; a bomb's echo is blocked, or not, the same way. (Until then robots couldn't be hurt for 0.45 s after a
  hit, and a cadet's bombs lined up towards a boss each hurt it.) A boss takes each bomb's blast once: after
  a blast hit it, that blast can't hurt it again **(owner, 2026-12-16)**, the echo counting as its own blast
  **(owner)**. Lingering fire burns a boss as one: one tick every 0.5 s however many burning cells it covers (it used
  to tick once per cell, so one bomb's fire could hurt a boss several times at once). Your own flames hurt you as much
  as they hurt robots **(owner)**, minus Flame Shield.
- Different sources never wait for each other: a cadet hurt by one is hurt by any other at once **(owner, 2026-12-29: a
  second laser did nothing right after the first)**. Choice, what counts as one source: a laser beam (two crossing on
  a cell both hurt), a sludge pool (cells that touch), a boss's goo, all the bombs of one cadet or boss; a robot, a
  boss's shot, strike or touch always did.
- The flames shoot out fast **(owner, 2026-12-16)**: 12 ms a cell, and every arm is alight within 0.15 s however long
  it is (a golden bomb's, which runs to the walls, used to burn out before it was drawn all the way).
- Knockback **(owner)**: only the flames push the player, never standing near a blast **(owner)**. The closer the
  player is to the bomb, the further the push, up to 2.4 tiles. Asteroid impacts knock back too, across a radius that
  grows with the level, harder the closer you are to the impact **(owner: a reason to wear Magnet Skates off ice)**;
  choice: 2.5 tiles at level 24 growing to 4.5 by level 144, a push of 2.4-3.4 tiles at the centre. The warning shows
  rings out to that radius, fainter further from the centre **(owner)**. Robot melee does not knock back **(owner)**. A bot in reach stands still between its swings, facing you, and swings again; it walks on once you are out of reach **(owner, 2026-12-20)**. Upgrading Magnet Skates
  shortens the push **(owner)**.

## Win, loss, gold

- Regular level: kill every robot and find the portal hidden in a soft brick. A portal found early stays locked
  until all robots are dead **(owner)**. Killing every robot does not reveal where the portal is **(owner)**; if
  it is still hidden when it unlocks, its brick glows cyan straight away **(owner)**, a smooth breathing glow over the
  brick rather than a blink **(owner)**.
- Boss level: the boss is spawned at the far right of the map **(owner)**. Bosses 1-12 (levels 10-120) drop their special
  power-up; picking it up unlocks it at once **(owner)**. It never lies where it hurts (a laser beam, toxic, a boss's goo or
  fire; choice: a train's track too): then it hops to the nearest open cell that doesn't **(owner, 2026-12-29)**. Every boss level is finished through the hidden portal,
  like any level **(owner)**. A boss whose special you already own drops extra scraps instead (x2.5 its scrap
  shower) **(owner)**. A boss with no special to give you (13-15, or one whose special you already had before beating it) drops
  an upgrade: flame range, speed or bomb capacity, the fuse once those are maxed, then life or damage; with nothing left
  to upgrade, slightly more scraps **(owner, 2026-12-29)**. It adds a level for good, like the hidden one, and the card at the
  end shows it. Choice: once per boss and campaign (a replay gives scraps as before, or the same boss would hand out thousands of
  scraps' worth each time); 25% more scraps; the save notes it (`prized`), and bosses 13-15 beaten before this give theirs on
  the next win. All bosses are finished through the
  hidden portal once the boss and all robots are dead.
- The currency is **Scraps**: metal scraps (nuts, gears, bent plates), not gold **(owner)**. About 50% of bricks hide
  scraps, each worth a quarter of the old brick drop **(owner: a slight nerf)**; robots pay 20% less than before
  **(owner)**. Robots drop more than bricks **(owner)**. Flames don't destroy them **(owner)**. Amounts vary a bit
  **(owner)**; choice: a brick pays 60-110% of its base, with a 12% chance of a 200-280% jackpot; a robot 80-125%,
  split unevenly over its pieces; a boss's shower is split unevenly too. Scraps come in three sizes by worth
  (small bits, a handful, a big glinting heap: owner, like gold piles), each with three looks picked at random;
  choice: under 1.6 bricks' worth small, under 3.5 medium, else large. Each level also
  pays a completion bonus. Replaying a level you already cleared pays half, drops and bonus alike **(owner)**.
- Death costs the scraps collected this round plus 5% of your saved scraps. Upgrades are never lost **(owner)**.
- In a hardcore campaign a death ends the whole run instead (see Hardcore).
- The level counts as won (and is saved) the instant the cadet enters the portal **(owner)**, even if the player
  quits during the victory animation. Scraps left on the floor are not collected (owner: no auto-pickup).
- No stars **(owner)**.

## Campaign

- 150 levels, 15 bosses (every 10th level) **(owner)**. Bosses 1-12 (levels 10-120) each unlock one special
  **(owner)**, bosses 13-15 an upgrade **(owner, 2026-12-29; it was scraps only)**. 12 specials (Gold Armor was cut: owner). Kick is the first unlock, at level 10 **(owner)**.
- Level types: levels 1-9 are regular **(owner)**. Every boss level is a special type, level 10 included: level 10
  is ice **(owner)**. From 11 to 30 every other level is special, now and then three in a row; every level after 30
  is special **(owner)**. All nine special types are introduced by level 30 **(owner)**, in the owner's order: 10 ice
  (boss), 12 conveyor, 14 teleport, 16 quantum, 18 laser, 22 water, 24 asteroid, 26 train, 28 toxic (choice: these
  exact levels). Once introduced, a type is mixed into later special slots **(owner)**. Bosses keep their own types.
- A special type is explained with its own card the first time the player meets it, whichever level that is
  **(owner)**.
- No worlds, one continuous level list **(owner)**.
- Difficulty ramps with width, robot count, robot HP and damage, robot variety, and the intensity of special
  types. The exception is water: its oxygen lasts longer on wider maps **(owner)**.
- Busy levels **(owner)**: plenty of robots all the way, boss levels included on the way to the arena. Choice:
  6 robots on the narrowest map rising to about 33 on the widest; boss levels keep 85% of that in their maze.
- Layout **(owner)**: more bricks, fewer steel walls, and always at least two ways from one end to the other: steel
  never leaves a single one-tile gap as the only way across. Choice: steel ~11-14% of cells, bricks 56-68% of the
  rest; the generator opens steel around any such gap, and a test checks every level.

## Hardcore (owner, 2026-12-19)

- A second campaign beside the usual one, called hardcore; the usual one is softcore **(owner)**. A player who dies in
  a hardcore campaign has the whole of its progress reset **(owner)**: back to level 1, no levels cleared, no upgrades,
  no specials, no hidden upgrades found, no scraps (choice: everything the Gear Shop and the level map show).
- When a hardcore run falls, every scrap it collected up to then is deposited as extra scraps for Cosmetics only
  **(owner)**. Choice: every scrap collected over the run, the ones spent in the Gear Shop included, and the scraps
  picked up in the fatal level too (they were collected); scraps the run spent on looks are not counted again.
- The two campaigns' scraps are kept apart for the campaign upgrades, so hardcore scraps never help a softcore run nor
  the other way round, but Cosmetics sums them **(owner)**: what Cosmetics can spend is softcore's scraps plus hardcore's
  plus the deposits of fallen runs. Choice: each campaign is wholly its own (levels, Gear Shop upgrades, specials,
  hidden upgrades found); the settings, looks, mode setups, cards already seen and the deaths count are the player's.
- Hardcore earns 25% more scraps from every source **(owner)**: bricks, robots, bosses (the extra shower for a
  special already owned too), the void bots, the hidden upgrade's pile once everything is maxed and the clear bonus.
  Choice: one rate on every drop of a hardcore level (World.goldScale, so the scraps on the floor, the +N floating
  and the HUD's count all show the higher amounts), and the bonus and the pile at the same rate. Replays still pay
  half of that.
- What counts as a death (owner, 2026-12-19: "only death counts as a death"): the level is lost, the moment it is (every cadet dead, so in co-op every cadet
  down and bled out; same-screen co-op plays the save's campaign, hardcore included). It is saved at once, like a win,
  so quitting during the death doesn't save the run. Leaving a level by the pause menu (RESTART, GEAR SHOP, QUIT) is
  not a death, as in softcore: only the level's own scraps are lost **(owner)**. In co-op the run ends only when the
  whole team is down **(owner)**.
- Picking (choice): the Campaign screen has two tabs under its title, SOFTCORE and HARDCORE (LB / RB or Q / E), the
  same blue as every menu button, grey for the one not picked. Picking one plays it from where it was left; the
  other waits. Under the tabs a line says what the picked one means (hardcore's in red). With HARDCORE picked the
  single-player panel is SINGLE PLAYER · HARDCORE with a red frame, shows its best run and the runs lost once there
  are any, and its co-op and Gear Shop panels say they are hardcore's. A hardcore campaign not started yet has START
  HARDCORE, which first asks START A HARDCORE CAMPAIGN? (one death and it starts over; its scraps go to Cosmetics;
  +25% scraps; softcore stays as it is): CANCEL or START. The HUD shows HARDCORE in red under the level number, the
  level map and the Gear Shop a red HARDCORE beside their titles, the main menu's progress strip and the CAMPAIGN
  card HARDCORE first.
- The death card (choice): HARDCORE RUN OVER, what destroyed the cadet, "The hardcore campaign starts over from level
  1.", how many levels the run cleared, and a gold panel "+N SCRAPS FOR COSMETICS" ("Every scrap this run collected,
  spent or not."), then the scraps Cosmetics can now spend; NEW RUN (level 1), COSMETICS and CAMPAIGN.
- Saves: a save from before hardcore is the softcore campaign, untouched. The campaign being played sits in the
  save's usual fields and the other one on a shelf beside them (core/hardcore.ts), so the rest of the game sees one
  campaign.
- The testing cheat and brackets (choice) act on the campaign being played; while one is on, the other campaign
  can't be picked (the tab says to type MAXOUT again, or MAX0, first), so putting the save back finds everything where
  it was. In hardcore a bracket gives the scraps at the hardcore rate, all counted as collected. A hardcore death
  while one is on still starts the run over but deposits nothing and sets no record **(owner, 2026-12-19)**; the
  card says NO SCRAPS DEPOSITED, a testing cheat or bracket was on. Putting the save back brings the run from before
  back.

## Units

Player: 100 HP, flame damage 20 at the start (upgrades raise both).

| Robot | Colour | From level | Speed (tiles/s) | HP (base) | Behaviour |
|---|---|---|---|---|---|
| Walker | yellow **(owner)** | 1 | 0.85 **(owner: a bit faster)** | 20 | Walks towards the player on a slightly random, clumsy path **(owner)**. From level 11 it has a hook **(owner, 2026-12-18: was 21)**: lined up with you, it charges as long as the laser bot (shorter on later levels), then throws a claw on a chain along the lane; if it reaches you, it pulls you right up to the robot (no damage of its own). While charging it slowly reaches its arm out along the lane, with a thin continuous
  yellow aim line like the laser bot's, and it cranks the chain in hand over hand, leaning back, while it reels you in
  **(owner)**. It reaches as far as the laser bot's beam at every level **(owner)**. Choice: the claw flies 14 tiles/s and is stopped by walls, bricks and bombs; 4 s before the next throw (all faster with the level's pace). After level 20 walkers are as common as the other kinds **(owner)** (choice: the average of the other kinds' shares) |
| Laser | red **(owner)** | 3 | 0.85, same as the walker **(owner)** | 20 | Lined up with the player and ready: charges up (visible), then fires a laser. The beam is blocked by walls and bricks, passes bombs, damages nothing but the player **(owner)**. Short reach early on, in every mode **(owner, 2026-12-18: no shooting from off screen on level 10)**: choice: 4 tiles up to level 14, one more every 15 levels, 10 from level 90 (it was 10 to aim, 12 for the beam); the beam reaches exactly as far as it aims, and its aim line shows exactly the cells it will cover (owner: they didn't match) Creeps towards the player during cooldown **(owner)** |
| Hunter | green **(owner)** | 6 | wander 0.75, chase 1.5 (1/2) **(owner)** | 32 | Wanders until it sees the player (shorter sight than other bots) or takes damage **(owner)**, then rushes in |
| Charger | orange | 16 | 1.0, dash 10 (faster with the level) **(owner)** | 28 | Lined up with the player with nothing in between, from up to 12 tiles away (owner: from a distance, not just up close): revs up, then dashes in a straight line to where you stood plus 3 tiles, or until it hits something **(owner: no more charging across the whole level)**. Dash hit = 2.5x melee (25 base) **(owner)**. No stun after the dash; 2 s before it can charge again **(owner)** |
| Phantom | purple | 31 | 1.0 | 24 | Floats through bricks **(owner)**, but bombs stop it like any robot **(owner, 2026-12-29: it used to pass them too)**, except while it is startled, in the rush below **(owner)**. Evasive: keeps out of blast lines, hiding in bricks **(owner)**. Hurt, it rushes straight at you through everything for 1 s at double speed, then drops back onto the grid **(owner)** (choice: on a bomb if that is where it ends; it walks off it). A blast hit also gives it double speed for 0.5 s **(owner)**. None spawn in the first quarter of a level's width (`PHANTOM_FREE`, owner, 2026-12-19); one placed there becomes another kind the level has |
| Kicker (id `splitter`) | silver **(owner)** | 51 | 1.2 | 30 | A new bot replacing the splitter, no splitting **(owner)**: a resting bomb within reach along its lane gets kicked the cadet's general way, not only when lined up **(owner)**, at 5 tiles/s (faster with the level; owner, 2026-12-18: 2 slower); 3 s cooldown (choice). Reach is half a tile more than the next cell **(owner)**, since a kicked bomb stops about 1.5 tiles short of a robot (choice: 2 tiles, checked mid-step too). "General way" (choice): the cadet is 1-12 tiles ahead of the bomb in the kick direction and no further off that line than they are along it (at least 1.5 tiles). It goes out of its way to kick **(owner)**: it walks to the cell behind any bomb within reach that would go the cadet's way, if it can get there before the bomb goes off. When you kick a bomb, it steps into the bomb's lane ahead of it (or stays there) so the bomb stops right by it, and kicks it straight back **(owner)**; choice: only if it gets there in time, the bomb won't go off first and its kick will be ready, and never for bombs it kicked itself |

- Robot AI is idle while the robot is off screen (plus a 1-tile margin) **(owner)**.
- Robots overlap each other and the player **(owner)**. Bombs block them. Melee attacks have a wind-up animation
  **(owner)**, kept quick **(owner: faster)**. A cadet standing on its bomb is out of reach: the bomb is threat
  enough **(owner)**. Choice: 0.22 s wind-up, starts within 0.72 tiles, lands within 0.9.
- Robots move faster than the fractions in the table **(owner)**; choice: x1.35.
- Bosses prefer to fly over open floor rather than steel walls (owner: they hovered on walls too often); choice:
  of 6 candidate goals, the one over the fewest walls.
- A boss dash charges the full length of its outlined lane, whatever is in front of it **(owner)**, and it stays
  where the charge ended, with no going back **(owner)** (the Leviathan's charge ends at the first wall instead: below).
- A boss charges only lined up with you (you in one of its two rows or columns) **(owner, 2026-12-18)**: then it stands
  still through a short pause with its lane outlined, settling onto its lanes by under half a tile, and only then
  moves; it never slides into line first.
- Bosses that shoot projectiles charge up visibly first **(owner)**; choice: 0.65 s of a swelling, pulsing orb,
  shorter when enraged.
- Later levels speed robots up: walking, animations and every ability (wind-ups, laser charge, rev, stun,
  cooldowns) **(owner)**; choice: +0.5% per level number. Early levels' robots animate more slowly **(owner,
  2026-12-18: level 1 was too fast, "not by too much")**: choice: walk cycles and swings at 80% on level 1, back to full
  by level 50; how fast they walk and act is unchanged. Melee swings come faster too **(owner)**: 0.65 s between
  swings (was 1.0), also scaled by the level.
- Robots only lock on when the player comes close **(owner)**; choice: within 5 steps, and they keep chasing for 3 s
  after losing you. Damaging a robot in any way makes it chase you for good **(owner)**.
- AI personalities, given at random **(owner)**: chaser (shortest path, no hesitation), flanker (comes at you
  from behind), ambusher (heads for where you are going), drifter (clumsy, a bit random), cautious (keeps out of
  bomb blast lines and usually wanders off somewhere safe rather than camping next to a bomb: owner, less smart), dodger **(owner: clever, dodges bombs, but still killable)**:
  chases hard and escapes a blast line when a bomb is about to go off; choice: it only notices bombs that will go off
  within the time it needs to walk ~1.3 tiles (robots read blasts as they really are: piercing flames go through the
  bricks they will pierce **(owner)**), only at a cell centre, 70% of the time. The green hunter is cautious 35% of the time, otherwise random
  like the rest **(owner: they waited for bombs too much)**. Choice: chasers are twice as common as each of the others.
  The kicker is never cautious or a dodger and ducks out of blasts less, so it's there to kick your bombs back
  **(owner: less evasive)**.
- Cornered in a blast it means to dodge, a robot never just stops: it runs for the nearest safe cell however far, even
  when it can't make it **(owner, 2026-12-29)**. Choice: with none to run to, it goes for the cell furthest from the
  bombs, then back and forth. A bomb laid right on top of a robot never holds it there: it walks off, also with bombs
  either side, and between swings at a cadet beside it **(owner, 2026-12-29)**.
- Robots get smarter as the levels go on **(owner: more evasive, come at you from behind, hide then strike)**. Choice,
  on a scale from 0 at level 1 to full at level 120: up to half the chasers and drifters become flankers,
  ambushers or dodgers; any robot ducks out of a blast about to go off up to 50% of the time; drifters are less
  clumsy; they notice you from up to 3 steps further and chase 3 s longer; a hurt robot backs off out of reach for
  0.9 s up to 60% of the time, then comes back 30% faster for 1.6 s.
- The green hunter has half its wits up to level 50, in every mode **(owner, 2026-12-18: by level 20 it dodged
  every fire)**: half as many careful ones (17.5% plus half the general pool's share, 23% in all, from 44%), a
  dodger ducks out of a blast 35% of the time, and half the level curve above. Choice: it gets the rest back
  between levels 50 and 60, so there's no jump.
- HP and damage scale with the level number **(owner)**.
- Tuning (choice): robot HP grows 7% of base per level, robot damage 3%. Bosses grow 5% of base per level from 264
  base HP (220 until 2026-12-17: 20% more since flames went on through a cadet's own bombs, owner: "buff their HP a
  bit"; kept when bombs began to block each other, 2026-12-29: bosses were pushovers; a single bomb's hit is about 1/8 of a level-10 boss and 1/26 of a level-150 one). Damage and max HP have 80 levels of +2 damage / +4 HP (owner: was +10; applies to levels already bought) (twice the levels at half the step, once the
  hidden level upgrades arrived), range/speed/bombs keep their owner caps. Prices are set so a player who spends as they go
  (every scrap source pays 8% more since the fuse upgrade came **(owner, 2026-12-29: slightly more, to make up for it)**, choice of 8%: the other upgrades stay at about
  the levels they had)
  keeps meeting walkers that die in one hit and sturdier robots that take two or three, survives 10-30 melee hits,
  and still has upgrades to buy past level 110. `src/core/balance.test.ts` checks this curve.

## Bosses

15 bosses, each 2x2 tiles (the Leviathan 3x3, the Nano Hive and Omega Prime 4x4), each with its own look and moveset. The first ten (levels 10-100) are each their own fight
**(owner, 2026-12-18: redesigned, below)**; the last five are built from a shared set of attacks: stomp shockwave,
summon, aimed or spread shots, row/column beams, tile strikes, dash, teleport, phasing, boss bombs and heal. Each boss
enrages at 50% HP. Bosses fly over walls and bricks within the arena on the right, and may
follow the player up to 6 tiles into the maze (8 while dashing) so the arena edge is not a safe spot.

| # | Level | Boss | Type | Drops |
|---|---|---|---|---|
| 1 | 10 | Gearhead | ice | Kick |
| 2 | 20 | Hauler | conveyor | Magnet Skates |
| 3 | 30 | Warp Weaver | teleport | Echo Bombs |
| 4 | 40 | Flicker | quantum | Flame Shield |
| 5 | 50 | Prism | laser | Piercing Flame |
| 6 | 60 | Leviathan | water | Wall Passer |
| 7 | 70 | Meteor Caller | asteroid | Golden Flame |
| 8 | 80 | Locomotor | train | Remote Control |
| 9 | 90 | Sludge Titan | toxic | Slime Skates |
| 10 | 100 | Inferno Core | ice | Lingering Flame |
| 11 | 110 | Hydra Array | laser | Line Bombs |
| 12 | 120 | Nano Hive | conveyor | Regeneration |
| 13 | 130 | Solar Tyrant | asteroid | an upgrade |
| 14 | 140 | Void Reaper | teleport | an upgrade |
| 15 | 150 | Omega Prime | quantum | an upgrade |

Echo Bombs and Remote Control swapped places **(owner, 2026-12-29: Remote Control is by far the strongest, so it comes
later)**. Choice: a save that already has Remote Control keeps it; Echo Bombs then wait at level 30.

### The first ten (owner, 2026-12-18)

Done, the owner's word, 2026-12-19: Gearhead ("perfect, put it in done"), Hauler, Warp Weaver and Meteor Caller.

**Waiting bosses (owner, 2026-12-19)**: the Leviathan, Locomotor, Sludge Titan and Hydra Array wait where they are
until you come 30% closer than before or you hurt them, then fight to the end (`ENGAGE`: 70% of half the screen,
measured from their edge). **A tip card (owner)**: two or three AVOID/DO lines for each boss (`BOSS_TIPS`), on the boss level's
start card in place of its tip, "KNOW YOUR ENEMY" and the boss's name **(owner, 2026-12-20: shown during the fight
nobody could read them)**. **No blinding flashes (owner)**:
boss moves and deaths no longer flash the camera.

Much faster than before (they moved at 0.8-1.4 tiles/s), the earlier ones less **(owner)**; choice, tiles/s:
Gearhead 1.7, Hauler 2.1, Warp Weaver 2.0, Flicker 2.2, Prism 1.8, Leviathan 1.8, Meteor Caller 2.0, Locomotor 2.3,
Sludge Titan 1.0, Inferno Core 2.4, 15% faster enraged (the Sludge Titan never: its trail fills the arena fast enough).
Each is drawn as its own animated machine of many parts **(owner: "bosses are the pinnacle of this game")**.
"The screen" below is 34 tiles across (choice: the width a 1280x720 window shows).

- **Gearhead (10)**: a giant yellow walker. Lined up with you (up to 10 tiles), it aims its grapple for 0.75 s with a
  laser sight down the lane and its whole path boxed in bold with chevrons **(owner, 2026-12-19: a clearer warning)**,
  then throws a claw on a chain, 9 tiles, through every wall **(owner, 2026-12-19)**; it catches you up to 1.4 off its
  middle line **(owner: a little bigger)**. Caught, you are reeled in, through walls if you hid behind one
  **(owner, 2026-12-19)**, and it stomps a circle about 2 cells round itself (0.85 s warning, 1.5x its damage, knockback)
  **(owner)**. Hook every 6 s, 3.5 s enraged **(owner: shorter enraged)**. It keeps summoning walkers. Yellow walkers
  hook from level 11 **(owner: past level 10)**.
- **Hauler (20)**: no bolts **(owner)**. Every 3 s two walls fall, one on you and one on a random free cell within 2
  of you; enraged three **(owner)** (choice: a 1.1 s warning, as its crates fell before). It always comes straight at
  you **(owner)**. It keeps its charge **(owner)**: lined up within 14 tiles, every 6 s (4 enraged).
- **Warp Weaver (30)**: 8 s after the fight starts, and every 8 s after (5 enraged) **(owner, 2026-12-19: much
  sooner; it was 20 s)**, with you within 70% of the
  screen, it marks the four cells it will land on (you on one of them) for 2 s, then warps there; whoever is still on
  them takes twice its shots' damage **(owner)**. It then releases a nova of 20 bolts through every wall, steel included:
  its ring expands 70% of the screen, then comes back and folds into its ring wherever it has gone **(owner)**; faster
  enraged. Choice: the bolts don't hurt in their first two tiles (the landing blow already hit whoever stayed). Its
  ring of 13 orbs every 3 s, 2 enraged **(owner, 2026-12-19: sooner)**; its tile strikes are gone **(owner)**. Its
  hunters, once only enraged, come at all times, every 12 s, 8 enraged: enraged it only casts faster **(owner,
  2026-12-19)**.
- **Flicker (40)**: no orbs or stomps **(owner)**. One bolt at you every 1.5 s (1 s enraged) while you're within half
  the screen **(owner, 2026-12-19)**; the bolts fly through walls within 2 cells of it **(owner, 2026-12-19)**; walls
  further off stop them and they stick in them **(owner)**. Hit by a blast it flickers out of existence for 2 s
  (invulnerable; lingering fire doesn't set it off) **(owner)**, and goes on attacking meanwhile **(owner, 2026-12-19:
  no cheesing it)**. Every 15 s it calls its stuck bolts home (through walls) and heals 0.5% of its HP for every bolt
  that comes back **(owner, 2026-12-19)**. A stuck bolt is drawn over its wall, bright and pulsing **(owner,
  2026-12-20: more visible)**. Choice: bolts on their way home hurt you too, and a flame on a stuck bolt
  burns it away, so you can deny the heal.
  Every 10 s it stops for 2 s and channels (rings drawing in), then bursts into 16 bolts that stick and heal like the
  others; they hurt nothing in their first 2 cells from its edge **(owner, 2026-12-19)**. A nova and a recall never
  come together: the nova first, then 1 s before the recall **(owner)**.
- **Prism (50)**: no shards **(owner)**. A laser line through you every 3 s **(owner)** (both lines enraged; it keeps
  its cross beam). Come within 3 cells of it and it builds its cage **(owner)**: four pillars at the corners of a square
  (owner, 2026-12-19: square, a cell smaller), a row of floor between its lasers and the top and bottom walls
  **(owner)**, round you and it, lasers between them after a 1.6 s warning, so you can't leave without being burnt.
  Every wall inside, bricks and steel, goes as it rises (and so do the laser level's beams through it) **(owner,
  2026-12-19: fair to dodge)**. Lit, it lasts 15 s, then goes, pillars and all, and it can't build another for 5 s
  **(owner, 2026-12-19)**. When it dies the lasers go out; the pillars stay.
- **Leviathan (60)**: three times the HP **(owner)**. Always charging, every 2 s (1.6 enraged), at 9.6 tiles/s (11.4
  enraged; owner, 2026-12-19: 75% faster), through every wall to the end of its lane **(owner, 2026-12-19)**. It
  carries you on its horns; it only hurts you if it smashes you into a wall: twice a charge's damage **(owner)**. Only
  with you on its horns does it stop at a wall, the first one in front of you **(owner, 2026-12-19)**, and then it is
  stunned for 2 s and takes three times the damage **(owner)**; choice: a charge that catches nobody ends at the end of
  its lane with no stun. A brick you are smashed into breaks (choice).
  **Owner, 2026-12-19**: it is 3x3 and drawn bigger; it waits (above). It still charges through walls, but they count
  only where the charge ends: a wall there (steel or brick, in front of it or under it) always stuns it. Smashing a
  carried cadet into a wall stays.
- **Meteor Caller (70)**: no stomp **(owner)**. Two meteors every 2 s, one on you and one within 2 of you, three
  enraged **(owner)**; every meteor kills outright **(owner)** and throws you back as far as an asteroid its size does
  on that level, a wall shielding you **(owner, 2026-12-19)**. Every 10 s it stops the small ones for a volley of five
  2x2 meteors near you; every 30 s for five 3x3 ones; both at once when they meet; the small ones come back 2 s
  after the last has landed **(owner)**.
- **Locomotor (80)**: on waking it lays three more tracks, two near the top and one near the bottom with a row
  between each **(owner)** (choice: the free rows nearest the top and bottom, two rows clear of other tracks). It
  waits (above) **(owner, 2026-12-19)**. Its
  charge, a little slower than before (12 tiles/s, 13.5 enraged; every 4 s, 2.8 enraged), kills like a train
  **(owner)**. No bolts **(owner)**.
- **Sludge Titan (90)**: no bolts or stomp **(owner)**. Slowly and always it comes for you, and the cells it leaves
  turn into toxic pools for good, the same as the toxic levels' **(owner: a DPS check)**. Every 5 s (3 enraged) a
  slow homing goo that a wall stops **(owner)**; it slows you 60% for 3 s (owner, 2026-12-19: was 80%) and it hurts
  **(owner)**, half again a plain bolt's hit (choice). It moves 50% faster (1.5 tiles/s) and waits (above) **(owner,
  2026-12-19)**.
- **Inferno Core (100)**: only bombs **(owner)**. Every 10 s it throws six round you, never on your cell: each flies
  0.75 s in an arc from its chimney onto a marked landing cell. They reach 5 cells and have 4 s fuses; two are remote: once
  armed (1.8 s) they go off the moment you step into their blast lines (shown in red), otherwise after 7 s. Every 10 s,
  enraged too, it makes a bomb and kicks it at you (4.4 s fuse), halfway between throws **(owner)**, so something comes
  about every 5 s **(owner, 2026-12-29: the fight was a stalemate; two fewer
  bombs, a second more on the fuses, two cells more reach, 5 s more between throws, one kick every 10 s)**. Its bombs show
  their fuse count like the cadet's remote bombs **(owner)**. Enraged, they reach 7 cells and look it: a cracked, molten
  shell, longer red-hot spikes, a pulsing red glow; they no longer leave fire on the ground **(owner, 2026-12-29: you
  couldn't move without taking damage)**.

### Every boss's death (owner, 2026-12-19)

"Way more spectacular. Lights, micro explosions, big explosions, lasers, chains etc... at least 3 seconds... only drop
the scraps at the end." A boss takes 4 s to die (`BOSS_DEATH`): it thrashes and strobes white as lights flicker over
it, small blasts pop all over it quicker and quicker, beams of light break out of its heart, more and longer as it
goes, and arcs chain over it, in its own colours; three big blasts (1.15, 2.05, 2.85 s) each set off a chain of blasts
racing out of it; in the last 1.15 s its rig plays its own collapse; at 3.85 s the final blast (a white flash, shock
rings) takes the rig, and at 4 s its scraps and special drop. The portal can't open before. The boss track ends with it
and the level's music comes back **(owner)**.

### Eleven to fifteen (owner, 2026-12-18)

None keeps a move from the old shared toolkit **(owner: "remove all its abilities")**. Each is drawn from four sides
like the first ten.

- **Hydra Array (110)**: three bots in one, their heads on cables, never coming off until it enrages **(owner)**.
  - The orange charger head shoots out along its lanes when lined up (a charge's rules: warned, then out to the end of
    its path and straight back), hurting on the way out and on the way back **(owner)**. Choice: once each way, every
    6 s, up to 13 tiles.
  - The red head lasers three lines, the middle one through you and the others two lines either side (a line of space
    between), one after another 0.5 s apart **(owner)** (choice: every 4.5 s, a 0.95 s warning).
  - The yellow head hooks you every so often (choice: 7 s) **(owner)**. Caught, the Hydra lifts a leg, holds it a
    second, and stomps **(owner)**: a wave rolls out one ring of cells at a time, each ring warned from the start and
    going off 0.2 s after the one before, out over the whole screen, so you have to get right away **(owner)**. Choice:
    the first three rings hit 2.5x its damage, the rest 1.5x, and a wave hurts you once.
  - **Owner, 2026-12-19**: it waits (above). When it wakes it rears up (1.3 s) and stomps: a shock rolls out from it
    over the whole level at 30 tiles/s, breaking every brick and flattening every steel wall inside the border; bots
    are unhurt.
  - Enraged, it splits into its three bots, giant yellow (the hook and stomp), red (the lasers) and orange (the charge)
    ones, each with all the HP it has left **(owner, 2026-12-29; it was a third each)** (choice: the boss bar is the three
    together, so it fills up again), each far more aggressive **(owner)** (choice: their moves come 2 to 3 times as
    often). The fight ends when the last is down. It cannot be hurt while it splits **(owner, 2026-12-20)**: from the
    hit that enrages it (the move it is in plays out first) until its bots have landed (0.6 s after they hop out).
- **Nano Hive (120)**: 4x4, gigantic and extremely slow (0.35 tiles/s) **(owner)**.
  - Four pillars on its corners must each be destroyed before it can be hurt **(owner)**; each has 14% of its HP (choice).
  - A pillar down shows a tesla coil that strikes you from afar **(owner)**: a plus of cells round you, 0.9 s warned, a coil
    every 3.4 s each (choice), so more coils mean more strikes.
  - Its body is xoox / oooo / oooo / xoox: the pillars (x) block a flame, so the cells behind them take none **(owner,
    2026-12-19)**. Flames on the rest (o) while it is guarded don't heal it (owner, 2026-12-19: no absorb): its door
    opens **(owner, 2026-12-20)**: a sliding door in the front of its plinth opens (0.5 s), a charger walks out of it
    once it is open and another every 0.5 s, three in all, then it shuts (0.5 s). Hits during those 2.5 s let out
    nothing more.
  - Its attack: five arms along five lines at you, razor blades on their tips running like a charge **(owner)**
    (choice: 10.5 tiles/s, owner 2026-12-19: 50% faster; 16 tiles, every 5.5 s). They pull back much faster (40
    tiles/s) and hurt on the way back too **(owner)**, a cadet once each way. Only once they are in does the floor they
    crossed tear into trenches, all of them at once, all closing together 2 s later **(owner)**. A cadet in a trench
    falls in and is stuck until it closes **(owner)**: it sits down in it side on, like in a bath tub, leaning back
    with its knees up and its arms up a little, flapping, and climbs back out the same way **(owner, 2026-12-20)**. Choice: the blades shred bricks
    and set off bombs.
  - Enraged, everything comes more often **(owner)** (choice: 65% of the cooldowns).
- **Solar Tyrant (130)**:
  - Its nova is eight beams in eight directions, as bomb flames, warned for 1 s, leaving burning fire behind **(owner)**
    (choice: every 4.5 s, 3.2 enraged; 14 tiles; steel stops a beam, a brick stops it burnt).
  - Every 5 to 10 s (4 to 7 enraged) it lights up and marks everything it can see; 3 s later every cadet still in its
    sight dies, and only steel hides you; no fire is left **(owner)**. Choice: it holds still while it burns. The flare
    also blasts flames over every marked cell **(owner, 2026-12-19)**, breaking the bricks there.
  - Its two stars **(owner)**: blue (bombs hurt it) for 6 s, yellow (bombs heal it as much as they would hurt) for 3 s
    (owner, 2026-12-19: switch faster; choice: these times).
- **Void Reaper (140)**:
  - Every 8 s it teleports by you, raises its scythe for a second and swings it round: every cadet within 2 cells dies
    **(owner)**. It can land anywhere in the level, on open floor clear of you (owner, 2026-12-19: no failed
    teleports), and its touch does nothing for 1 s after **(owner)**.
  - Every 20 s (owner, 2026-12-19: was 30) it hops about near you seven times in the time five took, a black bomb
    wherever it lands: a blast that reaches without end, and its flames kill outright **(owner)**. The bombs don't tick
    until the last is down, then share one fuse **(owner)**. Its touch and knockback do nothing during the hops
    **(owner)**.
  - Each black bomb sounds twice at once (owner, 2026-12-23): its own sound, and the cadet's bomb-laying sounds in turn.
  - At half HP it appears behind you and "kills" you: the spirit realm **(owner)**:
    - owner, 2026-12-23: it cuts 0.3 s after it appears; then for 2 s the cadets power down (that death's animation)
      while its sound plays, and only then the realm begins. Choice: everything else holds still for those 2 s;
    - every wall is gone, steel too, and every robot;
    - a broken cursed portal's horde of void bots comes after you (40, one every 0.25 s);
    - kill them all and you are back where you were. It is stunned for 3 s, at exactly half its HP **(owner)**.
    - Owner, 2026-12-19: going in destroys your bombs; your pads still work there. You come back exactly where you
      left from; if that would overlap it, it moves 2 cells away. Everything holds still for 1 s after you return: boss, robots, bombs, flames, the
      whole picture; its stun starts only then **(owner, 2026-12-29; it was 0.5 s and the picture went on, so it didn't look
      like a pause)**. The camera is on you at once, and only the pointer moves (owner: "a small visual indicator"): rings close in
      on every cadet and an arrow bobs over its head (choice).

    The second time it enrages **(owner)**, read as when it would die, it does it again; win that and it dies (choice).
- **Omega Prime (150)**: 4x4, far bigger than the rest **(owner)**.
  - It can't be hurt until its wrists, knees and head are destroyed **(owner)**; each has 12% of its HP (choice). They move
    with the way it faces.
  - Lasers from its hands, straight at you at any angle, on a short cooldown **(owner)**: both hands, taking turns,
    twice as often as before (owner, 2026-12-19; 1.2 s).
  - It always stomps slowly towards you **(owner, 2026-12-19)**.
  - Now and then (choice: every 14 s) a stomp whose shockwave rolls over the whole screen; only steel hides you
    **(owner)**.
  - It walks in heavy steps, and under a foot when it lands you die **(owner)** (choice: the feet's row, warned 0.35 s
    ahead).
  - A wrist gone: that arm reaches out to grab you, pulls you in and stomps you dead after a short warning **(owner)**
    (choice: 0.7 s, every 6 s).
  - Both knees gone: a second pair of lower legs, much faster (a step every 0.55 s, from 1.6 s), stomping after you
    **(owner)**.
  - Its head gone: nuclear missiles that fall slowly, like asteroids (3 s), killing every cadet within 5 cells **(owner)**
    (choice: every 8 s). They launch from its neck **(owner, 2026-12-19)**; enraged it fires two, one at you and one 3
    to 6 cells from itself **(owner)**. A blast raises a mushroom cloud, with no flash, and its warning ring goes with
    it **(owner)**.
  - Enraged, everything comes faster **(owner)** (choice: 70% of the cooldowns).
- Summons bring one more robot than before (cap 14 alive) **(owner: slightly more)**, and summoned robots outlive their
  boss **(owner)**: they have to be cleared before the portal opens. If robots remain when the boss dies the game says
  "BOSS DOWN! CLEAR THE REMAINING BOTS", and picking up the special says to clear them instead of to find the portal
  **(owner)**.

- The boss warning is a slim strip near the top for about 1.7 s **(owner: it covered too much)**.
- The floor squares under a boss are outlined, so you can see exactly which squares it is on **(owner)**.

## Level map

- A rich map **(owner)**: six sectors of 25 levels (tabs with their own progress), an overall progress bar, and each
  sector drawn as a winding route. The path glows where you've been, pulses up to the level you're on, and is a
  faint dotted trail beyond **(owner: a clear line of progress)**. Every stop shows a small illustration of its level
  type (not a preview of the level: owner); boss stops show the boss. Badges: cleared, and a bold gold "+" standing
  apart from the stop when its hidden upgrade was found **(owner)**;
  the cadet's helmet marks where you are. Hovering a stop shows its details in a strip at the bottom; with keys or a
  controller the focus moves between the open stops (it starts on the level you're on) and shows the same details,
  LB/RB change sector. BACK goes to the Campaign menu (choice).
- Levels open in order: a level opens once every level before it is cleared, no jumping ahead **(owner)**. Levels you
  can't play yet get the usual "not available" look, greyed out and faded **(owner)**, with no lock drawn **(owner)**, and hovering them
  shows nothing **(owner)**. Choice: 40% opacity; on a locked sector the strip says which level opens it instead of
  describing a level; a save that skipped levels while testing comes back to the first level not cleared (its clears
  are kept, but the map only counts the ones you've reached). `?unlock=1` opens every level, as a test switch.

## The way to the portal

- Once every robot is gone, lasers and sludge that can't be passed without being hurt go out, so a cadet on their last hit
  points can finish the level; only those between the cadet and the portal **(owner, 2026-12-29: turning all of them off
  would make the void bots easy)**. Choices: bricks count as a way round (they can be bombed); the way crossing the
  fewest is the one opened; a beam goes out whole, sludge opens three cells wide; every cadet up in co-op gets a way; a
  portal not found yet counts too, and it is looked at again every half second while the portal is open, for a cadet who
  walks back across a beam. Nothing more goes once a cursed portal breaks. Trains, quantum walls and a boss's fire and
  goo stay: they can be waited out.

## The cursed portal (easter egg, owner)

- 10% of level starts, rolled fresh every time (a replay has the same 10% chance; nothing ties it to the level),
  the portal is cursed **(owner)**, boss levels included, same rules **(owner)**. Otherwise the portal works as normal.
- A cursed portal has hidden hit points, 10x a regular robot's (a walker's at that level), and your blasts damage
  it, but only once every regular robot (and any boss) is dead, i.e. once the portal is open **(owner)**. Once found, it glows slightly with a violet light, so it can be told apart from an
  ordinary portal **(owner)**. It doesn't flash or react to hits **(owner)**, until it is close to breaking: then a warning that something bad is
  about to happen (the screen shakes, a growl, "THE PORTAL IS CLOSE TO BEING DESTROYED..." **(owner)**).
- Destroying it: the portal stays where it is, dark and cracked, and can no longer be entered **(owner)**; and 40 void bots come out of it, one every 0.25 s **(owner)**. They move
  at 80% of the cadet's speed **(owner)** and walk straight at the cadet without ever stopping, no evasion **(owner)**, never
  sleep, and have buffed HP (60 base), damage (18 base) and melee speed (wind-up /1.6, cooldown /2) **(owner)**.
  An evil version of the cadet **(owner)**: the cadet's own model in black armour with red eyes and lights **(owner)**,
  a pulsing red aura; no claws **(owner)**. Their melee is the cadet's kick. They break apart like the cadet and
  the pieces fade. They drop scraps like regular robots **(owner)**. A very few (one in eight) cut you off by heading
  for the spot ahead of you instead of chasing **(owner)**.
- The warning always comes before it breaks, even from one big blast, and is followed by a 1.5 s grace period in
  which blasts don't hurt it **(owner: bombs already ticking must not finish it off)**.
- The new win condition is killing all of them **(owner)**: the last one drops a rare permanent upgrade (flame range,
  speed or bomb capacity, any upgrade if those are maxed) **(owner)**, and picking it up wins the level **(owner)**.
  The card at the end of the level shows it, beside the boss's special if there is one **(owner, 2026-12-29)**; choice: with
  the level it is on now, or the scraps it paid once everything is maxed.
  It does not use up the level's own hidden upgrade. On a boss level, a special still lying around is taken too; and
  every scrap still lying about, anywhere in the level, is banked with it **(owner, 2026-12-19: no losing them)**.

## Gear Shop

- The upgrade shop is called the Gear Shop **(owner)** (the code still calls it the Workshop scene).
- BACK and PLAY LEVEL sit right by the upgrade cards (owner: not up in the corners): a row under the cards on the
  Upgrades tab, beside the tabs on Specials and on phones.
- Every level hides one permanent upgrade in one of its bricks **(owner)**: +1 level of a basic upgrade, exactly as if
  bought, saved immediately. Flame range, speed and bomb capacity are rarer **(owner)**, all
  three alike and the fuse twice as often as each **(owner, 2026-12-29)**; choice: weights damage 4,
  HP 4, range 0.7, speed 0.7, bombs 0.7, fuse 1.4, maxed upgrades skipped, everything maxed = a gold pile. Found once per
  level, ever; on a replay that brick holds gold. Entering the portal also collects a revealed upgrade.
- The level map marks levels whose hidden upgrade has been found with a small gold badge **(owner)**.
- A life bar floats over the cadet's head when hurt **(owner)**: see-through normally, solid and flashing for a
  moment after each hit, hidden at full health.
- The top bar shows the level's hidden upgrade drawn like the pickup itself, its power-up panel **(owner: make it
  obvious)**: a dim grey panel with a gold "+" while hidden, the upgrade's own panel pulsing once it is out of its
  brick, and with a green check once collected (the upgrade's own panel when found this run). Picked up, a banner
  shows the panel, "+1 ..." and PERMANENT UPGRADE; with everything maxed it pays scraps and the banner has no
  PERMANENT UPGRADE line **(owner, 2026-12-17)**.
- Scraps are picked up from the cadet's tile plus 2 tiles in every direction, diagonals too (they drift for a moment, then
  accelerate hard to the cadet) **(owner)**. Nothing is collected automatically at the portal **(owner)**. Robots scatter their scraps
  over their tile and the tiles right around it (up to 3 pieces); bosses over up to 2 tiles around **(owner)**.
  They burst out of the wreck in arcs onto their tiles **(owner)**; choice: a 0.4 s flight, and they can't be picked
  up until they land.
- Scrap drops are drawn twice as big as the first version **(owner)**.
- Pickups show what they are (owner: no vague orbs): the hidden upgrade shows its upgrade's panel (decided when
  the brick breaks; a pile of scraps once everything is maxed), a boss's special drop shows that special's panel.
- Power-up icons **(owner, 2026-12-17)**: the classic style, a square panel with a picture of what the power-up does,
  lying still on the floor (it pops out of its brick or wreck, then doesn't bob, spin or pulse), brighter and more
  contrasted than the rest of the game, the same in every mode, the Gear Shop, the HUD and the cards. A first pass for
  the owner to go through one by one (choices): a raised bevelled frame, silver for the upgrades and Battle's basic
  power-ups, gold for the specials, purple for the curse; each its own field colour. Pictures: bomb capacity a lit
  bomb on blue; flame range a flame over a double arrow on red; speed a roller skate with speed lines on green;
  the fuse a bomb with a stopwatch's face on yellow; damage a blast on purple; max HP a heart on pink; Remote Control a detonator with its antenna sending; Echo Bombs a
  blue blast and its echo; Line Bombs three bombs and an arrow; Magnet Skates a magnet and a snowflake; Wall Passer a
  ghost slipping through a brick; Slime Skates a boot pulling its heel out of green slime, strands and all **(owner, 2026-12-29: redesigned)**; Golden Flame a golden bomb with
  sparkles; Piercing Flame a flame driven through a brick; Lingering Flame flames on the floor and an hourglass; Kick
  a boot sending a bomb flying; Flame Shield a shield a flame breaks on; Regeneration a heart with a green cross; the
  curse a skull. Battle's bomb, flame and speed power-ups use the bomb, flame range and speed pictures.

Basic upgrades (scraps): flame damage, max HP, flame range, speed, bomb capacity **(owner)**. Range, speed and
bombs have 10 levels each **(owner)**; speed goes 3 -> 6 tiles/s (+0.3 per level, owner: cap 6).

The sixth, the fuse ("Short Fuse") **(owner, 2026-12-29: bombs took too long late in the game, and Remote Control was far
ahead of Line and Echo Bombs)**: 10 levels of -0.1 s, 2 s to 1 s, at half the price of the speed upgrade **(owner)**.
A slider on its card chooses any fuse from your shortest to 2 s **(owner)**. Buying a level goes to the new shortest;
finding one hidden in a level leaves your bombs as they are, so nobody is taken by surprise **(owner)** (the popup says
to set it in the Gear Shop). It is found twice as often as flame range, speed or bomb capacity, being half as dear **(owner)**.
Choice: each campaign keeps its own; Remote Control's bombs keep their own fuse; the campaign only, not Battle or
Survival.

Specials: one equipped per category **(owner)**. Each category has one upgrade track shared by its items, 5
levels, pricier than basic upgrades **(owner)**.

- **Bomb type** **(owner)**
  - Remote control: every regular bomb you lay is a remote bomb **(owner)**, with a red digital timer on it. It ticks
    down by itself, in 4 s whatever the upgrades, and deals 75% of your damage, +5% per category level (all of it at
    level 5) **(owner, 2026-12-29: even fully upgraded it blew the others out of the water; it was 3 s, +1 s a level,
    at full damage)**. That is what it does to you too (choice). The special
    button is a separate button that only detonates: all your remote bombs go off instantly **(owner)**. It never
    lays a bomb (owner: the old press-to-lay, hold-to-detonate dropped a bomb under you first). No quota. Remote
    bombs count against the bomb limit **(owner)**.
  - Echo Bombs **(owner, 2026-12-16: replace the Cluster Bomb)**: every bomb you lay echoes. Its flames burst again on
    the same cells 0.3 s after the blast, for a share of the blast's damage that the upgrades raise to 100%
    **(owner)**; choice: 30% with no upgrade, +14% per category level (30/44/58/72/86/100%). The echo is a new
    explosion from the same spot, its flames worked out when it bursts: it is not stopped by the bricks the first
    blast just broke, it burns through them and breaks the next brick behind **(owner, 2026-12-16)**; a wall stops it
    as usual. It hurts robots, bosses, the cursed portal and you like any of your
    flames (Flame Shield applies), sets off bombs in its way and can leave lingering fire. A golden bomb's echo is
    golden too: endless range, robots destroyed outright, double damage to bosses **(owner)**. An echo never burns a
    power-up, not even one its first blast just uncovered **(owner, 2026-12-18)**. An echo burns
    in the flame colour you wear from Cosmetics, its flash and ring too **(owner, 2026-12-29)**, and as cold blue plasma
    with the usual flames **(owner)**; choice: a golden bomb's echo the same, even if you let the gold win, with a softer, higher boom; robots keep out of an echo still to
    come. No button, no quota. A save that had Cluster Bombs has Echo Bombs instead.
  - Line bombs: pressing the bomb button twice on the same tile lays bombs in a line in the direction you face: 50%
    of your bomb count with no upgrade, 60/70/80/90/100% at category levels 1-5, the bomb underfoot included **(owner,
    2026-12-17: the upgrades only lengthen it, no damage bonus)**; choice: rounded, at least two, never more than you
    have left. A wall, brick or bomb ends it; a robot in the way doesn't: its cell is skipped and the line goes on
    past it **(owner)**. Only standing still: the second press while a direction is held lays no line **(owner,
    2026-12-18: "I died so many times because of this")**. A line's bombs have the usual fuse **(owner,
    2026-12-29: half of it was tried and taken back, strong enough without)**. Bombs still set each other
    off, so a first bomb about to go takes the line with it.
- **Movement** **(owner)**
  - Magnet skates: immune to ice. Upgrades reduce knockback (12% per level) **(owner: no speed bonus)**.
  - Wall passer **(owner, 2026-12-17)**: always on, no button and no cooldown: you walk through bricks whenever you
    like, slowed inside them to 25/40/55/70/85/100% of your speed at category levels 0-5. Inside a brick the cadet
    is drawn see-through, with a faint ring and a soft phasing sound as it slips in. A cadet that loses it inside one
    (a new movement special in Survival) is pushed to the nearest free tile: only one whose box really is in a brick
    (fixed 2026-12-17, owner: running on the spot by walls; it tested the cells next to the cadet's own whenever it
    was the least bit off the middle, and snapped every cadet beside a brick back to the middle of its tile). Without
    it, nothing about bricks phases you (fixed 2026-12-18, owner: walking into a brick as it crumbled played the
    phasing look and sound for a moment after it went).
  - Slime skates: you leave a slime trail that lasts 1.5 s and slows robots by 30%, plus 8% per level **(owner)**;
    bosses are 50% resistant to it: half the slowdown **(owner, 2026-12-17)**. Its look **(owner, 2026-12-17: one
    continuous path, not a puddle per cell)**: a ribbon of see-through green goo along the way the cadet went, a darker
    rim, a wet streak of light and a few droplets, bulging a little here and there; it dries up and thins away from
    its far end.
- **Flames** **(owner)**
  - Golden flame: a chance that a bomb is golden, 20/30/40/50/60% at category levels 1-5 **(owner, 2026-12-16: it was
    too low)** (choice: 10% with no upgrade yet), rolled when it's laid and drawn golden from
    that moment **(owner)**, remote bombs included (a golden remote bomb keeps its timer display and antenna). Golden
    flames have infinite range until a hard wall (they still stop at the first soft brick), destroy any robot in one
    hit, even one that was hit a moment ago, and deal bosses double damage **(owner)**; in Survival they deal robots
    double damage instead of destroying them **(owner, 2026-12-17)**; they hurt the cadet no more than usual (choice).
  - Piercing flame: flames pass through 1 soft brick, plus 1 per level, destroying each one **(owner)**.
  - Lingering flame: flame tiles keep burning for 2 s **(owner, 2026-12-16; it was 1.5)** and deal damage over time,
    at most 50% of the flame's damage per second **(owner)**; choice: 15% a second with no upgrade, +7% per level.
    Upgrades raise the damage **(owner)**. It never hurts the player **(owner, 2026-12-16; it used to)**, and it
    doesn't provoke: a robot burning in it doesn't start hunting you, a phantom doesn't rush at you **(owner)**. Its
    burn never keeps a bomb's blast from hurting a robot **(owner, 2026-12-18)**: it ticks at its own pace. It looks
    like an actual fire **(owner)**, the cells just slightly on fire, very slightly **(owner, 2026-12-17: it was too
    much in the way)**: choice: a light scorch, a faint warm glow and four little flames licking low along the floor of
    each cell (on the floor, under everyone), now and then a spark; it flares up and dies down at the end.
- **Utility** **(owner)**
  - Kick: walk into a bomb to kick it. A kicked bomb stops when it reaches a robot (owner: nerf; it used to
    explode). A bomb with a wall, brick, bomb or robot right behind it can't be kicked: no kick, no sound **(owner)**.
    As smooth as Atomic Bomberman's **(owner, 2026-12-18: paramount)**:
    - The bomb goes the moment you touch it and you carry on behind it at full speed: no stop (it used to stop you
      for a step, then twice more behind the bomb still leaving its square). A kicked bomb on its way doesn't hold up
      anyone behind it on its line who can't catch it; from the side it still blocks.
    - A bomb up to half a tile off your line counts as in front of you **(owner: 50% of the cell)**, the lane you're
      mostly in, as Atomic Bomberman turns corners: pressing towards it kicks it, corner sliding doesn't take you
      round it, and you step across onto the bomb's line as it goes **(owner: you're put in the cell you'd have
      kicked it from)**; choice: a quick step at 10 tiles/s, not a jump. More than half off, you're in the next lane
      and go round it along that. A diagonal press kicks the way of the key pressed last (a D-pad: the sideways one).
    - Your own bomb (or one laid where you stood) can be kicked once your middle is more than half a tile off its
      middle (out of its square), pressing back towards it **(owner, 2026-12-18: sooner than the 70% of you off its
      square it took; 0.3 was too soon, 0.5)**. A bomb is laid on the square your middle is in, so one you lay while
      walking (holding the button lays one on every square) is never kicked by walking on **(owner: that should never
      happen)**: you have to leave its square and come back. Choice: bots walk back over theirs instead (their escapes
      count on it staying put).
    Bombs riding a conveyor can be kicked, and the belt still acts on a kicked bomb
    **(owner)**: it follows the belt's direction, and the belt's speed adds to the kick's (with the belt) or eats it
    (against it; if the belt wins, the bomb just rides along). Across a belt, it turns with it keeping all of the
    kick's speed **(owner)**. A bomb sliding into live flames goes off like any bomb caught in a blast **(owner)**. Every
    kick slides the bomb at 6 tiles/s **(owner, 2026-12-18: 2 slower)**; only the damage scales: a bomb you kicked deals less damage while it is still sliding (owner, 2026-12-19: full damage once it has stopped), and the upgrades
    bring it up to 100% **(owner, 2026-12-16)**; choice: 50% with no upgrade, +10% per category level. Kicking has its
    own animation **(owner)**, livelier and never cut short **(owner, 2026-12-18: bent slightly forward, the leg out
    further; not cancellable by other animations)**: a quick pull back with the knee up, the leg snapped out straight
    and nearly level with the body bent over it (a little hop, the arms flung out for balance, the jetpack puffing),
    held a moment, then back (choice: 0.36 s). It plays on its own clock in the way it kicked: walking on, turning or
    stopping never cut it short; only being downed, dying or winning do (choice).
  - Flame shield: less damage from your own flames, 30/40/50/60/70% at category levels 1-5 **(owner, 2026-12-16)**
    (choice: 20% with no upgrade yet).
  - Regeneration: very slow healing over time **(owner)**, 0.4% of max HP per second plus 0.2% per level.

## Cosmetics (owner, 2026-12-17)

- A shop of looks on the main menu, above CREDITS **(owner)**, called COSMETICS **(owner; first the Skin Shop, then
  the Boutique)**. Looks change nothing in play (choice: said under the title). For now only looks bought with scraps,
  at prices meant to be out of reach **(owner)**; looks for real money come later **(owner)**. Nothing hands looks out,
  not even the testing cheat **(owner)**. Looks bought with scraps can't be traded **(owner, 2026-12-17)**: trading
  lives in Steam's Inventory Service, which takes item grants only from Valve's own systems (purchases, playtime drops,
  exchanges) or a trusted server, never from the game itself, and scraps sit in a save on the player's PC. Tradeable
  looks come later, two ways **(owner)**: sold for real money (after the release), and dropped by playtime through
  Steam (Steam's servers decide when a drop is due, from the time played, and which item from the weights we give).
- Three kinds, a tab each (CADET, FLAMES, BOMBS; LB / RB or Q / E), no submenus **(owner)**: the cadet's suit, any of
  the game's eight colours (blue is everyone's) in the order yellow, red, orange, green, purple, pink, white, each
  dearer than the last, white the dearest **(owner)**; flames red, blue, purple, black **(owner)**, beside the usual
  ones; bombs blue, red, orange, white **(owner)**, beside the usual black **(owner)**. Choice: blue flames a deep
  royal blue (the echo's are cyan); black flames burn dark inside a violet rim, so they show on every floor.
- Prices **(owner)**: the cheapest of each kind costs what ten replays of level 150, the hardest level, bring in
  **(owner, 2026-12-17: level 150 itself, not all 150 levels)**, rising exponentially to 1,000 replays (the owner's
  example: the black flame). One replay of level 150, picking up every scrap, is 8,099 scraps (bricks and robots at
  replay pay, the final boss's shower, half the clear bonus); prices round to two figures. Choice: every kind tops out
  at 1,000 replays, so the seven suits climb in smaller steps (x2.15) than the four flames and bombs (x4.64). Suits:
  81K, 170K, 380K, 810K, 1.7M, 3.8M, 8.1M; flames and bombs: 81K, 380K, 1.7M, 8.1M. A test checks the replay figure
  against the economy.
- Each card shows the look alive (the cadet standing, a blast burning, a bomb fizzing), its name and WEARING, OWNED or
  its price (red when you can't afford it). Choosing a look you own wears it; one you don't asks first (BUY ... ?, the
  price in full and what you would have left: CANCEL or BUY) and is worn at once; not enough scraps says by how much.
  Wear any look you own at will **(owner)**.
- Golden Flame over your colour **(owner: you choose; off by default, the colour you wear comes first, for bombs and
  flames alike)**: on the BOMBS tab, whether the special still turns your bombs gold; choice: the same switch for
  flames on the FLAMES tab. With the usual flames and the black bomb the gold always shows. Echoes take
  the colour worn, never the gold **(owner, 2026-12-29: they copy it)**; blue with the usual flames. Saves from the first build with looks, whose switches were on by default, start with them off.
- Your suit in a match **(owner)**: you wear it, and anyone who would have had that colour takes another: everyone
  else keeps their place's colour unless someone wears it, then takes the first colour nobody has, in the usual order.
  Two players who bought and wear the same colour both keep it (online, later); on this PC the save is player 1's, so
  only player 1's looks show (choice). Flames and bombs: yours only on your cadet.

- Paid from every scrap the save has (owner, 2026-12-19, with Hardcore): the top right shows the sum and, under it,
  where it is (FALLEN RUNS, SOFTCORE, HARDCORE). A look is paid from fallen hardcore runs' deposits first **(owner, 2026-12-19: this order)**
  (they buy nothing else), then softcore's scraps, hardcore's last (a hardcore run is the one a weaker cadet can lose
  whole, and its scraps come to Cosmetics anyway when it falls); no balance ever goes below zero, and the BUY card
  says what it takes from each.

## Special level types (owner, with tuning choices)

- **Ice**: only the player slides **(owner)**: momentum, slow braking, overshooting corners. Magnet skates make you
  immune. Grows slipperier on later levels. Corner gliding works exactly as on normal floor, diagonals too, keeping
  your speed **(owner, 2026-12-18)**, and it's less punishing than at first **(owner)**; choice: acceleration 8.5 and braking 3.8 tiles/s² at the start.
  Later levels add black ice **(owner)**: step on it and you slide straight across the way you came, with no control
  at all, until you're off it or something stops you. With Magnet Skates it acts like plain ice instead **(owner)**.
  Patches vary in size, bigger on higher levels, and there are full-height strips you have to cross **(owner)**.
  Choice: from level 50, 2 + 1 per 20 columns + 1 per 30 levels patches of 3 to 4 + (level - 50) / 15 tiles (at most
  14); strips one tile wide, one from level 70, two from 111 **(owner, 2026-12-19)**; you slide at your speed, at least 4 tiles/s.
- **Conveyor**: a rectangular belt loop around the level, 2-3 tiles in from the edges **(owner)**. From level 50 the
  layout changes from level to level with more turns **(owner)**; choice, one of: two or three loops of different
  sizes and directions; a snake winding up and down across the level; the loop crossed by full-height belts. It carries the
  player when standing still, speeds them up going with it and slows them going against it. Bombs and gold ride it
  too, like Atomic **(owner)**. Robots are unaffected **(owner)**. The belt gets faster on later levels.
- **Teleport**: colour-coded pad pairs, each pair its own colour, no two alike **(owner; again 2026-12-29: two pairs both
  looked yellow)**, player only, step off before a pad works again **(owner)**. Every pad has
  at least one free tile next to it, so you can always step off **(owner)**. Some pockets of
  the map can only be reached through a pad. From level 50 the level is cut by full-height steel and a pad pair is the
  only way on **(owner)**; choice: one cut from level 50, two from 111 **(owner, 2026-12-19: never two lines you must cross before then)**. The far pad lands in a cleared 3x3 so it's
  never cramped **(owner)**, and anything the cuts wall off becomes steel.
- **Quantum**: some hard walls flicker slowly in and out of existence, with a warning before they reappear
  **(owner)**, and a 1 s fade-out before they vanish (still solid while fading) so cover never disappears without
  notice **(owner)**. A wall reappearing on the player kills them **(owner)**. Robots are pushed out instead **(owner)**.
  A bomb on a reappearing wall goes off. A vanished wall is fully gone (flames and units pass) **(owner)**. From level
  50 a full-height quantum gate crosses the level, so you get through only while it's off **(owner: you have to use
  the feature)**; choice: one gate from level 50, two from 111 (owner, 2026-12-19: never two before Regeneration).
- **Laser**: always-on beams between emitter walls, blocking nothing **(owner)**. Player damage once every 0.5 s, each beam by itself,
  while in a beam **(owner)**. A bomb in a beam keeps its own fuse, laid or kicked into it **(owner, 2026-12-19: it used
  to go off at once)**. Robots are immune **(owner)**. From level
  50 a beam runs the full height of the level, so you have to cross it **(owner)**; choice: one from level 50, two
  from 111. Only those are ever in the way: any other beam that would cut part of the level off, together with the
  steel and the beams round it, is put somewhere else **(owner, 2026-12-29: level 108 had one you had to walk through)**.
- **Water**: an oxygen bar that runs out; when it's empty the player dies **(owner)**. It lasts longer on wider
  maps **(owner)**. From level 50 it runs out much faster and air bubbles refill it, so you have to reach them
  **(owner)**. Choice: the tank lasts 60 s at level 50, down to 35 s at level 150; a 2x2 bubble every 10-13 columns,
  always reachable, refilling an empty tank in under 3 s. One OXYGEN LOW warning (and its alarm) as a tank runs down
  past a quarter, and another only once it has been refilled past that **(owner, 2026-12-17: there were far too many,
  one a second at the end, piling up)**; with bubbles about, it says FIND AN AIR BUBBLE, and a cadet below half its
  air has an arrow by it pointing at the nearest one (choice: on a wide level it may be off the screen). Every cadet
  breathes from its own tank: the bar shows the person shortest of air (named when several play).
- **Asteroid**: impacts on floor tiles only (never on walls or bricks), announced by a flashing circle **(owner)**.
  Rarer, but close to the player **(owner)**. Choice: one every 4-6.5 s; half on the player's tile, the rest within
  2 tiles.
  A direct hit kills instantly **(owner)**, and the level's intro card says so; the shockwave around it knocks
  you back. The rock falls from the very top of the screen at the same speed as before, its long flaming tail
  streaming behind it; the rock doesn't spin **(owner)**. Later levels add 2x2 and 3x3 rocks, rarer than the small
  ones, drawn to fit their footprint; a hit anywhere in the footprint kills **(owner)**. Their shockwave reaches much
  further, but a wall or brick between you and the impact shields you from it (all asteroids) **(owner)**. Choice: 2x2
  a quarter of the time from level 60, 3x3 one in eight from level 100 (2x2 then a quarter); shockwave reach x1.6 and
  x2.2, the push 1.2 tiles longer per size step. They detonate bombs
  **(owner)** and leave robots unhurt **(owner)**.
- **Train**: full-width horizontal tracks. Trains come out of tunnels on the far right **(owner)**. A "!" warning and
  the track flashing red 3 s before a train passes **(owner)**; after that the rails ahead
  of the train glow slightly with electricity until it has gone by, so you don't forget which track it's on **(owner,
  2026-12-29: no arcs)**; choice: blue, wavering, brighter pulses running ahead of the train. No screen shake as it comes in
  **(owner, 2026-12-29)**. Very
  fast, but not instant **(owner)**, and faster every level **(owner)**; choice: 13 tiles/s at level 26 up to 20 at
  level 146 (it used to stop at 18 from level 106). A hit kills
  the player instantly **(owner)**, sets off any bomb it runs over **(owner)** and pushes robots aside unhurt **(owner)**.
  Later levels make you deal with them more **(owner)**; choice: four tracks from level 70.
- **Toxic**: fixed pools **(owner)** that slow the player by a third **(owner)** and damage them **(owner)**, the same damage every 0.5 s as a
  laser **(owner)**; they don't set off bombs **(owner)**, but kicked bombs slide through them at half speed **(owner)**. Robots are unaffected **(owner)**.
  Each pool is drawn as one single blob **(owner)**. Many big pools spread over the whole level, never in the way: every dry tile can be reached without wading, and
  there are still two ways across **(owner)**. From level 50 a one-tile band of sludge runs the full height of the level,
  so you have to wade through **(owner)**; choice: one from level 50, two from 111 (owner, 2026-12-19).

## Menus and onboarding

- Main menu **(owner, 2026-12-15)**: PLAY, SETTINGS, COSMETICS **(owner, 2026-12-17: above CREDITS)**, HALL OF FAME **(owner,
  2026-12-29)**, CREDITS, QUIT
  (QUIT only in the desktop app). PLAY leads to
  CAMPAIGN, BATTLE and SURVIVAL **(owner)**: big cards with living pictures (choice). CAMPAIGN has SINGLE PLAYER
  (CONTINUE · LEVEL N, LEVEL MAP), CO-OP and the GEAR SHOP, which only the campaign uses **(owner)**, under the
  SOFTCORE / HARDCORE tabs (see Hardcore). BATTLE and
  SURVIVAL each offer LOCAL PLAY and ONLINE PLAY **(owner: "single player and online, or something like that")**;
  choice: "local" because it covers you against bots as well as friends on the same PC. CO-OP offers WITH FRIENDS,
  QUICK MATCH and SAME SCREEN. What isn't built yet shows a COMING SOON badge (co-op online).
- Hall of Fame **(owner, 2026-12-29: the scores of Survival and the campaign, and your rating)**: two tabs (LB / RB),
  SURVIVAL (its scoreboards, see there; the Survival setup and result card open this too) and CO-OP CAMPAIGN (the
  campaign's score, how many levels it has and how many of them deathless, and ten levels at a time: best score, deaths,
  time, players, day; a level without a score shows only its number). Your Nova Rating in Battle and Survival, with its
  tier and games, stays beside the tabs; until the rating server is up it says OPENS AT RELEASE. Choice: the layout.
- Pausing a level: RESUME, RESTART, SETTINGS, GEAR SHOP, QUIT TO MAIN MENU **(owner: quit goes to the main menu, not
  the map)**. Choice: the result card keeps NEXT / RETRY, GEAR SHOP and MAP (going on to another level is a campaign
  step).
- Settings (an overlay from the main menu or the pause menu; choice: two tabs). GENERAL: display (fullscreen or
  windowed, desktop app), sound effects, music, screen shake, touch joystick size, reset progress (main menu only,
  press twice). CONTROLS: the keyboard bindings (two keys per action) and the controller layout.
- Credits: "A game by Celestial Games Studio" **(owner)**. Choice: what the game is made with (Phaser, Electron,
  Steamworks through steamworks-ffi-node), the fonts
  (Russo One by Jovanny Lemonad, Chakra Petch by Cadson Demak, SIL OFL) and every recording author, read from
  CREDITS.md when the game is built so the list always matches the sounds. They roll up by themselves, over and over,
  nothing to scroll by hand **(owner, 2026-12-20)** (choice: 90 px/s, the authors three to a row).
- Popups over the arena (a hidden upgrade found, the portal found, a special dropped, the upgrade banner) fade out
  while a cadet is near them, within about a tile of their edges, and come back once it moves off **(owner, 2026-12-23:
  the popup covered the cadet at the top of the arena)** (choice: 0.2 s out, 0.35 s back).
- Every level opens with a dialog the player must confirm (OK, Space or Enter) **(owner: tips must not be missable)**.
  Choice: level number, level type, one tip, and a SOLID / BREAKABLE legend with the two block pictures. Level 1
  shows the mission briefing first; new level types and new robots get their own intro cards.
- The Gear Shop is reachable from the Campaign menu **(owner, 2026-12-15)**, the level map, the result cards and the
  pause menu **(owner)**; BACK returns to where it was opened from (choice).
  From the pause menu the level is kept while you shop: BACK or RESUME returns to it as it was **(owner)**. Buying an
  upgrade or changing a special restarts it: the first time, a dialog asks to confirm; after that it doesn't ask
  again, since the level will restart anyway **(owner)**. Choice: from then on BACK goes to the map and PLAY starts
  the level afresh.
- Menu backgrounds run on the game clock, so moving between menus never restarts their animation **(owner)**.
- Overlays (Settings) always draw above the screen that opened them **(owner)**, which stays paused until the overlay
  closes.

- On-screen messages (portal found, all clear, boss warnings...) are large, stay about 3 s and pulse toward the
  viewer like the title logo **(owner)**.
- Title screen **(owner: the first thing players see, make it interesting)**. A real place, not the space grid
  **(owner, 2026-12-16)**, facing the screen but turned a little to the left, in a futuristic-ish world. The blue
  cadet (choice, 2026-12-17, approved by the owner: in the suit you wear from Cosmetics, with your bomb colour) stands
  leaning against a
  pillar, his legs crossed a little, a cool pose **(owner, 2026-12-16: standing, not
  sitting)**. His hand is held out a little with the bomb in it, the way you'd show off a jewel **(owner: in his hand,
  not under it)**. Its fuse burns down; just before it goes off he throws it into the far distance behind him, a
  natural throw **(owner)**, where it explodes in a nuclear blast; then he digistructs a new bomb in his hand (built
  up in a sci-fi way) and it starts again **(owner)**. Robots in the distance are blown to smithereens when the bomb
  lands near them, every loop **(owner)**. Sounds: none for the throw; the blast is the Golden Flame's sound
  **(owner)**. Choice: a rooftop of an outpost at dusk, beyond its parapet a valley under a neon sunset (a banded
  synthwave sun behind his helmet, mountains, a far city, a road of lights). The pillar is a light pylon with a
  beacon; he leans his shoulder on it, a thumb on his belt, the ankles crossed in an X (he stands on the leg away
  from it), the bomb on his upturned palm at chest height. He looks at it, weighs it with a little toss, glances at
  us, looks back at the fizzing fuse; then the throw: a dip of the bomb to his hip as he comes off the pillar a
  little, a sweep up past his helmet that speeds up into the release, a short follow-through, the arm dropping to
  his side as he settles back. The bomb arcs high against the sky, slowing and shrinking into the valley, trailing
  sparks. A patrol of four robots (walkers, chargers, hunters, laser bots: the game's own, small with the distance)
  walks in along the valley floor while the last cloud drifts off; the blast's shockwave throws their pieces out
  of the fireball, white-hot then charred, and they rain back down and fade. The blast: a flash that lights the
  whole scene, a fireball, a shockwave racing along the ground, then a mushroom cloud (stem, rolling cap glowing
  from inside, a condensation ring) that cools to violet smoke and drifts apart. The digistruct: motes of light
  stream into his palm, a glowing cyan wireframe of the bomb builds up from the bottom under a scan line, the solid
  bomb fills in behind it and a ring of light marks it done. 9 s a loop; quiet sounds (a shimmer, the fuse, the far
  boom a moment after the flash, with a faint rumble). Logo and menu on the left, the same gap between all the
  buttons **(owner)**; the logo drops in the first time and then stays still, PLAY doesn't pulse and there's no bomb
  beside the logo **(owner, 2026-12-16)**. Every menu button has the same colour, the blue of SETTINGS and CREDITS,
  and on each screen the same size **(owner, 2026-12-17)**: PLAY, SETTINGS, COSMETICS, CREDITS and QUIT on the main menu; the
  cards; the Campaign screen's four; the Gear Shop's BACK and PLAY; the setups', the lobby's and the cards' buttons.
  Grey only for a tab not picked or something out of reach (choice); nothing pulses (choice: CONTINUE and PLAY LEVEL
  did). The antenna and pillar lights blink, a floor vent steams, stars twinkle.
  No subtitle **(owner)**. Other menus keep the starfield and grid for now (choice).
- Testing cheat **(owner, 2026-12-16)**: typing MAXOUT on the main menu opens every level and maxes every upgrade
  and special (all 12 owned, every category at level 5, an empty slot gets its category's first special). It lends
  no looks from Cosmetics **(owner, 2026-12-17: they are to be traded on Steam)**. Choice:
  typed again, it puts the save back as it was before (settings and mode setups chosen since are kept; a look bought
  while it was on goes too, its scraps paid back); the progress
  strip says CHEAT ON while it's on. It works in every build for now; before the release, decide whether it stays
  (and that it switches off achievements).
- Testing brackets **(owner, 2026-12-18)**: typing MAX and a level number on the main menu (MAX10, MAX20 ... MAX150,
  any number works) makes you a cadet who has just cleared every level up to it: every bought upgrade gone, the upgrade
  hidden in each of those levels' walls found **(owner, 2026-12-23)**, the scraps a
  full clear of each of those levels pays (every robot, every brick hiding scraps, the boss, the first-clear bonus,
  as the balance test counts it), those levels cleared and the next one open, and every special their bosses give.
  Choice: the hidden upgrades come in the game's own odds, spread evenly, so the same number always gives the same
  cadet; MAX0 puts your own save back (the
  one from before the first bracket, the cheat's own save if that was on). The upgrades bosses 13-15 give are in too. The number counts once no digit follows
  for a moment, or at once on Enter. The table of each level's scraps (core/brackets.ts) is checked against the
  levels by a test.

## Audio

- `dev-plans/` (git-ignored) is the owner's scratch folder for sounds and ideas kept for later.

- Sound effects and music are CC0 recordings from public libraries, picked by the owner from 20 candidates each
  at `/dev/preview.html` **(owner)**. The picker lists only the sounds that still need a pick **(owner)**;
  `/dev/preview.html?all` shows every sound.
- Every boss move has its own sound id, one per boss and move, with 20 candidates each **(owner, 2026-12-19: "20 sound
  examples for every single sound you recycled for bosses")**, grouped by boss in the picker (`src/game/bossSfx.ts`).
  Until a pick is installed for one, the move keeps the ordinary game sound it was voiced with, pitched to the boss.
  Each set's first row, 00 CURRENT, plays that sound as the game does (its pitch, and its loudness next to a pick) to
  compare the candidates with **(owner, 2026-12-19)**; ` plays it from the keyboard, and it is never installed.
- The boss move candidates are found from that current sound, the way it was found to fit **(owner, 2026-12-19: the
  first sets, searched by the real-world object, were "hot garbage"; "apply the same methodology to the samples")**:
  the sounds that fit are designed game sounds, pitched to the boss, not recordings of the thing (the Hauler's charge
  is a missile blast at x0.7, the stomp a dubstep kick). `scripts/match-sfx.mjs` gathers 100-250 CC0 recordings per
  move: Freesound's similar sounds of the current sound's own recording, searches in sound-design words, then more like
  the best found. `scripts/audio/match_sfx.py` scores each, at its best pitch (x0.44 to x1.41, a semitone apart) and
  stretch, against the current sound as the game plays it (loudness shape, tone colour, rising pitch, steadiness, separate
  hits, noisiness, bass; hiss, clipping, dull recordings and slices of music, voices or breaths lose out), and keeps
  the 20 best (2 per uploader at most): cut to the current sound's length, the pitch baked in, levelled to its loudness
  in the game (choice). A boss's moves never offer the same recording twice; they pick in turns, so moves that play the
  same sound now (the Meteor Caller's three meteors) share the best ones (choice). Each set's spectrograms, row 00 on
  top, are drawn to `dev/sfx-raw/_pool/<id>/sheet.png` to look over. The scripts keep the machine usable **(owner,
  2026-12-19: "be more efficient with the resources (both CPU and RAM)")**: a recording is analysed at a pitch straight
  from its samples, never resampled, the pitches searched coarse to fine, on 2 workers of one thread each at low
  priority; the dev server does not watch the sound folders.
- When the owner names the kind of sound a move needs, its set is searched for that kind instead **(owner, 2026-12-20:
  the Gearhead's throw "I need throw sounds. Futuristic or metal throw sounds", its claw's catch "a metal
  clamp/clack/touch sound", the Hauler's charge "search tank rolling sounds")**. Every candidate's title or tags must
  name the kind, and the candidates are scored against game sounds of that kind the owner already picked (the robotic
  swish of the robot's swing, the metal-hit footsteps and the robot's clank, the conveyor belt). They are still levelled
  to row 00.
- A boss move can keep the sound it borrowed **(owner, 2026-12-20: "keep current")**: row 00's command
  (`use-sound.mjs <id> current`) installs nothing and records "current" in chosen.json, so the set no longer waits for a
  pick.
- Each set in the picker has a pitch and a speed slider **(owner, 2026-12-20: "a live pitch modifier and a live
  compresser")**. Pitch is a change in % with the length kept (-30%: x0.7). Speed plays it faster or slower without
  cutting anything, with the pitch kept. They work live: a candidate playing changes as a slider moves, from where it
  was. The copied command installs the candidate that way (`--pitch`, `--speed`), through the same code
  (`dev/soundShape.ts`: a windowed-sinc resample, then WSOLA for the length), and chosen.json records it ("1 pitch
  -30%"). Row 00 stays as the game plays it, to compare with.
- **Owner, 2026-12-20**: a pick can be built from another set's candidate (`<set>#<n>`), or from the sound a move
  plays now (`current`, `<id>#current`: as row 00 plays it), changed by the sliders, played backwards (`--reverse`),
  or several mixed in turn into one file (`--every <s> --times <n>`: the Flicker's nova, its two picks three times
  each in one second). Two of them play their variants in turn, not at random (the Sludge Titan's goo hitting, the
  Hydra's lift). An installed boss sound plays at exactly the pitch it was picked at. Moves the owner took the sound
  off make none: the charge-ups of the Leviathan, Locomotor, Hydra and Nano Hive (they last a fraction of a second),
  the Hydra's hook aim, the Prism's cage lighting (its warning, slowed 65.4% so its blast falls on the light-up 1.6 s
  later, runs into it) and the Nano Hive's coil showing (its pillar breaking already sounds). Boss sounds are heard as
  loud wherever the cadet is (no fading with distance). The Locomotor's tracks sound once per track laid, 0.5 s apart;
  the Hydra's ram run stops as it smashes; the Inferno Core lays bombs with the cadet's own sound.
- New sets for the moves the owner asked fresh ones for are searched by the kind he named only and kept as recorded
  **(owner, 2026-12-20: "just paste non-modified sounds")**: `node scripts/match-sfx.mjs scripts/sfx-raw.json`, then
  `python scripts/audio/raw_sfx.py` (ranked by how many searches found them and their downloads, 2 per uploader,
  silence trimmed, nothing else changed). The Locomotor's charge is one set of 40: trains on tracks (1-3 s), then horns.
- Picks can also be played together, each sped to the same length, pitch kept (`--together --length <s>`; owner,
  2026-12-23: the Locomotor's charge is its train (+20%) and its horn (+29%) at once, 2.5 s).
- All audio is silent while the game's tab or window does not have focus **(owner)**.
- A sound or track that fails to load is tried again (after 1.5 s and 5 s), then logged, and tried once more when it's
  wanted (choice, 2026-12-18: the owner's desktop app had lost many sounds: it reads the game's files from the build
  folder, and builds made while it ran left the sounds it was loading just then silent until a restart). The menu
  click (owner, 2026-12-18: "give me 20 examples"): 20 new candidates, with the click in the game now kept as #1.
- Menu music starts as soon as the browser allows audio (a first click or key press anywhere if it blocks
  autoplay). Boss levels play level music until the boss comes on screen, then the boss track **(owner)**.
- Special-level hazard sounds (belts, beams, trains, asteroids, quantum walls...) are positional: silent far
  away, louder as you approach, at most 70% of their earlier loudness **(owner)**. The train rumble loops while a
  train is moving **(owner)**. Robot sounds fade with distance too (choice). Death sounds by kind **(owner)**: a hit
  plays one of three at random: the old pack (the three death clips together, then the bright "snd_metal_smash"
  clink repeating as the parts scatter, 0.5-1.3 s in), or one of two `playerDeathCrash` clips. A power-down plays one
  of three `playerDeathShutdown` clips. Its own fire plays `playerDeathBurn`: "INCINERATE" (`deathBurn` #1)
  **(owner: "it's perfect")**, played at its own pitch, without the usual small random variation (choice). Sounds with several variants pick one
  at random, equal odds, no order **(owner)**. The three death clips play together, levelled to the same loudness
  **(owner)**. Conveyor arrows scroll smoothly at the belt's real speed **(owner)**. Credits go in CREDITS.md.
- Robot melee: a swing sound every time an attack starts and a hit sound only when it lands **(owner)**. The
  charger's rev is cut the instant the dash starts, then a dash sound **(owner)**. A splitter plays its split sound
  once per robot spawned, in quick succession **(owner)**. Each boss fight plays one of three boss tracks at random
  **(owner)**. The conveyor belt is very quiet and positional **(owner)**.
- Level music by type **(owner, 2026-12-16)**: Space Station levels keep `musicLevel`; every special type has its
  own track, picked from the musicPool set: ice #1 "Synth ambient theme" (Projecteur), conveyor #28 "The Gears of
  Progress" (section31), teleport #7 "Synth Wave by Alex" (Pro Sensory), quantum #6 "Cyberpunk Moonlight Sonata"
  (Joth), laser #13 "Space City" (MintoDog), water #9 "Underwater Theme" (CleytonKauffman), asteroid #20 "Long Road"
  (oglsdl), train #19 "Midnight Drive" (congusbongus), toxic #16 "Night Prowler" (section31). Cleaned up, all as loud
  as each other and as `musicLevel` **(owner: the same intensity)**: choice: integrated loudness (ITU-R BS.1770-4),
  -16 LUFS for level music; the menu and the three boss tracks sit about 1 LU louder, the boss tracks matched to each
  other (musicBoss3 used to be 4 LU louder). They loop seamlessly **(owner)**; choice: on their own bar grid, an intro
  plays once and the rest loops (src/assets/music/loops.json), made by `scripts/audio/level_music.py`. The old shared
  special-level track (musicLevel2) is retired. Choice: the game's audio runs at 44.1 kHz, the rate of every music
  file, so no track is resampled while it plays (on a 48 kHz device that smeared the last fraction of a millisecond
  right at the loop point); the browser converts the mix for the device. The main menu song is still to pick from the
  pool **(owner)**. The picker's musicLoops set has each track's join (8 s either side) to listen to.
- Asteroids and the Meteor Caller's meteors hit the ground with the Golden Flame's blast sound **(owner,
  2026-12-16)** (asteroids positional, out to 12 tiles). An Echo Bomb's second burst plays the bomb's blast softer and
  a little higher (choice).

## Desktop app (PC)

- Electron **(owner: "if you think it's the best decision")**: the web build in a desktop window, as Vampire Survivors
  shipped. The game is served from its own files at `app://bombernova/`, with no internet access and no Node in the
  page (sandboxed, a content security policy); it reaches the app only through a small bridge (save files, display
  mode, quit, Steam status). Debug switches (`?debug=1`, `?level=N`, `?unlock=1`) never reach a packaged build.
- Saves (choice): one JSON file per Steam account in the app's data folder,
  `%APPDATA%\Bombernova\saves\<steam id>\progress.json` (`local` instead of the id without Steam): the
  folder Steam Cloud will sync (Auto-Cloud, set up on the Steamworks site).
  Written atomically with the previous version kept as a backup; a damaged file falls back to it. The first time a
  Steam account starts with no save, it takes over the one made without Steam. Display settings stay on the machine
  (`display.json`: a Steam Deck and a desktop want different ones).
- Display (choice): fullscreen (borderless) by default; F11 or Alt+Enter switch, as does Settings > General; the
  window's size, place and maximised state are remembered; never smaller than 1024 x 576.
- Choice: the level pauses when the window loses focus (Alt+Tab), as PC games do; one copy of the game at a time;
  a log file in the data folder (`logs/main.log`); a page that crashes reloads (the save is on disk).
- Steam through steamworks-ffi-node (choice: maintained, and covers lobbies, P2P networking, leaderboards,
  achievements, cloud and Steam Input; steamworks.js was last updated in 2024). Valve's Steamworks SDK files go in
  `steamworks_sdk/` (from the partner site, git-ignored); until they are there, or without Steam running, the game
  runs normally without Steam. App ID 480 (Valve's test app) until the real one exists **(owner: it comes later)**;
  with the real ID, a packaged game started outside Steam restarts through Steam.
- Builds: `npm run desktop` (the built game in the app), `npm run desktop:dev` (the Vite dev server with hot reload),
  `npm run dist:win` (release/win-unpacked/, the folder Steam ships; no installer). The app icon
  (build-resources/icon.png, from /dev/icon.html: the game's lit bomb on a nova burst) is a placeholder (choice).

## Game modes (owner, 2026-12-15)

Built so far: the menus, the Battle and Survival setups (saved with the progress), several cadets in one level, the
co-op campaign on one screen, Battle and Survival (below), on one PC and online. Still to come: the co-op campaign
online, then Steam achievements, leaderboards and Steam Deck checks.

How several cadets share a level (built 2026-12-16): every cadet has its own upgrades, input and bombs; the simulation
steps on everyone's inputs alone, so peers that swap inputs stay in step (online play: see Netcode below). Robots and bosses go for the nearest cadet that is up; robots
wake when any view shows them (with the screen split, not in the part between the halves). Choice: cadets walk through
each other.

Co-op on one screen (built 2026-12-16):
- The lobby (PLAY CO-OP > SAME SCREEN): press A on a controller, or a keyboard set's bomb key, to take the next seat;
  press it again when ready, and once everyone (two or more) is, the game starts after a 3-second countdown (choice).
  B, or the keyboard set's pause key, leaves the seat (with nobody seated, it goes back); a controller unplugged in the
  lobby gives up its seat; START with the mouse starts at once. Suits go by seat (owner's colours). Choice: player 2's
  default keys are the arrows, / or Num 0 to bomb (Enter until chat took it, 2026-12-29: an older save's Enter moves to /), Right Shift / Num 1 for the special and Backspace / Num . to
  pause, so player 1 keeps WASD, Space, Q and Esc; with both on the keyboard, a key in player 2's set is player 2's. Settings > Controls > KEYS FOR switches between the two sets. Controllers remap
  through Steam Input, each one its own way (choice: as before, no in-game controller remapping).
- One save on one PC (choice): everyone plays with this save's upgrades and specials, the scraps go to it, a found
  hidden upgrade reaches every cadet at once, and the session goes on through levels, the map and the Gear Shop until
  the players go back to the campaign screen. Anyone's pause key pauses. The top bar shows every player's tag (in their
  suit's colour) over their HP; in a quarter-screen each view has its player's tag, the fourth one OVERVIEW. A
  controller that comes unplugged stops the game with a card until it, or any free controller, presses A (that
  controller then belongs to the player). Sounds are heard from the nearest cadet that is up; the music stops only when
  nobody is left playing.
- High scores **(owner, 2026-12-29)**: every level keeps its best co-op score, and they add up to one campaign score
  **(owner)**. Fewer deaths always score higher; the time decides between runs with as many **(owner)**. A death is a
  cadet dying for good, each one counted, also when the team still wins or all fall together; being downed and revived is
  none **(owner)**. Choices: no deaths 5,000 to 10,000, one 3,333 to 5,000, two 2,500 to 3,333 and so on, the time of the
  clear placing it in the band (half way at 2.5 s for each column of the arena); deaths add up from the first try until
  the level is cleared and are saved as they happen, so RESTART and QUIT don't take them back; a replay counts its own
  and can only improve the best; softcore and hardcore apart, hardcore's bests outliving a fallen run; the testing cheat
  and brackets set none. The result card shows the score (NEW HIGH SCORE! or the best), a lost level the deaths so far,
  the level map the best of the level pointed at; all of them are in the Hall of Fame.
- Downed cadets (choices on the owner's rules): a teammate within 1.6 tiles (the 8 cells around) revives; with nobody
  there the revive drains back as fast as it filled and the bleed-out runs, and while someone is reviving the bleed-out
  waits (Borderlands). A revived cadet comes back with 40% HP, can't be hurt for 1.5 s, gets 30% of a tank of air if it
  drowned and is moved beside anything that closed over it. A downed cadet can't be hurt and robots leave it alone. Over
  the wreck: a medic cross whose ring fills cyan as it is revived, inside a red ring running down to the bleed-out
  (blinking in the last 3 s); now and then a spark. The wreck slumps at the knees and bends at the waist, its lights dim
  and sputtering; revived, it gets up the same way; bled out, its death starts from the slump. The cursed portal gets
  co-op's extra HP too (choice).

Battle (built 2026-12-16; choices on the owner's rules):
- The arena is made like a campaign level 31 columns wide, laid out as the level type's simplest version (no gates
  across it), a little busier with bricks (72%). Water, Classic and Escalating alike, is the first version with air
  bubbles (level 50's 60 s tank; choice, 2026-12-17: a round has no end, so the tank needs somewhere to refill), with a
  bubble every 7-9 columns (choice: they are fought over; two to an arena got bots drowned), and the oxygen bar under
  the top bar for the people playing, every cadet's own tank a thin strip on its seat. No room sealed off behind steel
  with only a teleport pad in (choice: nobody else could get at whoever went in); no pad on or beside a start (it moves
  to open floor away from every start), and a laser beam running through a start's cells goes, all of it (its
  emitters become steel). Cadets start in the corners, then the middle of each edge; each start spot and the two
  cells beside it are clear and safe. A new arena every round; RANDOM picks a new type every round.
- Everyone starts with one bomb, flames two tiles out and the campaign's base speed; power-ups take you to as many bombs
  and as long flames as you pick up **(owner, 2026-12-18: uncapped; they stopped at 8 bombs and flames 9 out)**, and up
  to speed 9 **(owner: the cap up 50%, from double the base speed, 6)**, +0.5 a speed-up. Of the basic power-ups, bombs
  and flames are 40% each, speed 20%. Specials: Remote Control, Line Bombs, Echo Bombs, Kick, Wall Passer, Piercing and
  Golden Flame, and the curse, all equally likely. What a brick holds is settled as it breaks: no special one until 30%
  of the arena's bricks are broken, and each special one turns up once a round at most **(owner, 2026-12-17)** (choice:
  the curse counts as one too). Power-ups stack **(owner, 2026-12-17)**: a cadet keeps every special it picks up, Line
  Bombs, Remote Control and Echo Bombs at once (a line of remote bombs that echo), each at its full power, level 5 of 5
  **(owner, 2026-12-17; it was 2)**: Line Bombs lay every bomb you have, Piercing goes through 6 bricks, every bomb is
  golden with Golden Flame **(owner, 2026-12-17: 100% in Battle)**, Wall Passer keeps full speed in a brick, remote
  bombs wait 8 s (bots with Golden Flame plan every bomb as golden, flames to the walls). A cadet who goes down has its
  power-ups scatter over the arena 3 s later, as in Atomic Bomberman **(owner, 2026-12-17)**: choice: everything it
  picked up that did something (a basic one taken at its top doesn't count, the curse never does), each flying in 0.8 s
  from where it went down to an open cell picked at random (no bomb, power-up, cadet, flame, falling steel or deadly
  floor, nor a power-up sliding onto it on a belt). Power-ups never lie on top of one another **(owner, 2026-12-18)**:
  on a belt each keeps a cell behind the one ahead, and a train pushes one onto a free cell. Flames burn power-ups left
  lying in them (not in the blast that freed them). Anything that hurts kills: toxic sludge, laser beams, trains and
  meteors too.
- The curse (the classic skull): for 15 s one of six troubles, at random: half speed, too fast, tiny flames, no bombs,
  dropping bombs wherever it goes, reversed controls. A cursed cadet who touches another passes it on (and can't catch
  it straight back for 2 s).
- A round ends 1.5 s after only one side is left (a draw if the last ones go down too); a card shows the winner and the
  cups, then the next round starts in 4 s (or on a press); the first side to N wins the match: REMATCH, SETUP or MAIN
  MENU. Pause: RESTART MATCH, SETTINGS, MATCH SETUP, QUIT (no Gear Shop). Every flame hurts everyone, teammates too;
  teams show as a ring at the cadets' feet. Sudden death: a block every 0.15 s, its cell marked 0.75 s before it lands,
  ring by ring until the whole arena is steel, so a round always ends (about a minute after 3:00). Escalating hazards
  grow from the type's first campaign level to level 149's version by 3:00. The arena grows with them **(owner, 2026-12-18:
  "extra train tracks do not spawn", nor black ice or more quantum walls)**, Battle and Survival alike: as the hazards
  reach a level, the arena gains what that level has more of, by the campaign's own numbers: black ice patches (from
  level 50), quantum walls (40% of the steel growing to 60%), laser beams (2 + 3 + one per 30 columns), a teleport pad
  pair more, four toxic pools more and bigger, a third and a fourth train track (levels 62 and 70: the bottom row, then
  the top one). Choices: one thing at a time, its cells pulsing in its colour for 2 s before it lands (over bricks and
  walls too) with a shimmer, then its own sound, 3 s before the next; never on a cadet or a portal, never cutting part
  of the arena off; new rails and beams break the bricks on their way (dropping what they held) and rails take the
  steel off their row; black ice and sludge may lie under bricks; the full-height gates, rifts and moats and the later
  belt layouts stay out; nothing new once the walls close in. Bots keep off sludge and beams on their way. The
  asteroid whistle is lower the bigger the rock **(owner, 2026-12-18)**: choice: about 3 and 6 semitones down for 2x2
  and 3x3. It is played fast enough to end as the rock lands **(owner, 2026-12-19)**, and the landing has its own thud.
- No bot, Easy included, ever dies to a bomb of its own by itself **(owner, 2026-12-17: "Ever. If they get surprised
  by the player, that's okay")**: a way out it took can still be cut off by someone else's bomb, a kick or a curse
  passed on by touch, and that's all.
- Bots see what a player sees: every bomb's timer, chains (whose bomb stops whose flames), echoes to come and the
  bricks they will burn through, bricks a blast breaks letting later flames through once they have crumbled (a blast
  in the very steps a brick goes is taken to get through), meteors and trains on their way, sudden death's falling
  steel (every level sees it coming; a cell the steel reaches more than 3 s after it gets there still counts as one to
  stand on for now, so the last of a round doesn't leave it nowhere to go); someone else's remote bomb may go off any
  moment, so they never stay in its reach. They time themselves from where they stand at their own speed (curses,
  sludge, bricks with Wall Passer), never step into a flame they can see coming, head only for cells no blast will
  reach, keep to the same way out while it still works (checked every step: a bomb laid since that takes away where
  it leads, or a way that has come to cross the curse, means a new one), line up on a cell before stepping into the
  next (never pressing into a corner) and think again when stuck. They lay a bomb only where they can get away with
  time to spare, worked out in full with the new bomb in (every chain it sets off, every brick it breaks for the
  blasts after it), standing still for that step so it lands where they worked it out; laid in sudden death, the
  way out must stay clear of the steel until well after the blast. Remote bombs are never set off in a step they lay
  one (it would be remote too). Easy thinks every 0.55 s, notices danger only when it next thinks (at once when a blast
  is less than 1.2 s off) and rarely hunts; Normal thinks every 0.3 s and hunts a third of the time. Hard **(owner,
  2026-12-17: extremely smart, insanely hard to beat)** thinks every 0.1 s; it lays a bomb only when its way out still
  holds if an opponent near it lays one of their own where they stand or up to two steps away, and idles only where
  no opponent could catch it with a single bomb; it looks for the bomb that leaves an opponent no way out (where it
  stands or up to three steps away) and closes in on the others; it sets off remote bombs on a foe in the blast when
  clear of every chain and echo (Normal too). Every bot leaves the curse lying, keeps off cursed cadets (when fleeing
  too, if there is another way), and when cursed turns reversed controls the right way round; with Dropping Bombs it
  moves only to get out of the way, by a way out worked out with where each bomb will drop (one comes back the moment
  its blast starts) and ending where none falls; Hard runs after someone to pass any other curse on. They hold fire
  when a teammate is in the blast. Boxed in with no way out, they go to where the fire comes last, of those cells the
  one nearest to safety, and run on for it to the last moment even when they won't make it **(owner, 2026-12-29: they
  just stopped)**; with nowhere better they go back and forth (choice; not with Dropping Bombs). All of it runs from the world's own random numbers, so online peers will see the same bots.
- Every level type (owner, 2026-12-17: look at each one carefully): bots see a bomb on the move where it will be,
  riding a belt or kicked, cell by cell (it goes off where it is by then, rides into flames still burning and goes off
  there, and is in the way of the cells it gets to); a meteor landing on a bomb, a train running over one (the next
  train on every track is known well before it shows), a quantum wall coming back on one or a laser beam it lies in
  set it off sooner; a quantum wall gone by the time a bomb goes off lets its flames by; a meteor's shockwave that
  would throw them into fire or deadly floor counts as fire. They never stay on a belt (it carries them off), and lay a
  bomb only standing still in a step that keeps them on their cell. On ice they steer their slide (pressing against it
  to brake in time), count a cell reached once lined up for the next step, allow for getting going and turning, keep
  further from fire and want more to spare. They keep off teleport pads (one stepped on unawares threw them somewhere
  they hadn't looked). In water they go for air once what is left is twice the way to a bubble plus 40% of a tank,
  keep to the same bubble while dodging, prefer one no opponent is waiting by, blast their way to one through bricks
  in time, and stay in it until nearly full; stuck for a way, they wait rather than wander off. With half a tank or
  less, one fleeing a blast flees into air when it safely can (2026-12-18: with no caps on bombs and flames, long
  blasts kept bots dodging under water until they drowned; over 144 water rounds of four bots, every level, Classic
  and Escalating, 8 drowned, against 26 before). Measured 2026-12-17
  over bot-only rounds of 240 s, four Hard bots, 5 seeds a type, Classic and Escalating: no own-bomb deaths on ice,
  belts or teleport arenas (16 of 16 deaths were their own on ice before), none to pads, drowning 0 in Classic water
  and 1 in 24 bots at the hardest Escalating water; what is left is mostly a way out cut off by someone else's bomb.
- Measured over bot-only
  rounds (2026-12-17): alone, 0 own-bomb deaths in 180 two-minute rounds (60 per level) and 0 in 40 openings of four
  Hard bots; four at a time, over 240 rounds of every mix, each own-bomb death replayed with the others frozen from
  the moment the bomb was laid: none happen (every one was someone else's doing). With sudden death on, Hard against
  three Easy bots wins 8 of 20 rounds, loses 1 and draws 11 (careful bots last until the steel gets everyone);
  against three Normal ones it wins 6, Normal 7, 7 draws.
- Same screen: setup seats 2 to 8 can be PLAYER (a friend on this PC); with more than one person, START opens the
  lobby, a seat for each in their slot's colour. The HUD shows each cadet's tag (P1, CPU) and cups, and the round's
  clock.

Survival (built 2026-12-16; choices on the owner's rules):
- START SURVIVAL plays alone; WITH FRIENDS opens the lobby (2 to 4). The arena is made like Battle's, 45 columns wide,
  with three quarters of the bricks **(owner, 2026-12-17: half at first, so the fight is with the robots, not the
  bricks; then a quarter more; which ones go is random)**. The cadets start anywhere in the arena, at random **(owner,
  2026-12-17; it was the middle)**, side by side (choice: any open cell no hazard runs over, picked by the run's seed,
  with the bricks cleared two cells out each way and, if that still leaves no way out of a first bomb's flames within
  4 steps, the bricks on the way out too: about 1 run in 150). Everyone starts as the campaign's base cadet (no Gear
  Shop upgrades), so every run's time means the same. No scraps for the campaign.
- Two portals open at the start, at least 12 cells from the cadets; another every 75 s, up to 6. Each sends out a robot
  every 7 s at first, every 2.5 s from pace 90; at most 6 robots are out at once, one more every 6 of pace and a quarter
  more for each extra player; the pace is 1 + t / 5 s (choice, 2026-12-17: it kept the clock it had, so the robots
  growing more slowly doesn't also slow the start). Out of a portal, every robot comes for the nearest cadet, wherever
  it is, on screen or off **(owner, 2026-12-18: "after all, it's survival"; they locked on only within a few tiles and
  wandered otherwise, so you had to go and find them)**, dodging blasts as before. Every portal has a clear way to the
  cadets **(owner, 2026-12-18)**: one that opens walled in by bricks breaks those on its way out to where the cadets can
  walk (choice: the way through the fewest bricks; what they hid goes into other bricks). The robots that come out are
  the campaign's level 1 + t / 8 s **(owner, 2026-12-17: one level every 8 s, it was 5; they grew too strong too fast
  for the few power-ups you have by then)**: its kinds, HP, damage, speed and wits; past level 150 they keep growing on
  the same curves (speed tops out at 1.9 times).
- Difficulty **(owner, 2026-12-17)**: Easy, Normal or Hard on the setup (Normal by default). Easy: the robots grow a
  level every 10 s; Normal: 8 s, as above; Hard: 6 s. The bricks hide as many basic power-ups on every difficulty as
  Easy did (1.5 times Normal's), and then 25% more **(owner, 2026-12-18: "clearing walls on hard is extremely
  pointless"; it was 50% more on Easy, 50% fewer on Hard)**: 26 alone, 23% of all the basic power (the specials in the
  bricks stay one of each kind).
- Remote Control does not turn up in the first 2 minutes of a run **(owner, 2026-12-18: by far the strongest special,
  it trivialised Survival when it came early)**: no robot drops it, and its brick broken sooner gives Echo Bombs or Line
  Bombs instead (choice).
- Maxed out **(owner, 2026-12-18)**: once nobody can grow an upgrade or a special any more (every cadet at its top, a
  special at level 5; choice: with friends, all of them), its copies lying about fizzle out, robots no longer drop that
  special and a brick hiding it gives another special of its kind (else any other; none left: a basic power-up).
- Void bots come with the robots past level 150 (above): 15:00 on Hard, 20:00 on Normal, 25:00 on Easy.
- Choice: Easy scores half, Hard half again; the setup describes each in
  words (owner, 2026-12-16: it gives no numbers on how the robots grow).
- No Wall Passer in Survival at all **(owner, 2026-12-17)**: neither the bricks nor the robots hand it out.
- Past the campaign's top (level 150) **(owner, 2026-12-17)**: void bots come out too, a few at first, as many as any
  other kind 50 levels on; and the robots keep getting faster, without end (their speed was held at 1.9 times).
  Overdrive **(owner: once they have peaked they must get ever faster, tougher and harder hitting; it got trivial for a
  very long time after maxing out; lasting past an hour should be close to impossible, however good you are)**: from
  10 levels past the campaign's top, or from the moment every cadet has topped out all its upgrades if that comes
  first (choice), each level more makes them 0.5% tougher and 0.4% harder hitting on top of the campaign's own growth,
  compounding, and 0.003 times faster. Choice, on Normal for a cadet who tops out at 8 minutes (level 61): a walker
  takes 2 maxed bombs at 20 minutes, 4 at 30, 8 at 40, 15 at 50 (by then one of its hits takes a maxed cadet's whole
  HP) and 25 at an hour, when it is 4.4 times as fast as at the start; Easy at an hour is about Normal at 47 minutes,
  Hard at 40 minutes about Normal at 52. A charger's dash hits whoever is in its way however fast it goes.
- Water, Classic and Escalating alike, is the first version with air bubbles: level 50's 60 s tank, a bubble every 7-9
  columns (choice, 2026-12-17; the owner ran out of air with none in sight: the arena was made like level 1, which has
  none), the oxygen bar under the top bar. No teleport room sealed off behind steel (the robots never follow anyone
  through a pad: it would be a place to sit out the run).
- A little over half (54.5%) of the destroyed robots drop a power-up, and never three in a row go without one
  (choice, 2026-12-17: it was 30%, and the owner killed ten robots for nothing; half until 2026-12-18). Each extra
  player brings 50% more **(owner)**: with three or more every robot drops one, with four now and then two. A drop is
  a campaign upgrade some cadet can still grow (damage and HP 32% each, range, speed and bombs 12% each; none wasted
  on an upgrade everyone has topped out), or 12% of the time a special (any of the 12) **(owner, 2026-12-18: more of
  them now that each levels by itself, so they top out about when they did, and a run meets more different ones; it
  was 4%)**. Choice: topping out every special takes about three times the specials that topping out every kind did
  (115 against 38, modelled), so three times the share; the drop chance rose with it so the upgrades come as before
  (the same with three or more players; with fewer, the never-three-in-a-row rule fills in less, so 1% fewer for two
  and 3% fewer alone). Once nobody can grow any more, only the specials still drop.
- Power-ups never lie on top of one another **(owner, 2026-12-18)**: a robot destroyed where one lies drops its own
  on the nearest free cell, hopping out of the wreck to it (choice: open floor with no power-up or bomb, the way a
  cadet walks from there, one of the nearest at random). A phantom destroyed inside a brick drops it outside the brick
  (it went into the brick, out of reach, and the brick's own power-up came out on top of it). On a belt a power-up
  keeps a cell behind the one ahead, and none is dropped onto a cell another is sliding onto (the two rode the belt
  round on top of each other); a train or a wall turning solid pushes one onto a free cell (Battle and the campaign
  alike).
- The bricks hide power-ups too **(owner, 2026-12-17)**: breaking them all gives about 10-15% of all the basic power
  there is **(owner)**, and one special of each kind (Bomb Type, Movement, Flames, Utility), which one at random and only
  that one **(owner)**. Choice: a set number rather than a chance per brick, so every run gives the same: 12.5% of the
  pickups it takes to top every upgrade out (110: 40 of damage, 40 of HP, 10 each of range, speed and bombs). Alone
  that is 14 (5 damage, 5 HP, one each of range, speed and bombs and one more of those three: 12.7%), each in a brick
  of its own picked at random, about 1 brick in 16 (an arena has 175 to 255); 50% more for each extra player, as with
  the robots' drops **(owner's rule)**: 21, 28, 34. What a basic one turns out to be is settled as its brick breaks, one
  of those still hidden that some cadet can still grow. A portal opening breaks the bricks around it but frees
  nothing: what they hid goes into other bricks.
- The power comes from destroying robots, not from how strong they are by then **(owner, 2026-12-17)**: a drop is
  always worth the same, choice: two levels of damage or HP (80 levels each), one of range, speed or bombs (10 each),
  never past the Gear Shop's top level, so a cadet who destroys a robot every two or three seconds tops out around
  the 8-minute mark and one who destroys more gets there sooner. HP picked up heals as much as it adds. Specials stack
  as in Battle **(owner, 2026-12-17)**: every one picked up is kept, several of a kind at once (Remote Control, Line
  Bombs and Echo Bombs together). Each levels by itself **(owner, 2026-12-18: they shared their kind's level, so the
  right one found early made a run much easier)**: the first of a special starts at the bottom and each one more of
  the same special takes it a level up, to 5; two Lingering Flames and a Golden Flame are Lingering Flame at level 1
  and Golden Flame at 0.
- A score **(owner, 2026-12-17: robots destroyed and power-ups were not enough; robots should give more and more, so it
  shows how far someone got)**: every robot destroyed scores its points times the level the robots have reached (choice:
  half its kind's base HP: a walker or a laser bot 10, a hunter 16, a charger 14, a phantom 12, a kicker 15, a mini 5;
  so a walker is worth 10 at the start and 760 at ten minutes), half again with Escalating hazards (choice: they make
  lasting harder). The points float up off the wreck; the top bar shows the score right of the robots destroyed.
- Scoreboards **(owner, 2026-12-17)**: one for every level type, the plain arena too, and one of them all, the ten best
  scores each; solo and co-op apart (owner, 2026-12-16, for the leaderboards: kept here too). Each line: the score,
  the level type (on the board of them all), Classic or Escalating, how long it lasted, robots destroyed, players
  (co-op), the difficulty and the day. SCOREBOARDS on the setup (BOARD and PLAYERS to pick), SCORES on the card; the setup shows the
  high score for the level type picked. Kept with the save; Steam leaderboards can carry the same boards later.
- The run ends when everyone is down (a downed cadet never bleeds out). The card: the SCORE, NEW HIGH SCORE! (or the
  board's best), where it came on its level type's board and on the board of them all (#3 ON WATER LEVEL · #7 OF ALL),
  how long it lasted (the longest time is still kept per level type, solo and co-op apart), robots destroyed and
  power-ups; AGAIN, SCORES, SETUP or MAIN MENU. The HUD shows the time in the middle, the robots destroyed and the
  score. Pause: RESTART, SETTINGS, SURVIVAL SETUP, QUIT. Escalating hazards grow from the type's first campaign level to
  level 149's version by 500 s on Normal; they keep pace with the robots on Easy and Hard (625 s and 375 s, as the
  robots grow a level every 10 / 8 / 6 s; choice, after the owner saw the setup say 500 s whatever the difficulty). A
  level type with none is called the PLAIN ARENA in Survival and Battle (choice, 2026-12-17: CLASSIC ARENA read like the
  Classic hazards).

- Online play: Steam lobbies (friends join from the friends list, by invite, or with a lobby code: all three, owner),
  random players through Quick Match, and Steam's relayed peer-to-peer networking. When the host leaves, the next
  player takes over and the match goes on **(owner: very important, even though it is more work)**.
- Netcode **(owner, 2026-12-18: desync and delay kept to a minimum; "you take the decisions")**. Choices:
  - Rollback netcode, the way GGPO and today's fighting games do it, rather than lockstep (lockstep makes everyone's
    own moves wait for the slowest player's ping). Every PC runs the whole game from everyone's inputs; only inputs
    cross the network (about 50 bytes a frame to each player). Your own input counts after a short delay: 1 frame
    on a good connection, up to 3 (50 ms) on a far one, from the ping (choice: past 3 it starts to be felt). Another
    player's input that hasn't come yet is guessed (they keep doing what they were doing); when the real one comes
    and differs, the game goes back to that frame and plays every frame since again, at once, before the screen is
    drawn, so you never see the wrong guess for more than a frame or two. It guesses at most 10 frames (167 ms) ahead
    of the last frame it has everyone's input for; beyond that it waits ("waiting for" the player whose inputs are
    late).
  - No desync: the game runs the same bit for bit on every PC (it uses no clocks or randomness of its own; the
    lobby makes sure everyone has the same version). A checksum of the whole game every half second proves it; a
    PC that ever fell out of step would be given the host's game at once (resync).
  - Each PC sends its inputs straight to every other one (choice: nobody's moves go through the host, a detour);
    when two players can't reach each other, the host passes their inputs on.
  - The clocks are kept level: a PC that runs ahead slows down by up to 10% until it is level (choice: GGPO waits
    whole frames, a visible hitch).
  - Nobody is ever replaced for standing still **(owner, 2026-12-18: "AFK players should never be replaced or kicked
    by bots")**: an idle player's PC sends its inputs like any other. The host keeps a seat schedule, the same on
    every PC: who plays each seat from which frame.
    - A PC that goes quiet (its connection drops, the window freezes) is waited for 3 s (the HUD says "WAITING FOR",
      counting down), then the match goes on with that cadet standing and waiting for its player, nothing pressed
      (choice: 3 s covers most connection blips; never a bot); the moment their PC is heard again the host sends it
      the game as it is, and once it has taken it, its cadet is theirs again (from a frame a third of a second on, so
      every PC has the word first). The others are told ("ALICE LOST CONNECTION: THEIR CADET WAITS FOR THEM", "ALICE
      IS BACK"), and the waiting cadet's tag says NO SIGNAL. The lobby keeps them too (45 s, or until Steam says they
      left the lobby; during a match, never).
    - Only a player who leaves the match on purpose (LEAVE MATCH, QUIT, closing the game) is played by a Normal bot,
      from a frame the host settles, the same on every PC.
    - The game never waits for inputs that can't change anything (choice): a cadet out of the round, a seat a bot
      plays this round (a newcomer's, before their round), the card between rounds. A dead player's hitching PC holds
      nobody up.
  - When the host goes quiet or leaves, the next player in line takes over (a new "term", so an old host coming back
    finds the new one in charge and takes its game). A PC that hears nobody else may be the one cut off, so it waits
    for the host instead of starting a game of its own, unless the host has been gone 15 s, said it was leaving, or
    Steam closed its connection (choice: with two players, either could be the one cut off; this keeps one game).
  - Someone who joins a match already on watches the round, in step, and plays from the next one **(owner,
    2026-12-18: "a match is on, you have to wait" is out)**, in the first bot's seat (or a new seat, up to eight); a
    player who left and comes back gets their own seat again if a bot still has it. Choice: the round being played
    stays as it began (its bots and tags); the seat changes hands at the next round.
  - Packets from other players are never trusted: anything malformed is dropped; only the host may say who plays
    what or pass on another player's inputs, and only someone in the match may take over as host.
  - A frame played again doesn't play its sounds and effects again (nor one a frame or two off, when a late input
    moved it); what is drawn from the game's state corrects itself. A cadet a late input moved glides over to
    where it really is (most of the way in 60 ms) instead of jumping: the roll back says exactly how far it moved
    each one, so a cadet's own walk and teleport pads are never smoothed.
  - Minimised or behind another window, the game keeps the lobby and the match going (nothing pressed while you're
    away), so the others never wait for you: the desktop app doesn't slow its timers in the background, and a browser
    tab (testing) ticks from a worker's timer, which browsers don't slow either. A window that comes back to the
    front restarts the music it should be playing if it missed the change. A desync, should one ever happen, goes in
    the log file.
  - Measured with 2 players and 6 Hard bots, 100 ms apart: a screen frame costs about 0.6 ms (p99 5 ms), roll backs
    included; one frame in 3,500 went over 16.7 ms on the dev PC (bots' planning is the cost: the first thing to make
    cheaper for the Steam Deck).
  - Measured on the dev PC: a Battle step with 8 bots 0.25 ms (rarely 3), a copy of the game 0.13 ms, putting one
    back 0.19 ms, a checksum 0.13 ms; the whole game as text (for a resync) 17 KB. So a roll back of 10 frames costs
    about 3 ms.
  - Built and tested on a pretend network (src/net: 1 to 8 players, delay, jitter, lost, doubled and reordered
    packets, a clock running fast, players leaving, the host leaving twice, a broken link, a forced desync, an idle
    player, a frozen window, a frozen host, a line between two players down a while, a newcomer mid-match): every PC
    ends up with exactly the game the players' real inputs make, and in a real browser (two windows, one frozen).
- Online Battle (built 2026-12-18; Steam's networking still to come, it needs the Steamworks SDK): BATTLE > ONLINE
  PLAY. HOST A LOBBY gives a lobby code, shown big at the top of the lobby with COPY **(owner, 2026-12-18: make it
  obvious)**; JOIN WITH A CODE types it in (or pastes it; codes have no O, 0, I or 1). The host waits for people to
  join and starts when everyone is in **(owner: "like in any game ever")**: START is never where a key press lands
  first, and starting alone asks first (START WITH BOTS / WAIT FOR PLAYERS; Enter starts, since START was pressed on
  purpose). A seat the host gives a bot turns START on at once **(owner, 2026-12-18: it stayed off, so a match with only
  bots couldn't start)**. The others' screens say WAITING FOR (the
  host) TO START THE MATCH. The lobby lists everyone in the order they came
  (the host first, with each one's ping) and the host's rules: arena, hazards, rounds, sudden death, teams, the two
  power-up sliders, and a bot or nothing for each seat no player took (choice: the host's rules are kept as their
  Battle setup). Players take the first seats in that order, each in the suit they wear from Cosmetics (owner: two
  who wear the same colour both keep it). START BATTLE takes everyone in. Choices:
  - Rounds go on by themselves: the card between rounds counts down the game's own 4 s, so the next round starts on
    the same frame on every PC; it comes up only once its frame is certain (no card from a guess). Each round opens
    with the game's own 1.5 s count (ROUND n, then GO!) in which nobody moves, the bots neither **(owner, 2026-12-18:
    the bots started before the players could)**. Once the match is won: BACK TO LOBBY (the host can start the next
    one) or MAIN MENU.
  - Nothing pauses online: the pause key opens a menu (RESUME, SETTINGS, LEAVE MATCH, QUIT TO MAIN MENU) while the
    match goes on and your cadet stands still. Leaving puts a bot in your seat for the rest of the match.
  - The top bar shows the worst ping (green, yellow over 110 ms, red over 200 ms); after a quarter second of waiting,
    "WAITING FOR" whoever's inputs are late.
  - A lobby refuses another version of the game (the build's commit must match: a different simulation would drift)
    and a ninth player; when the host leaves the lobby (or goes quiet 6 s with no match on), the next one who came is
    host; one lost a while is let back in, not thrown out. During a match the match's host runs the lobby. A host who
    leaves the match goes back to the lobby while the others play on (JOIN THE MATCH takes them back in).
  - Chat (built 2026-12-29) **(owner)**: in every lobby (online, and SAME SCREEN) and in every game, playing alone too;
    messages at the bottom left. Enter opens it (Settings > Controls > Chat changes the key; Y on a controller, choice),
    Enter sends, Esc closes. Nothing pauses, playing alone either **(owner)**; while you type your keys move no cadet
    (controllers on the same PC play on). In a lobby Enter is the chat and Space still presses buttons; on a dialog, a
    pause menu or a result card Enter presses the button as before (online a round's card never takes the chat's key).
    Choices: messages of up to 120 characters; in game each shows for 9 s, and fades while a cadet is near them.
    - Muting **(owner: "very trivial and easy")**: one click on a player's name in the chat; Tab with the chat open for
      whoever spoke last; or MUTE beside them in the lobby. The same again hears them again. Their earlier messages go
      too, they aren't told, and they stay muted the next time you meet (choice: kept in the save by Steam ID, 200 at most).
    - Bad words are starred out **(owner)**, dressed up ones too (sh1t, f u c k), in English and the commonest of some
      other languages. Spam limit **(owner)**: 4 messages at once, then one every 2.5 s, the same one at most twice in 20 s
      (choice). Both are applied again to whatever comes in, so a changed game can't get past them.
    - Alone, or with friends on one PC, a message will be able to be a cheat **(owner)**: which ones comes later
      (CHAT_CHEATS in src/game/cheat.ts, empty for now).
  - Testing without Steam: with ?debug=1 the same lobby joins windows of the game on one PC (two windows side by
    side are easiest; tabs work too, a background tab keeps ticking); add
    ?netlag=60&netjitter=20&netloss=0.03 for a bad pretend network. Measured that way (about 190 ms round trip):
    2 frames of input delay, roll backs of at most 4 frames, every checksum the same on both.
- Over Steam (built 2026-12-18, tested against a pretend Steam: it needs the Steamworks SDK files and a Steam
  login to run for real). Choices:
  - A lobby is a public Steam lobby carrying the game's marker, the build and the code: JOIN WITH A CODE searches the
    whole world for it; friends see "Join Game" in their friends list, and INVITE FRIENDS opens Steam's invite window
    (anyone in the lobby can invite). An invite accepted, or "Join Game", opens online play and joins from any screen
    (the game started by an invite joins as soon as it has loaded), except in the middle of an online match.
  - Every member connects to every other one over Steam's relays (Valve's servers carry the packets: nobody's IP
    address is shown to anyone); the one with the lower Steam ID starts the connection; only members of our lobby
    are let in. Inputs go unreliable and at once, everything else reliable and at once. The desktop app hands what
    comes in to the game every 2 ms, and the game's messages of a frame go out in one batch.
  - QUICK MATCH joins the nearest open Quick Match lobby of the same build with room, or makes one for others to find.
    It starts by itself 40 s after the lobby opens once someone else is in, bots filling the empty seats up to four
    (owner: "Quick Match fills empty seats with bots after a while, and players can choose to wait longer for
    people"): WAIT LONGER adds 30 s, START NOW starts at once. Newcomers join a match that's on (from its next round).
  - Lobby codes are one lobby's alone **(owner asked how)**: hosting first searches Steam for an open lobby of the game
    (any version) with that code, and picks another code if there is one; once its lobby is made it searches again,
    in case another was made with the same code at the very same moment, and the older lobby keeps it (the newer one
    picks another). Six letters and digits from 32 make about a billion codes, so a clash is all but never, and never
    lasts.
  Still to come: the co-op campaign online.
- Online Survival (built 2026-12-29) **(owner)**: SURVIVAL > ONLINE PLAY, the same lobbies (host, code, invites, Quick
  Match, chat) for up to 4 cadets, one run, ending when nobody is left up. Choices:
  - The host's rules are arena, hazards and difficulty. The run opens with the game's own 1.5 s count, as in Battle.
  - Each player's screen follows, and listens from, their own cadet; once theirs is out of it, a teammate's who is up.
    Names are over the cadets and in the top bar; a teammate off the screen has an arrow at its edge in their colour,
    red with DOWN while they need bringing back (the same 5 s beside them as on one PC).
  - Leaving takes your cadet with you: it powers down, and no bot plays it. Come back and it is down where it fell,
    for a teammate to bring back.
  - Someone new drops into a run that's on beside a teammate, with the upgrades and specials of the weakest cadet up and
    a moment of safety. A dropped connection leaves your cadet standing, waiting for you.
  - The end card leads BACK TO LOBBY or to the MAIN MENU. The score goes on each player's own co-op scoreboard, if
    they were in the run from its start.
- Ranked and Casual (built 2026-12-29) **(owner)**: ONLINE PLAY offers RANKED and CASUAL against random players, and
  below them HOST A LOBBY and JOIN WITH A CODE for friends, always casual. CASUAL is Quick Match as before.
  - Ranked is for **Nova Rating (owner's name)**, one number each for Battle and Survival, in the tiers **Spark, Ember, Blaze,
    Inferno and Supernova (owner)**. Choices: everyone starts at 1000 (Ember); Ember from 900, Blaze 1100, Inferno 1300,
    Supernova 1500; the first ten games move it faster (48 at most a game, then 28).
  - Battle is rated by where you finish against how strong the others are; Survival by the team's score against the one
    expected at its rating (20,000 for two at 1000, twice that for every 150 more; choice, to tune with real play).
  - The rules are always the same (choice): 2 to 4 people; Battle: free for all, random arena, first to 3 rounds, sudden
    death, the default power-ups; Survival: random arena, Escalating, Normal.
  - No bots, and nobody comes in once it has started **(owner)**. Leaving is last place, and your cadet is out for the rest
    of the match; a dropped connection has 60 s to come back. The last one left has won. In Survival, leaving costs the
    whole step down, however the others do.
  - The search loosens the longer it takes **(owner: "so that the player gets to eventually play")**: within 50 of your
    rating, 100 after 15 s, 200 after 30 s, 400 after 50 s, anyone after 80 s, and from further away in the world too
    (choice). Whoever of the two has waited longer decides. The lobby starts 20 s after the second player, 3 s once full. Friends can't join a
    ranked lobby (no invites, friends list or code; choice: so nobody trades wins).
  - The end card shows the new rating as soon as the server has settled it, with PLAY AGAIN.
- The rating server (built 2026-12-29, not running anywhere yet) **(owner: "a small server is needed")**: server/, with how
  to run it in server/README.md. It believes a result only when the players' PCs agree on it, and sees for itself who
  dropped out. Until the game has its address, RANKED says OPENS AT RELEASE.
- Every match has its own number, carried by its messages: a goodbye from the match before can't be taken for the new
  one's. The lobby stays with its host when they are the first back from a match that's over.
- Co-op campaign: up to 4 cadets **(owner)**. Everyone plays the host's level; everyone keeps their scraps and found
  upgrades, but a clear only counts in a player's own save if they had reached that level **(owner)**. Upgrades are
  each player's own; everyone can visit the Gear Shop between levels **(owner)**. Robots and bosses get +50% HP per
  extra player **(owner)**. A downed cadet is revived by a teammate who stays by them for 5 seconds, Borderlands style;
  the level is lost when everyone is down **(owner)**. A downed cadet can't move or crawl; in the campaign it bleeds out
  after 10 seconds, every time (the time never gets shorter, unlike Borderlands) **(owner)**. In Survival a downed
  cadet never bleeds out, and Battle has no downed state at all **(owner)**. Downed, the cadet's wreck sits there
  powered down until it is revived **(owner)**; the campaign remembers what downed it, and when it bleeds out the wreck
  plays that death (a burn turns the wreck to ash, a hit bursts it apart, a power-down goes dark), the wreck pose
  leading into each death animation smoothly **(owner)**. Every flame hurts every player, teammates' too **(owner)**.
  Everyone gets the hidden upgrade and the boss special **(owner)**; the first one into the portal wins the level for
  everyone **(owner)**.
- Same screen on one PC, one controller each **(owner)**, for every mode; low priority **(owner)**. The camera, for
  levels wider than the screen **(owner, 2026-12-16)**: no zoom and no changed levels. While everyone fits on the
  screen it plays as usual. When a player heads off the shared view, the screen splits down the middle and each half
  follows its own player; the part of the level between them isn't shown, and as they come back together that hidden
  part shrinks until the halves join and the screen is whole again. (The moment it splits, the two halves together
  still show exactly the old view, so nothing jumps.) With 3 or more players the screen is split into separate
  smaller screens; with 4, four equal quarters **(owner, 2026-12-16)**; with 3, three of the quarters and the fourth
  showing a live overview of the whole level (proposed, owner: settled). In a quarter (half the screen's height) all
  17 rows show at half the tile size **(owner: fine for 3+)**. Controls: at most two players share one keyboard, each
  with their own set of keys in Settings; everyone else plays on a controller, and anyone may use a controller
  **(owner, 2026-12-16)**. Controllers (proposed, owner: "sounds good"): in the lobby each player joins by pressing A
  (a controller) or their bomb key (a keyboard set); a controller then belongs to that player until they leave with
  B; controller buttons are remappable per player; a disconnected controller pauses the game until it (or any free
  controller) presses A. Player colours **(owner, 2026-12-16)**: blue (player 1), yellow, red and orange in co-op;
  Battle adds green, purple, white and pink **(owner)**.
- Battle: up to 8 players **(owner)**; queue with friends, random players or against bots, and play each other
  **(owner)**. One-screen arenas with no scrolling, 31 x 17 cells with the edge walls **(owner)**. Level type: none or
  any special type **(owner)**, hazards Classic (the type at its simplest: only 1x1 meteors, the fewest train
  tracks...) or Escalating (they grow over the round along the campaign's own progression, up to the hardest campaign
  version after 3 minutes) **(owner, names too)**. No robots **(owner)**. Opponents are
  other players or bots that play like Atomic Bomberman's computer players, Easy / Normal / Hard **(owner)**. No
  upgrades: power-ups are found in bricks, flames kill instantly (no HP) **(owner)**. Basic power-ups (bombs, flame
  range, speed) are common, special ones rare; two sliders: the share of bricks with a power-up (50% by default) and
  the chance a power-up is upgraded to a special one (10% by default) **(owner)**. Special power-ups are the campaign
  specials that work in PvP, plus a curse **(owner; what each one does is decided later)**. Rounds: first to N
  (1, 2 of 3, 3 of 5, 4 of 7, 5 of 9) **(owner)**; choice: first to 3 by default. Rounds have no time limit by default
  **(owner)**; sudden death is off by default, and when it is on the walls close in from 3:00 **(owner)**. Choice: so
  there is no round time setting. Teams as players like, any split (1v7, 3v3, 3v4) **(owner)**; choice: up to four teams, every
  player for themselves when teams are off. Quick Match fills empty seats with bots after a while, and players can
  choose to wait longer for people **(owner)**. Choice: the default setup is you and three Normal bots; RANDOM is also a
  level type.
- Survival: choose the level type **(owner)** (choice: RANDOM too); last as long as you can. Robots come out of portals;
  over time more robot types, more base stats, better AI and more portals **(owner)**, about one campaign level stronger
  every 8 seconds (800 s feels like level 100) **(owner, 2026-12-17; it was 5)**, gradually; the setup screen doesn't
  give these numbers **(owner, 2026-12-16)**. Robots drop the power-ups: the campaign upgrades plus rare specials,
  balanced so players grow about as fast as the robots until they reach their peak (about the 8-minute mark), while the
  robots never stop growing **(owner)**. Player HP and flame damage apply **(owner)**; revives as in co-op, but a downed
  cadet never bleeds out **(owner)**. +50% power-ups for each extra player **(owner)**. The arena is 45 columns x 17
  rows **(owner: 17 rows everywhere)**. Hazards Classic or Escalating too **(owner, 2026-12-16)**: Escalating grows them
  up to the hardest campaign version after 500 seconds on Normal, when the players' power peaks **(owner)** (625 s on
  Easy, 375 s on Hard, with the robots: choice, 2026-12-18; the setup says which); choice: Escalating by default (the
  mode is about everything getting harder). Steam leaderboards for the time survived, per level type, solo and co-op
  **(owner)**.
- Launch with Steam achievements, cloud saves, rich presence and the Survival leaderboards **(owner)**.

## Out of scope for now (owner)

Story, skin shop.

export const ACT_NAMES = { 1: 'The Sewer', 2: 'The Warehouse', 3: 'The Lab', 4: 'The Gauntlet' };

/**
 * Which campaign layout the level ids refer to. BUMP IT whenever a level id
 * stops meaning the same level - a re-lay, an insertion, a reorder - because
 * two things key on the id and would silently cross the boundary:
 *
 *  - telemetry: runs are analysed by level id, and "L4" in the nine-level
 *    layout (Low Ceiling, zone + shield) and "L4" in this one (Drifter, a
 *    moving target) are different levels. Pooling them measures neither.
 *  - saved progress: a high score for the old L4 is not a score for the new one.
 *
 * 1 = the nine-level layout (2026-09-14 to 2026-09-19). Anything recorded
 *     before this field existed is layout 1.
 * 2 = the 12-level teaching/mixed layout (2026-09-19).
 * 3 = the spike teaching level inserted at id 5 (2026-09-20), which pushed
 *     every later level up by one - L5 was Both Ways and is now Soft Spot;
 *     the campaign is 13 levels.
 * 4 = the spike reward moved from the wedge's flat face to its point
 *     (2026-09-20). No level id changed, but L5 asks a different question of
 *     the player, so its hit-share numbers are not comparable across the
 *     boundary - which is the other thing this version guards.
 * 5 = the heavy feel became the default physics (2026-09-27): a 25x lighter
 *     tail, 1.5x air drag, the tail-length limit on. No level changed, but every
 *     speed did, so scores and run data from 4 are not comparable - the same
 *     rule, applied to physics: bump this whenever a level stops PLAYING the
 *     same, not only when its id stops meaning the same level.
 * 6 = the hand speed limit became the default (handcap 6000 px/s, 2026-10-05):
 *     the hand can no longer jump, and peaks fell (~286 -> ~178 on levels).
 * 7 = blade tiers (2026-10-05): L12's blade 165 -> 140 and L13's overhead
 *     150 -> 140 ('dull'), and L10's hand zone widened 0.12 -> 0.18.
 * 8 = the dull blade tier 140 -> 130 (2026-10-08): L12 and L13's overhead blade.
 * 9 = fewer, bigger hits (2026-10-11): damage goes as speed cubed with no
 *     combo and a 50% cap, so every hit means something different; L6 re-laid
 *     as 'Wind-Up'; L13's floor blade shortened off the starting tail.
 * 10 = damage doubled (2026-10-12): DAMAGE_SCALE 4320 -> 2160, because layout-9
 *     play took 7-18 hits a level and human contacts never reached the old cap speed.
 *     (Act 4's L14-16 were ADDED under 10 - new ids change no existing level.)
 * 11 = Act 4 batch 1 retuned (2026-10-17): L14's panel light -> medium, L15's
 *     drift 0.12 -> 0.08 and bumper 26 -> 34.
 * 12 = the taut clamp keeps a frame-rate-independent share of its move
 *     (tautvel 'physical', 2026-12-25, task 239): on the player's 165 Hz
 *     display the tail keeps ~2.75x the velocity it did. No level changed;
 *     60 Hz play (bots, gate) is identical. RULES_VERSION 2 with it.
 * 13 = retuned from 54 layout-12 human runs (2026-12-26, task 244): shield
 *     tiers x1.25 (40/61/70) and the heavy rat's par 4 -> 3. No level's data
 *     changed. RULES_VERSION 3 with it.
 */
export const LAYOUT_VERSION = 13;

/**
 * Saved high scores are versioned PER LEVEL (audit 2026-12-24). Until then one
 * global LAYOUT_VERSION keyed them, so retuning any single level deleted every
 * player's scores on all sixteen. LAYOUT_VERSION still keys telemetry; scores
 * key on scoreKey(level) instead, which has two parts:
 *
 *  - RULES_VERSION: bump it for a change that makes EVERY level play
 *    differently (physics, the damage curve, hit rules). Every score goes.
 *  - a level's own `version` (absent = 1): bump it when that one level is
 *    re-laid or retuned. Only its score goes.
 *
 * Either bump is also a LAYOUT_VERSION bump, for telemetry. The level-data
 * fingerprint test in tests/levels.test.js fails when a level's data changes
 * and its `version` does not.
 */
// 2 = tautvel 'physical' (2026-12-25, task 239): the tail plays differently on
//     every display that is not 60 Hz.
// 3 = heavy par 4 -> 3 and shield tiers x1.25 (2026-12-26, task 244): every
//     heavy score moves, and every shield level plays harder.
export const RULES_VERSION = 3;

export function scoreKey(level) {
  return `${RULES_VERSION}.${level?.version ?? 1}`;
}

// Saves written before per-level keys carry no `scoreKeys`. One stamped with
// layout 11 was earned on exactly the levels as they stood when keys arrived,
// which is key '1.1' for every level; any other layout's scores are dropped,
// as they always were.
const PRE_KEY_LAYOUT = 11;
const PRE_KEY_SCORE_KEY = '1.1';

export const LEVELS = [
  // ─────────────────────────────────────────────
  // ACT 1 — THE SEWER
  // Open: can you build and aim speed? Four teaching levels, one target each,
  // then a mixed closer. There is no zone in this act, so once the tail is
  // grabbed the hand goes anywhere - `pivot` only sets where the rat starts.
  // The real levers here are rope length and where the target sits.
  // Materials are flavour (docs/level-design.md): each level teaches a
  // swing, not a material.
  // ─────────────────────────────────────────────
  {
    // TEACHES the grab and the swing. Short rope, one close glass target: the
    // smallest possible version of the whole game, so the first thing a player
    // does is succeed at it. Working if: >= 90% of runs clear, median clear
    // under ~4 s (the old Pipe Dreams measured 3.0 s).
    id: 1,
    kind: 'teaching', teaches: 'swing',
    act: 1,
    name: 'Pipe Dreams',
    pivot: { x: 0.18, y: 0.52 },
    stringLength: 140,
    pushStringLength: 120,
    targets: [
      { shape: 'circle', r: 36, x: 0.46, y: 0.60, material: 'glass' },
    ],
    parScore: 1200,
    pushParScore: 3000,
    hint: 'Grab the tail, then move the mouse to swing the rat into the glass. Cleaner hits hurt more!',
  },
  {
    // TEACHES swinging a long rope. The longest rope in the act and a single
    // wood target held just OFF the floor - on the floor, the 200px tail dragged
    // along the ground (31-33k rope contacts per bot run, 1-3 hits in 60 s),
    // so the target stays where the old L2 kept its targets. The arc is slow and
    // wide and has to be committed to early - L1's short-rope reflexes overshoot
    // it. Working if: >= 90% clear, and glancing rate above L1's (the long arc is
    // harder to aim).
    id: 2,
    kind: 'teaching', teaches: 'swing',
    act: 1,
    name: 'Long Drop',
    pivot: { x: 0.22, y: 0.22 },
    stringLength: 140,
    pushStringLength: 200,
    targets: [
      { shape: 'rectangle', w: 60, h: 76, x: 0.68, y: 0.68, material: 'wood' },
    ],
    parScore: 1400,
    pushParScore: 3000,
    hint: 'A long tail swings slow and wide. Commit to the arc before you need it.',
  },
  {
    // TEACHES swinging upward. A short rope and a steel target mounted high on
    // the right: hanging the rat under the hand is not enough to reach it with
    // speed, so the swing has to rise into the target rather than fall onto it.
    // Working if: >= 90% clear; clear time above L1's, since the target cannot
    // be hit on the way down.
    id: 3,
    kind: 'teaching', teaches: 'swing',
    act: 1,
    name: 'High Shelf',
    pivot: { x: 0.24, y: 0.62 },
    stringLength: 120,
    pushStringLength: 120,
    targets: [
      { shape: 'rectangle', w: 70, h: 48, x: 0.72, y: 0.26, material: 'steel' },
    ],
    parScore: 1600,
    pushParScore: 3000,
    hint: 'The target is up high. Swing UP into it - you will not reach it on the way down.',
  },
  {
    // TEACHES timing: one target that moves. The first mechanic in the game,
    // and the gentlest - a slow vertical drift, so the lesson is "watch where it
    // will be", not "chase it". Working if: >= 90% clear; glancing above L1's.
    id: 4,
    kind: 'teaching', teaches: 'moving',
    act: 1,
    name: 'Drifter',
    pivot: { x: 0.20, y: 0.40 },
    stringLength: 140,
    pushStringLength: 150,
    targets: [
      { shape: 'circle', r: 38, x: 0.60, y: 0.52, material: 'glass', movement: { axis: 'y', range: 0.08, period: 2.4 } },
    ],
    parScore: 1600,
    pushParScore: 3000,
    hint: 'This one moves. Swing for where it is going to be, not where it is.',
  },
  {
    // TEACHES the spike: a target with one dangerous end. Run the rat onto the
    // point and the hit bites deeper; hit the blunt back and it does not. The
    // spike faces AWAY from the hand, so the lazy swing meets the flat side and
    // the deep hit has to come back from the far side - round the target and in.
    //
    // Two placements were measured before this one. Facing the reward DOWN was
    // inert: every rewarded hit was slow (raw damage 0-40 against ordinary hits
    // reaching 203), because reaching an underside means swinging UP against
    // gravity, so the raised cap never bound. Facing it away from the hand pays,
    // because it is struck on the fast return swing (raw 110 and 141 taking the
    // full 65). Then the reward moved from the flat face to the POINT on player
    // feedback: a spike should hurt more than a slab, and an affordance the
    // shape argues against has to be memorised rather than read.
    //
    // A spike hit raises that hit's damage cap (the ordinary 0.50 -> 0.65 of max HP) rather
    // than multiplying damage; see SPIKE_CAP_FRACTION in target.js for why a
    // multiplier would have been invisible. Working if: >= 90% clear, and the
    // share of hits landing on the spike RISES across attempts - a flat share
    // means the silhouette is not readable and the shape, not the numbers, is
    // the dial. Baseline to beat: 38% on the flat-face version.
    id: 5,
    kind: 'teaching', teaches: 'spike',
    act: 1,
    name: 'Soft Spot',
    pivot: { x: 0.20, y: 0.46 },
    stringLength: 140,
    pushStringLength: 150,
    targets: [
      { shape: 'wedge', size: 92, x: 0.56, y: 0.44, spikeDir: 'e', material: 'steel' },
    ],
    parScore: 1600,
    pushParScore: 3000,
    hint: 'That spike is the dangerous end. Swing PAST it and run the rat onto the point for a much deeper hit.',
  },
  {
    // MIXED closer for Act 1: THE WIND-UP (re-laid 2026-10-11, task 229; was
    // 'Both Ways'). Act 1 asks "can you build and aim speed?", and since damage
    // went to speed cubed with no combo (task 227) that is the whole game: a
    // tap does little, a built-up swing up to the cap.
    //
    // Why the old layout went: two targets either side of a central start made
    // a ping-pong level - 91% of its hit gaps were under 0.6 s, the highest of
    // any level, rewarded by the combo that no longer exists.
    //
    // The layout: ONE steel spike low on the right, its point facing WEST - into
    // the open space - so the hit that pays is a big downswing arriving at the
    // bottom of its arc (where a swing is fastest) travelling east onto the
    // point, taking the spike's 65 HP cap. Everything left of it is open room to
    // wind up, and the tail starts there. It bobs slowly (moving, taught in L4),
    // so the release is timed as well as built. A longer tail (170) for a
    // bigger arc. An open level cannot STOP a tap - the pointer is the hand -
    // so the layout's job is to make the wind-up pay and give it room.
    //
    // Working if (stated before measuring): L6's median contact speed is the
    // highest in Act 1, at least a third of its hits are spike hits, and
    // runs clear in about 3 hits - against ~9 for tapping (the 2026-10-11 replay).
    id: 6,
    kind: 'mixed',
    act: 1,
    name: 'Wind-Up',
    pivot: { x: 0.18, y: 0.40 },
    stringLength: 150,
    pushStringLength: 170,
    targets: [
      { shape: 'wedge', size: 92, x: 0.78, y: 0.82, spikeDir: 'w', material: 'steel', movement: { axis: 'y', range: 0.04, period: 3.0 } },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'Wind the rat up in the open, then bring it down onto the spike. One big swing beats five small taps.',
  },

  // ─────────────────────────────────────────────
  // ACT 2 — THE WAREHOUSE
  // Constrained: can you do it in a confined space? The zone and the shield
  // are taught SEPARATELY (the old act introduced both in its first level),
  // then combined in the closer. Inside a zone `pivot` finally matters - it is
  // where the zone lets the hand be.
  // ─────────────────────────────────────────────
  {
    // TEACHES the movement zone, and nothing else. A wide floor under a low
    // ceiling, so the hand cannot be lifted and speed has to come from sweeping
    // sideways. Working if: >= 90% clear; glancing below Act 1's (the old
    // zoned levels measured 12.5% against 18.7% open).
    id: 7,
    kind: 'teaching', teaches: 'zone',
    act: 2,
    name: 'Low Ceiling',
    pivot: { x: 0.10, y: 0.60 },
    handZone: { x: 0.04, y: 0.30, w: 0.42, h: 0.63 },
    stringLength: 140,
    pushStringLength: 150,
    targets: [
      { shape: 'rectangle', w: 70, h: 92, x: 0.56, y: 0.58, material: 'wood' },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'Your hand is boxed in - the outline shows where it can go. Sweep sideways to build speed.',
  },
  {
    // TEACHES the shield, as a gate. The only target floats inside a cage
    // of four light (glass) panels, so the level cannot be won without
    // breaking one - the user's "surround the target" design. Any panel will do.
    // No zone, so nothing else is in the way. Light is the tier rule 6 always
    // allows. Working if: >= 90% clear, and the cage breaks in >= 80% of runs.
    //
    // Cage geometry (px, canvas 1100x620): a 60x70 target floating at (792, 310)
    // with four panels FLUSH against it - sides the target's height, lid and
    // floor spanning the full 88px so they cover the corners. Together they are
    // one solid 88x98 block. It floats because a floor-level cage cannot fit
    // between the hint text (ending ~x 805 at y ~510) and the HP bar (from x ~900).
    //
    // FLUSH, not spaced. A first version left 10px of clearance, and once some
    // panels broke, each survivor was a thin free-standing post beside a 10px
    // slot: the tail looped right round the post and wedged the rat in the slot,
    // at rest for 90 s through 60 yanks - a soft-lock in a teaching level. Flush,
    // whatever survives is part of one solid block, like any floating target.
    id: 8,
    kind: 'teaching', teaches: 'shield',
    act: 2,
    name: 'Glass Cage',
    pivot: { x: 0.18, y: 0.46 },
    stringLength: 150,
    pushStringLength: 160,
    targets: [
      { shape: 'rectangle', w: 60, h: 70, x: 0.72, y: 0.50, material: 'wood' },
      { shape: 'rectangle', w: 14, h: 70, x: 0.6864, y: 0.50, isShield: true, shieldTier: 'light' },
      { shape: 'rectangle', w: 14, h: 70, x: 0.7536, y: 0.50, isShield: true, shieldTier: 'light' },
      { shape: 'rectangle', w: 88, h: 14, x: 0.72, y: 0.4323, isShield: true, shieldTier: 'light' },
      { shape: 'rectangle', w: 88, h: 14, x: 0.72, y: 0.5677, isShield: true, shieldTier: 'light' },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'The target is caged. Hit the glass hard enough to smash through - slow hits just bounce off.',
  },
  {
    // TEACHES the stronger shield: the same cage in medium (wood). Same shape as
    // L8 on purpose, so the only thing that changed is how hard you must hit.
    //
    // shieldSpeedScale 0.75 on an UNZONED level, deliberately. Rule 6 allows
    // medium as a gate only where it has been measured breakable, and the only
    // medium measured breakable is 52.5 (70 x 0.75, the Act 2 zoned value: 67%
    // of contacts on the old Long Reach). The unscaled 70 is the value that
    // broke in 0 of 4 runs on the old L9, fastest arrival 69. Rule 8: start easy
    // and tune from human play. Working if: the cage breaks in >= 80% of runs
    // and takes more contacts than L8's.
    id: 9,
    kind: 'teaching', teaches: 'shield-strong',
    act: 2,
    name: 'Crate',
    pivot: { x: 0.18, y: 0.46 },
    shieldSpeedScale: 0.75,
    stringLength: 150,
    pushStringLength: 160,
    targets: [
      { shape: 'rectangle', w: 60, h: 70, x: 0.72, y: 0.50, material: 'glass' },
      { shape: 'rectangle', w: 14, h: 70, x: 0.6864, y: 0.50, isShield: true, shieldTier: 'medium' },
      { shape: 'rectangle', w: 14, h: 70, x: 0.7536, y: 0.50, isShield: true, shieldTier: 'medium' },
      { shape: 'rectangle', w: 88, h: 14, x: 0.72, y: 0.4323, isShield: true, shieldTier: 'medium' },
      { shape: 'rectangle', w: 88, h: 14, x: 0.72, y: 0.5677, isShield: true, shieldTier: 'medium' },
    ],
    parScore: 2200,
    pushParScore: 3000,
    hint: 'A wooden crate is tougher than glass. You need a faster swing to break in.',
  },
  {
    // MIXED closer for Act 2: zone AND shields together, and two targets. A
    // narrow column takes away L7's sideways sweep, so speed has to come from
    // pumping up and down, and the two targets sit behind different tiers -
    // the player picks which to earn. Working if: slowest clears in Act 2
    // (the old Narrow Column measured 4.1 s median).
    //
    // Zone widened 0.12 -> 0.18 (2026-10-05), to the LEFT only, so the column's
    // distance from the shields is unchanged. With the hand speed limit (layout
    // 6) the 132px column became awkward: 4 runs took 6-11 hits and 12-43 s
    // (3.5-25 s before), and the medium shield took 28 blocks for 3 breaks,
    // contacts topping out at 40 against 36.75. Working if: still the slowest
    // clears in Act 2, but no longer 3-10x slower - median clear under ~10 s.
    // Measured 2026-10-08 (5 runs): median 14.5 s, 9 hits - over that line, and
    // ACCEPTED by the player as "hard, which is okay". It is Act 2's closer.
    id: 10,
    kind: 'mixed',
    act: 2,
    name: 'Narrow Column',
    pivot: { x: 0.28, y: 0.38 },
    handZone: { x: 0.32, y: 0.26, w: 0.18, h: 0.67 },
    shieldSpeedScale: 0.75,   // zones halve arrival speed; see resolveShieldTier
    stringLength: 140,
    pushStringLength: 170,
    targets: [
      { shape: 'rectangle', w: 56, h: 76, x: 0.60, y: 0.44, material: 'wood' },
      { shape: 'rectangle', w: 12, h: 88, x: 0.54, y: 0.44, isShield: true, shieldTier: 'light' },
      { shape: 'rectangle', w: 56, h: 76, x: 0.60, y: 0.72, material: 'steel' },
      { shape: 'rectangle', w: 14, h: 88, x: 0.54, y: 0.72, isShield: true, shieldTier: 'medium' },
    ],
    parScore: 2400,
    pushParScore: 3000,
    hint: 'No room to sweep. Pump up and down, and pick which shield is worth breaking.',
  },

  // ─────────────────────────────────────────────
  // ACT 3 — THE LAB
  // Hazardous: can you do it without getting cut? Bumpers and blades punish
  // loss of CONTROL rather than restricting position, so the act carries no
  // zone. The only act you can lose - and the blade is introduced forgivingly
  // (rule 7), with lethality rising into the finale.
  // ─────────────────────────────────────────────
  {
    // TEACHES bumpers, and the yank that frees a snagged tail. One bumper sits
    // on the line between the start and the only target, so the rope wraps it
    // and the swing gets deflected - which is exactly when a yank (click) is
    // needed. With the rope, a bumper level was unwinnable without yanking
    // (the old Crossfire, 6/6 bot failures). Working if: >= 90% clear, and a
    // yank is used in most runs that snag.
    id: 11,
    kind: 'teaching', teaches: 'bumper',
    act: 3,
    name: 'Deflector',
    pivot: { x: 0.18, y: 0.46 },
    stringLength: 150,
    pushStringLength: 160,
    targets: [
      { shape: 'circle', r: 40, x: 0.72, y: 0.58, material: 'wood' },
    ],
    bumpers: [
      { x: 0.48, y: 0.60, radius: 24 },
    ],
    parScore: 1800,
    pushParScore: 3000,
    hint: 'Bumpers knock you off course. If your tail snags on one, CLICK to yank it free.',
  },
  {
    // TEACHES blades and the fail state. No bumper - the old First Cut paired
    // the two, which is why it both taught blades and cut 45% of runs.
    //
    // The blade is a DIAGONAL across the approach, not a ceiling: from (576,325)
    // to (754,168) in canvas px, so centre (0.605, 0.398), length 237, -41 deg.
    // Placed from a player sketch on 2026-09-20 (temp/level 11 feedback.png).
    // Overhead, it only taxed the biggest swing and was easy to forget; across
    // the approach it is a thing you steer around, which is the lesson.
    //
    // cutSpeed 280, raised from 230 and deliberately forgiving (rule 7). At 230
    // the 2026-09-20 playtest cut 2 of 7 runs (29%, tail speeds 233 and 272)
    // against the <= 20% criterion. The number is NOT carried over from the
    // overhead placement though: a blade in the swing path is crossed far more
    // often, so both the crossing rate and the speeds change. Bot runs cannot
    // settle it either - at a shared 120 the bot gave 0/8 where humans gave 45%.
    // Start easy, measure on human play. Working if: at most ~20% of runs cut.
    //
    // 280 -> 165 for the heavy feel (2026-09-27). At the new physics 280 could
    // never fire: 689 human crossings over 11 runs, p90 97, MAX 180 - each run's
    // fastest crossing was 106-180, including runs where the player tried to get
    // cut ("can't deliberately fail"). The heavy rat drags the tail through
    // SLOWER here (old physics p90 234), the opposite of what was predicted.
    // A blade that cannot cut teaches nothing. 165 would have cut 3 of those 11
    // runs (27%); some were deliberate attempts, so ordinary play should sit
    // near the ~20% ceiling - and a cut can now be caused on purpose.
    //
    // 165 -> 140 (bladeTier 'dull', 2026-10-05). With the hand speed limit 165
    // could not fire again: 6 runs, crossings p90 128, MAX 152, 0 cut.
    //
    // 140 -> 130 (2026-10-08): 140 cut 1 of 5 runs and the player found it
    // still too generous - every run's fastest crossing was 120-142. Rule 7 was
    // rewritten with it. Working if (the new rule): about a third to half of
    // first attempts are cut, and the cut rate FALLS across a player's attempts.
    id: 12,
    kind: 'teaching', teaches: 'blade',
    act: 3,
    name: 'First Cut',
    pivot: { x: 0.18, y: 0.46 },
    stringLength: 150,
    pushStringLength: 160,
    targets: [
      { shape: 'circle', r: 40, x: 0.70, y: 0.58, material: 'glass' },
    ],
    blades: [
      { x: 0.605, y: 0.398, w: 237, h: 10, angle: -41, bladeTier: 'dull' },
    ],
    parScore: 1800,
    pushParScore: 3000,
    hint: 'A blade across your path. It will not touch the rat - but whip your tail through it and you lose.',
  },
  {
    // MIXED finale: everything taught outside the zone - shields, bumpers, a
    // moving target, blades - against ONE target, so the level is about the
    // route rather than the choice of thing to hit. Re-laid 2026-09-20 from a
    // player sketch (temp/level 12 feedback.png): the wood rectangle and glass
    // circle are gone, the single light shield became a column of three, and a
    // second blade runs along the floor.
    //
    // The shield column blocks the DIRECT line to the target without gating it -
    // above and below it are open - so it shapes the approach rather than
    // denying it. That is deliberate: rule 6 forbids gating a lone target behind
    // anything but a reliably breakable shield, and a finale should not hinge on
    // one break.
    //
    // Blades: overhead at cutSpeed 150 - PROVISIONAL 2026-09-27, was 90 (it cut
    // 1 of 6 runs at tail speed 94 on 2026-09-19, and 0 of 6 on 2026-09-20). At
    // the heavy feel its only human cut came at 149; eased to err easy (rule 8)
    // until the task-205 playtest measures it. The overhead blade was never the
    // deliberately harsh one - see the floor blade below. 150 -> 140 on
    // 2026-10-05 as bladeTier 'dull' (never crossed in 12 runs at the hand
    // limit); the floor blade is 'sharp', so the two now LOOK different -
    // the player's rule: different thresholds must read differently.
    //
    // THE FLOOR BLADE IS DELIBERATELY BRUTAL, and this is a design decision the
    // player took on 2026-09-20 with the measurement in front of them, not an
    // untuned number. It spans the whole low arc, and the tail whips through
    // there at 400-565 px/step, so 8 of 8 bot runs were cut on it - and the bot
    // is the tame swinger that cut 0/8 where humans cut 45%. Any threshold below
    // whip speed means "never let the tail drop", which is what this finale now
    // asks. Raising it to ~600 would clear every crossing measured and make it
    // decoration, the failure the old L8 blade had; shortening it was offered
    // and declined.
    //
    // So the usual rule-7 "hazards arrive gently" does not apply to this level:
    // it is the end of the campaign and it is meant to bite. Working if: players
    // learn a route that keeps the tail high - human cut rate falling across
    // attempts rather than staying flat. If it stays flat, the level is asking
    // for something unlearnable and the span, not the threshold, is the dial.
    id: 13,
    kind: 'mixed',
    act: 3,
    name: 'Full Experiment',
    pivot: { x: 0.20, y: 0.42 },
    stringLength: 150,
    pushStringLength: 170,
    blades: [
      { x: 0.50, y: 0.20, w: 340, h: 10, bladeTier: 'dull' },
      // The floor blade. Every run starts under it - the rat is picked up off
      // the ground below - so it is crossed at least once at near-zero speed,
      // which is exactly what a speed gate is for.
      //
      // 200 -> 50, set from human crossings (2026-09-21, 14 crossings over 3
      // runs): p50 15, p90 38, MAX 65. At 200 it could never fire - the fastest
      // pass a player made was a third of the threshold - so the finale's second
      // blade was decoration. 50 cuts roughly a quarter of crossings, which is
      // the deliberately harsh reading the player chose for this level.
      //
      // The bot crosses this same blade at 405-565 and was cut 8 times in 8 runs
      // at 200. That is the widest bot-versus-human gap measured in this project:
      // the bot drops a slack tail through the low arc, a player keeps it up.
      // Never tune a blade on bot runs.
      //
      // KEPT AT 50 for the heavy feel (2026-09-27), re-affirmed by the player
      // when the recalibration proposed easing it to 90: the finale still means
      // "never let the tail drop". Judged in the task-205 playtest by whether
      // the cut rate FALLS across attempts, not by the rate itself.
      //
      // SHORTENED FROM THE LEFT 2026-10-11 (was x 0.527 w 412, spanning 374-786;
      // now 430-786, right end unchanged). Its left end sat over the tail tip at
      // 390, so the pick-up itself dragged the tail up through it: 9 of 19 floor
      // cuts came before any hit, 0.4-1.6 s after the grab, and the cut rate did
      // not fall across sessions (10/18, 5/12, 4/6) - by this blade's own test,
      // unlearnable. That was a start trap, not "keep the tail up". Still sharp;
      // the suite now forbids any blade over the starting tail. Working if: the
      // floor cuts that remain come after play has started, and fall across
      // attempts.
      { x: 0.553, y: 0.771, w: 356, h: 10, bladeTier: 'sharp' },
    ],
    targets: [
      { shape: 'rectangle', w: 60, h: 86, x: 0.86, y: 0.56, material: 'steel', movement: { axis: 'x', range: 0.03, period: 2.0 } },
      { shape: 'rectangle', w: 12, h: 86, x: 0.62, y: 0.345, isShield: true, shieldTier: 'light' },
      { shape: 'rectangle', w: 12, h: 86, x: 0.62, y: 0.52, isShield: true, shieldTier: 'light' },
      { shape: 'rectangle', w: 12, h: 86, x: 0.62, y: 0.695, isShield: true, shieldTier: 'light' },
    ],
    bumpers: [
      { x: 0.48, y: 0.54, radius: 22 },
      { x: 0.70, y: 0.38, radius: 18 },
    ],
    parScore: 2800,
    pushParScore: 3000,
    hint: 'Everything at once. Find a way past the shields, and keep your tail off both blades.',
  },

  // ─────────────────────────────────────────────
  // ACT 4 — THE GAUNTLET
  // Recombination: can you read an unfamiliar arrangement? Nothing new is
  // taught. L14-19 are PAIR levels - one target each, and a pairing of two
  // mechanics no earlier level has combined - judged each by its own number,
  // not as a curve. L20-22 (the ramp) are designed from their measurements.
  // Designed 2026-10-14 (task 173); see docs/level-design.md.
  // ─────────────────────────────────────────────
  {
    // PAIR: spike + shield. L5's spike faces away from the hand, and here the
    // point is ALSO glazed over: a light panel stands across it. The blunt west
    // face is open and invites the lazy hit, which does ordinary damage; the
    // deep hit needs the player to go round the target AND break in first.
    // Neither half is new - the read is that the reward is hidden and armoured.
    //
    // One target, so rule 6 calls the panel a gate - but it gates only the
    // POINT, not the level: the blunt face can clear it without a break. Light
    // is the tier rule 6 always allows, and rule 8 says start easy.
    //
    // Working if (stated before measuring): >= 90% clear; the panel breaks in
    // >= 80% of runs; and once it is broken, at least a third of the hits that
    // follow are spike hits (L5's baseline was 38% on the flat-face version).
    //
    // Measured 2026-10-17 (5 runs, layout 10): all three met - 5/5 clear, 5/5
    // broken, 13/17 hits after the break on the spike - but the light panel
    // broke 0.3-0.7 s in, on the FIRST swing, every run, and the median clear of
    // 2.7 s was the fastest in the game. The armour never happened. Now medium
    // at the 0.75 scale (36.75): the only medium measured breakable (L9, rule
    // 6), against first contacts of 32-57. Added aim: the panel survives the
    // first contact in at least half the runs.
    //
    // Measured 2026-11-08 (5 runs, layout 11): 5/5 clear, 5/5 broken, 16/16 hits
    // after the break on the spike, median clear 5.06 s. The added aim missed by
    // one run - the panel survived first contact in 2/5 - and 3 glancing spike
    // hits (10-16 damage, cause not traced) landed before it broke. ACCEPTED by
    // the player as is.
    id: 14,
    kind: 'mixed',
    act: 4,
    name: 'Back Door',
    pivot: { x: 0.18, y: 0.46 },
    shieldSpeedScale: 0.75,   // medium at 36.75, as L9's - see the comment above
    stringLength: 150,
    pushStringLength: 160,
    targets: [
      { shape: 'wedge', size: 92, x: 0.58, y: 0.50, spikeDir: 'e', material: 'steel' },
      // FLUSH with the point (tip at ~700 px, panel's west face at ~697), not
      // spaced: a 12 px slot beside a free-standing panel is the L8 soft-lock.
      { shape: 'rectangle', w: 14, h: 110, x: 0.640, y: 0.50, isShield: true, shieldTier: 'medium' },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'The spike is boarded up. Break the board from behind, then run onto the point.',
  },
  {
    // PAIR: moving + bumper. The target drifts up and down close behind a
    // bumper. Twice a cycle it is hidden behind the bumper and a swing from the
    // left snags the tail on it (L11's lesson); at the top and bottom of its
    // drift there is a clear line past. So the moving target turns the bumper
    // from a fixed obstacle into a timed window.
    //
    // The bumper sits CLOSE (68 px of gap, room for the rat): a first draft put
    // it 240 px out, and in an open level the hand simply walks past a bumper
    // that far from the target. There is still room to swing in from behind
    // (~250 px right of the target) - finding that route is a fair read too.
    //
    // Range 0.12 is half again L4's 0.08, so the window is wide enough to see;
    // period 2.6 s is slower than L4's 2.4 so it can be waited for.
    //
    // Working if: >= 90% clear, and median clear time ABOVE both L4's and
    // L11's - the pair is harder than either part. If it is no slower than
    // L11, the drift is not making the bumper matter and the range is the dial.
    //
    // Measured 2026-10-17 (3 runs, layout 10): missed - median clear 2.5 s
    // against L11's 4.7, and no yanks; the bumper was not in the way. Range
    // 0.12 -> 0.08 and bumper radius 26 -> 34, so the target spends more of each
    // cycle hidden (gap to the target's face now 60 px, still room for the rat).
    //
    // Measured 2026-11-08 (5 runs, layout 11): 5/5 clear, 0 yanks, median clear
    // 4.42 s (range 3.1-5.85). Up from 2.5 s, but still below L11's 4.74 (layout
    // 10, 8 runs), so the "harder than either part" aim is not shown: count it
    // as about L11's difficulty when setting the Act 4 ramp. ACCEPTED by the
    // player as is.
    id: 15,
    kind: 'mixed',
    act: 4,
    name: 'Peekaboo',
    pivot: { x: 0.18, y: 0.50 },
    stringLength: 150,
    pushStringLength: 160,
    targets: [
      { shape: 'circle', r: 38, x: 0.76, y: 0.54, material: 'wood', movement: { axis: 'y', range: 0.08, period: 2.6 } },
    ],
    bumpers: [
      { x: 0.64, y: 0.54, radius: 34 },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'The target hides behind the bumper. Wait for it to drift clear, then swing.',
  },
  {
    // PAIR: zone + blade. The zone is a wide box like L7's, so speed comes from
    // sweeping - and the obvious way to get MORE speed in a box is to loop the
    // rat over the top. A dull blade runs just above the zone: a sideways pump
    // never brings the tail near it, a big loop over the top drags the tail
    // through it. The zone takes away where you can be; the blade takes away
    // the move a boxed-in player reaches for.
    //
    // The tail starts on the ground, far below the blade (suite rule). Dull,
    // the forgiving tier (rule 8). Target at the reach of a hand on the zone's
    // right edge, as L7's is, so it can be hit without looping at all.
    //
    // Working if: >= 70% clear; the cut rate lands between 15% and 40% and
    // FALLS across a player's attempts; glancing below Act 1's (it is zoned).
    // Cut rate above 40% and flat means the blade sits where ordinary pumping
    // goes - raise it; under 15% means nobody loops - lower it.
    //
    // Measured 2026-10-17 (5 runs, layout 10): 5/5 clear, 0 cut - the tail
    // touched the blade in one run, fastest pass 95 against 130 - so under the
    // 15% line. KEPT as is by the player: a mild level where the blade is a
    // warning that shapes the swing, not a threat. The cut-rate aim is dropped;
    // what is left to watch is that it stays a clean clear (>= 90%).
    id: 16,
    kind: 'mixed',
    act: 4,
    name: 'Tight Shave',
    pivot: { x: 0.12, y: 0.62 },
    handZone: { x: 0.06, y: 0.42, w: 0.36, h: 0.51 },
    stringLength: 140,
    pushStringLength: 150,
    targets: [
      { shape: 'rectangle', w: 70, h: 92, x: 0.55, y: 0.62, material: 'wood' },
    ],
    blades: [
      { x: 0.24, y: 0.30, w: 400, h: 10, bladeTier: 'dull' },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'Boxed in, with a blade overhead. Sweep for speed - loop over the top and you lose your tail.',
  },
  {
    // PAIR: zone + moving. L4's target drifts past a hand that can follow it;
    // here the hand is boxed in and the target drifts SIDEWAYS, in and out of
    // reach. Chasing it is impossible, so the read is to keep the rat swinging
    // and let the target come back.
    //
    // Reach, by arithmetic and not yet measured: the zone's right edge is at
    // 473 px and a 150 px tail (taut limit 1.25x) puts the rat's nose at about
    // 694 at most. The target's near face travels 554-752 px (centre +-99), so
    // it is comfortably in reach at the near end and out of reach at the far
    // one. Period 3.0 s, slower than L4's 2.4, so the return can be waited for.
    //
    // Working if (stated before measuring): >= 90% clear, and at least three
    // quarters of damaging hits land with drift < 0 (the near half). An even
    // split means the far end is still in reach and the drift is decoration:
    // move the target right.
    id: 17,
    kind: 'mixed',
    act: 4,
    name: 'Come Closer',
    pivot: { x: 0.12, y: 0.58 },
    handZone: { x: 0.05, y: 0.34, w: 0.38, h: 0.59 },
    stringLength: 140,
    pushStringLength: 150,
    targets: [
      { shape: 'circle', r: 40, x: 0.63, y: 0.56, material: 'glass', movement: { axis: 'x', range: 0.09, period: 3.0 } },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'You cannot chase it from in here. Keep the rat swinging and hit when the target drifts back to you.',
  },
  {
    // PAIR: spike + blade. For once the point faces the hand, so the deep hit
    // looks free - but a blade slants down over it like a lid. The big overhand
    // downswing carries the tail through the blade; a flat swing from below it
    // reaches the point clean, and the blunt back is safe but does ordinary
    // damage. The blade is on the approach because that is where blades get
    // met: L12's, across the path, cut 11 of 25 runs (layouts 12-13), L16's,
    // off it, 2 of 13.
    //
    // Dull, and shorter than L12's (150 px against 237), to start easy (rule
    // 8): L12's own rate would miss the clear aim below.
    //
    // Working if (stated before measuring): >= 70% clear; 15-40% of runs cut,
    // FALLING across a player's attempts; and at least a third of damaging hits
    // on the spike. Few cuts AND few spike hits means players go round the back
    // and the blade is the dial; many cuts and flat means shorten it.
    id: 18,
    kind: 'mixed',
    act: 4,
    name: 'Bait',
    pivot: { x: 0.18, y: 0.50 },
    stringLength: 150,
    pushStringLength: 160,
    targets: [
      { shape: 'wedge', size: 92, x: 0.66, y: 0.56, spikeDir: 'w', material: 'steel' },
    ],
    blades: [
      { x: 0.54, y: 0.37, w: 150, h: 10, angle: 41, bladeTier: 'dull' },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'The point is facing you, under a blade. Swing in low and flat - come down from above and you lose your tail.',
  },
  {
    // PAIR: zone + bumper. In the open a hand can walk round a bumper (L15's
    // first draft). Here the box stops it: the bumper stands on the straight
    // line from the zone to the target, so the flat sweep that wins L7 hits
    // rubber, and the rat has to be sent over or under it.
    //
    // The zone is taller and narrower than L17's, to leave room to change
    // height, and the tail longer (170) to reach past the bumper. The gap from
    // bumper to target is 73 px: the heavy rat is 44 across, so it cannot wedge
    // there (the L8 soft-lock). Eased once before any human run (bumper radius
    // 28 -> 24, zone 0.32 -> 0.34 wide): a zone-aware bot cleared 2 of 10 in
    // 12 s against 9 of 10 on L7 and L16. Tune it from human play from here.
    //
    // Working if (stated before measuring): >= 90% clear, and in at least half
    // the runs the rat hits the bumper before its first damaging hit - the
    // bumper is in the way, not beside it. Rat contacts, not tail ones: L11 and
    // L15 record some contact in every run, so a bare "touched" cannot fail.
    id: 19,
    kind: 'mixed',
    act: 4,
    name: 'Middleman',
    pivot: { x: 0.12, y: 0.50 },
    handZone: { x: 0.08, y: 0.22, w: 0.34, h: 0.71 },
    stringLength: 140,
    pushStringLength: 170,
    targets: [
      { shape: 'circle', r: 40, x: 0.60, y: 0.58, material: 'wood' },
    ],
    bumpers: [
      { x: 0.475, y: 0.58, radius: 24 },
    ],
    parScore: 2000,
    pushParScore: 3000,
    hint: 'The bumper guards the straight line, and you cannot walk around it. Swing over it or under it.',
  },
];

const SAVE_KEY = 'yoyo_progress';

/**
 * The mechanics a level uses, read from its data - the single definition the
 * level design rules in docs/level-design.md are checked against. Deriving them rather
 * than declaring them is the point: a level cannot claim to teach one thing
 * while quietly containing another, which is exactly what the old Act 2 opener
 * did (it introduced the movement zone and shields in the same level).
 *
 * Not mechanics: materials (their damage spread is deliberately narrow, so a
 * glass level and a wood level play the same), pivot position, and the number
 * of targets - multiple targets are what mixed levels build up to, and rule 2
 * governs them separately.
 *
 * Shields are two mechanics, not three: 'shield' (any shield) and
 * 'shield-strong' (medium or heavy). A stronger shield is taught once, with a
 * medium; heavy only ever appears in mixed levels with another way to the rat's
 * death, so it needs no teaching level of its own.
 */
export const MECHANICS = ['moving', 'spike', 'zone', 'shield', 'shield-strong', 'bumper', 'blade'];

export function levelMechanics(level) {
  const m = new Set();
  const targets = level.targets || [];
  if (targets.some(t => t.movement)) m.add('moving');
  if (targets.some(t => t.shape === 'wedge')) m.add('spike');
  if (level.handZone) m.add('zone');
  const shields = targets.filter(t => t.isShield);
  if (shields.length) m.add('shield');
  if (shields.some(t => t.shieldTier === 'medium' || t.shieldTier === 'heavy')) m.add('shield-strong');
  if ((level.bumpers || []).length) m.add('bumper');
  if ((level.blades || []).length) m.add('blade');
  return m;
}

export function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
    const result = {};
    // A score survives only if it was earned on the level as it plays now:
    // its recorded key must equal the level's current scoreKey. A retuned
    // level loses its own score and no other.
    const keys = raw.scoreKeys && typeof raw.scoreKeys === 'object' && !Array.isArray(raw.scoreKeys)
      ? raw.scoreKeys : null;
    const keyOf = id => keys ? keys[id]
      : (raw.layoutVersion === PRE_KEY_LAYOUT ? PRE_KEY_SCORE_KEY : null);
    if (raw.highScores && typeof raw.highScores === 'object' && !Array.isArray(raw.highScores)) {
      const kept = {};
      for (const [k, v] of Object.entries(raw.highScores)) {
        const id = Number(k);
        const score = Number(v);
        const level = LEVELS.find(l => l.id === id);
        if (Number.isFinite(id) && Number.isFinite(score) && score >= 0
          && level && keyOf(id) === scoreKey(level)) {
          kept[id] = score;
        }
      }
      if (Object.keys(kept).length) result.highScores = kept;
    }
    // Unlock progress is kept across every change - a returning player should
    // not be sent back to level 1 - but capped, since an old layout's count
    // need not fit this one.
    if (typeof raw.unlockedLevel === 'number' && Number.isFinite(raw.unlockedLevel)) {
      result.unlockedLevel = Math.min(Math.max(1, Math.floor(raw.unlockedLevel)), LEVELS.length);
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * Records a run. `completed` is false when the player LOST - the only losing
 * outcome is a tail cut by a blade - and a lost run must neither score nor
 * unlock anything. This guard lives here rather than at the call site because
 * unlockedLevel advanced unconditionally before: failing a level would still
 * have opened the next one, which nothing would have reported.
 */
export function saveProgress(levelId, score, { completed = true } = {}) {
  if (!completed) return;
  const data = loadProgress();
  if (!data.highScores) data.highScores = {};
  if (score > (data.highScores[levelId] || 0)) data.highScores[levelId] = score;
  data.unlockedLevel = Math.max(data.unlockedLevel || 1, levelId + 1);
  data.layoutVersion = LAYOUT_VERSION;
  // loadProgress kept only current scores, so every key written is current.
  data.scoreKeys = Object.fromEntries(Object.keys(data.highScores)
    .map(id => [id, scoreKey(LEVELS.find(l => l.id === Number(id)))]));
  // A refused write (quota full, storage disabled) used to vanish silently; the
  // game plays on either way, but a lost save should at least leave a trace.
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (err) {
    console.warn('[progress] could not save:', err && err.message);
  }
}

export function getLevel(id) {
  return LEVELS.find(l => l.id === id) || LEVELS[0];
}

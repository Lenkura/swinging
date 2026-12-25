import { MATERIALS, generateCrackPattern, resolveShieldTier, resolveBladeTier, wedgeVerts } from './target.js';
import { RAT_VARIANTS, tailBaseLocal, tailBaseWorld } from './rat.js';

const { Engine, Bodies, Body, Composite, Constraint, Events, World, Query } = Matter;

// --- Collision categories ------------------------------------------------
// Matter allows a pair only when BOTH filters agree:
//   (a.mask & b.category) && (b.mask & a.category)
// so every intended pair has to be declared from both sides. Ground and walls
// previously set no collisionFilter at all and inherited Matter's default
// category 0x0001 - the same bit the rat uses - which is why the rat fell
// through floors and why rope could not be made to hit world geometry without
// also hitting the rat it hangs from. 0x0008 appeared in the fragment mask but
// was never assigned to any body; it is gone.

// The drawn ground surface sits this far above the canvas bottom - drawGround
// paints its surface line there. The physics floor has to match it, or bodies
// come to rest 40px inside the dirt: that was true until the tail-grab needed a
// rat posed on the ground, and paintSplat had been papering over it by drawing
// decals at the visual line regardless of where the body actually was. Exported
// and imported by renderer.js so the two definitions cannot drift apart (L0182).
export const GROUND_TOP_INSET = 40;

export const CAT = {
  RAT: 0x0001,
  TARGET: 0x0002,   // targets and bumpers
  FRAGMENT: 0x0004,
  ROPE: 0x0010,
  WORLD: 0x0020,    // ground and walls
  BLADE: 0x0040,    // cuts the tail; deliberately invisible to the rat
};

// Intended pairs:
//   rat      x target, world
//   fragment x world, fragment
//   rope     x world, target, blade (never rope-rope, never rope-rat)
//   blade    x rope ONLY            - the rat passes straight through one
const MASK = {
  RAT: CAT.TARGET | CAT.WORLD,
  TARGET: CAT.RAT | CAT.ROPE,
  FRAGMENT: CAT.WORLD | CAT.FRAGMENT,
  ROPE: CAT.WORLD | CAT.TARGET | CAT.BLADE,
  WORLD: CAT.RAT | CAT.FRAGMENT | CAT.ROPE,
  BLADE: CAT.ROPE,
};

let engine, world;
let ratBody = null;
let stringConstraint = null;
let targetBodies = [];
let fragmentBodies = [];
let bumperBodies = [];
let bladeBodies = [];
let ropeCut = false;
let ropeBodies = [];
let ropeConstraints = [];
let ropeRestLength = 0;   // buildRope's length - enforceTautRope's segment length
let ropeContactCount = 0;
let ropeBumperContactCount = 0;   // the bumper share of ropeContactCount (task 237)
let ratSweepCount = 0;    // rat crossings caught by sweepRat (see there)
let simClock = 0;         // seconds of simulated time, for graze cooldowns
let stepCount = 0;        // physics steps this run, for per-step dedupe
let groundBody, leftWall, rightWall, ceiling;
let canvasW, canvasH;

const eventListeners = {};

export function on(event, fn) {
  if (!eventListeners[event]) eventListeners[event] = [];
  eventListeners[event].push(fn);
}

function emit(event, data) {
  (eventListeners[event] || []).forEach(fn => fn(data));
}

export function init(width, height) {
  canvasW = width;
  canvasH = height;

  engine = Engine.create({
    gravity: { x: 0, y: 1.5 },
    positionIterations: 12,
    velocityIterations: 8,
  });
  world = engine.world;

  // Half-thickness of every wall. Matter 0.19 has no continuous collision and
  // the rat deliberately gets none (only the rope is swept - see the 2026-09-11
  // decision), so the ONLY thing stopping the rat leaving is geometry thicker
  // than it can cross in one step. At 50px total these walls were far thinner
  // than that: ~50 px/step is the documented single-step tunneling threshold for
  // 50px geometry, and measured rat peaks run 250-460 px/step, so the rat could
  // pass straight through and then had to tunnel back to return - which is what
  // "caught off screen" was. Static bodies cost nothing per step, so this is
  // simply made far larger than any speed the game produces.
  const WALL_HALF = 400;
  const wallOpts = { isStatic: true, label: 'wall', collisionFilter: { category: CAT.WORLD, mask: MASK.WORLD } };

  // Half-height 25, so the centre sits 25 below the surface the player sees.
  groundBody = Bodies.rectangle(width / 2, height - GROUND_TOP_INSET + 25, width * 3, 50, {
    isStatic: true, label: 'ground', friction: 0.6, restitution: 0.2,
    collisionFilter: { category: CAT.WORLD, mask: MASK.WORLD },
  });
  leftWall = Bodies.rectangle(-WALL_HALF, height / 2, WALL_HALF * 2, height * 4, wallOpts);
  rightWall = Bodies.rectangle(width + WALL_HALF, height / 2, WALL_HALF * 2, height * 4, wallOpts);
  // There was no ceiling at all until 2026-09-16, so the rat could swing clean
  // off the top of the canvas - reproduced at y = -21. It now rebounds instead.
  ceiling = Bodies.rectangle(width / 2, -WALL_HALF, width * 3, WALL_HALF * 2, wallOpts);
  Composite.add(world, [groundBody, leftWall, rightWall, ceiling]);

  Events.on(engine, 'collisionStart', onCollision);
}

/** Does the rat overlap any shield still standing? Same positions the contact
 *  was detected at - this runs inside the engine's collision event. */
function touchingIntactShield(rat) {
  const shields = targetBodies.filter(b => b.plugin.isShield);
  return shields.length > 0 && Query.collides(rat, shields).length > 0;
}

// Where the rat was when the current physics step began - set in step() just
// before Engine.update, so the collision handler can see the path it took.
let ratStepStart = null;

/**
 * Did the rat's CENTRE pass through a shield still standing on its way from
 * `from` to `to`? The tunnel case (2026-09-27): at 64 px/step the rat cleared a
 * 14px cage panel between two steps without ever touching it and landed on the
 * target, so touchingIntactShield saw nothing. A centre-line ray, not one as
 * wide as the rat, so a rat that merely passes beside a panel's edge on its way
 * through an opening (L10's column is open above and below) is not refused.
 */
function crossedIntactShield(from, to) {
  if (!from) return false;
  const shields = targetBodies.filter(b => b.plugin.isShield);
  if (!shields.length || Math.hypot(to.x - from.x, to.y - from.y) < 1) return false;
  return Query.ray(shields, from, to, 1).length > 0;
}

function onCollision(event) {
  for (const pair of event.pairs) {
    const { bodyA, bodyB } = pair;
    const isYoyoA = bodyA.label === 'rat';
    const isYoyoB = bodyB.label === 'rat';
    const isTargetA = bodyA.label === 'target';
    const isTargetB = bodyB.label === 'target';

    // Rope touching an obstacle. Counted rather than acted on: the wrap
    // itself is pure physics, this only tells us how often it happens.
    if (bodyA.label === 'rope' || bodyB.label === 'rope') {
      const other = bodyA.label === 'rope' ? bodyB : bodyA;
      // A blade severs the tail. This discrete test catches slow contacts;
      // detectBladeCuts covers the fast ones the engine would miss entirely.
      if (other.label === 'blade') {
        const seg = bodyA.label === 'rope' ? bodyA : bodyB;
        if (fastEnoughToCut(other, segSpeed(seg))) {
          cutRope({ x: other.position.x, y: other.position.y }, segSpeed(seg), other);
        } else {
          grazeBlade(other, seg.position, segSpeed(seg));
        }
        continue;
      }
      if (other.label === 'target' || other.label === 'bumper') ropeContactCount++;
      if (other.label === 'bumper') ropeBumperContactCount++;
      continue;
    }

    // Rat meets a bumper (task 237). Matter resolves the bounce itself; this
    // only reports it, so "was the bumper in the way?" is measured rather than
    // inferred from yanks - L15's verdict leaned on 0 yanks, and in the human
    // playtests only one run has ever yanked. collisionStart fires before the
    // resolver, so the velocity is the arrival speed, as for target hits.
    if ((isYoyoA && bodyB.label === 'bumper') || (isYoyoB && bodyA.label === 'bumper')) {
      const rat = isYoyoA ? bodyA : bodyB;
      const bumper = isYoyoA ? bodyB : bodyA;
      emit('bumper-contact', {
        speed: Math.hypot(rat.velocity.x, rat.velocity.y),
        bumperIndex: bumper.plugin.index,
      });
      continue;
    }

    // Giblet touches down: fire once per fragment (walls don't count — a
    // wall-bounced piece is still airborne).
    const isFragA = bodyA.label === 'fragment';
    const isFragB = bodyB.label === 'fragment';
    const isGroundA = bodyA.label === 'ground';
    const isGroundB = bodyB.label === 'ground';
    if ((isFragA && isGroundB) || (isFragB && isGroundA)) {
      const frag = isFragA ? bodyA : bodyB;
      if (!frag.plugin.landed) {
        frag.plugin.landed = true;
        emit('fragment-landed', { x: frag.position.x, size: frag.circleRadius || 6 });
      }
      continue;
    }

    if ((isYoyoA && isTargetB) || (isYoyoB && isTargetA)) {
      const target = isTargetA ? bodyA : bodyB;
      const yoyo = isYoyoA ? bodyA : bodyB;
      // The shield wins (2026-09-27, the player's policy). A contact with a real
      // target does not count while the rat overlaps any INTACT shield. Found by
      // the gate: L8 took damage through an intact cage. Matter had listed
      // ['TARGET', 'SHIELD'] in one step - the rat went through a flush 14px
      // panel and 6px into the target within one 38px step - and main.js counts
      // the first contact per cooldown, so list order decided it. Checking the
      // overlap, rather than reordering this batch, also covers a rat already
      // pressed against a panel from an earlier step: that contact is not
      // re-reported, so a reorder would never see it. A shield broken this step
      // has already left targetBodies, so it no longer counts as intact.
      // And a contact the rat reached by passing THROUGH a standing shield this
      // step, touching it or not, does not count either - see crossedIntactShield.
      const speed = Math.sqrt(yoyo.velocity.x ** 2 + yoyo.velocity.y ** 2);
      if (!target.plugin.isShield
        && (touchingIntactShield(yoyo) || crossedIntactShield(ratStepStart, yoyo.position))) {
        // Refused, but reported: how often the shield-wins rule takes a hit
        // from the player is a tuning number, and silence would hide it.
        emit('hit-shielded', { speed, material: target.plugin.materialKey });
        continue;
      }
      const material = MATERIALS[target.plugin.materialKey];

      const normal = pair.collision?.normal;
      let angleFactor = 1.0;
      if (speed > 0 && normal) {
        const dot = Math.abs((yoyo.velocity.x * normal.x + yoyo.velocity.y * normal.y) / speed);
        angleFactor = 0.3 + 0.7 * dot;
      }

      emit('yoyo-hit-target', {
        target,
        yoyo,
        speed,
        angleFactor,
        hitPoint: { x: (bodyA.position.x + bodyB.position.x) / 2, y: (bodyA.position.y + bodyB.position.y) / 2 },
        material,
      });
    }
  }
}

// Sub-steps per frame. Matter has no continuous collision detection, so a body
// that moves further in one step than an obstacle is wide passes straight
// through it. Measured on Level 7: rope segments move up to 234px per 16.7ms
// step against 44px-wide bumpers, and 89% of segment steps exceed the
// segment's own diameter - so at speed the rope simply teleports past
// obstacles. Splitting the step shortens each displacement proportionally.
let subSteps = 1;
// Capped: ?subs=1000 would run a thousand engine steps per frame and freeze the
// tab. 1 is shipped; the experiments that explored it never went past 4.
const MAX_SUB_STEPS = 8;
export function setSubSteps(n) { subSteps = Math.min(MAX_SUB_STEPS, Math.max(1, n | 0)); }
export function getSubSteps() { return subSteps; }

function clampRopeSpeed() {
  const cap = ropeConfig.maxSegStep;
  if (cap <= 0 || !ropeBodies.length) return;
  for (const seg of ropeBodies) {
    const { x, y } = seg.velocity;
    const sp = Math.hypot(x, y);
    if (sp > cap) Body.setVelocity(seg, { x: (x / sp) * cap, y: (y / sp) * cap });
  }
}

/**
 * A crossing that was too slow to cut.
 *
 * It used to be silent, and that is what made blades read as broken: the tail
 * sweeps through one, nothing happens, and nothing tells the player why. The
 * rule is speed, and a rule the player cannot see is indistinguishable from a
 * bug (player feedback, 2026-09-20). Emitting it also gives the first
 * measurement of the crossings that DON'T cut - until now telemetry recorded
 * only cuts, so the whole sub-threshold distribution was invisible and the
 * thresholds were set from cut/no-cut counts alone.
 *
 * Rate-limited per blade, or a tail resting against one would emit every step.
 */
const GRAZE_COOLDOWN = 0.2;        // sparks and scrape only

// Recording is bounded WITHOUT a time window, because every time window biases
// the sample the same way: it keeps the first crossing in the window, not the
// fastest, and the fastest is the one that decides where a threshold belongs.
// 0.2s (feedback and recording shared) thinned it to ~1 crossing per run; 0.05s
// still dropped 60% of them. Instead: at most one record per blade per STEP -
// several segments crossing in one step are one event - nothing at all while
// the tail is effectively still, which is a draped tail rather than a pass, and
// a hard ceiling per blade per run so localStorage cannot be flooded.
const GRAZE_STILL_SPEED = 5;       // px/step: below this nothing is crossing
const GRAZE_RECORD_CAP = 250;      // per blade per run

function grazeBlade(blade, at, speed) {
  if (ropeCut) return;
  // The cooldown gates the SPARKS, not the record. It gated both at first,
  // which quietly thinned the very distribution the grazes exist to measure:
  // during one fast sweep several segments cross, and only the first inside
  // each window would have been logged - an arbitrary sample, not the spread.
  const tailMax = maxTailSpeed();
  if (tailMax < GRAZE_STILL_SPEED) return;          // resting on it, not crossing it
  if (blade.plugin.lastGrazeStep === stepCount) return;   // one event, several segments
  blade.plugin.lastGrazeStep = stepCount;
  const recorded = blade.plugin.grazeRecords ?? 0;
  // Past the cap the crossing is still counted, as a drop, so the run's summary
  // shows its blade passes were thinned (audit 2026-12-24).
  if (recorded >= GRAZE_RECORD_CAP) { emit('blade-graze-dropped', { bladeIndex: blade.plugin.index }); return; }
  blade.plugin.grazeRecords = recorded + 1;

  const last = blade.plugin.lastGraze ?? -Infinity;
  const feedback = simClock - last >= GRAZE_COOLDOWN;
  if (feedback) blade.plugin.lastGraze = simClock;
  emit('blade-graze', {
    x: at.x, y: at.y, speed, tailMax,
    cutSpeed: blade.plugin.cutSpeed, bladeIndex: blade.plugin.index, feedback,
  });
}

/**
 * Swept detection for blades. Detect-only: unlike sweepRopeSegments it never
 * repositions anything, because a blade severs the tail rather than blocking it.
 *
 * This pass is not optional. The existing rope sweep queries only targets and
 * bumpers, so without this a segment travelling faster than the blade is wide
 * would pass straight through between steps and the cut would silently fail -
 * a hazard that kills only sometimes reads as arbitrary, which is worse for a
 * fail state than one that never fires. Both the segment paths and the LINES
 * between adjacent segments are tested, for the same reason resolveRopeLinks
 * exists: the rope is a chain of circles with gaps a thin blade can sit inside.
 *
 * @param prev    segment positions at the start of the step
 * @param speeds  segment speeds after Engine.update and the taut clamp but
 *                BEFORE the sweeps, which zero a stopped segment's velocity
 */
function detectBladeCuts(prev, speeds) {
  if (!bladeBodies.length || !ropeBodies.length || ropeCut) return;
  const r = ropeConfig.radius;
  const speedOf = i => speeds?.[i] ?? segSpeed(ropeBodies[i]);

  for (let i = 0; i < ropeBodies.length; i++) {
    const from = prev[i];
    if (!from) continue;
    const to = ropeBodies[i].position;
    const speed = speedOf(i);
    if (judgeCrossing(Query.ray(bladeBodies, from, to, r * 2), { x: to.x, y: to.y }, speed)) return;
  }

  for (let i = 0; i < ropeBodies.length - 1; i++) {
    const a = ropeBodies[i].position;
    const b = ropeBodies[i + 1].position;
    const speed = Math.max(speedOf(i), speedOf(i + 1));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (judgeCrossing(Query.ray(bladeBodies, a, b, r), mid, speed)) return;
  }
}

// One crossing may pass more than one blade. Every blade the crossing touched
// is tested, and the crossing cuts if it reaches ANY of their thresholds -
// testing only the first in list order (as until audit 2026-12-24) could judge
// a whip against a stiffer neighbour and record a cut as a graze. A crossing
// that cuts none is a graze of the first blade, as before. True = cut.
function judgeCrossing(hits, point, speed) {
  if (!hits.length) return false;
  const cutter = hits.find(h => fastEnoughToCut(h.body, speed));
  if (cutter) {
    cutRope(point, speed, cutter.body);
    return true;
  }
  grazeBlade(hits[0].body, point, speed);
  return false;
}

const segSpeed = s => Math.hypot(s.velocity.x, s.velocity.y);

/**
 * The fastest segment anywhere on the tail, right now.
 *
 * Recorded alongside every crossing because the cut RULE and the player's EYE
 * disagree: the rule tests the speed of the one segment touching the blade,
 * while the player sees the whole tail, whose tip can be moving an order of
 * magnitude faster. "I ran the tail past it fast" and "the part that touched
 * was slow" are both true, and without this number the data cannot say so.
 */
function maxTailSpeed() {
  let max = 0;
  for (const seg of ropeBodies) {
    const v = Math.hypot(seg.velocity.x, seg.velocity.y);
    if (v > max) max = v;
  }
  return max;
}

/**
 * A blade cuts only when the tail crosses it fast enough.
 *
 * It killed on ANY contact at first, and that was measured as wrong: across 24
 * bot runs roughly half ended in a cut no matter where the blades were placed,
 * because the tail hangs from a hand that teleports to the pointer - so "never
 * touch this" makes a blade an instant-death region rather than an obstacle, and
 * repositioning it cannot help. A speed gate turns it into "do not whip into
 * it", which is a test of control and therefore what Act 3 is actually for.
 * Mirrors how a shield gates on rat speed.
 *
 * @param speed  the crossing segment's speed, px per 60 Hz step (Matter's unit)
 */
function fastEnoughToCut(blade, speed) {
  return speed >= blade.plugin.cutSpeed;
}

/**
 * Sever the tail: detach the rope and announce it once per run. The tail speed
 * and the threshold it beat are carried through so telemetry can record them -
 * without that, cutSpeed cannot be calibrated from anything except cut/no-cut
 * counts, which is how it came to be 45% lethal on one level and 0% on two
 * others.
 */
function cutRope(at, speed = 0, blade = null) {
  if (ropeCut) return;
  ropeCut = true;
  // BEFORE detachRope, which empties ropeBodies: measured after it, every cut
  // recorded a tail speed of 0 and the cut half of the distribution was junk.
  const tailMax = maxTailSpeed();
  detachRope();
  emit('rope-cut', {
    x: at.x,
    y: at.y,
    speed,
    // Same fields as a graze: cuts and near-misses are two halves of one
    // distribution, and a threshold can only be set by looking at both.
    tailMax,
    cutSpeed: blade ? blade.plugin.cutSpeed : null,
    bladeIndex: blade ? blade.plugin.index : null,
  });
}

/**
 * Manual continuous collision detection for the rope.
 *
 * After the engine has moved the segments, sweep each one from where it was to
 * where it now is. If that path crosses an obstacle the discrete test missed,
 * binary-search the last point on the path that is still outside, put the
 * segment there, and kill its velocity so the ordinary solver takes over from
 * a legal position on the next step.
 *
 * Segments that moved less than their own radius are skipped - the discrete
 * test already handles those, and that skip is what keeps this cheap.
 */
function sweepRopeSegments(prev) {
  if (!ropeBodies.length) return;
  const obstacles = targetBodies.concat(bumperBodies);
  if (!obstacles.length) return;
  const r = ropeConfig.radius;

  for (let i = 0; i < ropeBodies.length; i++) {
    const seg = ropeBodies[i];
    const from = prev[i];
    if (!from) continue;
    const dx = seg.position.x - from.x;
    const dy = seg.position.y - from.y;
    if (Math.hypot(dx, dy) <= r) continue;

    if (!Query.ray(obstacles, from, seg.position, r * 2).length) continue;

    // Last free point along the path. 8 iterations resolves the path to
    // under half a percent of its length, which is far below a segment.
    let free = 0, blocked = 1;
    for (let k = 0; k < 8; k++) {
      const mid = (free + blocked) / 2;
      const pt = { x: from.x + dx * mid, y: from.y + dy * mid };
      if (Query.point(obstacles, pt).length) blocked = mid; else free = mid;
    }
    if (bumperBodies.length && Query.ray(bumperBodies, from, seg.position, r * 2).length) ropeBumperContactCount++;
    Body.setPosition(seg, { x: from.x + dx * free, y: from.y + dy * free });
    Body.setVelocity(seg, { x: 0, y: 0 });
    ropeContactCount++;
  }
}

/**
 * Second CCD pass, at the link level.
 *
 * Sweeping each segment stops the bodies penetrating, but the rope is a chain
 * of circles with space between them, so the LINE joining two segments can cut
 * an obstacle while neither endpoint is inside it - measured at 5-7.5% of
 * links. Closing the gap geometrically helps but cannot reach zero, because a
 * link can sweep across an obstacle within a single step.
 *
 * Same trick as the segment sweep: if a link crosses now, walk both endpoints
 * back toward where they were until it does not. Shape-agnostic, so it works
 * for circles and rectangles alike.
 */
function resolveRopeLinks(prev) {
  const obstacles = targetBodies.concat(bumperBodies);
  if (!obstacles.length || ropeBodies.length < 2) return;
  const w = ropeConfig.radius * 2;

  for (let i = 0; i < ropeBodies.length - 1; i++) {
    const a = ropeBodies[i], b = ropeBodies[i + 1];
    if (!Query.ray(obstacles, a.position, b.position, w).length) continue;
    const pa = prev[i], pb = prev[i + 1];
    if (!pa || !pb) continue;
    // Already crossing before the step: rewinding cannot help, and forcing it
    // would freeze the rope against the obstacle.
    if (Query.ray(obstacles, pa, pb, w).length) continue;
    if (bumperBodies.length && Query.ray(bumperBodies, a.position, b.position, w).length) ropeBumperContactCount++;

    let free = 0, blocked = 1;
    for (let k = 0; k < 6; k++) {
      const t = (free + blocked) / 2;
      const A = { x: pa.x + (a.position.x - pa.x) * t, y: pa.y + (a.position.y - pa.y) * t };
      const B = { x: pb.x + (b.position.x - pb.x) * t, y: pb.y + (b.position.y - pb.y) * t };
      if (Query.ray(obstacles, A, B, w).length) blocked = t; else free = t;
    }
    Body.setPosition(a, { x: pa.x + (a.position.x - pa.x) * free, y: pa.y + (a.position.y - pa.y) * free });
    Body.setPosition(b, { x: pb.x + (b.position.x - pb.x) * free, y: pb.y + (b.position.y - pb.y) * free });
    Body.setVelocity(a, { x: 0, y: 0 });
    Body.setVelocity(b, { x: 0, y: 0 });
    ropeContactCount++;
  }
}

/**
 * Swept collision for the RAT, against targets and bumpers.
 *
 * The rat used to have none on purpose - it is large enough for discrete
 * collision, and the arena boundaries are 800px thick precisely so it cannot
 * cross them in one step. Shields broke that reasoning: a panel is 12-14px
 * thick while the rat travels 20-100+ px per step, so the rat could pass
 * clean through a shield and hit the target it was guarding without ever
 * touching it. Measured 2026-09-20 on human runs (hits at 48, 52, 60 and 61
 * px/step through a 14px panel) and reproduced by the bot in 3 of 16 runs.
 * Thickening panels cannot fix it: the rat peaks at 250-460 px/step.
 *
 * REWIND ONLY, no collision response of its own: on detecting a crossing the
 * rat is moved back to the last free point with its VELOCITY UNTOUCHED, so the
 * next step collides normally and the existing shield break/block path, the
 * bounce and the hit event all run exactly as they do for a slow approach.
 * Contrast sweepRopeSegments, which also zeroes velocity - a rope segment is
 * meant to stop dead against an obstacle; the rat is meant to hit it.
 *
 * A/B over the same 16-run bot sequence, three repetitions each: without it,
 * 3 tunnelled hits every time and 16/16 runs cleared; with it, 0 tunnelled hits
 * every time and 14-15/16 cleared. The lost clears are the fix working, not a
 * new bug - the bot arrives at the L7 cage at ~46 px/step against a light
 * panel's 45, so it used to slip through a panel it could barely break and now
 * has to break it. Human runs broke that cage in 4 of 4, so nothing was retuned
 * on the bot's behalf; a cage is simply a harder gate now than when it leaked.
 */
function sweepRat(prev) {
  if (!ratBody || !prev) return;
  const obstacles = targetBodies.concat(bumperBodies);
  if (!obstacles.length) return;

  const r = ratBody.plugin.radius;
  const dx = ratBody.position.x - prev.x;
  const dy = ratBody.position.y - prev.y;
  // Under its own radius, discrete collision cannot have been skipped over.
  if (Math.hypot(dx, dy) <= r) return;
  // Already overlapping: Matter is resolving this contact itself, and rewinding
  // would fight it - UNLESS the rat got there by passing through a standing
  // shield, in which case the overlap is the tunnel, not a contact, and leaving
  // it would strand the rat inside the cage (2026-09-27, seed 60 on L8).
  if (Query.point(obstacles, ratBody.position).length && !crossedIntactShield(prev, ratBody.position)) return;
  if (!Query.ray(obstacles, prev, ratBody.position, r * 2).length) return;

  let free = 0, blocked = 1;
  for (let k = 0; k < 8; k++) {
    const mid = (free + blocked) / 2;
    const pt = { x: prev.x + dx * mid, y: prev.y + dy * mid };
    if (Query.point(obstacles, pt).length) blocked = mid; else free = mid;
  }
  Body.setPosition(ratBody, { x: prev.x + dx * free, y: prev.y + dy * free });
  ratSweepCount++;
}

/**
 * Maximum tail length (task 195; shipped on at taut 1.25 since 2026-09-27,
 * ?dev=1&taut=N overrides it).
 *
 * Why it exists: the hand is the pointer, so it can jump hundreds of px in one
 * frame, and Matter's constraints then leave the chain stretched while they
 * catch up - measured 2.5x rest after a 150px+ hand jump. At heft 1 that lasts
 * 1-3 frames and sits 76% in the hand->first-segment link, too brief to see. At
 * heft 25 a 500:1 rat-to-segment ratio defeats the solver, the stretch spreads
 * along the chain and lasts up to 21 frames, and the tail visibly doubles. More
 * constraint iterations (150, 400) and 4 sub-steps changed nothing measurable.
 *
 * One forward pass from the hand to the rat. Each link is held to rest x taut;
 * the two zero-rest joins (hand->segment 0, last segment->tail base) are
 * allowed (taut - 1) x one segment length. Because every body is fixed against
 * a parent that is already final, one pass bounds every link - no iteration.
 *
 *  - A clamped segment keeps the move as velocity, as a solved constraint
 *    would, so the tail follows the hand rather than being dragged dead.
 *  - A clamped RAT is pulled in, and the part of its velocity carrying it away
 *    from the tail is replaced by the tail's own: the taut-rope tug. The hand
 *    is infinitely strong, so a yanked rat comes along at once (the player's
 *    choice, 2026-09-25); momentum across the tail - the swing, where heft's
 *    heaviness lives - is left alone.
 */
function enforceTautRope() {
  if (!stringConstraint || !ratBody || ropeBodies.length === 0 || ratBody.isStatic) return;
  tautChecks++;
  const segLen = ropeRestLength / ropeBodies.length;
  const joinMax = (taut - 1) * segLen;
  const linkMax = taut * segLen;

  let parent = stringConstraint.pointA;   // the hand
  for (let i = 0; i < ropeBodies.length; i++) {
    const seg = ropeBodies[i];
    const max = i === 0 ? joinMax : linkMax;
    const dx = seg.position.x - parent.x, dy = seg.position.y - parent.y;
    const d = Math.hypot(dx, dy);
    if (d > max && d > 0) {
      const k = max / d;
      const mx = parent.x + dx * k - seg.position.x;
      const my = parent.y + dy * k - seg.position.y;
      const v = seg.velocity;
      // mx,my is a distance moved in THIS step, but Matter's velocity is px per
      // 60 Hz step (Body._baseDelta) after every step, at any frame rate. Added
      // as is ('frame', shipped), the share of the move kept depends on frame
      // rate - 0.36x of the physical value on the player's 165 Hz display, 1x
      // for the 60 Hz bots, 2x at 30 fps. 'physical' scales it to the 60 Hz
      // unit, so every rate keeps what 60 Hz keeps. Pinning every rate to the
      // 165 Hz share instead cut the 60 Hz pump bot's peak 100 -> 40 and failed
      // the gate's L8 shield case (2026-12-24). Task 239 decides by feel.
      const keep = tautVel === 'physical' && seg.deltaTime > 0 ? Body._baseDelta / seg.deltaTime : 1;
      Body.setPosition(seg, { x: seg.position.x + mx, y: seg.position.y + my });
      Body.setVelocity(seg, { x: v.x + mx * keep, y: v.y + my * keep });
    }
    parent = { x: seg.position.x, y: seg.position.y };
  }

  // Tail base in world space - the same offset buildRope's last constraint uses.
  const { x: baseX, y: baseY } = tailBaseWorld(ratBody.position, ratBody.angle, ratBody.plugin.radius);
  const last = ropeBodies[ropeBodies.length - 1];
  const dx = baseX - last.position.x, dy = baseY - last.position.y;
  const d = Math.hypot(dx, dy);
  if (d <= joinMax || d === 0) return;

  const nx = dx / d, ny = dy / d;   // unit vector from the tail out to the rat
  const pull = d - joinMax;
  Body.setPosition(ratBody, { x: ratBody.position.x - nx * pull, y: ratBody.position.y - ny * pull });
  const v = ratBody.velocity, lv = last.velocity;
  const away = v.x * nx + v.y * ny;
  const tailAway = lv.x * nx + lv.y * ny;
  const cut = away > tailAway ? away - tailAway : 0;
  if (cut > 0) Body.setVelocity(ratBody, { x: v.x - nx * cut, y: v.y - ny * cut });
  tautTugs.push(Math.round(cut * 100) / 100);
}

/**
 * Current tail length over its rest length (task 198): hand -> every segment
 * -> the rat's tail base, against the chain's rest length ((n-1) segment
 * lengths; the hand and tail-base joins rest at 0). 1 = at rest length. Read
 * right after the step, which is what the renderer draws, so this is the
 * stretch the player sees. null with no hand-held rope.
 */
export function getRopeStretch() {
  if (!stringConstraint || !ratBody || ropeBodies.length < 2 || !ropeRestLength) return null;
  const hand = stringConstraint.pointA;
  const { x: baseX, y: baseY } = tailBaseWorld(ratBody.position, ratBody.angle, ratBody.plugin.radius);
  let path = Math.hypot(ropeBodies[0].position.x - hand.x, ropeBodies[0].position.y - hand.y);
  for (let i = 1; i < ropeBodies.length; i++) {
    const a = ropeBodies[i - 1].position, b = ropeBodies[i].position;
    path += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const last = ropeBodies[ropeBodies.length - 1].position;
  path += Math.hypot(baseX - last.x, baseY - last.y);
  const rest = (ropeBodies.length - 1) * (ropeRestLength / ropeBodies.length);
  return path / rest;
}

export function step(delta) {
  simClock += delta / 1000;
  stepCount++;
  const dt = subSteps === 1 ? delta : delta / subSteps;
  for (let i = 0; i < subSteps; i++) {
    advanceHand(dt / 1000);   // elapsed time, so the limit is per second on any screen
    clampRopeSpeed();
    const prev = ropeConfig.ccd && ropeBodies.length
      ? ropeBodies.map(s => ({ x: s.position.x, y: s.position.y }))
      : null;
    // The rat is swept whenever CCD is on, rope or no rope: a shield is thin
    // enough to be crossed in one step at ordinary swing speed.
    const prevRat = ropeConfig.ccd && ratBody
      ? { x: ratBody.position.x, y: ratBody.position.y }
      : null;
    // For the collision handler, which runs inside Engine.update: always set,
    // whatever ccd is, because refusing a hit through a shield is a rule of the
    // game rather than part of the optional sweep.
    ratStepStart = ratBody ? { x: ratBody.position.x, y: ratBody.position.y } : null;
    Engine.update(engine, dt);
    // Before the sweeps, so a segment or rat pulled through a shield or blade by
    // a tug is swept along the path it actually took.
    if (taut > 0) enforceTautRope();
    // Speeds as the step left them, before the sweeps: a sweep that stops a
    // segment at a target or bumper zeroes its velocity, and a tail that whipped
    // through a blade and into the obstacle in one step must still be cut.
    const speeds = prev ? ropeBodies.map(segSpeed) : null;
    if (prev) { sweepRopeSegments(prev); resolveRopeLinks(prev); detectBladeCuts(prev, speeds); }
    if (prevRat) sweepRat(prevRat);
  }
}

/**
 * Dev-only mass experiment (?dev=1&heft=N). Scales the rat's mass while the
 * TAIL stays at its unscaled weight, because the ratio is the dial and the
 * absolute mass is not.
 *
 * Measured 2026-09-21, 12 seeded runs per setting: scaling the rat alone with
 * the tail coupled to it (segMass = ratMass x massFrac) changes precisely
 * nothing - at 5x mass all twelve peak speeds came back identical to the digit,
 * because gravity is an acceleration, rigid constraints resolve ratios and
 * Matter's frictionAir is a velocity multiplier, so uniform mass scaling
 * cancels everywhere. That is why docs/mechanics.md records mass as nearly inert.
 *
 * Break the coupling and it is a strong dial - rat mass against a light tail
 * (measured on the PRE-2026-09-27 rope, massFrac 0.05, bot runs):
 *   heft 1   peak 174, median 61, 3 hits, 2.4s
 *   heft 2   peak 130, median 47, 4 hits, 3.3s
 *   heft 3   peak 109, median 46, 4 hits, 3.3s
 *   heft 5   peak  85, median 37, 5 hits, 5.9s
 *
 * SHIPPED AT 25 since 2026-09-27 - the heavy feel, chosen by the player on 69
 * human runs (with drag 1.5, baked into rat.js, and taut 1.25). Shipped as heft
 * itself, not converted to a lighter tail: see ropeConfig.massFrac for why the
 * two are not the same physics. ?heft=N overrides it absolutely - heft=1 is the
 * pre-2026-09-27 light rat. Any other value is again a campaign-wide
 * recalibration: shield tiers, blade cut speeds, parHits and the speed meter are
 * all keyed to absolute speeds.
 *
 * "Mass is inert" (the 5x test above) is weaker than it reads. Uniform scaling
 * does move trajectories - doubling every mass diverged by up to 1.2px within 10
 * frames, as much as any real change - and the "identical to the digit" peaks
 * were the bot's first-frame grab jump, which comes before any divergence. Treat
 * mass as NEARLY inert statistically, never as exactly inert.
 */
export const SHIPPED_HEFT = 25;
let heft = SHIPPED_HEFT;
export function setHeft(n) { heft = Number(n) > 0 ? Number(n) : SHIPPED_HEFT; }
export function getHeft() { return heft; }

/**
 * Dev-only companion to heft (?dev=1&drag=N). Scales the rat's frictionAir.
 *
 * frictionAir removes a fixed fraction of velocity every step, so it sets where
 * pumping and loss balance. The player chose drag 1.5 with heft 25 (2026-09-27);
 * it is baked into rat.js's frictionAir, so drag is now a multiplier on the
 * heavy feel's values - drag 1 is the shipped game.
 */
let drag = 1;
// 0 is a legal experiment (no air drag at all), so this cannot use heft's
// `|| 1` - but a bare `?drag=` must not become 0 by way of Number('').
export function setDrag(n) {
  const v = Number(n);
  drag = n !== '' && n != null && Number.isFinite(v) && v >= 0 ? v : 1;
}
export function getDrag() { return drag; }

/**
 * Maximum tail length: no rope link may exceed its rest length x taut. See
 * enforceTautRope. SHIPPED ON at 1.25 since 2026-09-27 - at heft 25 the rat
 * outweighs each tail segment 500:1, and Matter's solver cannot hold the chain
 * together without it (the tail stretched past double length).
 * ?dev=1&taut=N overrides it; taut=0 turns it off, for A/B only.
 */
let taut = 1.25;
export function setTaut(n) {
  const v = Number(n);
  taut = Number.isFinite(v) && v >= 1 ? v : 0;
}
export function getTaut() { return taut; }

// How a clamped rope segment's move becomes velocity (task 239). 'frame' is
// shipped: the move is added to Matter's velocity as is, so the share kept
// depends on frame rate (see enforceTautRope). 'physical' converts it to px per
// 60 Hz step, as Matter's velocity is, so every frame rate keeps the 60 Hz
// share. A dev knob (?tautvel=physical) so the player can feel it before it
// ships; any change to the shipped value needs a LAYOUT_VERSION bump.
let tautVel = 'frame';
export function setTautVel(mode) { tautVel = mode === 'physical' ? 'physical' : 'frame'; }
export function getTautVel() { return tautVel; }

// Telemetry for the pass (task 198) - counted, never acted on. Every step the
// pass examines is a check; a tug is a step that pulled the rat in, with the
// away-from-tail velocity it removed (0 when none needed removing). All checks
// are counted, not only the tugs, so a tug RATE is recoverable (L0541).
let tautChecks = 0;
let tautTugs = [];
export function getTautStats() { return { checks: tautChecks, tugs: tautTugs.slice() }; }

export function spawnRat(x, y, variantKey, asStatic = false) {
  if (ratBody) Composite.remove(world, ratBody);
  const v = RAT_VARIANTS[variantKey];
  ratBody = Bodies.circle(x, y, v.radius, {
    label: 'rat',
    restitution: v.restitution,
    friction: v.friction,
    frictionAir: v.frictionAir * drag,
    collisionFilter: { category: CAT.RAT, mask: MASK.RAT },
    plugin: { impactMultiplier: v.impactMultiplier, variantKey, radius: v.radius, isCircle: true, fragmentsSpawned: false },
  });
  // The tail's share is taken from the UNHEFTED mass, so heft changes the rat's
  // weight relative to its tail rather than scaling the whole system (which is
  // a no-op - see setHeft).
  ratBody.plugin.baseMass = v.mass;
  Body.setMass(ratBody, v.mass * heft);
  if (asStatic) Body.setStatic(ratBody, true);
  Composite.add(world, ratBody);
  return ratBody;
}

export function attachString(pivotX, pivotY, length, stiffness = 1.0) {
  detachRope();
  pivotTarget = { x: pivotX, y: pivotY };
  pivotActual = { x: pivotX, y: pivotY };
  engine.constraintIterations = 2;   // Matter's default, for the single-constraint path
  if (stringConstraint) Composite.remove(world, stringConstraint);
  // Grip the tail base, not the body center — matches the tail-start point
  // drawn in renderer's drawRat, so the rat hangs from its tail.
  const r = ratBody.plugin.radius;
  stringConstraint = Constraint.create({
    pointA: { x: pivotX, y: pivotY },
    bodyB: ratBody,
    pointB: tailBaseLocal(r),
    length,
    stiffness,
    damping: 0.0,
  });
  Composite.add(world, stringConstraint);
}

/**
 * Segmented rope tail (task 117) - the alternative to attachString.
 *
 * A chain of small collidable bodies from the pivot to the rat's tail base,
 * so the tail can drape over geometry and coil around obstacles. Wrapping is
 * not simulated: it falls out of segments colliding with the world, which is
 * why a Matter body chain was the only approach that could deliver it.
 *
 * The chain runs pivot -> seg0 -> ... -> segN-1 -> rat tail base, and total
 * reach stays `length` so the swing radius matches the old constraint.
 * stringConstraint is deliberately reused for the pivot link: everything
 * downstream (updatePivot, the renderer's displayPivot) means "the constraint
 * anchored at the pivot", and that is still exactly what it is.
 */
// Rope tunables, exposed so they can be swept and measured rather than
// guessed. Defaults are the tuned values; see the task-117 sweep.
let ropeConfig = {
  // Both values come from the task-117 sweep, not from taste. Segment mass is
  // the dominant term: at 1-2% of rat mass the rope swallows the swing (peak
  // 40-161, never clears) because a near-massless chain cannot pull a body 100x
  // heavier through Matter's solver. At 25% it matches the no-rope baseline but
  // reads as a chain rather than a tail. 5% with ~48 iterations clears 100% of
  // runs at peak 208-240 against a 315 baseline - a 25-30% momentum cost, which
  // is the hindrance the rope is for.
  //
  // Of the rat's BASE mass (plugin.baseMass) - heft (25 since 2026-09-27) makes
  // the rat 25x heavier against this tail. Do NOT fold heft in here as a 25x
  // lighter tail (0.002): same ratio, but NOT the same physics - Matter is not
  // exactly scale-invariant, and that form diverged from the played heft 25 by
  // up to 2px within 10 frames (a rounding-level change stays near 1e-10).
  massFrac: 0.05,       // per segment, as a fraction of the rat's base mass
  iterations: 48,       // engine.constraintIterations while a rope is attached
  stiffness: 1.0,
  // 5.0 measured best with link-level CCD: spacing is 13px, so a 10px-wide
  // segment leaves a 3px gap that the link pass then covers. Fatter (6.5) or
  // thinner (3.5) both did slightly worse.
  radius: 5.0,
  friction: 0.4,
  frictionAir: 0.0005,
  // Max px a segment may travel per sub-step. Rope segments whip faster than
  // the rat (432 vs 247 px/step measured), and a 7px segment crossing 44px of
  // bumper in one step never registers a contact - Matter has no continuous
  // collision detection. Clamping the segments alone fixes tunneling without
  // touching the rat's speed, which is what the game is actually about.
  // 0 = unclamped.
  maxSegStep: 0,
  // Swept collision for rope segments. Matter 0.19 has no continuous
  // collision detection, and a 7px segment crossing a 44px bumper in one step
  // simply never overlaps it, so no contact is generated. Sweeping the path
  // catches what the discrete test misses. Only the rope needs this: the rat
  // is large and carries the damage.
  ccd: true,
};

export function setRopeConfig(cfg) { Object.assign(ropeConfig, cfg); }
export function getRopeConfig() { return { ...ropeConfig }; }

/**
 * Builds the segment chain and every constraint EXCEPT the pivot anchor, so a
 * tail can exist without a hand holding it - lying on the ground waiting to be
 * picked up. `dirX`/`dirY` is the unit direction the chain is laid out along
 * from the origin: straight down for a hanging rope, sideways for a tail
 * sprawled on the floor. Call anchorRope() to hang it from a hand.
 *
 * Segments are spawned at rest in their final positions rather than dropped and
 * left to settle, so the tail tip lands somewhere computable - dev/gate.mjs has
 * no harness access on the non-dev path and has to click it.
 */
export function buildRope(originX, originY, length, segments = 10, stiffness = ropeConfig.stiffness, dirX = 0, dirY = 1) {
  detachRope();
  // Matter solves constraints twice per step by default, which is nowhere near
  // enough for a 10-link chain: the links stretch ~30% under the rat's weight,
  // lengthening the pendulum and absorbing the energy a swing puts in. Restored
  // in attachString so the un-roped path keeps its original behaviour.
  engine.constraintIterations = ropeConfig.iterations;
  if (stringConstraint) { Composite.remove(world, stringConstraint); stringConstraint = null; }

  const segLen = length / segments;
  ropeRestLength = length;
  const r = ratBody.plugin.radius;
  // Each segment carries a small share of the rat's mass: enough to drape and
  // to bleed momentum when it catches, not enough to dominate the pendulum.
  const segMass = Math.max(0.0008, (ratBody.plugin.baseMass ?? ratBody.mass) * ropeConfig.massFrac);

  for (let i = 0; i < segments; i++) {
    // Circles, not thin rectangles: a 3px-thick box chain jitters and can
    // tunnel, and for draping over obstacles the silhouette comes from the
    // renderer anyway.
    const along = (i + 0.5) * segLen;
    const seg = Bodies.circle(originX + dirX * along, originY + dirY * along, ropeConfig.radius, {
      label: 'rope',
      friction: ropeConfig.friction,   // grips when wrapped rather than sliding off
      frictionAir: ropeConfig.frictionAir,  // 10 segments of drag adds up
      restitution: 0.0,
      collisionFilter: { category: CAT.ROPE, mask: MASK.ROPE },
      plugin: { segIndex: i },
    });
    Body.setMass(seg, segMass);
    ropeBodies.push(seg);
    Composite.add(world, seg);
  }

  for (let i = 0; i < segments - 1; i++) {
    ropeConstraints.push(Constraint.create({
      bodyA: ropeBodies[i],
      bodyB: ropeBodies[i + 1],
      length: segLen,
      stiffness,
      damping: 0,
    }));
  }

  // Last segment -> the rat's tail base, the same offset attachString uses,
  // so the rat still hangs by its tail rather than its centre.
  ropeConstraints.push(Constraint.create({
    bodyA: ropeBodies[ropeBodies.length - 1],
    bodyB: ratBody,
    pointB: tailBaseLocal(r),
    length: 0,
    stiffness,
    damping: 0,
  }));

  Composite.add(world, ropeConstraints);
  return ropeBodies;
}

/**
 * Holds the pre-grab pose exactly as spawned by making the rat and every rope
 * segment static. Without this the chain settles into a pile within a second:
 * pairwise constraints keep neighbours 13px apart but nothing keeps the tail
 * straight, so it coils. Freezing buys a tidy laid-out tail AND a tail tip at a
 * position that can be computed rather than observed - which dev/gate.mjs needs,
 * having no harness access on the non-dev path. anchorRope thaws it.
 */
export function freezeForGrab() {
  if (ratBody) Body.setStatic(ratBody, true);
  ropeBodies.forEach(b => Body.setStatic(b, true));
}

/**
 * Hangs an already-built rope from a hand position - this is the grab. Creates
 * the one constraint buildRope deliberately leaves out, and only then do
 * pivotTarget/pivotActual become live: until a hand is holding the tail there
 * is no pivot for updatePivot to move.
 */
export function anchorRope(x, y, stiffness = ropeConfig.stiffness) {
  if (!ropeBodies.length || stringConstraint) return null;
  // Thaw whatever freezeForGrab froze - the grab is where physics takes over.
  if (ratBody) Body.setStatic(ratBody, false);
  ropeBodies.forEach(b => Body.setStatic(b, false));
  pivotTarget = { x, y };
  pivotActual = { x, y };
  // The grab is where a run's telemetry starts, so the taut counters do too.
  tautChecks = 0;
  tautTugs = [];
  // Hand -> first segment. Length 0: the rope's own segments provide reach.
  stringConstraint = Constraint.create({
    pointA: { x, y },
    bodyB: ropeBodies[0],
    length: 0,
    stiffness,
    damping: 0,
  });
  ropeConstraints.push(stringConstraint);
  Composite.add(world, stringConstraint);
  return stringConstraint;
}

export function isRopeAnchored() { return stringConstraint !== null; }

/** Build and hang in one call - the original behaviour, unchanged for callers. */
export function attachRope(pivotX, pivotY, length, segments = 10, stiffness = ropeConfig.stiffness) {
  buildRope(pivotX, pivotY, length, segments, stiffness);
  anchorRope(pivotX, pivotY, stiffness);
  return ropeBodies;
}

export function detachRope() {
  ropeContactCount = 0;
  ropeBumperContactCount = 0;
  ratSweepCount = 0;
  simClock = 0;
  stepCount = 0;
  ropeConstraints.forEach(c => { try { Composite.remove(world, c); } catch { /* already gone */ } });
  ropeBodies.forEach(b => { try { Composite.remove(world, b); } catch { /* already gone */ } });
  if (ropeConstraints.includes(stringConstraint)) stringConstraint = null;
  ropeConstraints = [];
  ropeBodies = [];
}

export function getRopeBodies() { return ropeBodies; }
export function getRopeContactCount() { return ropeContactCount; }
/** Tail contacts with bumpers only - a subset of getRopeContactCount (task 237). */
export function getRopeBumperContactCount() { return ropeBumperContactCount; }

/**
 * Where a moving target sits in its drift, -1..1 (task 237): its offset from
 * the spawn position over the movement range, so -1 is the low-x / low-y end.
 * Read from the body's position rather than from a clock: telemetry's run
 * clock also runs before the grab and through hit-stop, while the target only
 * moves during SWINGING, so a hit time cannot be turned back into a phase.
 * null for a target that does not move.
 */
export function getDrift(body) {
  const m = body?.plugin?.movement;
  if (!m || !m.rangePx) return null;
  const offset = m.axis === 'x' ? body.position.x - m.basePos.x : body.position.y - m.basePos.y;
  return Math.max(-1, Math.min(1, offset / m.rangePx));
}
/** Rat crossings caught and rewound by sweepRat - diagnostic, read by rigs. */
export function getRatSweepCount() { return ratSweepCount; }

/**
 * Total turning along the rope, in radians. A taut straight rope is ~0; a rope
 * bent around an obstacle accumulates real angle. This is the quantity that
 * says whether "wrap" is actually happening, as opposed to the rope merely
 * touching something.
 */
export function getRopeBend() {
  if (ropeBodies.length < 3) return 0;
  let total = 0;
  for (let i = 1; i < ropeBodies.length - 1; i++) {
    const a = ropeBodies[i - 1].position, b = ropeBodies[i].position, c = ropeBodies[i + 1].position;
    let d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    total += Math.abs(d);
  }
  return total;
}

/**
 * Player yank: pull the rat toward the pivot to slacken and unwind a caught
 * rope.
 *
 * Strictly non-accelerating by construction. Tangential motion is damped, a
 * radial component toward the pivot is added, and the result is then clamped
 * to the speed the rat already had. A yank that could raise speed would become
 * the fastest way to swing and the whole game would collapse into click-spam,
 * so the clamp is the mechanic's safety property, not a tuning choice.
 */
export function yankRope(strength = 90) {
  if (!ratBody || !stringConstraint) return false;
  const pivotPoint = stringConstraint.pointA;
  const dx = pivotPoint.x - ratBody.position.x;
  const dy = pivotPoint.y - ratBody.position.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const v = ratBody.velocity;
  const speedBefore = Math.hypot(v.x, v.y);

  let nx = v.x * 0.8 + (dx / dist) * strength;
  let ny = v.y * 0.8 + (dy / dist) * strength;
  const after = Math.hypot(nx, ny);
  if (after > speedBefore && after > 0) {
    const k = speedBefore / after;
    nx *= k; ny *= k;
  }
  Body.setVelocity(ratBody, { x: nx, y: ny });
  return true;
}

export function spawnTargets(levelTargets, shieldSpeedScale = 1) {
  targetBodies.forEach(b => Composite.remove(world, b));
  targetBodies = [];

  for (const rawTd of levelTargets) {
    // Shields name a tier; the tier supplies material and breakSpeed. Resolved
    // here so both the circle and rectangle branches below get it for free.
    const td = resolveShieldTier(rawTd, shieldSpeedScale);
    const x = td.x * canvasW;
    const y = td.y * canvasH;
    const material = MATERIALS[td.material];
    // Fail at level load, not on the first hit inside Matter's collision
    // callback, where a typo would surface mid-swing (audit 2026-12-24).
    if (!material) {
      throw new Error(`Unknown material "${td.material}" - expected one of ${Object.keys(MATERIALS).join(', ')}`);
    }

    let body;
    if (td.shape === 'wedge') {
      // An angle-rewarding target: blunt open face, armoured point. The shape
      // is convex on purpose - Matter falls back to poly-decomp for concave
      // vertex sets, and that library was deleted in task 100 (2026-09-19).
      body = Bodies.fromVertices(x, y, [wedgeVerts(td.size, td.spikeDir)], {
        isStatic: true,
        label: 'target',
        restitution: material.restitution,
        friction: 0.5,
        collisionFilter: { category: CAT.TARGET, mask: MASK.TARGET },
        plugin: {
          materialKey: td.material,
          cracked: false,
          crackPattern: null,
          width: td.size,
          height: td.size,
          fragmentsSpawned: false,
          isShield: false,
          breakSpeed: 0,
          spikeDir: td.spikeDir,
          movement: makeMovementPlugin(td.movement, x, y),
        },
      });
    } else if (td.shape === 'circle') {
      body = Bodies.circle(x, y, td.r, {
        isStatic: true,
        label: 'target',
        restitution: material.restitution,
        friction: 0.5,
        collisionFilter: { category: CAT.TARGET, mask: MASK.TARGET },
        plugin: {
          materialKey: td.material,
          cracked: false,
          crackPattern: null,
          isCircle: true,
          radius: td.r,
          fragmentsSpawned: false,
          isShield: td.isShield || false,
          breakSpeed: td.breakSpeed || 0,
          movement: makeMovementPlugin(td.movement, x, y),
        },
      });
    } else {
      body = Bodies.rectangle(x, y, td.w, td.h, {
        isStatic: true,
        label: 'target',
        restitution: material.restitution,
        friction: 0.5,
        collisionFilter: { category: CAT.TARGET, mask: MASK.TARGET },
        plugin: {
          materialKey: td.material,
          cracked: false,
          crackPattern: null,
          width: td.w,
          height: td.h,
          fragmentsSpawned: false,
          isShield: td.isShield || false,
          breakSpeed: td.breakSpeed || 0,
          movement: makeMovementPlugin(td.movement, x, y),
        },
      });
    }
    Composite.add(world, body);
    targetBodies.push(body);
  }
  return targetBodies;
}

function makeMovementPlugin(movement, x, y) {
  if (!movement) return null;
  return {
    axis: movement.axis,
    rangePx: movement.range * (movement.axis === 'x' ? canvasW : canvasH),
    period: movement.period,
    basePos: { x, y },
  };
}

export function updateMovingTargets(elapsed) {
  for (const body of targetBodies) {
    const m = body.plugin.movement;
    if (!m) continue;
    const offset = Math.sin((elapsed / m.period) * Math.PI * 2) * m.rangePx;
    const pos = { x: m.basePos.x, y: m.basePos.y };
    if (m.axis === 'x') pos.x += offset; else pos.y += offset;
    Body.setPosition(body, pos);
  }
}

/**
 * Blades cut the tail. Masked to ROPE only, so the rat passes straight through
 * one - the hazard is about tail control, not a second wall. Viable only because
 * the rope carries swept collision (task 124 took link crossings under 1%);
 * without it a blade would kill through contacts the renderer never drew.
 *
 * Cuts only when the crossing segment's speed reaches the blade's `cutSpeed`,
 * which its `bladeTier` supplies (BLADE_TIERS in target.js); a slower crossing
 * is a graze. Blades killed on any contact until the speed gate - see
 * fastEnoughToCut for why that was measured as wrong.
 */
export function spawnBlades(levelBlades = []) {
  bladeBodies.forEach(b => Composite.remove(world, b));
  bladeBodies = [];

  for (const raw of levelBlades) {
    // The tier supplies the cut speed and, through plugin.tier, the look
    // (resolveBladeTier in target.js). There is no default: it throws.
    const bd = resolveBladeTier(raw);
    const body = Bodies.rectangle(bd.x * canvasW, bd.y * canvasH, bd.w, bd.h, {
      isStatic: true,
      label: 'blade',
      isSensor: true,   // it severs rather than deflects; nothing should bounce
      angle: (bd.angle || 0) * Math.PI / 180,
      collisionFilter: { category: CAT.BLADE, mask: MASK.BLADE },
      // `index` so a record says WHICH blade: a level can carry two, and
      // telling them apart by threshold alone fails the moment two match.
      plugin: { w: bd.w, h: bd.h, cutSpeed: bd.cutSpeed, tier: bd.bladeTier, index: bladeBodies.length },
    });
    Composite.add(world, body);
    bladeBodies.push(body);
  }
  return bladeBodies;
}

export function getBladeBodies() { return bladeBodies; }

/**
 * Send the rat tumbling after its tail is cut, so the loss has a beat to land
 * in rather than cutting straight to a panel. Raises restitution for the fall -
 * the rat normally has almost none (0.02-0.05) because a bouncy rat would ruin
 * the swing, but once the rope is gone nothing depends on it any more.
 */
export function tumbleRat() {
  if (!ratBody) return;
  ratBody.restitution = 0.55;
  ratBody.frictionAir = 0.004;
  const dir = ratBody.velocity.x >= 0 ? 1 : -1;
  Body.setVelocity(ratBody, {
    x: ratBody.velocity.x * 0.7 + dir * 3,
    y: Math.min(ratBody.velocity.y, 0) - 7,
  });
  Body.setAngularVelocity(ratBody, dir * (0.35 + Math.random() * 0.25));
}

export function spawnBumpers(levelBumpers = []) {
  bumperBodies.forEach(b => Composite.remove(world, b));
  bumperBodies = [];

  for (const [index, bd] of levelBumpers.entries()) {
    const x = bd.x * canvasW;
    const y = bd.y * canvasH;
    const body = Bodies.circle(x, y, bd.radius, {
      isStatic: true,
      label: 'bumper',
      restitution: 0.9,
      friction: 0.0,
      collisionFilter: { category: CAT.TARGET, mask: MASK.TARGET },
      // index: which bumper, for telemetry's bumper-contact events (task 237).
      plugin: { radius: bd.radius, index },
    });
    Composite.add(world, body);
    bumperBodies.push(body);
  }
  return bumperBodies;
}

export function removeTarget(body) {
  Composite.remove(world, body);
  targetBodies = targetBodies.filter(b => b !== body);
}

export function applyBreak(yoyo, outcome, hitPoint, blastBonus) {
  if (outcome === 'SHATTER' && !yoyo.plugin.fragmentsSpawned) {
    yoyo.plugin.fragmentsSpawned = true;
    spawnRatFragments(yoyo, hitPoint, blastBonus);
    Composite.remove(world, yoyo);
    ratBody = null;
    detachString();
  } else if (outcome === 'CRACK') {
    yoyo.plugin.cracked = true;
    yoyo.plugin.crackPattern = generateCrackPattern(6);
  }
}

function generateBlobVerts(count = 9, base = 0.7, jitter = 0.5) {
  const verts = [];
  for (let i = 0; i < count; i++) {
    verts.push({
      angle: (i / count) * Math.PI * 2,
      radiusMul: base + Math.random() * jitter,
    });
  }
  return verts;
}

// Gore-piece roster: every shatter guarantees one bone/organ/gut; the rest
// roll weighted flesh-heavy so flesh chunks stay the dominant read.
const PIECE_WEIGHTS = [
  { type: 'flesh', w: 0.6 },
  { type: 'bone', w: 0.2 },
  { type: 'organ', w: 0.2 },
];

function weightedPieceType() {
  let roll = Math.random();
  for (const { type, w } of PIECE_WEIGHTS) {
    if (roll < w) return type;
    roll -= w;
  }
  return 'flesh';
}

// One geometry object per piece, generated once at spawn (the blobVerts
// pattern): the renderer reads this verbatim so no per-frame randomness.
function generatePiece(type) {
  if (type === 'bone') {
    return {
      type,
      lenMul: 1.7 + Math.random() * 0.5,   // shaft half-length × draw radius
      widMul: 0.34 + Math.random() * 0.14, // shaft half-width × draw radius
      knobMul: 0.55 + Math.random() * 0.15,
    };
  }
  if (type === 'organ') {
    return {
      type,
      blobVerts: generateBlobVerts(8, 0.85, 0.25), // rounder than flesh
      hiAngle: Math.random() * Math.PI * 2,        // baked gloss highlight
      hiDist: 0.35 + Math.random() * 0.2,
    };
  }
  if (type === 'gut') {
    const segs = [];
    const n = 5;
    for (let i = 0; i < n; i++) {
      segs.push({ t: i / (n - 1), wobble: (Math.random() - 0.5) * 0.9 });
    }
    return { type, segs, lenMul: 2.4 + Math.random() * 0.8, tubeMul: 0.5 + Math.random() * 0.15 };
  }
  // flesh: ragged fur edge over part of the outline, tuft lengths pre-rolled
  return {
    type,
    blobVerts: generateBlobVerts(),
    colorRoll: Math.random(), // stable fill pick (old position-derived index flickered)
    furStart: Math.random() * Math.PI * 2,
    furSpan: Math.PI * (0.6 + Math.random() * 0.5),
    tufts: Array.from({ length: 5 }, () => 0.25 + Math.random() * 0.35),
  };
}

function spawnRatFragments(yoyo, hitPoint, blastBonus = 1) {
  const r = yoyo.plugin.radius || 18;
  const cx = yoyo.position.x;
  const cy = yoyo.position.y;
  const fragCount = 8;
  const spread = 1.4 * blastBonus;
  const newFrags = [];

  // Guaranteed variety, then weighted fill; shuffled so the guaranteed
  // pieces don't always occupy the same ring positions.
  const pieceTypes = ['bone', 'organ', 'gut'];
  while (pieceTypes.length < fragCount) pieceTypes.push(weightedPieceType());
  for (let i = pieceTypes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pieceTypes[i], pieceTypes[j]] = [pieceTypes[j], pieceTypes[i]];
  }

  // Deliberate size hierarchy: flesh chunks read big and meaty; bones and
  // organs stay small so they read as parts, not slabs. (Bone's drawn length
  // still stretches to ~2x its radius via lenMul.)
  const SIZE_MULS = { flesh: 1.3, gut: 1.0, bone: 0.65, organ: 0.65 };

  for (let i = 0; i < fragCount; i++) {
    const angle = (i / fragCount) * Math.PI * 2;
    const fragR = Math.max(2.5, r * (0.2 + Math.random() * 0.25) * SIZE_MULS[pieceTypes[i]]);
    const frag = Bodies.circle(
      cx + Math.cos(angle) * r * 0.5,
      cy + Math.sin(angle) * r * 0.5,
      fragR,
      {
        label: 'fragment',
        restitution: 0.3,
        friction: 0.4,
        frictionAir: 0.01,
        // CAT.WORLD is what lets giblets land; without it they collide only
        // with each other and fall through the floor. (Until the category
        // cleanup this bit was 0x0001, which reached the ground only because
        // ground shared that default category with the rat - so giblets were
        // also colliding with the rat for the 0.85s before it is removed.)
        collisionFilter: { category: CAT.FRAGMENT, mask: MASK.FRAGMENT },
        plugin: {
          variantKey: yoyo.plugin.variantKey,
          born: Date.now(),
          landed: false,
          dripInterval: 0.12 + Math.random() * 0.18,
          dripTimer: Math.random() * 0.1,
          piece: generatePiece(pieceTypes[i]),
        },
      }
    );
    const dx = frag.position.x - hitPoint.x;
    const dy = frag.position.y - hitPoint.y;
    const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    // Lobbed scatter, not a burst: the old ×80 launch (~56-168 px/step) was
    // tuned for non-colliding giblets and tunnelled through the then 50px walls
    // and the 50px floor once fragments collided (the walls are 800px now). ×10 keeps the worst case (heavy
    // blastBonus 1.4, max roll, up-bias) arcing inside the canvas so pieces
    // land within the 0.85s IMPACT window instead of freezing off-screen.
    Body.setVelocity(frag, {
      x: (dx / dist) * spread * 10 * (0.4 + Math.random() * 0.6),
      y: (dy / dist) * spread * 10 * (0.4 + Math.random() * 0.6) - 5,
    });
    Body.setAngularVelocity(frag, (Math.random() - 0.5) * 0.5);
    Composite.add(world, frag);
    newFrags.push(frag);
    fragmentBodies.push(frag);
  }

  setTimeout(() => {
    newFrags.forEach(f => { try { Composite.remove(world, f); } catch {} });
    fragmentBodies = fragmentBodies.filter(f => !newFrags.includes(f));
  }, 4000);
}

// --- Hand rate limit -----------------------------------------------------
// updatePivot used to write the pointer position straight into the
// constraint, so the hand could teleport up to 234px in a single frame and
// whip the rat with it - the actual source of the speeds that let the rope
// tunnel through 44px obstacles. With a cap the hand accelerates toward the
// pointer instead of snapping to it: the cursor may outrun the hand, and the
// hand catches up.
//
// 0 = uncapped, i.e. exactly the original behaviour.
//
// PER SECOND since 2026-09-28 (handcap, px/s). It was per FRAME (handMaxStep),
// which made it a different limit on every screen: on the player's 165 Hz
// display a given setting allowed about a third of the hand speed it did at
// 60 Hz. Brought back to fix two snaps the player reported - a lagging heavy rat
// yanked into catching up by the taut tail, and the hand teleporting when the
// pointer re-enters the canvas from another side. The player chose to limit
// flicks so that speed comes from winding up (see the 2026-09-28 decision); the
// 2026-09-10/11 rejection was about flicks being the main speed source, which
// the heavy feel changed.
//
// SHIPPED at 6000 px/s since 2026-10-05 (LAYOUT_VERSION 6) - the player's pick
// by feel over 4000 and 2500 (2026-10-03). It roughly matches a typical hand's
// p50-p75 (pointer p50 ~4400, p90 ~9000 px/s). ?dev=1&handcap=0 lifts it.
let handCap = 6000;
let pivotTarget = null;
let pivotActual = null;

export function setHandCap(pxPerSecond) {
  const v = Number(pxPerSecond);
  handCap = Number.isFinite(v) && v > 0 ? v : 0;
}
export function getHandCap() { return handCap; }
/** Where the pointer is asking the hand to be (the hand may be behind it). */
export function getPivotTarget() { return pivotTarget ? { ...pivotTarget } : null; }

export function updatePivot(x, y) {
  pivotTarget = { x, y };
  if (handCap <= 0) {
    pivotActual = { x, y };
    if (stringConstraint) stringConstraint.pointA = { x, y };
  }
}

/** Move the hand toward the pointer, at most handCap x seconds px. */
function advanceHand(seconds) {
  if (handCap <= 0 || !pivotTarget || !stringConstraint) return;
  if (!pivotActual) pivotActual = { ...stringConstraint.pointA };
  const dx = pivotTarget.x - pivotActual.x;
  const dy = pivotTarget.y - pivotActual.y;
  const dist = Math.hypot(dx, dy);
  const maxD = handCap * seconds;
  pivotActual = dist <= maxD
    ? { ...pivotTarget }
    : { x: pivotActual.x + (dx / dist) * maxD, y: pivotActual.y + (dy / dist) * maxD };
  stringConstraint.pointA = { ...pivotActual };
}

export function detachString() {
  if (stringConstraint) {
    Composite.remove(world, stringConstraint);
    stringConstraint = null;
  }
}

/**
 * Where the hand actually is, which is the constraint's anchor rather than the
 * level's starting pivot. Exposed because the harness previously reported
 * main.js's `pivot`, which is written at spawn and at the grab and never again -
 * so it read as stale the moment the pointer moved, and any rig checking hand
 * position was checking a value that could not change.
 */
export function getPivot() {
  if (stringConstraint) return { ...stringConstraint.pointA };
  return pivotActual ? { ...pivotActual } : null;
}

/**
 * The static geometry that keeps bodies in the arena, for rigs to assert on.
 * Behavioural containment tests are luck-dependent - whipping the hand at the
 * boundaries escaped the (absent) ceiling on one run of 90 iterations and not on
 * one of 80 - so the reliable check is structural: the bodies exist, and each is
 * thicker than anything can cross in a single step.
 */
export function getWorldBounds() {
  const thickness = b => {
    const { min, max } = b.bounds;
    return { w: max.x - min.x, h: max.y - min.y };
  };
  return {
    hasCeiling: Boolean(ceiling && world && world.bodies.includes(ceiling)),
    hasGround: Boolean(groundBody && world && world.bodies.includes(groundBody)),
    hasWalls: Boolean(leftWall && rightWall && world
      && world.bodies.includes(leftWall) && world.bodies.includes(rightWall)),
    ceiling: ceiling ? thickness(ceiling) : null,
    leftWall: leftWall ? thickness(leftWall) : null,
    rightWall: rightWall ? thickness(rightWall) : null,
    ground: groundBody ? thickness(groundBody) : null,
  };
}

/** Y of the ground surface bodies come to rest on - the line drawGround paints. */
export function getGroundTop() { return canvasH - GROUND_TOP_INSET; }

export function getRatBody() { return ratBody; }
export function getTargetBodies() { return targetBodies; }
export function getFragmentBodies() { return fragmentBodies; }
export function getBumperBodies() { return bumperBodies; }
export function getStringConstraint() { return stringConstraint; }

export function reset() {
  World.clear(world, false);
  // The ceiling must be re-added here too: World.clear drops everything, and
  // reset() runs on every startLevel, so omitting it would remove the ceiling
  // the moment a level began - leaving init's version to fool any test that
  // only checked after init.
  Composite.add(world, [groundBody, leftWall, rightWall, ceiling]);
  ratBody = null;
  stringConstraint = null;
  // World.clear already dropped the bodies; clear our bookkeeping too or the
  // next attachRope would try to remove stale references.
  ropeBodies = [];
  ropeConstraints = [];
  ropeContactCount = 0;
  ropeBumperContactCount = 0;
  // Also zeroed in anchorRope, but a rope=0 run never anchors one, so without
  // this it reported the previous rope run's tugs (audit 2026-12-24).
  tautChecks = 0;
  tautTugs = [];
  ratSweepCount = 0;
  simClock = 0;
  stepCount = 0;
  targetBodies = [];
  fragmentBodies = [];
  bumperBodies = [];
  bladeBodies = [];
  // Per-run, not per-level-load: leaving this set would make every subsequent
  // run start already severed and fail instantly.
  ropeCut = false;
}

export function removeRat() {
  if (ratBody) {
    Composite.remove(world, ratBody);
    ratBody = null;
  }
  if (stringConstraint) {
    Composite.remove(world, stringConstraint);
    stringConstraint = null;
  }
}

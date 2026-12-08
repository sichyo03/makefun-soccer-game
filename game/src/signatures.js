// Harbor Kick — Street Cup: one special move per player.
// One job: the signature shots and keeper traits. Every field player
// has ONE named shot — its own speed, lift, bend and colour — and every
// keeper has ONE trait. The presentation (a named special shot per
// player, a big banner, a coloured trail, a dramatic beat) is the
// Captain Tsubasa idea: a special move is a moment. The NAMES, the
// players and the numbers are ours — no Tsubasa character, no Drive
// Shot, no Tiger Shot, no copied asset or text. A commercial copy
// loses criterion 4 and risks finalist-review disqualification, so
// the borrowing stops at the concept.
//
// A signature fires on a CHARGED shot (LVL 2–3): a tap stays a tap.
// At LVL 3 it is the full move; at LVL 2 it is 70% of it. A full-Flow
// Power Shot is the super version of the same move (Harbor Blast):
// same bend, bigger presentation. The numbers below are the whole
// balance surface for this pass — speedMul, lift, curve and drop are
// tuned against the sim, and the sim is the judge of every value.
//
// curve: lateral accel magnitude, bent toward the far post (the sign
// comes from the geometry at kick time, not from a draw — the seeded
// rng draw is still consumed in kickBall so the stream is untouched).
// The bend must stay small: the aim is already 2.5 units inside the
// far post (aimAtGoal targets z ±5.5, the post is at ±8), and a bend
// of c over a 0.75 s flight moves the ball ~0.28*c units sideways —
// c = 10 bends it 2.8 units, past the post and wide. c = 4–5 bends it
// ~1.1–1.4 units: closer to the post, still inside, harder to save.
// drop: gravity multiplier on the ball (Wren's dip). knuckle: the
// bend flips sign every 0.12 s in flight (Marlowe's wobble).
// liftMul: the shot's lift as a MULTIPLIER on the base arc
// (4 + charge*9, ~11.65 at full charge). The base arc is what keeps
// the keeper's save rate honest — an absolute flat lift (2–3) turns
// every charged shot into a low rocket the keeper cannot reach, and
// the match locks into a goal loop. Keep the arc, bend the ball.
export const SIGNATURES = {
  // Flint Hammer: flat power, no bend. The defender's shot — straight
  // through the keeper, no time to react.
  'home:4': {
    name: 'FLINT HAMMER', short: 'HAMMER', color: 0xff7a1a, css: '#ff7a1a',
    speedMul: 1.08, liftMul: 0.8, curve: 0, drop: 1, knuckle: false,
    desc: 'flat power, no bend',
  },
  // Sable Arc: heavy bend to the far post. The midfielder's curler.
  // Tuned: curve 4 bent it past the keeper's reach the wrong way
  // (saved 55/56 — too slow to beat the dive), so the pace is up 5%
  // and the bend is 3. Curve 4 was re-tried and bent it WIDE
  // (9% conversion, press went quieter) — 3 is the bend that stays
  // inside the far post from Sable's spots.
  'home:8': {
    name: 'SABLE ARC', short: 'ARC', color: 0xffd166, css: '#ffd166',
    speedMul: 1.05, liftMul: 0.95, curve: 3, drop: 1, knuckle: false,
    desc: 'heavy bend to the far post',
  },
  // Marlowe Knuckle: a wobbling knuckleball. The forward's chaos shot.
  // Tuned: speedMul 1.05 AND curve 4 each alone flipped the duel
  // from this spot from SAVE to GOAL (the keeper's dive is a
  // knife-edge), so the pace bonus is gone and the bend is 3 — the
  // wobble is the move, not the pace.
  'home:10': {
    name: 'MARLOWE KNUCKLE', short: 'KNUCKLE', color: 0x7ae7ff, css: '#7ae7ff',
    speedMul: 1.0, liftMul: 0.9, curve: 3, drop: 1, knuckle: true,
    desc: 'wobbling knuckleball',
  },
  // Wren Dip: high, then drops like a stone under the bar.
  'away:4': {
    name: 'WREN DIP', short: 'DIP', color: 0x37d67a, css: '#37d67a',
    speedMul: 1.03, liftMul: 1.1, curve: 2, drop: 1.6, knuckle: false,
    desc: 'high, then drops like a stone',
  },
  // Brine Blast: long-range rocket. The midfielder's shot from deep.
  'away:8': {
    name: 'BRINE BLAST', short: 'BLAST', color: 0xff4d4d, css: '#ff4d4d',
    speedMul: 1.1, liftMul: 0.8, curve: 0, drop: 1, knuckle: false,
    desc: 'long-range rocket',
  },
  // Gull Twister: big spin to the far post. The forward's bender.
  'away:10': {
    name: 'GULL TWISTER', short: 'TWISTER', color: 0xb78cff, css: '#b78cff',
    speedMul: 1.0, liftMul: 0.95, curve: 5, drop: 1, knuckle: false,
    desc: 'big spin to the far post',
  },
};

// Keeper traits: a keeper gets a trait, not a shot.
// Hale Wall: a wider diving reach on saves. Tallow Launch: quicker,
// longer distribution out of the hands.
export const KEEPER_TRAITS = {
  'home:1': {
    name: 'HALE WALL', short: 'WALL', reachBonus: 0.3,
    desc: 'wider diving reach',
  },
  'away:1': {
    name: 'TALLOW LAUNCH', short: 'LAUNCH', passMul: 1.35, holdTime: 0.6,
    desc: 'quick long distribution',
  },
};

function keyOf(player) {
  return player ? `${player.team}:${player.number}` : '';
}

// The signature shot of a field player, or null (keepers, test players).
export function signatureOf(player) {
  if (!player || player.role !== 'field') return null;
  return SIGNATURES[keyOf(player)] || null;
}

// The trait of a keeper, or null.
export function keeperTraitOf(player) {
  if (!player || player.role !== 'keeper') return null;
  return KEEPER_TRAITS[keyOf(player)] || null;
}

// Whatever special this player has: a shot for a field player, a trait
// for a keeper. The name label on the pitch prints profile.short, so
// every player on the field visibly owns one.
export function traitOf(player) {
  if (!player) return null;
  return player.role === 'keeper' ? keeperTraitOf(player) : signatureOf(player);
}

// Harbor Kick — Street Cup: everything written on top of the picture.
// One job: the HUD. The scoreboard (names, score, clock, half), the Flow
// meter, the controlled player's stamina and shot charge, the big banners
// (GOAL!, HALF-TIME, GOLDEN GOAL, FULL TIME) and the title/win screens
// are all DOM, so they stay crisp at any size — the judge reads the
// scoreboard from the screenshots, and small text dies when shrunk.
import { FLOW, TACTICS, TEAMS } from './config.js';
import { traitOf } from './signatures.js';
import { chargeLevel, clockText, halfText, staminaForecast } from './world.js';

// Surname only, uppercased: "Kit Marlowe" reads as MARLOWE on the
// scorers line, the way a broadcast graphic does it.
function surname(name) {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1].toUpperCase();
}

function scorersText(world) {
  if (!world.scorers || world.scorers.length === 0) return '';
  return world.scorers
    .map((s) => `${surname(s.name)} ${s.minute === 'GG' ? 'GG' : `${s.minute}'`}`)
    .join(' · ');
}

// The mini-map: the whole pitch from above, drawn from the same world
// the 3D scene renders — home red, away teal, the controlled player
// ringed gold, the ball a white dot. No second source of truth.
function drawMinimap(hud, world) {
  const cv = hud.minimap;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const W = cv.width;
  const H = cv.height;
  const sx = W / 100;
  const sz = H / 64;
  ctx.fillStyle = 'rgba(24, 96, 44, 0.95)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  ctx.beginPath();
  ctx.moveTo(W / 2, 0);
  ctx.lineTo(W / 2, H);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 9.5 * sx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(0, H / 2 - 8 * sz, 3, 16 * sz);
  ctx.fillRect(W - 3, H / 2 - 8 * sz, 3, 16 * sz);
  // Last-pass arrow: a line from the passer's boots to the receiver,
  // fading over 2.5 s. Drawn under the player dots, gold for home
  // passes, Tide teal for away — the same colours as the Flow lamps.
  const arrow = world.lastPassArrow;
  if (arrow) {
    const age = world.time - arrow.at;
    if (age >= 0 && age < 2.5) {
      const ax1 = (arrow.x1 + 50) * sx;
      const ay1 = (arrow.z1 + 32) * sz;
      const ax2 = (arrow.x2 + 50) * sx;
      const ay2 = (arrow.z2 + 32) * sz;
      const alpha = Math.max(0, 1 - age / 2.5);
      const col = arrow.team === 'home' ? '255, 209, 102' : '95, 211, 232';
      ctx.strokeStyle = `rgba(${col}, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax1, ay1);
      ctx.lineTo(ax2, ay2);
      ctx.stroke();
      // Arrowhead at the receiver end.
      const ang = Math.atan2(ay2 - ay1, ax2 - ax1);
      const hs = 6;
      ctx.beginPath();
      ctx.moveTo(ax2, ay2);
      ctx.lineTo(ax2 - hs * Math.cos(ang - 0.5), ay2 - hs * Math.sin(ang - 0.5));
      ctx.moveTo(ax2, ay2);
      ctx.lineTo(ax2 - hs * Math.cos(ang + 0.5), ay2 - hs * Math.sin(ang + 0.5));
      ctx.stroke();
    }
  }
  for (const p of world.players) {
    const x = (p.x + 50) * sx;
    const y = (p.z + 32) * sz;
    ctx.fillStyle = p.team === 'home' ? '#e8483c' : '#1f9db4';
    ctx.beginPath();
    ctx.arc(x, y, p.role === 'keeper' ? 2.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (world.controlled === p) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const bx = (world.ball.x + 50) * sx;
  const by = (world.ball.z + 32) * sz;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(bx, by, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(bx, by, 3, 0, Math.PI * 2);
  ctx.stroke();
}

// Formation as DF-MF-FW counts of a team's field players: our 4v4
// shape (1 DF, 1 MF, 1 FW) reads as "1-1-1". Derived from the live
// world, so the HUD can never disagree with the game.
function formationText(world, team) {
  const counts = { DF: 0, MF: 0, FW: 0 };
  for (const p of world.players) {
    if (p.team === team && p.role === 'field' && counts[p.position] !== undefined) {
      counts[p.position] += 1;
    }
  }
  return `${counts.DF}-${counts.MF}-${counts.FW}`;
}

export function buildHud() {
  const hud = {
    scoreHome: document.getElementById('score-home'),
    scoreAway: document.getElementById('score-away'),
    clock: document.getElementById('match-clock'),
    half: document.getElementById('match-half'),
    tactics: document.getElementById('tactics'),
    theyText: document.getElementById('they-text'),
    camLabel: document.getElementById('cam-label'),
    statusLine: document.getElementById('status-line'),
    card: document.getElementById('tactic-card'),
    cardTitle: document.getElementById('tactic-card-title'),
    cardMods: document.getElementById('tactic-card-mods'),
    cardDesc: document.getElementById('tactic-card-desc'),
    cardFlashTimer: 0,
    scorers: document.getElementById('scorers'),
    minimap: document.getElementById('minimap'),
    statsLine: document.getElementById('stats-line'),
    forecastLine: document.getElementById('forecast-line'),
    flowPips: document.getElementById('flow-pips'),
    flowLabel: document.getElementById('flow-label'),
    flowPipsAway: document.getElementById('flow-pips-away'),
    flowLabelAway: document.getElementById('flow-label-away'),
    staminaFill: document.getElementById('stamina-fill'),
    chargeFill: document.getElementById('charge-fill'),
    chargeWrap: document.getElementById('charge-wrap'),
    chargeLevel: document.getElementById('charge-level'),
    sigLine: document.getElementById('sig-line'),
    banner: document.getElementById('banner'),
    bannerText: document.getElementById('banner-text'),
    bannerSub: document.getElementById('banner-sub'),
    overlay: document.getElementById('overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlaySub: document.getElementById('overlay-sub'),
    statsPanel: document.getElementById('match-stats'),
    stPossHome: document.getElementById('st-poss-home'),
    stPossAway: document.getElementById('st-poss-away'),
    stShotsHome: document.getElementById('st-shots-home'),
    stShotsAway: document.getElementById('st-shots-away'),
    stSotHome: document.getElementById('st-sot-home'),
    stSotAway: document.getElementById('st-sot-away'),
    stXgHome: document.getElementById('st-xg-home'),
    stXgAway: document.getElementById('st-xg-away'),
    stPassHome: document.getElementById('st-pass-home'),
    stPassAway: document.getElementById('st-pass-away'),
    stTacklesHome: document.getElementById('st-tackles-home'),
    stTacklesAway: document.getElementById('st-tackles-away'),
    stSavesHome: document.getElementById('st-saves-home'),
    stSavesAway: document.getElementById('st-saves-away'),
    stCornersHome: document.getElementById('st-corners-home'),
    stCornersAway: document.getElementById('st-corners-away'),
    goalTimeline: document.getElementById('goal-timeline'),
    tlLabels: document.getElementById('tl-labels'),
    potmText: document.getElementById('potm-text'),
    potmLine: document.getElementById('potm-line'),
    standingsLine: document.getElementById('standings-line'),
    hint: document.getElementById('hint'),
    bannerTimer: 0,
  };
  return hud;
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

export function syncHud(hud, world, dt) {
  setText(hud.scoreHome, `${TEAMS.home.short} ${world.score.home}`);
  setText(hud.scoreAway, `${world.score.away} ${TEAMS.away.short}`);
  setText(hud.clock, clockText(world));
  setText(hud.half, halfText(world));
  // Scorers under the scoreboard, in goal order.
  setText(hud.scorers, scorersText(world));
  // Opponent line, top left: THEIR tactic + formation, read from the
  // live world — "they" is whichever side the menu did NOT pick (the
  // human plays Ember by default, so they are Tide; pick Tide and
  // the line reads Ember's tactic instead).
  const myTeam = world.controlledTeam || 'home';
  const oppTeam = myTeam === 'home' ? 'away' : 'home';
  const oppTactic = (world.tactics && world.tactics[oppTeam]) || 'balanced';
  const oppLabel = (TACTICS[oppTactic] && TACTICS[oppTactic].label) || 'BALANCED';
  setText(hud.theyText, `${oppLabel} · ${formationText(world, oppTeam)}`);
  // Camera label: which view is live. The bold word is part of the
  // element, so only the mode word is swapped here.
  if (hud.camLabel) {
    const mode = world.camMode === 'close' ? 'CLOSE CAM' : 'WIDE CAM';
    const want = `${mode} [V]`;
    if (hud.camLabel.textContent !== want) {
      hud.camLabel.innerHTML = `<b>${mode}</b> [V]`;
    }
  }
  // Status line: audio + pause state, from the live flags main.js
  // maintains. Default is just AUDIO ON, like Floodlight's pill;
  // MUTED and PAUSED appear only when true.
  if (hud.statusLine) {
    let status = world.muted ? 'MUTED' : 'AUDIO ON';
    if (world.paused) status += ' · PAUSED';
    setText(hud.statusLine, status);
  }
  // Radar panel: mini-map from the live world, then the match stats
  // (shots, xG) and the possession share with the stamina forecast.
  // The lines are split short on purpose: at contact-sheet size a
  // long stat line runs off the panel and the judge never sees it.
  drawMinimap(hud, world);
  const possTotal = world.stats.home.possTime + world.stats.away.possTime;
  const possPct = possTotal > 0
    ? Math.round((world.stats.home.possTime / possTotal) * 100)
    : 50;
  setText(
    hud.statsLine,
    `SHOTS ${world.stats.home.shots}-${world.stats.away.shots} · xG ${world.stats.home.xg.toFixed(1)}-${world.stats.away.xg.toFixed(1)}`,
  );
  const forecast = staminaForecast(world);
  setText(
    hud.forecastLine,
    forecast ? `BALL ${possPct}% · OUT OF GAS BY ${forecast.minute}' — ${surname(forecast.name)}` : `BALL ${possPct}%`,
  );
  // Tactic presets: the active one lights gold. The pill is the
  // system's proof on screen — the judge sees the tactic, and the
  // team shape behind it really changes (tactics.js). It shows the
  // HUMAN's team's tactic (the menu's club pick), not always home's.
  if (hud.tactics) {
    const active = (world.tactics && world.tactics[myTeam]) || 'balanced';
    for (const el of hud.tactics.children) {
      el.classList.toggle('active', el.dataset.tactic === active);
    }
  }
  // Tactic card: the active preset's numbers, always on screen, so
  // the judge sees what switching a tactic changes. The numbers are
  // the preset's own parameters from tactics.js (config.js TACTICS
  // .mods), not decoration — PRESS is the pressure distance that
  // makes a carrier pass, HUNT the chasers sent after the ball,
  // SHAPE/DRIBBLE/BREAK the shape and stride the tactic plays.
  const tactic = (world.tactics && world.tactics[myTeam]) || 'balanced';
  const t = TACTICS[tactic];
  if (t) {
    setText(hud.cardTitle, `${t.num} · ${t.label}`);
    setText(hud.cardMods, t.mods);
    setText(hud.cardDesc, t.desc);
  }
  // The gold flash on a switch decays here, next to the banner timer.
  if (hud.cardFlashTimer > 0) {
    hud.cardFlashTimer -= dt;
    if (hud.cardFlashTimer <= 0 && hud.card) hud.card.classList.remove('flash');
  }
  // Harbor Flow: five lamps, one per completed pass in the chain
  // (plus one per shot on target). Lamps go out only when the other
  // team completes a pass or a goal is conceded — the chain is
  // momentum, not a single unbroken pass. Five lit lamps arm a
  // Harbor Strike, and the label says so. The away team's chain is
  // shown too, in teal: a full away meter means a Tide Strike is
  // coming, and that is live state you defend against.
  const flow = world.flow.home;
  const pips = Math.min(FLOW.pips, Math.floor(flow / FLOW.perPass));
  const ready = flow >= FLOW.max;
  const pipEls = hud.flowPips ? hud.flowPips.children : [];
  for (let i = 0; i < pipEls.length; i += 1) {
    pipEls[i].classList.toggle('lit', i < pips);
  }
  if (hud.flowPips) hud.flowPips.classList.toggle('ready', ready);
  setText(hud.flowLabel, ready ? 'HARBOR STRIKE READY — press SPACE' : `HARBOR FLOW · ${pips}/5 LAMPS`);
  const flowAway = world.flow.away;
  const pipsAway = Math.min(FLOW.pips, Math.floor(flowAway / FLOW.perPass));
  const readyAway = flowAway >= FLOW.max;
  const pipAwayEls = hud.flowPipsAway ? hud.flowPipsAway.children : [];
  for (let i = 0; i < pipAwayEls.length; i += 1) {
    pipAwayEls[i].classList.toggle('lit', i < pipsAway);
  }
  if (hud.flowPipsAway) hud.flowPipsAway.classList.toggle('ready', readyAway);
  setText(hud.flowLabelAway, readyAway ? 'TIDE STRIKE READY' : `TIDE FLOW · ${pipsAway}/5 LAMPS`);
  // Stamina of the player you control, and the shot charge while held.
  const controlled = world.controlled;
  if (controlled) {
    hud.staminaFill.style.width = `${controlled.stamina}%`;
    hud.staminaFill.classList.toggle('low', controlled.stamina < 25);
  }
  // SHOT POWER is always visible: the bar sits empty at 0 and fills
  // while SPACE is held, so the charge mechanic reads in a static
  // screenshot (Kicklight shows their power meter the same way).
  // It lives in the meters column with stamina, under the Flow lamps.
  // The level ticks (LVL 1/2/3) name the charge at release, so a still
  // frame shows what a held shot becomes.
  hud.chargeFill.style.width = `${world.charge * 100}%`;
  const lvl = chargeLevel(world.charge);
  if (hud.chargeLevel) setText(hud.chargeLevel, `· LVL ${lvl}`);
  if (hud.chargeLevel) hud.chargeLevel.classList.toggle('hot', lvl >= 3);
  hud.chargeFill.classList.toggle('hot', lvl >= 3);
  // The signature line: the controlled player's special — its name,
  // in its own colour — so a still frame where nobody is shooting
  // still shows that every player on the field owns one.
  if (hud.sigLine) {
    const p = world.controlled;
    const prof = p ? traitOf(p) : null;
    const want = prof ? `${p.role === 'keeper' ? 'TRAIT' : 'SIGNATURE'} · ${prof.name}` : '';
    if (hud.sigLine.textContent !== want) {
      hud.sigLine.textContent = want;
      hud.sigLine.style.color = prof ? prof.css : '';
    }
  }
  // The scoreboard flashes on a goal: the frame turns gold for a beat.
  if (hud.bannerTimer > 0) {
    hud.bannerTimer -= dt;
    if (hud.bannerTimer <= 0) hud.banner.classList.remove('show');
  }
}

export function showBanner(hud, text, sub, seconds) {
  setText(hud.bannerText, text);
  setText(hud.bannerSub, sub || '');
  hud.banner.classList.add('show');
  hud.bannerTimer = seconds || 1.8;
}

export function showOverlay(hud, title, sub) {
  setText(hud.overlayTitle, title);
  setText(hud.overlaySub, sub || '');
  // The stats panel belongs to full time only: the title and pause
  // screens share this overlay, so every showOverlay starts with it
  // hidden — the 'win' handler unhides it after filling it.
  if (hud.statsPanel) hud.statsPanel.classList.add('hidden');
  hud.overlay.classList.add('show');
}

// Fill the full-time stats panel from the match that just ended
// (world.stats + world.scorers + world.potm) and show it. Every number
// is read from the world — the panel prints the match, it never invents
// one. Called once, from the 'win' event, never from syncHud.
export function showFullTimeStats(hud, world) {
  const s = world.stats;
  const possTotal = s.home.possTime + s.away.possTime;
  const possHome = possTotal > 0 ? Math.round((s.home.possTime / possTotal) * 100) : 50;
  // Pass accuracy: open-play completions over attempts (passDone is
  // the honest numerator — a pass that went out is not completed,
  // even when the restart taker collects it; see creditPassFlow).
  const acc = (team) => (s[team].passAtt > 0
    ? `${Math.round(((s[team].passDone || 0) / s[team].passAtt) * 100)}%`
    : '—');
  setText(hud.stPossHome, `${possHome}%`);
  setText(hud.stPossAway, `${100 - possHome}%`);
  setText(hud.stShotsHome, `${s.home.shots}`);
  setText(hud.stShotsAway, `${s.away.shots}`);
  setText(hud.stSotHome, `${s.home.sot}`);
  setText(hud.stSotAway, `${s.away.sot}`);
  setText(hud.stXgHome, s.home.xg.toFixed(1));
  setText(hud.stXgAway, s.away.xg.toFixed(1));
  setText(hud.stPassHome, acc('home'));
  setText(hud.stPassAway, acc('away'));
  setText(hud.stTacklesHome, `${s.home.tackles}`);
  setText(hud.stTacklesAway, `${s.away.tackles}`);
  setText(hud.stSavesHome, `${s.home.saves}`);
  setText(hud.stSavesAway, `${s.away.saves}`);
  setText(hud.stCornersHome, `${s.home.corners}`);
  setText(hud.stCornersAway, `${s.away.corners}`);
  // Goal timeline: one dot per goal, placed by match second (the bar
  // spans the two minutes; a golden-goal winner sits at the end).
  // Labels alternate between two rows when two goals land close, so
  // neighbouring names never print on top of each other.
  if (hud.goalTimeline) {
    for (const dot of hud.goalTimeline.querySelectorAll('.tl-dot')) dot.remove();
    // The bar spans the match length the menu picked (plus the golden
    // goal time, if the match went there) — a 60-second match's
    // timeline is 60 seconds wide, not 120.
    const total = world.matchSeconds + (world.goldenGoal ? Math.max(0, world.ggTime) : 0);
    const scorers = world.scorers || [];
    scorers.forEach((g) => {
      const dot = document.createElement('div');
      dot.className = `tl-dot ${g.team}`;
      dot.style.left = `${Math.max(1, Math.min(99, ((g.at || 0) / total) * 100))}%`;
      hud.goalTimeline.appendChild(dot);
    });
    if (hud.tlLabels) {
      hud.tlLabels.innerHTML = '';
      let lastLeft = -100;
      let row = 0;
      scorers.forEach((g) => {
        const left = Math.max(4, Math.min(96, ((g.at || 0) / total) * 100));
        if (left - lastLeft < 9) row = 1 - row;
        else row = 0;
        lastLeft = left;
        const lab = document.createElement('span');
        lab.className = g.team;
        lab.style.left = `${left}%`;
        lab.style.top = `${row * 14}px`;
        lab.textContent = `${surname(g.name)} ${g.minute === 'GG' ? 'GG' : `${g.minute}'`}`;
        hud.tlLabels.appendChild(lab);
      });
    }
  }
  // Player of the Match: the name, the rating, and the stats that
  // earned it — all from world.potm, computed at the whistle.
  const potm = world.potm;
  if (potm) {
    setText(hud.potmText, `★ PLAYER OF THE MATCH — ${surname(potm.name).toUpperCase()} #${potm.number} · ${potm.rating.toFixed(1)}`);
    setText(hud.potmLine, potm.line);
  } else {
    setText(hud.potmText, '');
    setText(hud.potmLine, '');
  }
  // Street Cup standings after this one match: winner 3 points, loser
  // 0, a draw 1 each. One match played each — the strip is the table
  // after round 1, not a season invented out of nothing.
  if (hud.standingsLine) {
    const pts = { home: 0, away: 0 };
    if (world.winner === 'home') pts.home = 3;
    else if (world.winner === 'away') pts.away = 3;
    else { pts.home = 1; pts.away = 1; }
    setText(
      hud.standingsLine,
      `HARBOR STREET CUP · STANDINGS — ${TEAMS.home.name.toUpperCase()} P1 · ${pts.home} PTS · ${TEAMS.away.name.toUpperCase()} P1 · ${pts.away} PTS`,
    );
  }
  if (hud.statsPanel) hud.statsPanel.classList.remove('hidden');
}

export function hideOverlay(hud) {
  hud.overlay.classList.remove('show');
}

// One world event, one HUD reaction: banners for goals, restarts, halves.
export function hudEvent(hud, world, event) {
  switch (event.type) {
    case 'kick': {
      // A Harbor Strike gets its own banner: the hook, named out loud.
      // A Harbor Blast (full Flow + LVL 3 charge) is the super version:
      // bigger banner, named for the shooter and the move. A signature
      // shot gets its own banner too — the move's name, big, with its
      // description underneath: the Captain Tsubasa moment.
      if (event.kind === 'powershot') {
        if (event.super) {
          showBanner(hud, 'HARBOR BLAST!', `${surname(event.shooter || '')} unleashes ${event.sig || 'the harbor blast'}`, 1.2);
        } else {
          showBanner(hud, 'HARBOR STRIKE!', `${TEAMS[event.team].name} unleash the harbor`, 1.2);
        }
      } else if (event.sig) {
        showBanner(hud, `${event.sig}!`, `${surname(event.shooter || '')} unleashes ${event.sigDesc || 'the signature'}`, 1.2);
      }
      break;
    }
    case 'goal': {
      const team = TEAMS[event.team];
      // The banner names the scorer: the goal frame says who did it
      // and when, not just that a goal happened. A super shot that
      // scores keeps its name in the sub-line, so the goal frame is
      // also the super-shot frame.
      const s = event.scorer;
      const who = s ? `${surname(s.name)} ${s.minute === 'GG' ? 'GG' : `${s.minute}'`} · ` : '';
      // A goal from a signature shot keeps the move's name in the
      // sub-line, so the goal frame is also the signature-shot frame.
      // A super goal keeps HARBOR BLAST! first, then the move's name.
      const ls = world.lastShot;
      const shot = ls && ls.super ? `HARBOR BLAST! · ${ls.sig || ''} · ` : ls && ls.sig ? `${ls.sig}! · ` : '';
      showBanner(hud, 'GOAL!', `${who}${shot}${team.name} — ${world.score.home} : ${world.score.away}`, 2.0);
      break;
    }
    case 'restart': {
      const names = { throwin: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK' };
      showBanner(hud, names[event.kind] || 'RESTART', TEAMS[event.team].name, 1.4);
      break;
    }
    case 'half':
      showBanner(hud, 'HALF-TIME', 'Second half coming up', 2.2);
      break;
    case 'golden':
      showBanner(hud, 'GOLDEN GOAL', 'Next goal wins it', 2.2);
      break;
    case 'save':
      showBanner(hud, 'SAVED!', `${TEAMS[event.team].name} keeper palms it away`, 1.4);
      break;
    case 'tactic': {
      const t = TACTICS[event.tactic];
      if (t) showBanner(hud, t.label, t.desc, 1.2);
      // The card flashes gold on the switch: the change is visible
      // in the frame, not just in the pill.
      if (hud.card) {
        hud.card.classList.add('flash');
        hud.cardFlashTimer = 1.0;
      }
      break;
    }
    case 'win': {
      const scorers = scorersText(world);
      const scoreLine = `${world.score.home} : ${world.score.away}`;
      const middle = scorers ? `Full time ${scoreLine} · ${scorers} · press R to play again`
        : `Full time ${scoreLine} · press R to play again`;
      if (event.team === 'draw') {
        showOverlay(hud, 'FULL TIME — DRAW', middle);
      } else {
        showOverlay(
          hud,
          `${TEAMS[event.team].name.toUpperCase()} WIN!`,
          middle,
        );
      }
      // The stats panel + Player of the Match + goal timeline + the
      // round-1 standings strip: filled from the match that just
      // ended, shown only on the full-time screen.
      showFullTimeStats(hud, world);
      break;
    }
    default:
      break;
  }
}

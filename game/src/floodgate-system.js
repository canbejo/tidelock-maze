// Floodgate state, smooth movement, currents, oxygen penalties, dead-end sensing, and particles.

import {
  TILE,
  DIRS,
  OXYGEN_MAX,
  tileIndex,
  inBounds,
  isDryResetTile,
  resolveMove,
  canToggleSluiceAt,
} from './maze-generator.js';

export const WASHBACK_TIME_PENALTY = 5.0;

export function createFloodgateState(maze) {
  const startX = maze.start.x;
  const startY = maze.start.y;
  return {
    maze,
    flooded: false,
    waterLevel: 0, // Smooth 0..1 animation level for water and floating bridges
    player: {
      x: startX,
      y: startY,
      renderX: startX,
      renderY: startY,
      fromX: startX,
      fromY: startY,
      moveProgress: 1,
      moveDuration: 0.13,
      facing: 1, // East
      lastDryX: startX,
      lastDryY: startY,
    },
    oxygen: OXYGEN_MAX,
    steps: 0,
    elapsed: 0,
    penalties: 0,
    sluicePulls: 0,
    pearlsCollected: 0,
    pearls: maze.pearls.map((p) => ({ x: p.x, y: p.y, collected: false })),
    visitedTrail: [{ x: startX, y: startY }],
    deadEndAlert: 0,
    shakeTime: 0,
    shakeStrength: 0,
    statusBanner: null, // { text, color, ttl, maxTtl }
    particles: [],
    completed: false,
    wonPulse: 0,
  };
}

export function pushBanner(state, text, color = '#22d3ee', duration = 2.0) {
  state.statusBanner = { text, color, ttl: duration, maxTtl: duration };
}

export function spawnParticles(state, tileX, tileY, kind, count = 10) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (i % 3) * 0.27;
    const speed = kind === 'win' ? 1.4 + (i % 5) * 0.65 : 0.7 + (i % 4) * 0.45;
    state.particles.push({
      x: tileX + 0.5,
      y: tileY + 0.5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === 'bubble' ? 0.6 : 0),
      life: 0,
      maxLife: kind === 'win' ? 1.15 : 0.55 + (i % 3) * 0.12,
      size: kind === 'pearl' ? 5 : kind === 'win' ? 6 : 4,
      kind,
    });
  }
}

/**
 * Checks whether the player is stepping into a blind dead-end corridor (0 forward exits
 * besides backtracking) so the UI can give tactile warning ("a dead end you can feel coming").
 */
export function detectDeadEndAhead(state) {
  const { maze, player, flooded } = state;
  let openNeighbors = 0;
  for (const d of DIRS) {
    const nx = player.x + d.dx;
    const ny = player.y + d.dy;
    if (!inBounds(maze.width, maze.height, nx, ny)) continue;
    const t = maze.tiles[tileIndex(maze.width, nx, ny)];
    if (t === TILE.WALL) continue;
    if (t === TILE.BRIDGE && !flooded) continue;
    openNeighbors++;
  }
  const here = maze.tiles[tileIndex(maze.width, player.x, player.y)];
  return openNeighbors <= 1 && here !== TILE.START && here !== TILE.EXIT && here !== TILE.SLUICE;
}

export function attemptMove(state, dirId, audio) {
  if (state.completed) return { moved: false, reason: 'completed' };

  const { maze, player } = state;
  player.facing = dirId;

  const res = resolveMove(maze, player.x, player.y, dirId, state.flooded, state.oxygen);
  if (!res.moved) {
    state.shakeTime = 0.12;
    state.shakeStrength = 3.5;
    if (res.reason === 'bridge_sunk') {
      pushBanner(state, 'BRIDGE SUNK — PULL A SLUICE TO FLOOD', '#fbbf24', 1.8);
      if (audio) audio.playBlocked();
    } else if (res.reason === 'current_block') {
      pushBanner(state, 'STRONG CURRENT — DRAIN TO WALK MUD', '#38bdf8', 1.8);
      if (audio) audio.playSplash(0.5);
    } else if (audio) {
      audio.playBlocked();
    }
    return res;
  }

  player.fromX = player.renderX;
  player.fromY = player.renderY;
  player.x = res.x;
  player.y = res.y;
  player.moveProgress = 0;
  player.moveDuration = res.wasMud ? 0.18 : res.swept ? 0.14 : 0.105;

  state.steps += 1;
  state.oxygen = res.oxygen;

  for (const pt of res.trail) {
    const last = state.visitedTrail[state.visitedTrail.length - 1];
    if (!last || last.x !== pt.x || last.y !== pt.y) {
      state.visitedTrail.push({ x: pt.x, y: pt.y });
    }
    collectPearlAt(state, pt.x, pt.y, audio);
  }

  // Update dry anchor and audio/particle feedback.
  if (isDryResetTile(res.endTile)) {
    player.lastDryX = player.x;
    player.lastDryY = player.y;
    if (res.endTile === TILE.VENT) {
      spawnParticles(state, player.x, player.y, 'bubble', 10);
      pushBanner(state, 'AIR VENT — OXYGEN REFILLED', '#34d399', 1.2);
      if (audio) audio.playVent();
    }
  }

  if (res.wasMud) {
    spawnParticles(state, player.x, player.y, 'mud', 6);
    if (audio) audio.playMudStep();
  } else if (state.flooded && res.endTile === TILE.CHANNEL) {
    spawnParticles(state, player.x, player.y, 'splash', res.swept ? 12 : 7);
    if (audio) audio.playSplash(res.swept ? 1.0 : 0.7);
  } else if (audio) {
    audio.playStep();
  }

  // Check oxygen depletion wash-back penalty.
  if (state.oxygen <= 0 && res.endTile !== TILE.EXIT) {
    state.penalties += 1;
    state.elapsed += WASHBACK_TIME_PENALTY;
    state.oxygen = OXYGEN_MAX;
    player.fromX = player.x;
    player.fromY = player.y;
    player.x = player.lastDryX;
    player.y = player.lastDryY;
    player.moveProgress = 0;
    player.moveDuration = 0.24;
    state.shakeTime = 0.28;
    state.shakeStrength = 7;
    spawnParticles(state, player.x, player.y, 'splash', 16);
    pushBanner(state, `OUT OF AIR! WASHED BACK (+${WASHBACK_TIME_PENALTY.toFixed(0)}s)`, '#fb7185', 2.4);
    if (audio) audio.playWashback();
    return { moved: true, washedBack: true };
  }

  if (state.oxygen <= 36 && state.flooded) {
    if (audio) audio.playLowOxygen();
  }

  // Dead-end echo feedback.
  if (detectDeadEndAhead(state)) {
    state.deadEndAlert = 1.0;
    pushBanner(state, 'DEAD END AHEAD — TURN BACK', '#f59e0b', 1.2);
  } else {
    state.deadEndAlert = 0;
  }

  // Check Exit Beacon!
  if (res.endTile === TILE.EXIT) {
    state.completed = true;
    state.wonPulse = 1.0;
    spawnParticles(state, player.x, player.y, 'win', 28);
    if (audio) audio.playVictory();
    return { moved: true, completed: true };
  }

  return res;
}

function collectPearlAt(state, x, y, audio) {
  for (const p of state.pearls) {
    if (!p.collected && p.x === x && p.y === y) {
      p.collected = true;
      state.pearlsCollected += 1;
      spawnParticles(state, x, y, 'pearl', 14);
      pushBanner(state, `TIDE PEARL CLAIMED (${state.pearlsCollected}/${state.pearls.length})`, '#fde047', 1.6);
      if (audio) audio.playPearl(state.pearlsCollected);
    }
  }
}

export function attemptToggleSluice(state, audio) {
  if (state.completed) return false;
  const { maze, player } = state;
  const hereTile = maze.tiles[tileIndex(maze.width, player.x, player.y)];
  if (state.flooded && hereTile === TILE.BRIDGE) {
    state.shakeTime = 0.14;
    state.shakeStrength = 4;
    pushBanner(state, 'STEP OFF FLOATING BRIDGE BEFORE DRAINING', '#fbbf24', 1.7);
    if (audio) audio.playBlocked();
    return false;
  }

  const sluicePos = canToggleSluiceAt(maze, player.x, player.y, state.flooded);
  if (!sluicePos) {
    pushBanner(state, 'STAND ON OR BESIDE A SLUICE LEVER TO PULL', '#94a3b8', 1.4);
    if (audio) audio.playBlocked();
    return false;
  }

  state.flooded = !state.flooded;
  state.sluicePulls += 1;
  state.shakeTime = 0.22;
  state.shakeStrength = 5;

  if (!state.flooded || isDryResetTile(hereTile)) {
    state.oxygen = OXYGEN_MAX;
  }

  spawnParticles(state, sluicePos.x, sluicePos.y, 'splash', 14);
  for (const b of maze.bridges) {
    spawnParticles(state, b.x, b.y, state.flooded ? 'bubble' : 'mud', 8);
  }

  if (state.flooded) {
    pushBanner(state, 'SLUICE OPENED — WATER RISES & BRIDGES FLOAT!', '#22d3ee', 2.2);
  } else {
    pushBanner(state, 'SLUICE CLOSED — CHANNELS DRAIN TO WALKABLE MUD', '#f59e0b', 2.2);
  }
  if (audio) audio.playSluice(state.flooded);
  return true;
}

export function updateFloodgate(state, dt, isActivePlay) {
  if (isActivePlay && !state.completed) {
    state.elapsed += dt;
  }

  // Smooth water elevation transition.
  const targetWater = state.flooded ? 1 : 0;
  const speed = 4.2;
  if (state.waterLevel < targetWater) {
    state.waterLevel = Math.min(1, state.waterLevel + dt * speed);
  } else if (state.waterLevel > targetWater) {
    state.waterLevel = Math.max(0, state.waterLevel - dt * speed);
  }

  // Smooth tile-to-tile glide interpolation.
  const p = state.player;
  if (p.moveProgress < 1) {
    p.moveProgress = Math.min(1, p.moveProgress + dt / Math.max(0.05, p.moveDuration));
    const ease = 1 - Math.pow(1 - p.moveProgress, 3);
    p.renderX = p.fromX + (p.x - p.fromX) * ease;
    p.renderY = p.fromY + (p.y - p.fromY) * ease;
  } else {
    p.renderX = p.x;
    p.renderY = p.y;
  }

  // Passive gentle oxygen drain while hovering idle in flooded water.
  if (isActivePlay && !state.completed && state.flooded) {
    const idx = tileIndex(state.maze.width, p.x, p.y);
    if (state.maze.tiles[idx] === TILE.CHANNEL) {
      state.oxygen = Math.max(0, state.oxygen - dt * 2.2);
      if (state.oxygen <= 0) {
        state.penalties += 1;
        state.elapsed += WASHBACK_TIME_PENALTY;
        state.oxygen = OXYGEN_MAX;
        p.fromX = p.x;
        p.fromY = p.y;
        p.x = p.lastDryX;
        p.y = p.lastDryY;
        p.moveProgress = 0;
        p.moveDuration = 0.24;
        state.shakeTime = 0.28;
        state.shakeStrength = 7;
        spawnParticles(state, p.x, p.y, 'splash', 16);
        pushBanner(state, `OUT OF AIR! WASHED BACK (+${WASHBACK_TIME_PENALTY.toFixed(0)}s)`, '#fb7185', 2.4);
      }
    }
  }

  if (state.deadEndAlert > 0) {
    state.deadEndAlert = Math.max(0, state.deadEndAlert - dt * 0.8);
  }
  if (state.shakeTime > 0) {
    state.shakeTime = Math.max(0, state.shakeTime - dt);
  }
  if (state.statusBanner) {
    state.statusBanner.ttl -= dt;
    if (state.statusBanner.ttl <= 0) state.statusBanner = null;
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.life += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.life >= pt.maxLife) {
      state.particles.splice(i, 1);
    }
  }
}

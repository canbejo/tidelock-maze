// Deterministic screenshot preset configurator (?shot=play|start|map|end&seed=7).
// Uses the real maze generator, real floodgate state, real minimap tracker, and real renderer.

import { TILE, tileIndex, inBounds } from './maze-generator.js';
import { createFloodgateState, spawnParticles } from './floodgate-system.js';
import { createMinimapTracker, revealAround, revealConnectedToPercent } from './minimap.js';

export function parseShotQuery() {
  if (typeof window === 'undefined') return { shot: null, seed: null, chamber: null };
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seedRaw = params.get('seed');
  const chamberRaw = params.get('chamber');
  return {
    shot: shot ? shot.toLowerCase() : null,
    seed: seedRaw !== null && seedRaw !== '' && !Number.isNaN(Number(seedRaw)) ? Number(seedRaw) : null,
    chamber: chamberRaw !== null && chamberRaw !== '' && !Number.isNaN(Number(chamberRaw)) ? Number(chamberRaw) : null,
  };
}

function pickShowcasePlayerChannelTile(maze) {
  // Prefer a flooded channel tile near the middle of the maze (not overlapping sluice, bridge, or exit).
  const avoid = [maze.calloutAnchors.sluice, maze.calloutAnchors.bridge, maze.calloutAnchors.exit];
  let best = null;
  let bestScore = -Infinity;

  for (let y = 1; y < maze.height - 1; y++) {
    for (let x = 1; x < maze.width - 1; x++) {
      const idx = tileIndex(maze.width, x, y);
      if (maze.tiles[idx] !== TILE.CHANNEL) continue;
      const minAvoid = Math.min(...avoid.map((a) => Math.abs(a.x - x) + Math.abs(a.y - y)));
      if (minAvoid < 1) continue;
      const distBridge = Math.abs(maze.calloutAnchors.bridge.x - x) + Math.abs(maze.calloutAnchors.bridge.y - y);
      const centerBonus = 10 - (Math.abs(x - maze.width * 0.48) + Math.abs(y - maze.height * 0.5));
      const score = centerBonus + (minAvoid >= 2 ? 8 : 0) - Math.abs(distBridge - 2.5) * 1.5;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best || { x: maze.start.x + 1, y: maze.start.y };
}

function buildVisitedPath(maze, toX, toY) {
  // Simple BFS shortest walkable trail from START to player for realistic breadcrumb line on minimap.
  const prev = new Int32Array(maze.width * maze.height).fill(-1);
  const seen = new Uint8Array(maze.width * maze.height);
  const startIdx = tileIndex(maze.width, maze.start.x, maze.start.y);
  const targetIdx = tileIndex(maze.width, toX, toY);
  seen[startIdx] = 1;
  const q = [startIdx];
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    if (cur === targetIdx) break;
    const x = cur % maze.width;
    const y = (cur - x) / maze.width;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(maze.width, maze.height, nx, ny)) continue;
      const nIdx = tileIndex(maze.width, nx, ny);
      if (!seen[nIdx] && maze.tiles[nIdx] !== TILE.WALL) {
        seen[nIdx] = 1;
        prev[nIdx] = cur;
        q.push(nIdx);
      }
    }
  }
  const path = [];
  let c = targetIdx;
  while (c !== -1) {
    path.push({ x: c % maze.width, y: Math.floor(c / maze.width) });
    c = prev[c];
  }
  path.reverse();
  return path.length > 0 ? path : [{ x: maze.start.x, y: maze.start.y }, { x: toX, y: toY }];
}

export function applyShotPreset(app, shot, seed) {
  // Use Chamber 4 (15x11) for rich visual clarity and showcase density at 1280x800.
  const chamberId = 4;
  const effectiveSeed = seed != null ? seed * 101 + 17 : 724;
  app.loadChamber(chamberId, effectiveSeed);
  const maze = app.state.maze;

  // Populate realistic campaign progress for start/end views.
  app.progress = {
    unlockedUpTo: 9,
    records: {
      '1': { bestTime: 28.4, bestSteps: 31, bestPearls: 3, stars: 3, exploredPct: 92 },
      '2': { bestTime: 34.1, bestSteps: 37, bestPearls: 3, stars: 3, exploredPct: 88 },
      '3': { bestTime: 39.7, bestSteps: 42, bestPearls: 2, stars: 2, exploredPct: 84 },
      '4': { bestTime: 44.2, bestSteps: 49, bestPearls: 3, stars: 3, exploredPct: 94 },
      '5': { bestTime: 49.8, bestSteps: 56, bestPearls: 2, stars: 2, exploredPct: 86 },
      '6': { bestTime: 53.5, bestSteps: 61, bestPearls: 3, stars: 3, exploredPct: 91 },
      '7': { bestTime: 58.9, bestSteps: 66, bestPearls: 2, stars: 2, exploredPct: 82 },
      '8': { bestTime: 64.0, bestSteps: 70, bestPearls: 3, stars: 3, exploredPct: 90 },
    },
  };
  app.selectedChamberId = 4;

  if (shot === 'start') {
    const state = createFloodgateState(maze);
    state.flooded = true;
    state.waterLevel = 1;
    const pos = pickShowcasePlayerChannelTile(maze);
    state.player.x = pos.x;
    state.player.y = pos.y;
    state.player.renderX = pos.x;
    state.player.renderY = pos.y;
    state.player.facing = 1;
    app.state = state;
    app.tracker = createMinimapTracker(maze);
    app.mode = 'start';
    app.showCallouts = false;
    app.showHelp = false;
    app.timeSec = 2.4;
    return;
  }

  if (shot === 'play') {
    const state = createFloodgateState(maze);
    state.flooded = true;
    state.waterLevel = 1;
    state.elapsed = 38.4;
    state.steps = 41;
    state.sluicePulls = 2;
    state.oxygen = 74;

    const pos = pickShowcasePlayerChannelTile(maze);
    state.player.x = pos.x;
    state.player.y = pos.y;
    state.player.renderX = pos.x;
    state.player.renderY = pos.y;
    state.player.facing = 1;
    state.visitedTrail = buildVisitedPath(maze, pos.x, pos.y);

    // Collect 2 of 3 pearls so both HUD pearl counter and live uncollected pearl on board shine.
    if (state.pearls.length >= 2) {
      state.pearls[0].collected = true;
      state.pearls[1].collected = true;
      state.pearlsCollected = 2;
    }

    spawnParticles(state, pos.x, pos.y, 'splash', 8);

    const tracker = createMinimapTracker(maze);
    for (const pt of state.visitedTrail) {
      revealAround(tracker, maze, pt.x, pt.y, 1);
    }
    revealConnectedToPercent(tracker, maze, 61, maze.start.x, maze.start.y);
    revealAround(tracker, maze, maze.exit.x, maze.exit.y, 0);

    app.state = state;
    app.tracker = tracker;
    app.mode = 'playing';
    app.showCallouts = true;
    app.showHelp = false;
    app.timeSec = 3.1;
    return;
  }

  if (shot === 'map') {
    const state = createFloodgateState(maze);
    state.flooded = false;
    state.waterLevel = 0;
    state.elapsed = 49.6;
    state.steps = 58;
    state.sluicePulls = 3;
    state.oxygen = 100;

    const pos = pickShowcasePlayerChannelTile(maze);
    state.player.x = pos.x;
    state.player.y = pos.y;
    state.player.renderX = pos.x;
    state.player.renderY = pos.y;
    state.player.facing = 2;
    state.visitedTrail = buildVisitedPath(maze, pos.x, pos.y);

    if (state.pearls.length >= 2) {
      state.pearls[0].collected = true;
      state.pearls[1].collected = true;
      state.pearlsCollected = 2;
    }

    const tracker = createMinimapTracker(maze);
    revealConnectedToPercent(tracker, maze, 87, maze.start.x, maze.start.y);
    revealAround(tracker, maze, maze.exit.x, maze.exit.y, 0);

    app.state = state;
    app.tracker = tracker;
    app.mode = 'map';
    app.showCallouts = false;
    app.showHelp = false;
    app.timeSec = 4.2;
    return;
  }

  if (shot === 'end') {
    const state = createFloodgateState(maze);
    state.flooded = true;
    state.waterLevel = 1;
    state.elapsed = 44.2;
    state.steps = 49;
    state.sluicePulls = 3;
    state.oxygen = 100;
    state.completed = true;
    state.player.x = maze.exit.x;
    state.player.y = maze.exit.y;
    state.player.renderX = maze.exit.x;
    state.player.renderY = maze.exit.y;
    state.visitedTrail = buildVisitedPath(maze, maze.exit.x, maze.exit.y);
    for (const p of state.pearls) p.collected = true;
    state.pearlsCollected = state.pearls.length;
    spawnParticles(state, maze.exit.x, maze.exit.y, 'win', 22);

    const tracker = createMinimapTracker(maze);
    revealConnectedToPercent(tracker, maze, 92, maze.start.x, maze.start.y);
    revealAround(tracker, maze, maze.exit.x, maze.exit.y, 1);

    app.state = state;
    app.tracker = tracker;
    app.mode = 'complete';
    app.lastResult = { stars: 3, isNewBest: true };
    app.showCallouts = false;
    app.showHelp = false;
    app.timeSec = 5.0;
  }
}

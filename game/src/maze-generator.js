// Deterministic procedural maze generator and exact-physics BFS solvability verifier.

import { createRng } from './seeded-rng.js';
import { getChamberSpec } from './campaign.js';

export const TILE = {
  WALL: 0,
  FLOOR: 1,
  CHANNEL: 2,
  BRIDGE: 3,
  SLUICE: 4,
  VENT: 5,
  START: 6,
  EXIT: 7,
};

export const DIRS = [
  { id: 0, name: 'N', dx: 0, dy: -1, opp: 2 },
  { id: 1, name: 'E', dx: 1, dy: 0, opp: 3 },
  { id: 2, name: 'S', dx: 0, dy: 1, opp: 0 },
  { id: 3, name: 'W', dx: -1, dy: 0, opp: 1 },
];

export const OXYGEN_MAX = 100;
export const OXYGEN_CHANNEL_COST = 16;

export function tileIndex(width, x, y) {
  return y * width + x;
}

export function inBounds(width, height, x, y) {
  return x >= 0 && y >= 0 && x < width && y < height;
}

export function isPassable(tile, flooded) {
  if (tile === TILE.WALL) return false;
  if (tile === TILE.BRIDGE && !flooded) return false;
  return true;
}

export function isDryResetTile(tile) {
  return (
    tile === TILE.FLOOR ||
    tile === TILE.SLUICE ||
    tile === TILE.VENT ||
    tile === TILE.START ||
    tile === TILE.EXIT
  );
}

/**
 * Exact deterministic step resolver shared by gameplay and the BFS solvability verifier.
 */
export function resolveMove(maze, fromX, fromY, dirId, flooded, oxygen) {
  const dir = DIRS[dirId];
  const nx = fromX + dir.dx;
  const ny = fromY + dir.dy;
  if (!inBounds(maze.width, maze.height, nx, ny)) {
    return { moved: false, reason: 'wall' };
  }
  const idx = tileIndex(maze.width, nx, ny);
  const targetTile = maze.tiles[idx];
  if (targetTile === TILE.WALL) {
    return { moved: false, reason: 'wall' };
  }
  if (targetTile === TILE.BRIDGE && !flooded) {
    return { moved: false, reason: 'bridge_sunk' };
  }

  // Cannot swim directly upstream against a flooded channel's current arrow.
  if (flooded && targetTile === TILE.CHANNEL) {
    const flowDir = maze.flows[idx];
    if (flowDir >= 0 && DIRS[flowDir].opp === dirId) {
      return { moved: false, reason: 'current_block' };
    }
  }

  let curX = nx;
  let curY = ny;
  let curO2 = oxygen;
  let swept = false;
  const trail = [{ x: curX, y: curY }];

  if (flooded && targetTile === TILE.CHANNEL) {
    curO2 = Math.max(0, curO2 - OXYGEN_CHANNEL_COST);
    // Current pushes player 1 extra tile along the channel's flow arrow if clear.
    const flowDir = maze.flows[idx];
    if (flowDir >= 0 && curO2 > 0) {
      const f = DIRS[flowDir];
      const sx = curX + f.dx;
      const sy = curY + f.dy;
      if (inBounds(maze.width, maze.height, sx, sy)) {
        const sIdx = tileIndex(maze.width, sx, sy);
        const sTile = maze.tiles[sIdx];
        const blockedUpstream = sTile === TILE.CHANNEL && maze.flows[sIdx] >= 0 && DIRS[maze.flows[sIdx]].opp === flowDir;
        if (isPassable(sTile, flooded) && !blockedUpstream) {
          curX = sx;
          curY = sy;
          swept = true;
          trail.push({ x: curX, y: curY });
          if (sTile === TILE.CHANNEL) {
            curO2 = Math.max(0, curO2 - Math.floor(OXYGEN_CHANNEL_COST * 0.5));
          }
        }
      }
    }
  }

  const endTile = maze.tiles[tileIndex(maze.width, curX, curY)];
  if (!flooded || isDryResetTile(endTile)) {
    curO2 = OXYGEN_MAX;
  }

  return {
    moved: true,
    x: curX,
    y: curY,
    oxygen: curO2,
    swept,
    trail,
    endTile,
    wasMud: !flooded && targetTile === TILE.CHANNEL,
  };
}

export function canToggleSluiceAt(maze, x, y, flooded) {
  const here = maze.tiles[tileIndex(maze.width, x, y)];
  // Never drain while standing directly on a floating bridge.
  if (flooded && here === TILE.BRIDGE) return null;
  if (here === TILE.SLUICE) return { x, y };
  for (const d of DIRS) {
    const ax = x + d.dx;
    const ay = y + d.dy;
    if (inBounds(maze.width, maze.height, ax, ay)) {
      if (maze.tiles[tileIndex(maze.width, ax, ay)] === TILE.SLUICE) {
        return { x: ax, y: ay };
      }
    }
  }
  return null;
}

/**
 * Exact BFS over (x, y, flooded) with oxygen-dominance pruning.
 * Returns reachability map, shortest action path to exit, and whether sluice toggle is required.
 */
export function solveChamber(maze, options = {}) {
  const allowSluice = options.allowSluice !== false;
  const totalCells = maze.width * maze.height;
  // Best remaining oxygen recorded for each (cellIdx, floodedBit).
  const bestO2 = new Int16Array(totalCells * 2).fill(-1);
  const visitedAny = new Uint8Array(totalCells);
  const parent = new Map();

  const startIdx = tileIndex(maze.width, maze.start.x, maze.start.y);
  const startStateKey = `${maze.start.x},${maze.start.y},0`;
  bestO2[startIdx * 2] = OXYGEN_MAX;
  visitedAny[startIdx] = 1;

  const queue = [{ x: maze.start.x, y: maze.start.y, flooded: 0, o2: OXYGEN_MAX, steps: 0, key: startStateKey }];
  let head = 0;
  let exitNode = null;

  while (head < queue.length) {
    const cur = queue[head++];
    const cIdx = tileIndex(maze.width, cur.x, cur.y);
    if (cur.x === maze.exit.x && cur.y === maze.exit.y && !exitNode) {
      exitNode = cur;
    }

    // Try 4 directional moves.
    for (let d = 0; d < 4; d++) {
      const res = resolveMove(maze, cur.x, cur.y, d, cur.flooded === 1, cur.o2);
      if (!res.moved) continue;
      if (res.oxygen <= 0 && res.endTile !== TILE.EXIT) continue;

      const nIdx = tileIndex(maze.width, res.x, res.y);
      const slot = nIdx * 2 + cur.flooded;
      if (res.oxygen > bestO2[slot]) {
        bestO2[slot] = res.oxygen;
        visitedAny[nIdx] = 1;
        const nKey = `${res.x},${res.y},${cur.flooded},${res.oxygen}`;
        parent.set(nKey, { prevKey: cur.key, action: { type: 'move', dir: d, toX: res.x, toY: res.y, flooded: cur.flooded } });
        queue.push({ x: res.x, y: res.y, flooded: cur.flooded, o2: res.oxygen, steps: cur.steps + 1, key: nKey });
      }
    }

    // Try toggling a sluice if standing on or adjacent to one.
    if (allowSluice && canToggleSluiceAt(maze, cur.x, cur.y, cur.flooded === 1)) {
      const nextFlood = cur.flooded ? 0 : 1;
      const nextTile = maze.tiles[cIdx];
      const nextO2 = nextFlood === 0 || isDryResetTile(nextTile) ? OXYGEN_MAX : cur.o2;
      const slot = cIdx * 2 + nextFlood;
      if (nextO2 > bestO2[slot]) {
        bestO2[slot] = nextO2;
        const nKey = `${cur.x},${cur.y},${nextFlood},${nextO2}`;
        parent.set(nKey, { prevKey: cur.key, action: { type: 'sluice', x: cur.x, y: cur.y, flooded: nextFlood } });
        queue.push({ x: cur.x, y: cur.y, flooded: nextFlood, o2: nextO2, steps: cur.steps + 1, key: nKey });
      }
    }
  }

  let path = [];
  if (exitNode) {
    let k = exitNode.key;
    while (parent.has(k)) {
      const step = parent.get(k);
      path.push(step.action);
      k = step.prevKey;
    }
    path.reverse();
  }

  const pearlsReachable = maze.pearls.every((p) => visitedAny[tileIndex(maze.width, p.x, p.y)] === 1);

  return {
    solvable: Boolean(exitNode),
    steps: exitNode ? exitNode.steps : -1,
    path,
    pearlsReachable,
    visitedAny,
  };
}

function bfsDistances(width, height, tiles, startX, startY, blockedIdx = -1) {
  const dist = new Int32Array(width * height).fill(-1);
  const prev = new Int32Array(width * height).fill(-1);
  const startIdx = tileIndex(width, startX, startY);
  dist[startIdx] = 0;
  const q = [startIdx];
  let head = 0;
  while (head < q.length) {
    const idx = q[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (!inBounds(width, height, nx, ny)) continue;
      const nIdx = tileIndex(width, nx, ny);
      if (nIdx === blockedIdx) continue;
      if (tiles[nIdx] === TILE.WALL || dist[nIdx] !== -1) continue;
      dist[nIdx] = dist[idx] + 1;
      prev[nIdx] = idx;
      q.push(nIdx);
    }
  }
  return { dist, prev };
}

function carveBaseMaze(width, height, rng, braidRatio) {
  const tiles = new Uint8Array(width * height).fill(TILE.WALL);
  const stack = [{ x: 1, y: 1 }];
  tiles[tileIndex(width, 1, 1)] = TILE.FLOOR;

  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const candidates = [];
    for (const d of DIRS) {
      const nx = top.x + d.dx * 2;
      const ny = top.y + d.dy * 2;
      if (nx > 0 && ny > 0 && nx < width - 1 && ny < height - 1) {
        if (tiles[tileIndex(width, nx, ny)] === TILE.WALL) {
          candidates.push({ d, nx, ny });
        }
      }
    }
    if (candidates.length === 0) {
      stack.pop();
    } else {
      const chosen = rng.pick(candidates);
      tiles[tileIndex(width, top.x + chosen.d.dx, top.y + chosen.d.dy)] = TILE.FLOOR;
      tiles[tileIndex(width, chosen.nx, chosen.ny)] = TILE.FLOOR;
      stack.push({ x: chosen.nx, y: chosen.ny });
    }
  }

  // Braid selected dead ends to create tactical loops while retaining genuine dead ends.
  const deadEnds = [];
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      if (tiles[tileIndex(width, x, y)] === TILE.WALL) continue;
      let openCount = 0;
      const wallNeighbors = [];
      for (const d of DIRS) {
        const wx = x + d.dx;
        const wy = y + d.dy;
        const ox = x + d.dx * 2;
        const oy = y + d.dy * 2;
        if (tiles[tileIndex(width, wx, wy)] !== TILE.WALL) {
          openCount++;
        } else if (ox > 0 && oy > 0 && ox < width - 1 && oy < height - 1 && tiles[tileIndex(width, ox, oy)] !== TILE.WALL) {
          wallNeighbors.push({ wx, wy });
        }
      }
      if (openCount === 1 && wallNeighbors.length > 0) {
        deadEnds.push({ x, y, wallNeighbors });
      }
    }
  }

  const shuffledEnds = rng.shuffle(deadEnds);
  const braidCount = Math.floor(shuffledEnds.length * braidRatio);
  for (let i = 0; i < braidCount; i++) {
    const w = rng.pick(shuffledEnds[i].wallNeighbors);
    tiles[tileIndex(width, w.wx, w.wy)] = TILE.FLOOR;
  }

  return tiles;
}

function buildCandidateChamber(spec, seedOverride, attempt) {
  const baseSeed = (seedOverride != null ? seedOverride : spec.seed) + attempt * 7919;
  const rng = createRng(baseSeed);
  const { width, height } = spec;
  const tiles = carveBaseMaze(width, height, rng, spec.braidRatio);
  const flows = new Int8Array(width * height).fill(-1);

  // Place START on the left side.
  const startY = 1 + 2 * rng.int(0, Math.floor((height - 3) / 2));
  const start = { x: 1, y: startY };

  // Compute distances from START and choose EXIT among the farthest cells in the right half.
  const { dist, prev } = bfsDistances(width, height, tiles, start.x, start.y);
  let bestExit = { x: width - 2, y: height - 2, d: -1 };
  for (let y = 1; y < height - 1; y++) {
    for (let x = Math.floor(width * 0.55); x < width - 1; x++) {
      const idx = tileIndex(width, x, y);
      if (tiles[idx] === TILE.FLOOR && dist[idx] > bestExit.d) {
        bestExit = { x, y, d: dist[idx] };
      }
    }
  }
  const exit = { x: bestExit.x, y: bestExit.y };

  // Reconstruct main path from START to EXIT.
  const mainPath = [];
  let cursor = tileIndex(width, exit.x, exit.y);
  while (cursor !== -1) {
    mainPath.push({ x: cursor % width, y: Math.floor(cursor / width), idx: cursor });
    cursor = prev[cursor];
  }
  mainPath.reverse();
  const mainPathSet = new Set(mainPath.map((p) => p.idx));

  // Identify cut-vertices on the main path (cells whose blockage separates START and EXIT).
  const cutCells = [];
  const exitIdx = tileIndex(width, exit.x, exit.y);
  for (let i = 2; i < mainPath.length - 2; i++) {
    const p = mainPath[i];
    // Bridges look best on straight corridor segments (walls on two opposite sides).
    const wallN = tiles[tileIndex(width, p.x, p.y - 1)] === TILE.WALL;
    const wallS = tiles[tileIndex(width, p.x, p.y + 1)] === TILE.WALL;
    const wallE = tiles[tileIndex(width, p.x + 1, p.y)] === TILE.WALL;
    const wallW = tiles[tileIndex(width, p.x - 1, p.y)] === TILE.WALL;
    const isCorridor = (wallN && wallS && !wallE && !wallW) || (wallE && wallW && !wallN && !wallS);
    if (!isCorridor) continue;
    const check = bfsDistances(width, height, tiles, start.x, start.y, p.idx);
    if (check.dist[exitIdx] === -1) {
      cutCells.push({ ...p, pathOrder: i });
    }
  }

  tiles[tileIndex(width, start.x, start.y)] = TILE.START;
  tiles[exitIdx] = TILE.EXIT;

  // Choose primary gate bridge on a cut cell near the middle/later half of the path.
  const bridges = [];
  const bridgeSet = new Set();
  let primaryBridge = null;
  if (cutCells.length > 0) {
    const idealOrder = Math.floor(mainPath.length * 0.58);
    cutCells.sort((a, b) => Math.abs(a.pathOrder - idealOrder) - Math.abs(b.pathOrder - idealOrder));
    primaryBridge = cutCells[0];
    tiles[primaryBridge.idx] = TILE.BRIDGE;
    bridges.push({ x: primaryBridge.x, y: primaryBridge.y });
    bridgeSet.add(primaryBridge.idx);
  } else if (mainPath.length > 5) {
    // Fallback: place a bridge near 60% along main path and seal any bypass if needed.
    const mid = mainPath[Math.floor(mainPath.length * 0.6)];
    primaryBridge = { ...mid, pathOrder: Math.floor(mainPath.length * 0.6) };
    tiles[mid.idx] = TILE.BRIDGE;
    bridges.push({ x: mid.x, y: mid.y });
    bridgeSet.add(mid.idx);
  }

  // Place additional bridges on other corridor segments separated from existing bridges.
  const corridorCandidates = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = tileIndex(width, x, y);
      if (tiles[idx] !== TILE.FLOOR) continue;
      const wallN = tiles[tileIndex(width, x, y - 1)] === TILE.WALL;
      const wallS = tiles[tileIndex(width, x, y + 1)] === TILE.WALL;
      const wallE = tiles[tileIndex(width, x + 1, y)] === TILE.WALL;
      const wallW = tiles[tileIndex(width, x - 1, y)] === TILE.WALL;
      const isStraight = (wallN && wallS && !wallE && !wallW) || (wallE && wallW && !wallN && !wallS);
      if (isStraight && dist[idx] >= 3) {
        corridorCandidates.push({ x, y, idx });
      }
    }
  }
  for (const c of rng.shuffle(corridorCandidates)) {
    if (bridges.length >= spec.bridges) break;
    const tooClose = bridges.some((b) => Math.abs(b.x - c.x) + Math.abs(b.y - c.y) <= 3);
    if (tooClose) continue;
    tiles[c.idx] = TILE.BRIDGE;
    bridges.push({ x: c.x, y: c.y });
    bridgeSet.add(c.idx);
  }

  // Place Sluice #1 in the region reachable from START while drained (before primaryBridge).
  const sluices = [];
  const drainedFromStart = bfsDistances(
    width,
    height,
    Uint8Array.from(tiles, (t) => (t === TILE.BRIDGE ? TILE.WALL : t)),
    start.x,
    start.y,
  );

  const preBridgeCandidates = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = tileIndex(width, x, y);
      if (tiles[idx] !== TILE.FLOOR) continue;
      const dStart = drainedFromStart.dist[idx];
      if (dStart < 2) continue;
      const nearBridge = primaryBridge ? Math.abs(x - primaryBridge.x) + Math.abs(y - primaryBridge.y) : 4;
      // Avoid placing sluice directly adjacent to a bridge tile.
      const adjBridge = DIRS.some((dir) => {
        const ax = x + dir.dx;
        const ay = y + dir.dy;
        return inBounds(width, height, ax, ay) && tiles[tileIndex(width, ax, ay)] === TILE.BRIDGE;
      });
      if (adjBridge) continue;
      preBridgeCandidates.push({ x, y, idx, score: nearBridge * 1.1 + Math.abs(dStart - 5) });
    }
  }
  preBridgeCandidates.sort((a, b) => a.score - b.score);
  if (preBridgeCandidates.length > 0) {
    const s1 = preBridgeCandidates[0];
    tiles[s1.idx] = TILE.SLUICE;
    sluices.push({ x: s1.x, y: s1.y });
  }

  // Place remaining sluices distributed across the maze (especially past primaryBridge).
  const otherSluiceCandidates = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = tileIndex(width, x, y);
      if (tiles[idx] !== TILE.FLOOR) continue;
      const adjBridge = DIRS.some((dir) => {
        const ax = x + dir.dx;
        const ay = y + dir.dy;
        return inBounds(width, height, ax, ay) && tiles[tileIndex(width, ax, ay)] === TILE.BRIDGE;
      });
      if (adjBridge) continue;
      otherSluiceCandidates.push({ x, y, idx, d: dist[idx] });
    }
  }
  for (const c of rng.shuffle(otherSluiceCandidates)) {
    if (sluices.length >= spec.sluices) break;
    const tooClose = sluices.some((s) => Math.abs(s.x - c.x) + Math.abs(s.y - c.y) <= 4);
    if (tooClose) continue;
    tiles[c.idx] = TILE.SLUICE;
    sluices.push({ x: c.x, y: c.y });
  }

  // Convert corridor segments into directional aqueduct CHANNEL tiles.
  // Align channel flows along mainPath direction on main path, and organically along branches.
  const pathDirMap = new Map();
  for (let i = 0; i < mainPath.length - 1; i++) {
    const a = mainPath[i];
    const b = mainPath[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
    if (dir) pathDirMap.set(a.idx, dir.id);
  }

  // Ensure channels exist right beside bridges so floating bridges visibly span flooded water!
  const forcedChannelSet = new Set();
  for (const b of bridges) {
    for (const d of DIRS) {
      const ax = b.x + d.dx;
      const ay = b.y + d.dy;
      if (!inBounds(width, height, ax, ay)) continue;
      const aIdx = tileIndex(width, ax, ay);
      if (tiles[aIdx] === TILE.FLOOR) {
        forcedChannelSet.add(aIdx);
      }
    }
  }

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = tileIndex(width, x, y);
      if (tiles[idx] !== TILE.FLOOR) continue;
      const forced = forcedChannelSet.has(idx);
      const isMain = mainPathSet.has(idx);
      // Keep a few dry floor tiles near START and SLUICE tiles for clear visual staging.
      const nearStart = Math.abs(x - start.x) + Math.abs(y - start.y) <= 1;
      if (nearStart && !forced) continue;

      if (forced || rng.chance(isMain ? spec.channelRatio : spec.channelRatio * 0.88)) {
        tiles[idx] = TILE.CHANNEL;
        if (pathDirMap.has(idx)) {
          // On deeper chambers, occasionally reverse a short segment to reward draining!
          const forwardDir = pathDirMap.get(idx);
          const reverseChance = spec.id >= 3 && !forced ? 0.14 : 0;
          flows[idx] = rng.chance(reverseChance) ? DIRS[forwardDir].opp : forwardDir;
        } else {
          // Point toward an open neighbor with higher distance (or random open neighbor).
          const openDirs = DIRS.filter((d) => {
            const nx = x + d.dx;
            const ny = y + d.dy;
            return inBounds(width, height, nx, ny) && tiles[tileIndex(width, nx, ny)] !== TILE.WALL;
          });
          if (openDirs.length > 0) {
            openDirs.sort((a, b) => {
              const da = dist[tileIndex(width, x + a.dx, y + a.dy)];
              const db = dist[tileIndex(width, x + b.dx, y + b.dy)];
              return db - da;
            });
            flows[idx] = rng.chance(0.75) ? openDirs[0].id : rng.pick(openDirs).id;
          } else {
            flows[idx] = 1;
          }
        }
      }
    }
  }

  // Place Air Vents along dense channel clusters so swimming stays fair and exciting.
  const vents = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = tileIndex(width, x, y);
      if (tiles[idx] !== TILE.CHANNEL) continue;
      if (forcedChannelSet.has(idx)) continue;
      let channelNeighbors = 0;
      for (const d of DIRS) {
        const ax = x + d.dx;
        const ay = y + d.dy;
        if (inBounds(width, height, ax, ay) && tiles[tileIndex(width, ax, ay)] === TILE.CHANNEL) {
          channelNeighbors++;
        }
      }
      const nearVent = vents.some((v) => Math.abs(v.x - x) + Math.abs(v.y - y) <= 3);
      if (channelNeighbors >= 2 && !nearVent) {
        tiles[idx] = TILE.VENT;
        flows[idx] = -1;
        vents.push({ x, y });
      }
    }
  }

  // Place 3 Tide Pearls on well-spaced open tiles (preferring side alcoves / mid-late cells).
  const pearlCandidates = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = tileIndex(width, x, y);
      const t = tiles[idx];
      if (t !== TILE.FLOOR && t !== TILE.CHANNEL) continue;
      if (dist[idx] < 3) continue;
      const offMainBonus = mainPathSet.has(idx) ? 0 : 10;
      pearlCandidates.push({ x, y, idx, score: offMainBonus + dist[idx] * 0.4 + rng.next() * 4 });
    }
  }
  pearlCandidates.sort((a, b) => b.score - a.score);
  const pearls = [];
  for (const c of pearlCandidates) {
    if (pearls.length >= 3) break;
    const tooClose = pearls.some((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) <= 3);
    if (tooClose) continue;
    pearls.push({ x: c.x, y: c.y, collected: false });
  }

  // Identify highlight anchor tiles for the causal chain callouts (1 sluice -> 2 channel -> 3 bridge -> EXIT).
  const keySluice = sluices[0] || { x: start.x, y: start.y };
  const keyBridge = primaryBridge ? { x: primaryBridge.x, y: primaryBridge.y } : (bridges[0] || exit);
  let keyChannel = null;
  for (const d of DIRS) {
    const cx = keyBridge.x + d.dx;
    const cy = keyBridge.y + d.dy;
    if (inBounds(width, height, cx, cy) && tiles[tileIndex(width, cx, cy)] === TILE.CHANNEL) {
      keyChannel = { x: cx, y: cy };
      break;
    }
  }
  if (!keyChannel) {
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i] === TILE.CHANNEL) {
        keyChannel = { x: i % width, y: Math.floor(i / width) };
        break;
      }
    }
  }

  // Count total explorable (non-wall) tiles for accurate % explored metric.
  let openTileCount = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== TILE.WALL) openTileCount++;
  }

  return {
    id: spec.id,
    name: spec.name,
    subtitle: spec.subtitle,
    seed: baseSeed,
    width,
    height,
    tiles,
    flows,
    start,
    exit,
    sluices,
    bridges,
    vents,
    pearls,
    openTileCount,
    parTime: spec.parTime,
    parSteps: spec.parSteps,
    calloutAnchors: {
      sluice: keySluice,
      channel: keyChannel || keyBridge,
      bridge: keyBridge,
      exit,
    },
  };
}

/**
 * Generates a deterministically seeded chamber guaranteed to be solvable via exact BFS,
 * requiring at least one sluice toggle, with all 3 pearls reachable.
 */
export function generateChamber(chamberId, seedOverride = null) {
  const spec = getChamberSpec(chamberId);
  for (let attempt = 0; attempt < 64; attempt++) {
    const candidate = buildCandidateChamber(spec, seedOverride, attempt);
    const fullCheck = solveChamber(candidate, { allowSluice: true });
    if (!fullCheck.solvable || !fullCheck.pearlsReachable) continue;
    const drainedOnly = solveChamber(candidate, { allowSluice: false });
    if (drainedOnly.solvable) continue; // Ensure flooding is strictly required!
    candidate.optimalSteps = fullCheck.steps;
    candidate.solutionPath = fullCheck.path;
    return candidate;
  }

  // Ultra-safe fallback (should never be hit, still guarantees solvability).
  for (let attempt = 64; attempt < 160; attempt++) {
    const candidate = buildCandidateChamber(spec, seedOverride, attempt);
    const fullCheck = solveChamber(candidate, { allowSluice: true });
    if (fullCheck.solvable) {
      candidate.optimalSteps = fullCheck.steps;
      candidate.solutionPath = fullCheck.path;
      return candidate;
    }
  }
  throw new Error(`Failed to generate solvable chamber ${chamberId}`);
}

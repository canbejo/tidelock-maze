// Progressive exploration cartography tracker and live minimap / expanded chart renderer.

import { TILE, tileIndex, inBounds } from './maze-generator.js';

export function createMinimapTracker(maze) {
  const explored = new Uint8Array(maze.width * maze.height);
  const tracker = {
    width: maze.width,
    height: maze.height,
    explored,
    exploredOpenCount: 0,
    openTotal: maze.openTileCount,
    exitSeen: false,
  };
  revealAround(tracker, maze, maze.start.x, maze.start.y, 2);
  return tracker;
}

export function revealAround(tracker, maze, cx, cy, radius = 2) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius + 1) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (!inBounds(maze.width, maze.height, x, y)) continue;
      const idx = tileIndex(maze.width, x, y);
      if (tracker.explored[idx] === 0) {
        tracker.explored[idx] = 1;
        if (maze.tiles[idx] !== TILE.WALL) {
          tracker.exploredOpenCount += 1;
        }
        if (x === maze.exit.x && y === maze.exit.y) {
          tracker.exitSeen = true;
        }
      }
    }
  }
}

export function getExploredPercent(tracker) {
  if (tracker.openTotal <= 0) return 100;
  return Math.min(100, Math.round((tracker.exploredOpenCount / tracker.openTotal) * 100));
}

/**
 * Deterministically reveals a realistic connected exploration footprint matching a target %
 * (used by deterministic screenshot presets).
 */
export function revealConnectedToPercent(tracker, maze, targetPct, startX, startY) {
  const queue = [{ x: startX, y: startY }];
  const seen = new Uint8Array(maze.width * maze.height);
  seen[tileIndex(maze.width, startX, startY)] = 1;
  let head = 0;

  while (head < queue.length && getExploredPercent(tracker) < targetPct) {
    const cur = queue[head++];
    revealAround(tracker, maze, cur.x, cur.y, 1);
    const dirs = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(maze.width, maze.height, nx, ny)) continue;
      const idx = tileIndex(maze.width, nx, ny);
      if (!seen[idx] && maze.tiles[idx] !== TILE.WALL) {
        seen[idx] = 1;
        queue.push({ x: nx, y: ny });
      }
    }
  }
}

export function drawMinimap(ctx, state, tracker, rect, options = {}) {
  const { maze, flooded, player, pearls, visitedTrail } = state;
  const expanded = Boolean(options.expanded);
  const pulse = options.pulse || 0;

  const pad = expanded ? 22 : 12;
  const availW = rect.w - pad * 2;
  const availH = rect.h - pad * 2;
  const cell = Math.floor(Math.min(availW / maze.width, availH / maze.height));
  const mapW = cell * maze.width;
  const mapH = cell * maze.height;
  const ox = Math.floor(rect.x + (rect.w - mapW) / 2);
  const oy = Math.floor(rect.y + (rect.h - mapH) / 2);

  // Subtle parchment-navy chart backing.
  ctx.save();
  ctx.fillStyle = '#091825';
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, expanded ? 14 : 10);
  ctx.fill();
  ctx.strokeStyle = expanded ? '#38bdf8' : '#26506e';
  ctx.lineWidth = expanded ? 2.5 : 1.5;
  ctx.stroke();

  // Subtle grid ticks on expanded map.
  if (expanded) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (let x = ox; x <= ox + mapW; x += cell) {
      ctx.beginPath();
      ctx.moveTo(x, oy);
      ctx.lineTo(x, oy + mapH);
      ctx.stroke();
    }
    for (let y = oy; y <= oy + mapH; y += cell) {
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + mapW, y);
      ctx.stroke();
    }
  }

  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const idx = tileIndex(maze.width, x, y);
      const tx = ox + x * cell;
      const ty = oy + y * cell;

      if (!tracker.explored[idx]) {
        ctx.fillStyle = '#102436';
        ctx.fillRect(tx, ty, cell - 0.5, cell - 0.5);
        continue;
      }

      const tile = maze.tiles[idx];
      if (tile === TILE.WALL) {
        ctx.fillStyle = '#462e18';
      } else if (tile === TILE.CHANNEL) {
        ctx.fillStyle = flooded ? '#0ea5c6' : '#b58c56';
      } else if (tile === TILE.BRIDGE) {
        ctx.fillStyle = flooded ? '#e29e3d' : '#31231b';
      } else if (tile === TILE.SLUICE) {
        ctx.fillStyle = '#2dd4bf';
      } else if (tile === TILE.VENT) {
        ctx.fillStyle = '#34d399';
      } else if (tile === TILE.EXIT) {
        ctx.fillStyle = '#facc15';
      } else {
        ctx.fillStyle = '#faf0dc';
      }
      ctx.fillRect(tx, ty, cell - 0.5, cell - 0.5);

      // Subtle brick hatch texture on explored walls.
      if (tile === TILE.WALL) {
        ctx.strokeStyle = expanded ? 'rgba(138, 98, 58, 0.38)' : 'rgba(138, 98, 58, 0.28)';
        ctx.lineWidth = 1;
        const midY = Math.floor(ty + cell * 0.5) + 0.5;
        ctx.beginPath();
        ctx.moveTo(tx + 1, midY);
        ctx.lineTo(tx + cell - 1, midY);
        if (expanded) {
          const brickX1 = Math.floor(tx + cell * ((x + y) % 2 === 0 ? 0.52 : 0.34)) + 0.5;
          const brickX2 = Math.floor(tx + cell * ((x + y) % 2 === 0 ? 0.28 : 0.66)) + 0.5;
          ctx.moveTo(brickX1, ty + 1);
          ctx.lineTo(brickX1, midY);
          ctx.moveTo(brickX2, midY);
          ctx.lineTo(brickX2, ty + cell - 1);
        }
        ctx.stroke();
      }

      // Stippled dot texture on drained mud channels so mud reads distinctly from floor and walls.
      if (tile === TILE.CHANNEL && !flooded) {
        ctx.fillStyle = '#735128';
        const dotR = expanded ? Math.max(1.7, cell * 0.055) : Math.max(1, cell * 0.07);
        const pts = expanded
          ? [
              [0.24, 0.26],
              [0.68, 0.24],
              [0.48, 0.52],
              [0.26, 0.76],
              [0.74, 0.72],
            ]
          : [
              [0.3, 0.32],
              [0.7, 0.68],
            ];
        for (const [fx, fy] of pts) {
          ctx.beginPath();
          ctx.arc(tx + cell * fx, ty + cell * fy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Bridge slat accent on expanded map.
      if (expanded && tile === TILE.BRIDGE) {
        ctx.fillStyle = flooded ? '#fef08a' : '#ef4444';
        ctx.fillRect(tx + 3, ty + Math.floor(cell * 0.42), cell - 6, Math.max(2, Math.floor(cell * 0.18)));
      }
      // Sluice diamond marker.
      if (tile === TILE.SLUICE) {
        ctx.fillStyle = '#0f2233';
        ctx.beginPath();
        ctx.arc(tx + cell * 0.5, ty + cell * 0.5, Math.max(2.2, cell * 0.24), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Draw visited path breadcrumb line.
  if (visitedTrail && visitedTrail.length > 1) {
    ctx.strokeStyle = expanded ? 'rgba(255, 107, 91, 0.72)' : 'rgba(255, 107, 91, 0.48)';
    ctx.lineWidth = expanded ? Math.max(3, cell * 0.16) : Math.max(1.5, cell * 0.14);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < visitedTrail.length; i++) {
      const pt = visitedTrail[i];
      const px = ox + (pt.x + 0.5) * cell;
      const py = oy + (pt.y + 0.5) * cell;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Draw uncollected pearls if explored.
  for (const p of pearls) {
    if (p.collected) continue;
    const idx = tileIndex(maze.width, p.x, p.y);
    if (!tracker.explored[idx]) continue;
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, Math.max(2.6, cell * 0.26), 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw Exit Beacon marker once seen.
  if (tracker.exitSeen) {
    const ex = ox + (maze.exit.x + 0.5) * cell;
    const ey = oy + (maze.exit.y + 0.5) * cell;
    const ringR = cell * (0.55 + Math.sin(pulse * 4) * 0.14);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = expanded ? 3 : 2;
    ctx.beginPath();
    ctx.arc(ex, ey, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (expanded) {
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('EXIT', ex, ey - cell * 0.65);
    }
  }

  // Draw Player Coral Marker.
  const px = ox + (player.renderX + 0.5) * cell;
  const py = oy + (player.renderY + 0.5) * cell;
  ctx.fillStyle = '#ff4d3d';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = expanded ? 2.8 : 1.8;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3.5, cell * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (expanded) {
    const tagW = 36;
    const tagH = 18;
    const tagX = px - tagW / 2;
    const tagY = py - cell * 0.52 - tagH;
    ctx.fillStyle = 'rgba(9, 24, 37, 0.92)';
    ctx.strokeStyle = '#ff6b5b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(tagX, tagY, tagW, tagH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('YOU', px, tagY + tagH / 2 + 0.5);
  }

  ctx.restore();
}

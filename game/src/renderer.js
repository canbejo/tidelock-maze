// Full 2D Canvas renderer for TIDELOCK: sunlit sandstone maze, flooded currents,
// floating bridges, HUD, causal callouts, start screen, expanded map, and end screen.

import { TILE, DIRS, tileIndex } from './maze-generator.js';
import { CHAMBERS } from './campaign.js';
import { drawMinimap, getExploredPercent } from './minimap.js';

export const LOGICAL_WIDTH = 1280;
export const LOGICAL_HEIGHT = 800;

export const PLAYFIELD_RECT = { x: 18, y: 88, w: 924, h: 626 };
export const CAUSAL_BAR_RECT = { x: 18, y: 724, w: 924, h: 64 };
export const SIDEBAR_RECT = { x: 956, y: 88, w: 306, h: 700 };

export function formatTime(seconds) {
  const safe = Math.max(0, seconds || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function computeBoardMetrics(maze) {
  const pad = 16;
  const availW = PLAYFIELD_RECT.w - pad * 2;
  const availH = PLAYFIELD_RECT.h - pad * 2;
  const tileSize = Math.floor(Math.min(availW / maze.width, availH / maze.height));
  const boardW = tileSize * maze.width;
  const boardH = tileSize * maze.height;
  const ox = Math.floor(PLAYFIELD_RECT.x + (PLAYFIELD_RECT.w - boardW) / 2);
  const oy = Math.floor(PLAYFIELD_RECT.y + (PLAYFIELD_RECT.h - boardH) / 2);
  return { tileSize, boardW, boardH, ox, oy };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let hitRegions = [];

  function registerHit(id, x, y, w, h, payload = null) {
    hitRegions.push({ id, x, y, w, h, payload });
  }

  function getHitRegions() {
    return hitRegions;
  }

  function render(app) {
    hitRegions = [];
    const { state, tracker, mode, timeSec, progress, showCallouts, showHelp, audio, lastResult } = app;
    const maze = state.maze;

    ctx.save();
    // Base deep coastal slate backdrop.
    const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    bgGrad.addColorStop(0, '#0f2537');
    bgGrad.addColorStop(1, '#091724');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle screen-shake offset on sluice toggle or wash-back.
    let shakeX = 0;
    let shakeY = 0;
    if (state.shakeTime > 0) {
      const mag = state.shakeStrength * (state.shakeTime / 0.25);
      shakeX = Math.sin(timeSec * 65) * mag;
      shakeY = Math.cos(timeSec * 52) * mag * 0.7;
    }

    const metrics = computeBoardMetrics(maze);

    if (mode === 'start') {
      drawFullBleedMazeBackdrop(ctx, state, timeSec);
      drawStartScreen(ctx, app, registerHit);
      ctx.restore();
      return;
    }

    drawTopHud(ctx, state, tracker, audio, registerHit);

    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawPlayfieldFrame(ctx, state, metrics);
    drawMazeTiles(ctx, state, metrics, timeSec);
    drawPearlsAndMarkers(ctx, state, metrics, timeSec, !(showCallouts && mode === 'playing'));
    drawPlayer(ctx, state, metrics, timeSec);
    drawParticles(ctx, state, metrics);

    if (showCallouts && mode === 'playing') {
      drawCausalCalloutsOnBoard(ctx, state, metrics, timeSec);
    }

    if (state.statusBanner && mode === 'playing') {
      drawStatusBanner(ctx, state.statusBanner);
    }
    ctx.restore();

    drawCausalStrip(ctx, state);
    drawSidebar(ctx, state, tracker, app, registerHit);

    if (mode === 'map') {
      drawExpandedMapOverlay(ctx, state, tracker, timeSec, registerHit);
    } else if (mode === 'complete') {
      drawCompleteOverlay(ctx, state, tracker, progress, lastResult, timeSec, registerHit);
    } else if (mode === 'paused') {
      drawPauseOverlay(ctx, state, registerHit);
    }

    if (showHelp && mode === 'playing') {
      drawHelpOverlay(ctx, registerHit);
    }

    ctx.restore();
  }

  return { render, getHitRegions };
}

function drawTopHud(ctx, state, tracker, audio, registerHit) {
  const { maze, flooded, elapsed, steps, pearlsCollected, pearls, oxygen } = state;

  const barGrad = ctx.createLinearGradient(0, 0, 0, 74);
  barGrad.addColorStop(0, '#132b40');
  barGrad.addColorStop(1, '#0b1c2b');
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, 74);

  ctx.fillStyle = '#255272';
  ctx.fillRect(0, 73, LOGICAL_WIDTH, 2);

  // Brand + Chamber title.
  ctx.fillStyle = '#38e8ff';
  ctx.font = '900 26px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TIDELOCK', 20, 27);

  ctx.fillStyle = '#f8e7c4';
  ctx.font = '700 15px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillText(`CH ${String(maze.id).padStart(2, '0')} · ${maze.name.toUpperCase()}`, 20, 54);

  // Tide State Pill.
  const pillX = 330;
  const pillY = 14;
  const pillW = 204;
  const pillH = 46;
  ctx.save();
  ctx.fillStyle = flooded ? '#06b6d4' : '#d97706';
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 10);
  ctx.fill();
  ctx.strokeStyle = flooded ? '#a5f3fc' : '#fde68a';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.strokeStyle = flooded ? '#042430' : '#fffbeb';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  if (flooded) {
    for (let row = 0; row < 2; row++) {
      const wy = pillY + 18 + row * 10;
      ctx.beginPath();
      ctx.moveTo(pillX + 14, wy);
      ctx.quadraticCurveTo(pillX + 20, wy - 5, pillX + 26, wy);
      ctx.quadraticCurveTo(pillX + 32, wy + 5, pillX + 38, wy);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(pillX + 14, pillY + 29);
    ctx.lineTo(pillX + 38, pillY + 29);
    ctx.moveTo(pillX + 18, pillY + 20);
    ctx.lineTo(pillX + 34, pillY + 20);
    ctx.stroke();
  }

  ctx.fillStyle = flooded ? '#031d28' : '#fffbeb';
  ctx.font = '900 19px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(flooded ? 'FLOODED' : 'DRAINED', pillX + 50, pillY + 24);
  ctx.restore();

  drawHudStat(ctx, 552, 12, 134, 50, 'TIME', formatTime(elapsed), '#f8fafc');
  drawHudStat(ctx, 696, 12, 102, 50, 'STEPS', String(steps), '#fde68a');

  // Pearls chip.
  ctx.save();
  ctx.fillStyle = '#0d2234';
  ctx.strokeStyle = '#244b68';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(808, 12, 134, 50, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#94c5dc';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('PEARLS', 820, 26);
  ctx.fillStyle = '#fef08a';
  ctx.font = '900 20px "Trebuchet MS", sans-serif';
  ctx.fillText(`${pearlsCollected}/${pearls.length}`, 820, 47);
  for (let i = 0; i < pearls.length; i++) {
    const cx = 876 + i * 20;
    const cy = 44;
    const lit = i < pearlsCollected;
    ctx.fillStyle = lit ? '#fde047' : '#1b3850';
    ctx.strokeStyle = lit ? '#ffffff' : '#4a708c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Oxygen Bar Card.
  const o2X = 956;
  const o2Y = 12;
  const o2W = 224;
  const o2H = 50;
  const o2Pct = Math.max(0, Math.min(100, Math.round(oxygen)));
  ctx.save();
  ctx.fillStyle = '#0d2234';
  ctx.strokeStyle = o2Pct <= 35 ? '#fb7185' : '#244b68';
  ctx.lineWidth = o2Pct <= 35 ? 2 : 1.5;
  ctx.beginPath();
  ctx.roundRect(o2X, o2Y, o2W, o2H, 9);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94c5dc';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('OXYGEN', o2X + 12, o2Y + 15);
  ctx.fillStyle = o2Pct <= 35 ? '#fda4af' : '#67e8f9';
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${o2Pct}%`, o2X + o2W - 12, o2Y + 15);

  const trackX = o2X + 12;
  const trackY = o2Y + 28;
  const trackW = o2W - 24;
  const trackH = 12;
  ctx.fillStyle = '#081521';
  ctx.beginPath();
  ctx.roundRect(trackX, trackY, trackW, trackH, 6);
  ctx.fill();

  const barW = Math.max(0, Math.round((trackW * o2Pct) / 100));
  if (barW > 0) {
    const o2Grad = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
    if (o2Pct <= 35) {
      o2Grad.addColorStop(0, '#ef4444');
      o2Grad.addColorStop(1, '#fb7185');
    } else {
      o2Grad.addColorStop(0, '#06b6d4');
      o2Grad.addColorStop(1, '#34d399');
    }
    ctx.fillStyle = o2Grad;
    ctx.beginPath();
    ctx.roundRect(trackX, trackY, barW, trackH, 6);
    ctx.fill();
  }
  ctx.restore();

  // Mute button.
  const mX = 1192;
  const mY = 14;
  const mW = 70;
  const mH = 46;
  ctx.save();
  ctx.fillStyle = audio && audio.muted ? '#3b2029' : '#14334b';
  ctx.strokeStyle = audio && audio.muted ? '#f87171' : '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(mX, mY, mW, mH, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e2f4ff';
  ctx.font = '800 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(audio && audio.muted ? 'MUTED' : 'SFX ON', mX + mW / 2, mY + 24);
  ctx.restore();
  registerHit('toggle_mute', mX, mY, mW, mH);
}

function drawHudStat(ctx, x, y, w, h, label, value, valueColor) {
  ctx.save();
  ctx.fillStyle = '#0d2234';
  ctx.strokeStyle = '#244b68';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 9);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94c5dc';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 12, y + 14);

  ctx.fillStyle = valueColor;
  ctx.font = '900 21px "Trebuchet MS", sans-serif';
  ctx.fillText(value, x + 12, y + 36);
  ctx.restore();
}

function drawPlayfieldFrame(ctx, state, metrics) {
  ctx.save();
  ctx.fillStyle = '#0a1b2a';
  ctx.strokeStyle = state.flooded ? '#1f7a9c' : '#855f36';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(PLAYFIELD_RECT.x, PLAYFIELD_RECT.y, PLAYFIELD_RECT.w, PLAYFIELD_RECT.h, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#5a3f22';
  ctx.beginPath();
  ctx.roundRect(metrics.ox - 6, metrics.oy - 6, metrics.boardW + 12, metrics.boardH + 12, 8);
  ctx.fill();
  ctx.restore();
}

function drawMazeTiles(ctx, state, metrics, timeSec) {
  const { maze, waterLevel } = state;
  const { tileSize: ts, ox, oy } = metrics;

  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const idx = tileIndex(maze.width, x, y);
      const tile = maze.tiles[idx];
      const px = ox + x * ts;
      const py = oy + y * ts;

      if (tile === TILE.WALL) {
        drawSandstoneWall(ctx, px, py, ts, x, y, maze);
      } else if (tile === TILE.CHANNEL) {
        drawChannelTile(ctx, px, py, ts, maze.flows[idx], waterLevel, timeSec, x, y);
        drawCorridorWallShadows(ctx, px, py, ts, x, y, maze);
      } else if (tile === TILE.BRIDGE) {
        drawBridgeTile(ctx, px, py, ts, waterLevel, timeSec, x, y, maze);
      } else if (tile === TILE.SLUICE) {
        drawFloorTile(ctx, px, py, ts, x, y);
        drawCorridorWallShadows(ctx, px, py, ts, x, y, maze);
        drawSluiceTile(ctx, px, py, ts, state.flooded, timeSec);
      } else if (tile === TILE.VENT) {
        drawChannelTile(ctx, px, py, ts, -1, waterLevel, timeSec, x, y);
        drawCorridorWallShadows(ctx, px, py, ts, x, y, maze);
        drawVentTile(ctx, px, py, ts, timeSec);
      } else if (tile === TILE.START) {
        drawFloorTile(ctx, px, py, ts, x, y);
        drawCorridorWallShadows(ctx, px, py, ts, x, y, maze);
        drawStartTile(ctx, px, py, ts);
      } else if (tile === TILE.EXIT) {
        drawFloorTile(ctx, px, py, ts, x, y);
        drawCorridorWallShadows(ctx, px, py, ts, x, y, maze);
        drawExitBeaconTile(ctx, px, py, ts, timeSec);
      } else {
        drawFloorTile(ctx, px, py, ts, x, y);
        drawCorridorWallShadows(ctx, px, py, ts, x, y, maze);
      }
    }
  }
}

function drawCorridorWallShadows(ctx, px, py, ts, gx, gy, maze) {
  const wallNorth = gy > 0 && maze.tiles[tileIndex(maze.width, gx, gy - 1)] === TILE.WALL;
  const wallWest = gx > 0 && maze.tiles[tileIndex(maze.width, gx - 1, gy)] === TILE.WALL;
  if (wallNorth) {
    const shH = Math.max(7, Math.floor(ts * 0.18));
    const grad = ctx.createLinearGradient(px, py, px, py + shH);
    grad.addColorStop(0, 'rgba(30, 16, 4, 0.42)');
    grad.addColorStop(1, 'rgba(30, 16, 4, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, ts, shH);
  }
  if (wallWest) {
    const shW = Math.max(5, Math.floor(ts * 0.13));
    const grad = ctx.createLinearGradient(px, py, px + shW, py);
    grad.addColorStop(0, 'rgba(30, 16, 4, 0.26)');
    grad.addColorStop(1, 'rgba(30, 16, 4, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, shW, ts);
  }
}

function drawSandstoneWall(ctx, px, py, ts, gx, gy, maze) {
  // Richer sculpted sandstone masonry for unmistakable maze corridor contrast.
  ctx.fillStyle = '#a47540';
  ctx.fillRect(px, py, ts, ts);

  // Warm sunlit upper sandstone cap bevel.
  ctx.fillStyle = '#c4965c';
  ctx.fillRect(px + 2, py + 2, ts - 4, Math.max(5, Math.floor(ts * 0.22)));

  // Deep sculpted cliff face on exposed southern walls.
  const southOpen = gy + 1 < maze.height && maze.tiles[tileIndex(maze.width, gx, gy + 1)] !== TILE.WALL;
  const northOpen = gy > 0 && maze.tiles[tileIndex(maze.width, gx, gy - 1)] !== TILE.WALL;
  const eastOpen = gx + 1 < maze.width && maze.tiles[tileIndex(maze.width, gx + 1, gy)] !== TILE.WALL;
  const westOpen = gx > 0 && maze.tiles[tileIndex(maze.width, gx - 1, gy)] !== TILE.WALL;

  ctx.fillStyle = southOpen ? '#593718' : '#7f562b';
  const faceH = southOpen ? Math.max(9, Math.floor(ts * 0.28)) : Math.max(4, Math.floor(ts * 0.12));
  ctx.fillRect(px, py + ts - faceH, ts, faceH);

  // Carved stone block mortar joints.
  ctx.strokeStyle = 'rgba(58, 34, 12, 0.48)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
  const midY = Math.floor(py + ts * 0.44);
  ctx.beginPath();
  ctx.moveTo(px + 2, midY);
  ctx.lineTo(px + ts - 2, midY);
  const splitX = px + Math.floor(ts * ((gx + gy) % 2 === 0 ? 0.54 : 0.36));
  ctx.moveTo(splitX, py + 2);
  ctx.lineTo(splitX, midY);
  ctx.stroke();

  // Crisp dark rim along every wall edge bordering a walkable corridor or canal.
  ctx.fillStyle = '#3b220d';
  const rim = Math.max(2, Math.floor(ts * 0.055));
  if (northOpen) ctx.fillRect(px, py, ts, rim);
  if (southOpen) ctx.fillRect(px, py + ts - rim, ts, rim);
  if (westOpen) ctx.fillRect(px, py, rim, ts);
  if (eastOpen) ctx.fillRect(px + ts - rim, py, rim, ts);
}

function drawFloorTile(ctx, px, py, ts, gx, gy) {
  // Bright sunlit ivory travertine flagstones for crisp high contrast against walls.
  ctx.fillStyle = (gx + gy) % 2 === 0 ? '#fffaf0' : '#f7eed9';
  ctx.fillRect(px, py, ts, ts);
  ctx.strokeStyle = 'rgba(176, 148, 108, 0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
}

function drawChannelTile(ctx, px, py, ts, flowDir, waterLevel, timeSec, gx, gy) {
  // Wet silt/mud canal bed.
  ctx.fillStyle = (gx + gy) % 2 === 0 ? '#9c784b' : '#8e6b40';
  ctx.fillRect(px, py, ts, ts);

  ctx.strokeStyle = '#684a28';
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);

  if (waterLevel < 0.95) {
    ctx.fillStyle = 'rgba(66, 42, 18, 0.28)';
    ctx.beginPath();
    ctx.ellipse(px + ts * 0.32, py + ts * 0.34, ts * 0.14, ts * 0.08, 0.2, 0, Math.PI * 2);
    ctx.ellipse(px + ts * 0.68, py + ts * 0.68, ts * 0.16, ts * 0.09, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Luminous aqua/teal rushing water when flooded.
  if (waterLevel > 0.02) {
    ctx.save();
    ctx.globalAlpha = waterLevel;
    const wGrad = ctx.createLinearGradient(px, py, px + ts, py + ts);
    wGrad.addColorStop(0, '#06b6d4');
    wGrad.addColorStop(0.5, '#1cd8f0');
    wGrad.addColorStop(1, '#0593b8');
    ctx.fillStyle = wGrad;
    ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);

    const phase = (timeSec * 1.4 + gx * 0.45 + gy * 0.3) % 1;
    ctx.strokeStyle = 'rgba(207, 250, 254, 0.46)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 5, py + ts * (0.26 + 0.11 * Math.sin(phase * Math.PI * 2)));
    ctx.quadraticCurveTo(px + ts * 0.5, py + ts * (0.18 + 0.14 * Math.cos(phase * Math.PI * 2)), px + ts - 5, py + ts * 0.3);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(165, 243, 252, 0.58)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 2, py + 2, ts - 4, ts - 4);
    ctx.restore();
  }

  // Directional flow chevrons.
  if (flowDir >= 0) {
    ctx.save();
    ctx.translate(px + ts / 2, py + ts / 2);
    const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
    ctx.rotate(angles[flowDir]);

    const shift = waterLevel > 0.2 ? ((timeSec * 22) % (ts * 0.28)) - ts * 0.14 : 0;
    ctx.strokeStyle = waterLevel > 0.35 ? 'rgba(240, 253, 255, 0.94)' : 'rgba(245, 230, 198, 0.46)';
    ctx.lineWidth = Math.max(2.3, ts * 0.064);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const offset of [-ts * 0.14, ts * 0.12]) {
      const cx = offset + shift;
      const sz = ts * 0.15;
      ctx.beginPath();
      ctx.moveTo(cx - sz * 0.65, -sz);
      ctx.lineTo(cx + sz * 0.65, 0);
      ctx.lineTo(cx - sz * 0.65, sz);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawBridgeTile(ctx, px, py, ts, waterLevel, timeSec, gx, gy, maze) {
  ctx.fillStyle = waterLevel > 0.5 ? '#076b84' : '#182b3a';
  ctx.fillRect(px, py, ts, ts);

  const wallN = gy > 0 && maze.tiles[tileIndex(maze.width, gx, gy - 1)] === TILE.WALL;
  const wallS = gy + 1 < maze.height && maze.tiles[tileIndex(maze.width, gx, gy + 1)] === TILE.WALL;
  const horizontalSpan = wallN && wallS;

  const floated = waterLevel > 0.5;
  const bob = floated ? Math.sin(timeSec * 3.4 + gx + gy) * 1.4 : 0;
  const inset = floated ? Math.max(3, Math.floor(ts * 0.07)) : Math.max(7, Math.floor(ts * 0.17));

  if (floated) {
    ctx.fillStyle = 'rgba(56, 232, 255, 0.72)';
    ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
  }

  const bx = px + inset;
  const by = py + inset + bob;
  const bw = ts - inset * 2;
  const bh = ts - inset * 2;

  ctx.fillStyle = floated ? '#de922c' : '#4a3628';
  ctx.strokeStyle = floated ? '#fef08a' : '#8c3b2b';
  ctx.lineWidth = floated ? 2.6 : 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 5);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = floated ? '#85490e' : '#2b1e16';
  ctx.lineWidth = 1.6;
  const planks = 4;
  for (let i = 1; i < planks; i++) {
    ctx.beginPath();
    if (horizontalSpan) {
      const lx = bx + (bw * i) / planks;
      ctx.moveTo(lx, by + 2);
      ctx.lineTo(lx, by + bh - 2);
    } else {
      const ly = by + (bh * i) / planks;
      ctx.moveTo(bx + 2, ly);
      ctx.lineTo(bx + bw - 2, ly);
    }
    ctx.stroke();
  }

  // Bronze deck rivets on floated bridges.
  if (floated) {
    ctx.fillStyle = '#fef08a';
    for (const [rx, ry] of [[bx + 6, by + 6], [bx + bw - 6, by + 6], [bx + 6, by + bh - 6], [bx + bw - 6, by + bh - 6]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx + 5, by + 5);
    ctx.lineTo(bx + bw - 5, by + bh - 5);
    ctx.moveTo(bx + bw - 5, by + 5);
    ctx.lineTo(bx + 5, by + bh - 5);
    ctx.stroke();
  }
}

function drawSluiceTile(ctx, px, py, ts, flooded, timeSec) {
  const cx = px + ts / 2;
  const cy = py + ts / 2;
  const r = ts * 0.34;

  const pulse = 0.72 + Math.sin(timeSec * 4) * 0.22;
  ctx.save();
  ctx.strokeStyle = flooded ? `rgba(34, 211, 238, ${pulse})` : `rgba(245, 158, 11, ${pulse})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#213647';
  ctx.strokeStyle = '#d4a147';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const angle = flooded ? -0.58 : 0.58;
  const tipX = cx + Math.sin(angle) * r * 1.15;
  const tipY = cy - Math.cos(angle) * r * 1.15;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 3);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.fillStyle = flooded ? '#22d3ee' : '#f59e0b';
  ctx.strokeStyle = '#091825';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(tipX, tipY, Math.max(5, ts * 0.12), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawVentTile(ctx, px, py, ts, timeSec) {
  const cx = px + ts / 2;
  const cy = py + ts / 2;
  const r = ts * 0.31;

  ctx.save();
  ctx.fillStyle = '#0e4c49';
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 2;
  for (const dy of [-r * 0.35, 0, r * 0.35]) {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy + dy);
    ctx.lineTo(cx + r * 0.55, cy + dy);
    ctx.stroke();
  }

  const bOff = (timeSec * 16) % (r * 1.1);
  ctx.fillStyle = 'rgba(167, 243, 208, 0.92)';
  ctx.beginPath();
  ctx.arc(cx - r * 0.25, cy - bOff * 0.65, 2.8, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.28, cy - ((bOff + 7) % (r * 1.1)) * 0.65, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStartTile(ctx, px, py, ts) {
  const cx = px + ts / 2;
  const cy = py + ts / 2;
  ctx.save();
  ctx.strokeStyle = '#b48a54';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, ts * 0.33, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#80592b';
  ctx.font = `900 ${Math.max(10, Math.floor(ts * 0.2))}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START', cx, cy);
  ctx.restore();
}

function drawExitBeaconTile(ctx, px, py, ts, timeSec) {
  const cx = px + ts / 2;
  const cy = py + ts / 2;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.5);

  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, ts * 0.08, cx, cy, ts * 0.78);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.96)');
  glow.addColorStop(0.55, 'rgba(250, 204, 21, 0.48)');
  glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, ts * 0.78, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(cx, cy, ts * 0.37, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const r = ts * (0.2 + pulse * 0.04);
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = `rgba(254, 240, 138, ${0.88 - pulse * 0.52})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, ts * (0.4 + pulse * 0.2), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPearlsAndMarkers(ctx, state, metrics, timeSec, showSmallExitBadge = true) {
  const { tileSize: ts, ox, oy } = metrics;

  for (let i = 0; i < state.pearls.length; i++) {
    const p = state.pearls[i];
    if (p.collected) continue;
    const cx = ox + (p.x + 0.5) * ts;
    const cy = oy + (p.y + 0.5) * ts + Math.sin(timeSec * 3.8 + i) * 2.5;

    ctx.save();
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, ts * 0.36);
    glow.addColorStop(0, 'rgba(254, 249, 195, 0.94)');
    glow.addColorStop(0.6, 'rgba(250, 204, 21, 0.34)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef9c3';
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(6, ts * 0.16), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - ts * 0.045, cy - ts * 0.045, Math.max(2, ts * 0.045), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (showSmallExitBadge) {
    const ex = ox + (state.maze.exit.x + 0.5) * ts;
    const ey = oy + state.maze.exit.y * ts - 4;
    const badgeY = Math.max(PLAYFIELD_RECT.y + 18, ey - 10);
    ctx.save();
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#422006';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ex - 26, badgeY - 11, 52, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1c1205';
    ctx.font = '900 13px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', ex, badgeY);
    ctx.restore();
  }
}

function drawPlayer(ctx, state, metrics, timeSec) {
  const { player, flooded, maze, deadEndAlert } = state;
  const { tileSize: ts, ox, oy } = metrics;
  const cx = ox + (player.renderX + 0.5) * ts;
  const cy = oy + (player.renderY + 0.5) * ts;
  const r = ts * 0.42;
  const dir = DIRS[player.facing] || DIRS[1];
  const facingAngle = Math.atan2(dir.dy, dir.dx);

  ctx.save();

  const tileHere = maze.tiles[tileIndex(maze.width, player.x, player.y)];
  if (flooded && tileHere === TILE.CHANNEL) {
    const ripple = (timeSec * 1.8) % 1;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.88 - ripple * 0.55})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(cx, cy, r * (1.16 + ripple * 0.42), 0, Math.PI * 2);
    ctx.stroke();
  }

  if (deadEndAlert > 0) {
    ctx.strokeStyle = `rgba(251, 191, 36, ${deadEndAlert * 0.95})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.38, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground contact shadow for bold figure-ground pop.
  ctx.fillStyle = 'rgba(6, 16, 28, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.78, r * 0.96, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer dark contrast rim + thick bright white ring + protruding facing wedge.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(facingAngle);

  // Bold directional facing wedge protruding ahead of the ring.
  ctx.fillStyle = '#0b1c2c';
  ctx.beginPath();
  ctx.moveTo(r * 1.34, 0);
  ctx.lineTo(r * 0.68, -r * 0.56);
  ctx.lineTo(r * 0.68, r * 0.56);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(r * 1.24, 0);
  ctx.lineTo(r * 0.72, -r * 0.44);
  ctx.lineTo(r * 0.72, r * 0.44);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(r * 1.09, 0);
  ctx.lineTo(r * 0.78, -r * 0.28);
  ctx.lineTo(r * 0.78, r * 0.28);
  ctx.closePath();
  ctx.fill();

  // Dark outer keyline so the white ring pops even on bright travertine floors.
  ctx.fillStyle = '#0b1c2c';
  ctx.beginPath();
  ctx.arc(0, 0, r + Math.max(2.5, ts * 0.05), 0, Math.PI * 2);
  ctx.fill();

  // Thick bright white ring.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Vivid coral body disc inside the white ring.
  const bodyR = r - Math.max(4, ts * 0.085);
  const bodyGrad = ctx.createRadialGradient(-bodyR * 0.25, -bodyR * 0.25, bodyR * 0.12, 0, 0, bodyR);
  bodyGrad.addColorStop(0, '#ff735c');
  bodyGrad.addColorStop(0.55, '#ff3f30');
  bodyGrad.addColorStop(1, '#d9261c');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, bodyR, 0, Math.PI * 2);
  ctx.fill();

  // Two crisp forward-looking eyes oriented along facing direction.
  const eyeX = bodyR * 0.34;
  const eyeSpread = bodyR * 0.4;
  const eyeR = Math.max(3.2, bodyR * 0.25);
  for (const sy of [-eyeSpread, eyeSpread]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(eyeX, sy, eyeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#091825';
    ctx.beginPath();
    ctx.arc(eyeX + eyeR * 0.36, sy, eyeR * 0.56, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.restore();
}

function drawParticles(ctx, state, metrics) {
  const { tileSize: ts, ox, oy } = metrics;
  ctx.save();
  for (const pt of state.particles) {
    const t = pt.life / pt.maxLife;
    const alpha = Math.max(0, 1 - t);
    const px = ox + pt.x * ts;
    const py = oy + pt.y * ts;
    if (pt.kind === 'splash') ctx.fillStyle = `rgba(165, 243, 252, ${alpha})`;
    else if (pt.kind === 'bubble') ctx.fillStyle = `rgba(110, 231, 183, ${alpha})`;
    else if (pt.kind === 'pearl' || pt.kind === 'win') ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
    else ctx.fillStyle = `rgba(180, 134, 82, ${alpha})`;
    ctx.beginPath();
    ctx.arc(px, py, pt.size * (1 - t * 0.45), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws clean numbered causal chain pins & crisp leader arrows pointing directly to:
 * 1 PULL SLUICE -> 2 WATER RISES -> 3 BRIDGE FLOATS -> EXIT
 * with zero overlap against each other, the player, or the exit beacon.
 */
function drawCausalCalloutsOnBoard(ctx, state, metrics, timeSec) {
  const anchors = state.maze.calloutAnchors;
  if (!anchors) return;
  const { tileSize: ts, ox, oy } = metrics;

  const tileCenter = (pt) => ({
    x: ox + (pt.x + 0.5) * ts,
    y: oy + (pt.y + 0.5) * ts,
  });

  const pSluice = tileCenter(anchors.sluice);
  const pChannel = tileCenter(anchors.channel);
  const pBridge = tileCenter(anchors.bridge);
  const pExit = tileCenter(anchors.exit);

  const items = [
    { label: '1 PULL SLUICE', target: pSluice, color: '#2dd4bf', prefer: { dx: -86, dy: -56 } },
    { label: '2 WATER RISES', target: pChannel, color: '#22d3ee', prefer: { dx: -102, dy: -52 } },
    { label: '3 BRIDGE FLOATS', target: pBridge, color: '#fbbf24', prefer: { dx: -96, dy: 58 } },
    { label: 'EXIT', target: pExit, color: '#facc15', prefer: { dx: -82, dy: -66 }, boldExit: true },
  ];

  const placedBoxes = [];
  const playerPx = {
    x: ox + (state.player.renderX + 0.5) * ts,
    y: oy + (state.player.renderY + 0.5) * ts,
  };

  ctx.save();
  const pulse = 1 + Math.sin(timeSec * 4) * 0.06;
  for (const item of items) {
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(item.target.x, item.target.y, ts * 0.54 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const item of items) {
    ctx.font = item.boldExit ? '900 15px "Trebuchet MS", sans-serif' : '900 13.5px "Trebuchet MS", sans-serif';
    const textW = ctx.measureText(item.label).width;
    const bw = Math.ceil(textW + 26);
    const bh = 30;

    const offsets = [
      item.prefer,
      { dx: 0, dy: -76 },
      { dx: 0, dy: 76 },
      { dx: -112, dy: -58 },
      { dx: 112, dy: -58 },
      { dx: -112, dy: 60 },
      { dx: 112, dy: 60 },
      { dx: -124, dy: 0 },
      { dx: 124, dy: 0 },
    ];

    let bestBox = null;
    let bestScore = Infinity;
    for (const off of offsets) {
      const bx = Math.max(PLAYFIELD_RECT.x + 14, Math.min(PLAYFIELD_RECT.x + PLAYFIELD_RECT.w - bw - 14, item.target.x + off.dx - bw / 2));
      const by = Math.max(PLAYFIELD_RECT.y + 14, Math.min(PLAYFIELD_RECT.y + PLAYFIELD_RECT.h - bh - 14, item.target.y + off.dy - bh / 2));
      const box = { x: bx, y: by, w: bw, h: bh };

      let penalty = 0;
      for (const prev of placedBoxes) {
        if (rectsOverlap(box, prev, 10)) penalty += 6000;
      }
      for (const pt of [playerPx, pSluice, pChannel, pBridge, pExit]) {
        if (pt.x > box.x - 20 && pt.x < box.x + box.w + 20 && pt.y > box.y - 20 && pt.y < box.y + box.h + 20) {
          penalty += 2200;
        }
      }
      const dist = Math.hypot(bx + bw / 2 - item.target.x, by + bh / 2 - item.target.y);
      // Prefer a clear readable arrow shaft length (~72-105px).
      const distPenalty = Math.abs(dist - 88);
      const score = penalty + distPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestBox = box;
      }
    }

    placedBoxes.push(bestBox);

    const cxBox = bestBox.x + bestBox.w / 2;
    const cyBox = bestBox.y + bestBox.h / 2;
    const fromX = Math.max(bestBox.x + 10, Math.min(bestBox.x + bestBox.w - 10, item.target.x));
    const fromY = Math.max(bestBox.y + 4, Math.min(bestBox.y + bestBox.h - 4, item.target.y));
    const angle = Math.atan2(item.target.y - fromY, item.target.x - fromX);
    const toX = item.target.x - Math.cos(angle) * (ts * 0.58);
    const toY = item.target.y - Math.sin(angle) * (ts * 0.58);

    // Shadow stroke + crisp colored leader arrow.
    ctx.strokeStyle = 'rgba(5, 16, 28, 0.92)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();

    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();

    const headLen = 11;
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLen * Math.cos(angle - 0.48), toY - headLen * Math.sin(angle - 0.48));
    ctx.lineTo(toX - headLen * Math.cos(angle + 0.48), toY - headLen * Math.sin(angle + 0.48));
    ctx.closePath();
    ctx.fill();

    // High-contrast pill card.
    ctx.fillStyle = item.boldExit ? '#facc15' : '#081928';
    ctx.strokeStyle = item.boldExit ? '#422006' : item.color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(bestBox.x, bestBox.y, bestBox.w, bestBox.h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = item.boldExit ? '#1c1205' : item.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, cxBox, cyBox + 0.5);
  }
  ctx.restore();
}

function rectsOverlap(a, b, pad = 0) {
  return !(a.x + a.w + pad < b.x || b.x + b.w + pad < a.x || a.y + a.h + pad < b.y || b.y + b.h + pad < a.y);
}

function drawStatusBanner(ctx, banner) {
  const alpha = Math.min(1, banner.ttl / 0.35);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  const tw = ctx.measureText(banner.text).width;
  const bw = Math.min(PLAYFIELD_RECT.w - 40, tw + 36);
  const bx = PLAYFIELD_RECT.x + (PLAYFIELD_RECT.w - bw) / 2;
  const by = PLAYFIELD_RECT.y + 12;

  ctx.fillStyle = 'rgba(7, 20, 32, 0.92)';
  ctx.strokeStyle = banner.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 32, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = banner.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(banner.text, bx + bw / 2, by + 16);
  ctx.restore();
}

function drawCausalStrip(ctx, state) {
  const { x, y, w, h } = CAUSAL_BAR_RECT;
  const flooded = state.flooded;

  ctx.save();
  ctx.fillStyle = '#0c1f30';
  ctx.strokeStyle = '#224c6b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();

  const steps = [
    { num: '1', title: 'PULL SLUICE', sub: 'E / Click Lever', color: '#2dd4bf', active: true },
    { num: '2', title: 'WATER RISES', sub: flooded ? 'Swim Fast + Drift' : 'Drain = Walk Mud', color: '#22d3ee', active: flooded },
    { num: '3', title: 'BRIDGE FLOATS', sub: flooded ? 'Bridges Open!' : 'Bridges Sunk', color: '#fbbf24', active: flooded },
    { num: '★', title: 'EXIT', sub: 'Reach Gold Beacon', color: '#facc15', active: true },
  ];

  const cardW = 196;
  const gap = 36;
  const startX = x + Math.floor((w - (cardW * 4 + gap * 3)) / 2);

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const cx = startX + i * (cardW + gap);
    const cy = y + 9;
    const ch = h - 18;

    ctx.fillStyle = s.active ? '#122f46' : '#0b1b29';
    ctx.strokeStyle = s.active ? s.color : '#2e4a60';
    ctx.lineWidth = s.active ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, ch, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(cx + 22, cy + ch / 2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#061622';
    ctx.font = '900 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.num, cx + 22, cy + ch / 2 + 0.5);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(s.title, cx + 42, cy + 16);

    ctx.fillStyle = s.active ? '#bfe8f7' : '#7ea0b8';
    ctx.font = '700 11.5px "Trebuchet MS", sans-serif';
    ctx.fillText(s.sub, cx + 42, cy + 33);

    if (i < steps.length - 1) {
      const ax = cx + cardW + 8;
      const ay = y + h / 2;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + gap - 18, ay);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(ax + gap - 12, ay);
      ctx.lineTo(ax + gap - 22, ay - 6);
      ctx.lineTo(ax + gap - 22, ay + 6);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSidebar(ctx, state, tracker, app, registerHit) {
  const { x, y, w } = SIDEBAR_RECT;
  const exploredPct = getExploredPercent(tracker);

  // 1. LIVE MAP Card.
  const mapCardH = 314;
  ctx.save();
  ctx.fillStyle = '#0d2234';
  ctx.strokeStyle = '#255272';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y, w, mapCardH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e2f4ff';
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE CHART', x + 14, y + 24);

  ctx.fillStyle = '#38e8ff';
  ctx.font = '900 16px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${exploredPct}% EXPLORED`, x + w - 14, y + 24);
  ctx.restore();

  const miniRect = { x: x + 12, y: y + 42, w: w - 24, h: 218 };
  drawMinimap(ctx, state, tracker, miniRect, { expanded: false, pulse: app.timeSec });
  registerHit('toggle_map', miniRect.x, miniRect.y, miniRect.w, miniRect.h);

  const legendItems = [
    { label: 'YOU', color: '#ff4d3d' },
    { label: 'SLUICE', color: '#2dd4bf' },
    { label: 'BRIDGE', color: '#e29e3d' },
    { label: 'EXIT', color: '#facc15' },
  ];
  ctx.save();
  for (let i = 0; i < legendItems.length; i++) {
    const lx = x + 16 + i * 72;
    const ly = y + 278;
    ctx.fillStyle = legendItems[i].color;
    ctx.beginPath();
    ctx.arc(lx + 5, ly, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '800 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(legendItems[i].label, lx + 14, ly + 0.5);
  }
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Click map or press TAB for full chart', x + w / 2, y + 299);
  ctx.restore();

  // 2. TIDE TACTICS Card.
  const tacY = y + mapCardH + 12;
  const tacH = 166;
  ctx.save();
  ctx.fillStyle = '#0d2234';
  ctx.strokeStyle = state.flooded ? '#0891b2' : '#b45309';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, tacY, w, tacH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = state.flooded ? '#67e8f9' : '#fcd34d';
  ctx.font = '900 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.flooded ? 'HIGH TIDE ACTIVE' : 'LOW TIDE · DRAINED', x + 14, tacY + 24);

  const lines = state.flooded
    ? [
        '• Floating bridges are PASSABLE.',
        '• Currents sweep you along arrows.',
        '• Oxygen drains in water; hit VENTS.',
        '• Pull any sluice to DRAIN for mud.',
      ]
    : [
        '• Bridges are SUNK and impassable.',
        '• Walk mud in ANY direction safely.',
        '• Oxygen stays full on dry mud.',
        '• Pull a SLUICE to float bridges!',
      ];
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 13px "Trebuchet MS", sans-serif';
  lines.forEach((line, idx) => {
    ctx.fillText(line, x + 14, tacY + 52 + idx * 24);
  });

  ctx.fillStyle = '#94c5dc';
  ctx.font = '800 12px "Trebuchet MS", sans-serif';
  ctx.fillText(`SLUICE PULLS: ${state.sluicePulls}   ·   PAR: ${state.maze.parTime}s`, x + 14, tacY + 150);
  ctx.restore();

  // 3. CONTROLS & QUICK BUTTONS Card.
  const ctlY = tacY + tacH + 12;
  const ctlH = SIDEBAR_RECT.y + SIDEBAR_RECT.h - ctlY;
  ctx.save();
  ctx.fillStyle = '#0d2234';
  ctx.strokeStyle = '#255272';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, ctlY, w, ctlH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e2f4ff';
  ctx.font = '900 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CONTROLS', x + 14, ctlY + 24);

  const bindings = [
    ['WASD / ARROWS', 'Move / Swim'],
    ['E / SPACE / CLICK', 'Pull Sluice'],
    ['TAB / R / P', 'Map / Retry / Pause'],
    ['H / M', 'Guide / Mute'],
  ];
  bindings.forEach(([key, desc], idx) => {
    const ry = ctlY + 49 + idx * 24;
    ctx.fillStyle = '#67e8f9';
    ctx.font = '800 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(key, x + 14, ry);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(desc, x + w - 14, ry);
  });
  ctx.restore();

  const btnY = ctlY + ctlH - 46;
  const btnW = 86;
  const btnH = 34;
  drawCanvasButton(ctx, x + 14, btnY, btnW, btnH, 'MAP', '#0e7490', '#e0f2fe', 'toggle_map', registerHit);
  drawCanvasButton(ctx, x + 110, btnY, btnW, btnH, app.showCallouts ? 'PINS ON' : 'PINS', '#1d4ed8', '#eff6ff', 'toggle_callouts', registerHit);
  drawCanvasButton(ctx, x + 206, btnY, btnW, btnH, 'RETRY', '#b45309', '#fffbeb', 'restart_chamber', registerHit);
}

function drawCanvasButton(ctx, x, y, w, h, label, bg, fg, hitId, registerHit, payload = null, fontSize = 13) {
  ctx.save();
  ctx.fillStyle = bg;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = `900 ${fontSize}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
  if (hitId) registerHit(hitId, x, y, w, h, payload);
}

function drawFullBleedMazeBackdrop(ctx, state, timeSec) {
  const maze = state.maze;
  const tileSize = Math.ceil(Math.max(LOGICAL_WIDTH / maze.width, LOGICAL_HEIGHT / maze.height));
  const boardW = tileSize * maze.width;
  const boardH = tileSize * maze.height;
  const ox = Math.floor((LOGICAL_WIDTH - boardW) / 2);
  const oy = Math.floor((LOGICAL_HEIGHT - boardH) / 2);
  const metrics = { tileSize, boardW, boardH, ox, oy };

  drawMazeTiles(ctx, state, metrics, timeSec);
  drawPearlsAndMarkers(ctx, state, metrics, timeSec, true);
  drawPlayer(ctx, state, metrics, timeSec);

  const vig = ctx.createRadialGradient(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, 160, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, 760);
  vig.addColorStop(0, 'rgba(8, 22, 34, 0.55)');
  vig.addColorStop(1, 'rgba(6, 17, 28, 0.74)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
}

function drawStartScreen(ctx, app, registerHit) {
  const { progress, selectedChamberId } = app;
  const cardW = 920;
  const cardH = 656;
  const cx = Math.floor((LOGICAL_WIDTH - cardW) / 2);
  const cy = Math.floor((LOGICAL_HEIGHT - cardH) / 2);

  ctx.save();
  ctx.fillStyle = 'rgba(9, 25, 39, 0.92)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, cardH, 20);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(34, 211, 238, 0.45)';
  ctx.shadowBlur = 22;
  ctx.font = '900 86px "Trebuchet MS", "Segoe UI", sans-serif';
  const titleGrad = ctx.createLinearGradient(0, cy + 28, 0, cy + 114);
  titleGrad.addColorStop(0, '#cffafe');
  titleGrad.addColorStop(0.55, '#22d3ee');
  titleGrad.addColorStop(1, '#facc15');
  ctx.fillStyle = titleGrad;
  ctx.fillText('TIDELOCK', LOGICAL_WIDTH / 2, cy + 74);
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#fde68a';
  ctx.font = '800 20px "Trebuchet MS", sans-serif';
  ctx.fillText('FLOOD THE MAZE  ·  FLOAT THE BRIDGE  ·  REACH THE BEACON', LOGICAL_WIDTH / 2, cy + 132);

  // 3-Icon Causal Chain Diagram.
  const boxW = 248;
  const boxH = 148;
  const gap = 46;
  const rowX = Math.floor((LOGICAL_WIDTH - (boxW * 3 + gap * 2)) / 2);
  const rowY = cy + 162;

  const cards = [
    { kind: 'sluice', num: '1', title: 'PULL SLUICE', desc: 'Press E, Space, or click\nlever to flip the tide.' },
    { kind: 'water', num: '2', title: 'WATER FLOODS', desc: 'Swim fast with currents,\nor drain to walk mud.' },
    { kind: 'bridge', num: '3', title: 'BRIDGE FLOATS', desc: 'Floating bridges rise so\nyou reach the Exit Beacon.' },
  ];

  cards.forEach((c, i) => {
    const bx = rowX + i * (boxW + gap);
    ctx.fillStyle = '#102c42';
    ctx.strokeStyle = i === 0 ? '#2dd4bf' : i === 1 ? '#22d3ee' : '#facc15';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(bx, rowY, boxW, boxH, 14);
    ctx.fill();
    ctx.stroke();

    drawCausalDiagramIcon(ctx, c.kind, bx + boxW / 2, rowY + 46);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 17px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${c.num}. ${c.title}`, bx + boxW / 2, rowY + 95);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 13px "Trebuchet MS", sans-serif';
    const lines = c.desc.split('\n');
    ctx.fillText(lines[0], bx + boxW / 2, rowY + 117);
    ctx.fillText(lines[1], bx + boxW / 2, rowY + 134);

    if (i < 2) {
      const ax = bx + boxW + 10;
      const ay = rowY + boxH / 2;
      ctx.strokeStyle = '#38e8ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + gap - 22, ay);
      ctx.stroke();
      ctx.fillStyle = '#38e8ff';
      ctx.beginPath();
      ctx.moveTo(ax + gap - 12, ay);
      ctx.lineTo(ax + gap - 26, ay - 9);
      ctx.lineTo(ax + gap - 26, ay + 9);
      ctx.closePath();
      ctx.fill();
    }
  });

  const startW = 330;
  const startH = 58;
  const startX = Math.floor((LOGICAL_WIDTH - startW) / 2);
  const startY = rowY + boxH + 22;
  drawCanvasButton(ctx, startX, startY, startW, startH, `START CHAMBER ${selectedChamberId}`, '#ff4d3d', '#ffffff', 'start_game', registerHit, null, 22);

  const selTitleY = startY + startH + 28;
  ctx.fillStyle = '#94c5dc';
  ctx.font = '900 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`CHAMBER SELECT  (18 DETERMINISTIC CHAMBERS · ${progress.unlockedUpTo}/18 UNLOCKED)`, LOGICAL_WIDTH / 2, selTitleY);

  const cols = 9;
  const cellW = 84;
  const cellH = 44;
  const cellGap = 10;
  const gridW = cols * cellW + (cols - 1) * cellGap;
  const gx0 = Math.floor((LOGICAL_WIDTH - gridW) / 2);
  const gy0 = selTitleY + 16;

  for (let i = 0; i < CHAMBERS.length; i++) {
    const ch = CHAMBERS[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const bx = gx0 + col * (cellW + cellGap);
    const by = gy0 + row * (cellH + 10);
    const unlocked = ch.id <= progress.unlockedUpTo;
    const selected = ch.id === selectedChamberId;
    const rec = progress.records[String(ch.id)];

    ctx.fillStyle = selected ? '#06b6d4' : unlocked ? '#13324a' : '#0b1a27';
    ctx.strokeStyle = selected ? '#fef08a' : unlocked ? '#38bdf8' : '#1f3649';
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, cellW, cellH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = selected ? '#031d28' : unlocked ? '#f8fafc' : '#526f86';
    ctx.font = '900 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`CH ${String(ch.id).padStart(2, '0')}`, bx + cellW / 2, by + 17);

    if (rec && rec.stars > 0) {
      for (let s = 0; s < 3; s++) {
        drawStarIcon(ctx, bx + cellW / 2 - 14 + s * 14, by + 33, 5, s < rec.stars ? '#facc15' : '#334155');
      }
    } else {
      ctx.fillStyle = selected ? '#083344' : unlocked ? '#7dd3fc' : '#475569';
      ctx.font = '800 10px "Trebuchet MS", sans-serif';
      ctx.fillText(unlocked ? 'READY' : 'LOCKED', bx + cellW / 2, by + 34);
    }

    if (unlocked) {
      registerHit('select_chamber', bx, by, cellW, cellH, ch.id);
    }
  }

  ctx.fillStyle = '#94c5dc';
  ctx.font = '700 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASD / ARROWS Move   ·   E / SPACE Pull Sluice   ·   CLICK Adjacent Tile   ·   TAB Chart   ·   P Pause   ·   M Mute', LOGICAL_WIDTH / 2, cy + cardH - 22);
  ctx.restore();
}

function drawCausalDiagramIcon(ctx, kind, cx, cy) {
  ctx.save();
  if (kind === 'sluice') {
    ctx.fillStyle = '#1b3648';
    ctx.strokeStyle = '#d4a147';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy + 4, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 8);
    ctx.lineTo(cx + 18, cy - 20);
    ctx.stroke();
    ctx.fillStyle = '#2dd4bf';
    ctx.beginPath();
    ctx.arc(cx + 18, cy - 20, 8.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'water') {
    ctx.fillStyle = '#0891b2';
    ctx.beginPath();
    ctx.roundRect(cx - 36, cy - 18, 72, 42, 10);
    ctx.fill();
    ctx.strokeStyle = '#a5f3fc';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (const dy of [-5, 8]) {
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy + dy);
      ctx.quadraticCurveTo(cx - 11, cy + dy - 7, cx, cy + dy);
      ctx.quadraticCurveTo(cx + 11, cy + dy + 7, cx + 24, cy + dy);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#06b6d4';
    ctx.beginPath();
    ctx.roundRect(cx - 38, cy - 2, 76, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#de922c';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(cx - 28, cy - 17, 56, 23, 5);
    ctx.fill();
    ctx.stroke();
    drawStarIcon(ctx, cx + 30, cy - 20, 11, '#facc15');
  }
  ctx.restore();
}

function drawExpandedMapOverlay(ctx, state, tracker, timeSec, registerHit) {
  const exploredPct = getExploredPercent(tracker);
  ctx.save();
  // Clean gradient scrim: lets the drained sandstone/mud maze show softly on the left
  // while cleanly masking sidebar text on the right so nothing collides with the modal border.
  const scrim = ctx.createLinearGradient(0, 0, LOGICAL_WIDTH, 0);
  scrim.addColorStop(0, 'rgba(5, 14, 24, 0.42)');
  scrim.addColorStop(0.32, 'rgba(5, 14, 24, 0.78)');
  scrim.addColorStop(1, 'rgba(5, 14, 24, 0.86)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 75, LOGICAL_WIDTH, LOGICAL_HEIGHT - 75);

  // Position Cartographer Chart slightly right-balanced so the drained maze shows clearly on the left.
  const panelW = 876;
  const panelH = 656;
  const px = 374;
  const py = 104;

  ctx.fillStyle = 'rgba(9, 25, 39, 0.97)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(px, py, panelW, panelH, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e0f2fe';
  ctx.font = '900 24px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`CARTOGRAPHER CHART · CH ${String(state.maze.id).padStart(2, '0')} ${state.maze.name.toUpperCase()}`, px + 24, py + 34);

  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.roundRect(px + panelW - 216, py + 16, 192, 36, 9);
  ctx.fill();
  ctx.fillStyle = '#031a26';
  ctx.font = '900 18px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${exploredPct}% EXPLORED`, px + panelW - 120, py + 35);

  const bigMapRect = { x: px + 24, y: py + 66, w: panelW - 48, h: 480 };
  drawMinimap(ctx, state, tracker, bigMapRect, { expanded: true, pulse: timeSec });

  const legY = py + 572;
  const items = [
    { kind: 'dot', color: '#ff4d3d', label: 'YOU', width: 78 },
    { kind: 'line', color: '#ff6b5b', label: 'ROUTE', width: 96 },
    { kind: 'box', color: '#2dd4bf', label: 'SLUICE', width: 94 },
    { kind: state.flooded ? 'box' : 'mud', color: state.flooded ? '#0ea5c6' : '#b58c56', label: state.flooded ? 'FLOODED' : 'DRAINED MUD', width: 146 },
    { kind: state.flooded ? 'box' : 'sunk', color: state.flooded ? '#e29e3d' : '#31231b', label: state.flooded ? 'BRIDGE' : 'SUNK BRIDGE', width: 142 },
    { kind: 'box', color: '#34d399', label: 'AIR VENT', width: 112 },
    { kind: 'box', color: '#facc15', label: 'EXIT BEACON', width: 130 },
  ];
  let cursorX = px + 26;
  items.forEach((it) => {
    if (it.kind === 'dot') {
      ctx.fillStyle = it.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cursorX + 7, legY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (it.kind === 'line') {
      ctx.strokeStyle = it.color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cursorX, legY);
      ctx.lineTo(cursorX + 18, legY);
      ctx.stroke();
    } else {
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.roundRect(cursorX, legY - 7, 14, 14, 3);
      ctx.fill();
      if (it.kind === 'mud') {
        ctx.fillStyle = '#735128';
        ctx.beginPath();
        ctx.arc(cursorX + 4, legY - 2, 1.5, 0, Math.PI * 2);
        ctx.arc(cursorX + 10, legY + 2, 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.kind === 'sunk') {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(cursorX + 2, legY - 1.5, 10, 3);
      }
    }
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '800 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(it.label, cursorX + (it.kind === 'line' ? 24 : 20), legY + 1);
    cursorX += it.width;
  });

  ctx.fillStyle = '#94c5dc';
  ctx.font = '700 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `TIDE: ${state.flooded ? 'FLOODED' : 'DRAINED'}   ·   STEPS: ${state.steps}   ·   PEARLS: ${state.pearlsCollected}/${state.pearls.length}   ·   SLUICE PULLS: ${state.sluicePulls}`,
    px + 26,
    py + panelH - 30,
  );
  drawCanvasButton(ctx, px + panelW - 172, py + panelH - 50, 148, 38, 'CLOSE MAP [TAB]', '#0e7490', '#f0f9ff', 'toggle_map', registerHit, null, 13);
  ctx.restore();
}

function drawCompleteOverlay(ctx, state, tracker, progress, lastResult, timeSec, registerHit) {
  const exploredPct = getExploredPercent(tracker);
  const stars = lastResult ? lastResult.stars : 3;
  const rec = progress.records[String(state.maze.id)];
  const bestTime = rec ? rec.bestTime : state.elapsed;

  ctx.save();
  ctx.fillStyle = 'rgba(5, 14, 24, 0.80)';
  ctx.fillRect(0, 75, LOGICAL_WIDTH, LOGICAL_HEIGHT - 75);

  const w = 744;
  const h = 576;
  const px = Math.floor((LOGICAL_WIDTH - w) / 2);
  const py = 116;

  ctx.fillStyle = 'rgba(10, 28, 44, 0.97)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.roundRect(px, py, w, h, 20);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fde047';
  ctx.font = '900 42px "Trebuchet MS", sans-serif';
  ctx.fillText('CHAMBER COMPLETE!', LOGICAL_WIDTH / 2, py + 48);

  ctx.fillStyle = '#bae6fd';
  ctx.font = '800 18px "Trebuchet MS", sans-serif';
  ctx.fillText(`CHAMBER ${String(state.maze.id).padStart(2, '0')} · ${state.maze.name.toUpperCase()}`, LOGICAL_WIDTH / 2, py + 86);

  for (let i = 0; i < 3; i++) {
    const sx = LOGICAL_WIDTH / 2 - 74 + i * 74;
    const sy = py + 144;
    const lit = i < stars;
    drawStarIcon(ctx, sx, sy, 28, lit ? '#facc15' : '#1e3a52', lit ? '#fef9c3' : '#47657d');
  }

  const statCards = [
    { label: 'CLEAR TIME', value: formatTime(state.elapsed), sub: `BEST ${formatTime(bestTime)}`, color: '#38e8ff' },
    { label: 'STEPS TAKEN', value: String(state.steps), sub: `PAR ${state.maze.parSteps} STEPS`, color: '#fde68a' },
    { label: 'TIDE PEARLS', value: `${state.pearlsCollected} / ${state.pearls.length}`, sub: state.pearlsCollected === 3 ? 'ALL CLAIMED!' : 'BONUS SCORE', color: '#fef08a' },
    { label: 'MAP EXPLORED', value: `${exploredPct}%`, sub: `SLUICE PULLS: ${state.sluicePulls}`, color: '#34d399' },
  ];

  const cardW = 200;
  const cardH = 92;
  const gridX = px + 36;
  const gridY = py + 196;

  statCards.forEach((sc, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = gridX + col * (cardW + 14);
    const sy = gridY + row * (cardH + 14);

    ctx.fillStyle = '#0d2234';
    ctx.strokeStyle = '#255272';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(sx, sy, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94c5dc';
    ctx.font = '800 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(sc.label, sx + 14, sy + 20);

    ctx.fillStyle = sc.color;
    ctx.font = '900 30px "Trebuchet MS", sans-serif';
    ctx.fillText(sc.value, sx + 14, sy + 52);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 11.5px "Trebuchet MS", sans-serif';
    ctx.fillText(sc.sub, sx + 14, sy + 77);
  });

  const chartRect = { x: px + 474, y: gridY, w: 234, h: cardH * 2 + 14 };
  drawMinimap(ctx, state, tracker, chartRect, { expanded: false, pulse: timeSec });

  const ribbonY = gridY + cardH * 2 + 42;
  ctx.fillStyle = state.penalties === 0 ? '#6ee7b7' : '#fda4af';
  ctx.font = '800 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    state.penalties === 0
      ? 'CLEAN BREATH RUN — ZERO OXYGEN WASH-BACK PENALTIES'
      : `OXYGEN WASH-BACK PENALTIES: ${state.penalties} (+${state.penalties * 5}s)`,
    LOGICAL_WIDTH / 2,
    ribbonY,
  );

  const btnY = py + h - 78;
  const hasNext = state.maze.id < CHAMBERS.length;
  if (hasNext) {
    drawCanvasButton(ctx, px + 36, btnY, 272, 52, `NEXT CHAMBER (${state.maze.id + 1})  →`, '#ff4d3d', '#ffffff', 'next_chamber', registerHit, null, 18);
  } else {
    drawCanvasButton(ctx, px + 36, btnY, 272, 52, 'CAMPAIGN COMPLETE!', '#eab308', '#1c1205', 'open_start', registerHit, null, 18);
  }
  drawCanvasButton(ctx, px + 324, btnY, 184, 52, 'REPLAY CHAMBER', '#0e7490', '#f0f9ff', 'restart_chamber', registerHit, null, 16);
  drawCanvasButton(ctx, px + 524, btnY, 184, 52, 'CHAMBER SELECT', '#1e3a52', '#e2f4ff', 'open_start', registerHit, null, 16);
  ctx.restore();
}

function drawPauseOverlay(ctx, state, registerHit) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 17, 28, 0.78)';
  ctx.fillRect(0, 75, LOGICAL_WIDTH, LOGICAL_HEIGHT - 75);

  const w = 440;
  const h = 300;
  const px = Math.floor((LOGICAL_WIDTH - w) / 2);
  const py = Math.floor((LOGICAL_HEIGHT - h) / 2);

  ctx.fillStyle = '#0c2133';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(px, py, w, h, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 32px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', LOGICAL_WIDTH / 2, py + 52);

  ctx.fillStyle = '#94c5dc';
  ctx.font = '700 15px "Trebuchet MS", sans-serif';
  ctx.fillText(`Chamber ${state.maze.id} · ${state.maze.name}`, LOGICAL_WIDTH / 2, py + 88);

  drawCanvasButton(ctx, px + 70, py + 120, 300, 44, 'RESUME [P]', '#06b6d4', '#031d28', 'resume_game', registerHit, null, 16);
  drawCanvasButton(ctx, px + 70, py + 176, 300, 44, 'RESTART CHAMBER [R]', '#b45309', '#fffbeb', 'restart_chamber', registerHit, null, 15);
  drawCanvasButton(ctx, px + 70, py + 232, 300, 44, 'TITLE & CHAMBER SELECT', '#1e3a52', '#e2f4ff', 'open_start', registerHit, null, 15);
  ctx.restore();
}

function drawHelpOverlay(ctx, registerHit) {
  ctx.save();
  const w = 520;
  const h = 344;
  const px = Math.floor(PLAYFIELD_RECT.x + (PLAYFIELD_RECT.w - w) / 2);
  const py = Math.floor(PLAYFIELD_RECT.y + (PLAYFIELD_RECT.h - h) / 2);

  ctx.fillStyle = 'rgba(8, 22, 34, 0.96)';
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(px, py, w, h, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#5eead4';
  ctx.font = '900 22px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOW TIDELOCK WORKS', px + w / 2, py + 34);

  const tips = [
    '1. Pull any Bronze Sluice Lever (E / Space / Click) to FLOOD or DRAIN.',
    '2. FLOODED: Floating pontoon bridges rise so you can cross chasms.',
    '3. FLOODED: Water currents carry you fast along arrows (cannot swim upstream).',
    '4. DRAINED: Bridges sink and block, but mud lets you walk in ANY direction.',
    '5. OXYGEN: Drains in flooded water. Step on dry stone or Air Vents to refill.',
    '6. Running out of O2 washes you back to your last dry tile (+5s penalty).',
    '7. Claim optional Tide Pearls and reach the Gold Exit Beacon!',
  ];
  ctx.fillStyle = '#e2f4ff';
  ctx.font = '700 13.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  tips.forEach((t, i) => {
    ctx.fillText(t, px + 22, py + 74 + i * 30);
  });

  drawCanvasButton(ctx, px + w / 2 - 90, py + h - 52, 180, 36, 'GOT IT [H]', '#06b6d4', '#031d28', 'toggle_help', registerHit, null, 14);
  ctx.restore();
}

function drawStarIcon(ctx, cx, cy, outerR, fill, stroke = null) {
  const innerR = outerR * 0.45;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (Math.PI * i) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

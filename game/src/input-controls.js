// Responsive keyboard and mouse input controller (WASD/Arrows, E/Space, click tiles & UI).

import { TILE, DIRS, tileIndex, inBounds } from './maze-generator.js';
import { LOGICAL_WIDTH, LOGICAL_HEIGHT, computeBoardMetrics } from './renderer.js';

export function bindInputControls(canvas, handlers) {
  function toLogicalCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  function onKeyDown(event) {
    const code = event.code;
    const key = event.key.toLowerCase();

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'Tab'
    ) {
      event.preventDefault();
    }

    if (code === 'ArrowUp' || key === 'w') {
      handlers.onMove(0);
    } else if (code === 'ArrowRight' || key === 'd') {
      handlers.onMove(1);
    } else if (code === 'ArrowDown' || key === 's') {
      handlers.onMove(2);
    } else if (code === 'ArrowLeft' || key === 'a') {
      handlers.onMove(3);
    } else if (key === 'e' || code === 'Space') {
      handlers.onSluiceOrPrimary();
    } else if (code === 'Enter') {
      handlers.onEnter();
    } else if (code === 'Tab') {
      handlers.onToggleMap();
    } else if (key === 'p' || code === 'Escape') {
      handlers.onTogglePause();
    } else if (key === 'r') {
      handlers.onRestart();
    } else if (key === 'm') {
      handlers.onToggleMute();
    } else if (key === 'h') {
      handlers.onToggleHelp();
    }
  }

  function onClick(event) {
    const pt = toLogicalCoords(event);
    const regions = handlers.getHitRegions();

    // Check UI buttons first (top-most drawn region wins).
    for (let i = regions.length - 1; i >= 0; i--) {
      const r = regions[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        handlers.onHitAction(r.id, r.payload);
        return;
      }
    }

    // Otherwise check direct click on an adjacent maze tile or sluice lever.
    const state = handlers.getState();
    if (!state || handlers.getMode() !== 'playing') return;
    const metrics = computeBoardMetrics(state.maze);
    const gx = Math.floor((pt.x - metrics.ox) / metrics.tileSize);
    const gy = Math.floor((pt.y - metrics.oy) / metrics.tileSize);
    if (!inBounds(state.maze.width, state.maze.height, gx, gy)) return;

    const dx = gx - state.player.x;
    const dy = gy - state.player.y;
    const manhattan = Math.abs(dx) + Math.abs(dy);
    const clickedTile = state.maze.tiles[tileIndex(state.maze.width, gx, gy)];

    // Clicking on a sluice lever while standing on or beside it pulls the lever.
    if (clickedTile === TILE.SLUICE && manhattan <= 1) {
      handlers.onSluiceOrPrimary();
      return;
    }

    // Clicking an adjacent cardinal tile moves toward it.
    if (manhattan === 1) {
      const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
      if (dir) handlers.onMove(dir.id);
    }
  }

  window.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('click', onClick);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('click', onClick);
  };
}

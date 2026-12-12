// Main entrypoint, state loop, and orchestration for TIDELOCK.

import { CHAMBERS, loadProgress, recordChamberClear } from './campaign.js';
import { generateChamber } from './maze-generator.js';
import {
  createFloodgateState,
  attemptMove,
  attemptToggleSluice,
  updateFloodgate,
  pushBanner,
} from './floodgate-system.js';
import { createMinimapTracker, revealAround, getExploredPercent } from './minimap.js';
import { createAudioSynth } from './audio-synth.js';
import { createRenderer, LOGICAL_WIDTH, LOGICAL_HEIGHT } from './renderer.js';
import { bindInputControls } from './input-controls.js';
import { parseShotQuery, applyShotPreset } from './shot-presets.js';

function boot() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;

  const audio = createAudioSynth();
  const renderer = createRenderer(canvas);
  const progress = loadProgress();
  const query = parseShotQuery();

  const app = {
    progress,
    selectedChamberId: Math.min(progress.unlockedUpTo, CHAMBERS.length),
    state: null,
    tracker: null,
    mode: 'start', // 'start' | 'playing' | 'paused' | 'map' | 'complete'
    showCallouts: false,
    showHelp: false,
    audio,
    lastResult: null,
    timeSec: 0,
    frozenShot: Boolean(query.shot),
    loadChamber(chamberId, seedOverride = null) {
      const maze = generateChamber(chamberId, seedOverride);
      app.selectedChamberId = maze.id;
      app.state = createFloodgateState(maze);
      app.tracker = createMinimapTracker(maze);
      app.lastResult = null;
      app.showCallouts = chamberId === 1;
      app.showHelp = false;
    },
  };

  if (query.shot) {
    applyShotPreset(app, query.shot, query.seed);
    renderer.render(app);
    // Expose marker so automated capture knows the deterministic shot frame is ready.
    window.__TIDELOCK_READY__ = { shot: query.shot, chamber: app.state.maze.id };
    return;
  }

  // Normal interactive boot: load Chamber 1 (or unlocked chamber) flooded nicely behind title screen.
  app.loadChamber(query.chamber || 1, query.seed);
  app.state.flooded = true;
  app.state.waterLevel = 1;
  app.mode = 'start';

  function startSelectedChamber() {
    app.loadChamber(app.selectedChamberId);
    app.mode = 'playing';
    pushBanner(app.state, `CHAMBER ${app.state.maze.id}: ${app.state.maze.subtitle.toUpperCase()}`, '#38e8ff', 2.6);
  }

  function finishChamber() {
    app.mode = 'complete';
    app.lastResult = recordChamberClear(app.progress, app.state.maze.id, {
      time: app.state.elapsed,
      steps: app.state.steps,
      pearls: app.state.pearlsCollected,
      penalties: app.state.penalties,
      exploredPct: getExploredPercent(app.tracker),
    });
  }

  bindInputControls(canvas, {
    getHitRegions: () => renderer.getHitRegions(),
    getState: () => app.state,
    getMode: () => app.mode,
    onMove(dirId) {
      if (app.mode === 'start') {
        if (dirId === 1) app.selectedChamberId = Math.min(app.progress.unlockedUpTo, app.selectedChamberId + 1);
        if (dirId === 3) app.selectedChamberId = Math.max(1, app.selectedChamberId - 1);
        return;
      }
      if (app.mode !== 'playing') return;
      if (app.showHelp) app.showHelp = false;
      const res = attemptMove(app.state, dirId, audio);
      if (res.moved) {
        revealAround(app.tracker, app.state.maze, app.state.player.x, app.state.player.y, 2);
        if (res.completed) {
          finishChamber();
        }
      }
    },
    onSluiceOrPrimary() {
      if (app.mode === 'start') {
        startSelectedChamber();
        return;
      }
      if (app.mode === 'complete') {
        const nextId = Math.min(CHAMBERS.length, app.state.maze.id + 1);
        app.selectedChamberId = nextId;
        startSelectedChamber();
        return;
      }
      if (app.mode !== 'playing') return;
      attemptToggleSluice(app.state, audio);
    },
    onEnter() {
      if (app.mode === 'start') startSelectedChamber();
      else if (app.mode === 'complete') {
        const nextId = Math.min(CHAMBERS.length, app.state.maze.id + 1);
        app.selectedChamberId = nextId;
        startSelectedChamber();
      } else if (app.mode === 'paused') {
        app.mode = 'playing';
      }
    },
    onToggleMap() {
      if (app.mode === 'playing') app.mode = 'map';
      else if (app.mode === 'map') app.mode = 'playing';
    },
    onTogglePause() {
      if (app.mode === 'playing') app.mode = 'paused';
      else if (app.mode === 'paused' || app.mode === 'map') app.mode = 'playing';
    },
    onRestart() {
      if (app.mode === 'playing' || app.mode === 'paused' || app.mode === 'complete' || app.mode === 'map') {
        startSelectedChamber();
      }
    },
    onToggleMute() {
      audio.toggleMute();
    },
    onToggleHelp() {
      if (app.mode === 'playing') {
        app.showHelp = !app.showHelp;
      }
    },
    onHitAction(id, payload) {
      if (id === 'start_game') {
        startSelectedChamber();
      } else if (id === 'select_chamber') {
        app.selectedChamberId = payload;
        app.loadChamber(payload);
        app.state.flooded = true;
        app.state.waterLevel = 1;
        app.mode = 'start';
      } else if (id === 'toggle_mute') {
        audio.toggleMute();
      } else if (id === 'toggle_map') {
        if (app.mode === 'playing') app.mode = 'map';
        else if (app.mode === 'map') app.mode = 'playing';
      } else if (id === 'toggle_callouts') {
        app.showCallouts = !app.showCallouts;
      } else if (id === 'toggle_help') {
        app.showHelp = !app.showHelp;
      } else if (id === 'restart_chamber') {
        startSelectedChamber();
      } else if (id === 'resume_game') {
        app.mode = 'playing';
      } else if (id === 'next_chamber') {
        app.selectedChamberId = Math.min(CHAMBERS.length, app.state.maze.id + 1);
        startSelectedChamber();
      } else if (id === 'open_start') {
        app.loadChamber(app.selectedChamberId);
        app.state.flooded = true;
        app.state.waterLevel = 1;
        app.mode = 'start';
      }
    },
  });

  let lastTs = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    app.timeSec += dt;

    updateFloodgate(app.state, dt, app.mode === 'playing' && !app.showHelp);
    renderer.render(app);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();

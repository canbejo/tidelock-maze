// Campaign definitions for all 18 TIDELOCK chambers plus localStorage progress tracking.

const STORAGE_KEY = 'tidelock_campaign_progress_v1';

export const CHAMBERS = [
  { id: 1,  name: 'Sluice Gate Alpha',    seed: 101, width: 13, height: 9,  sluices: 2, bridges: 2, channelRatio: 0.42, braidRatio: 0.16, parTime: 35, parSteps: 36, subtitle: 'Pull the bronze sluice to float the cistern bridge.' },
  { id: 2,  name: 'Sandstone Basin',      seed: 202, width: 13, height: 9,  sluices: 2, bridges: 2, channelRatio: 0.46, braidRatio: 0.20, parTime: 38, parSteps: 40, subtitle: 'Ride the aqua current downstream toward the beacon.' },
  { id: 3,  name: 'Silt & Current',       seed: 303, width: 13, height: 9,  sluices: 2, bridges: 3, channelRatio: 0.50, braidRatio: 0.22, parTime: 42, parSteps: 44, subtitle: 'Drain the channels to walk upstream through wet mud.' },
  { id: 4,  name: 'Riptide Weir',         seed: 707, width: 15, height: 11, sluices: 3, bridges: 3, channelRatio: 0.52, braidRatio: 0.24, parTime: 50, parSteps: 54, subtitle: 'Chain sluice toggles and catch breath at air vents.' },
  { id: 5,  name: 'Pontoon Lock',         seed: 505, width: 15, height: 11, sluices: 3, bridges: 3, channelRatio: 0.54, braidRatio: 0.24, parTime: 52, parSteps: 58, subtitle: 'Floating bridges lock shut when the tide recedes.' },
  { id: 6,  name: 'Cistern Arcade',       seed: 606, width: 15, height: 11, sluices: 3, bridges: 4, channelRatio: 0.55, braidRatio: 0.26, parTime: 56, parSteps: 62, subtitle: 'Watch for dead ends before spending your oxygen.' },
  { id: 7,  name: 'Amber Aqueduct',       seed: 719, width: 17, height: 11, sluices: 3, bridges: 4, channelRatio: 0.56, braidRatio: 0.26, parTime: 62, parSteps: 68, subtitle: 'Long flooded channels speed you along their arrows.' },
  { id: 8,  name: 'Undertow Vault',       seed: 823, width: 17, height: 11, sluices: 3, bridges: 4, channelRatio: 0.58, braidRatio: 0.28, parTime: 66, parSteps: 72, subtitle: 'Air vents reset oxygen and anchor you against drift.' },
  { id: 9,  name: 'Sunlit Spillway',      seed: 937, width: 17, height: 11, sluices: 4, bridges: 4, channelRatio: 0.58, braidRatio: 0.28, parTime: 70, parSteps: 76, subtitle: 'Use inner sluices to reverse course against currents.' },
  { id: 10, name: 'Tidal Crossroads',     seed: 1049, width: 17, height: 13, sluices: 4, bridges: 5, channelRatio: 0.58, braidRatio: 0.28, parTime: 76, parSteps: 84, subtitle: 'Every loop hides either a tide pearl or a shortcut.' },
  { id: 11, name: 'Hydraulic Cloister',   seed: 1151, width: 19, height: 13, sluices: 4, bridges: 5, channelRatio: 0.60, braidRatio: 0.28, parTime: 82, parSteps: 92, subtitle: 'Map the corridors carefully before flooding deep.' },
  { id: 12, name: 'Bronze Floodgate',     seed: 1259, width: 19, height: 13, sluices: 4, bridges: 5, channelRatio: 0.60, braidRatio: 0.30, parTime: 86, parSteps: 96, subtitle: 'Alternate flooded crossings and drained mud sprints.' },
  { id: 13, name: 'Coral Conduit',        seed: 1367, width: 19, height: 13, sluices: 4, bridges: 6, channelRatio: 0.62, braidRatio: 0.30, parTime: 90, parSteps: 100, subtitle: 'Oxygen drains fast in open canals—chain vents.' },
  { id: 14, name: 'Sunken Causeway',      seed: 1471, width: 19, height: 13, sluices: 5, bridges: 6, channelRatio: 0.62, braidRatio: 0.30, parTime: 95, parSteps: 106, subtitle: 'Six floating bridges span the outer sandstone moat.' },
  { id: 15, name: 'Labyrinth of Weirs',   seed: 1583, width: 21, height: 13, sluices: 5, bridges: 6, channelRatio: 0.62, braidRatio: 0.30, parTime: 104, parSteps: 116, subtitle: 'Trace the aqueduct network on your live chart.' },
  { id: 16, name: 'Helios Reservoir',     seed: 1693, width: 21, height: 15, sluices: 5, bridges: 7, channelRatio: 0.64, braidRatio: 0.30, parTime: 112, parSteps: 126, subtitle: 'Deep sandstone reservoir with counter-flowing flumes.' },
  { id: 17, name: 'Tidekeeper Spire',     seed: 1789, width: 21, height: 15, sluices: 5, bridges: 7, channelRatio: 0.64, braidRatio: 0.32, parTime: 120, parSteps: 136, subtitle: 'Master tide timing to claim all three tide pearls.' },
  { id: 18, name: 'Grand Tidelock Sanctum', seed: 1889, width: 23, height: 15, sluices: 6, bridges: 8, channelRatio: 0.65, braidRatio: 0.32, parTime: 132, parSteps: 150, subtitle: 'The final sanctum: master water, mud, and breath.' },
];

export function getChamberSpec(chamberId) {
  const index = Math.max(0, Math.min(CHAMBERS.length - 1, (chamberId | 0) - 1));
  return CHAMBERS[index];
}

export function loadProgress() {
  const fallback = {
    unlockedUpTo: 1,
    records: {},
  };
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      unlockedUpTo: Math.max(1, Math.min(CHAMBERS.length, Number(parsed.unlockedUpTo) || 1)),
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

export function computeStars(spec, elapsedSeconds, pearlsCollected, penalties) {
  let stars = 1;
  if (elapsedSeconds <= spec.parTime * 1.45 && penalties <= 1) stars = 2;
  if (elapsedSeconds <= spec.parTime * 1.15 && pearlsCollected >= 2 && penalties === 0) stars = 3;
  if (pearlsCollected === 3 && elapsedSeconds <= spec.parTime * 1.35 && penalties === 0) stars = 3;
  return stars;
}

export function recordChamberClear(progress, chamberId, stats) {
  const spec = getChamberSpec(chamberId);
  const stars = computeStars(spec, stats.time, stats.pearls, stats.penalties);
  const key = String(chamberId);
  const prev = progress.records[key];
  const bestTime = prev ? Math.min(prev.bestTime, stats.time) : stats.time;
  const bestSteps = prev ? Math.min(prev.bestSteps, stats.steps) : stats.steps;
  const bestPearls = prev ? Math.max(prev.bestPearls, stats.pearls) : stats.pearls;
  const bestStars = prev ? Math.max(prev.stars, stars) : stars;
  const bestExplored = prev ? Math.max(prev.exploredPct, stats.exploredPct) : stats.exploredPct;

  progress.records[key] = {
    bestTime,
    bestSteps,
    bestPearls,
    stars: bestStars,
    exploredPct: bestExplored,
  };
  if (chamberId < CHAMBERS.length) {
    progress.unlockedUpTo = Math.max(progress.unlockedUpTo, chamberId + 1);
  }
  saveProgress(progress);
  return { stars, isNewBest: !prev || stats.time < prev.bestTime };
}

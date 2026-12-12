// TIDELOCK entry packager (Node 22, standard library only).
// Copies game/ and screenshots/ to MAKEFUN_OUTPUT_DIR (default /output) and
// writes dossier.json with the vendored makefun-game.ts library.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const entryRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(entryRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(entryRoot, 'screenshots'))) {
  cpSync(join(entryRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

const dossierCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossierBytes = buildDossier(outDir, dossierCaps);
  writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(formatDossierRefusals(outDir, dossierCaps, err));
  process.exitCode = 1;
}

function collectDossierRefusals(dir: string, caps: DossierCaps): string[] {
  const issues: string[] = [];
  const fmt = (val: number): string => val.toLocaleString('en-US');

  const isDir = (p: string): boolean => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };

  const readEntries = (p: string, label: string) => {
    try {
      return readdirSync(p, { withFileTypes: true });
    } catch {
      issues.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  const gameDir = join(dir, 'game');
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  if (!isDir(gameDir)) {
    issues.push('dossier: game/ is missing or not a directory');
  } else {
    const files: { path: string; bytes: number }[] = [];
    const dirs: string[] = [];
    let count = 0;
    const stack = [''];

    while (stack.length > 0) {
      const rel = stack.pop()!;
      const curPath = rel === '' ? gameDir : join(gameDir, rel);
      const label = rel === '' ? 'game/' : `game/${rel}/`;
      for (const entry of readEntries(curPath, label)) {
        const sub = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(sub);
        if (pathBytes > maxPathBytes) {
          issues.push(`dossier cap: game/${sub} is ${fmt(pathBytes)} bytes (max ${fmt(maxPathBytes)})`);
        }
        count += 1;
        const st = lstatSync(join(gameDir, sub));
        if (st.isDirectory()) {
          dirs.push(sub);
          stack.push(sub);
        } else if (st.isFile()) {
          files.push({ path: sub, bytes: st.size });
        } else {
          issues.push(`dossier: game/${sub} is not a regular file or directory`);
        }
      }
    }

    if (count > maxEntries) {
      issues.push(`dossier cap: game/ has ${fmt(count)} entries (max ${fmt(maxEntries)})`);
    }
    const totalBytes = files.reduce((acc, f) => acc + f.bytes, 0);
    if (totalBytes > maxBytes) {
      issues.push(`dossier cap: game/ totals ${fmt(totalBytes)} bytes (max ${fmt(maxBytes)})`);
    }
    const indexHtml = files.find((f) => f.path === 'index.html');
    if (dirs.includes('index.html')) {
      issues.push('dossier: game/index.html is a directory');
    } else if (!indexHtml) {
      issues.push('dossier: game/index.html is missing');
    } else if (indexHtml.bytes > INDEX_HTML_MAX_BYTES) {
      issues.push(`dossier cap: game/index.html is ${fmt(indexHtml.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  if (!isDir(shotsDir)) {
    issues.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const names = readEntries(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();

    if (names.length === 0) issues.push('dossier: screenshots/ contains no images');
    if (names.length > maxShots) {
      issues.push(`dossier cap: screenshots/ has ${fmt(names.length)} files (max ${fmt(maxShots)})`);
    }

    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of names) {
      const full = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(`dossier: screenshots/${name} has an invalid filename`);
      }
      const size = lstatSync(full).size;
      if (size > maxShotBytes) {
        issues.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(full, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngSig);
      const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpg) {
        issues.push(`dossier: screenshots/${name} is not a valid PNG or JPEG`);
      }
    }
  }

  return issues;
}

function formatDossierRefusals(dir: string, caps: DossierCaps, err: Error): string {
  let issues: string[] = [];
  try {
    issues = collectDossierRefusals(dir, caps);
  } catch {
    // Fall back to buildDossier's message below.
  }
  if (issues.length === 0) return `main.ts: failed to write dossier.json: ${err.message}`;
  return [
    `main.ts: buildDossier refused entry (${issues.length} issue${issues.length === 1 ? '' : 's'}):`,
    ...issues.map((line) => `  ${line}`),
    `(first refusal: ${err.message})`,
  ].join('\n');
}

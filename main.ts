// Tumbleyard — the hand-in program (Node 22, standard library only). It copies
// game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json with the vendored make.fun library, which is what the
// judge reads. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: only text_max_bytes shapes the bytes; the others
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files in all,
// or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`handed in: ${countFiles(join(out, 'game'))} game files, ${countFiles(join(out, 'screenshots'))} screenshots`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(checkOutput(out));
  process.exitCode = 1;
}

/** Count plain files under a directory, recursively. */
function countFiles(dir: string): number {
  let count = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile()) count += 1;
    }
  }
  return count;
}

/**
 * A short local report of what buildDossier would refuse, so a broken entry
 * is caught here instead of at grading: game/ size and file count, the
 * screenshots' names and sizes, and whether index.html is in place.
 */
function checkOutput(dir: string): string {
  const lines: string[] = [];
  const gameDir = join(dir, 'game');
  let files = 0;
  let bytes = 0;
  const stack = [gameDir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile()) {
        files += 1;
        bytes += lstatSync(path).size;
      }
    }
  }
  lines.push(`  game/: ${files} files, ${bytes} bytes (caps: 993 files, 50331648 bytes)`);
  const indexPath = join(gameDir, 'index.html');
  lines.push(existsSync(indexPath)
    ? `  game/index.html: ${lstatSync(indexPath).size} bytes (cap 1048576)`
    : '  game/index.html: MISSING');
  const shotsDir = join(dir, 'screenshots');
  if (existsSync(shotsDir)) {
    for (const name of readdirSync(shotsDir).sort()) {
      const path = join(shotsDir, name);
      if (!lstatSync(path).isFile()) continue;
      const head = readFileSync(path).subarray(0, 3);
      const kind = head[0] === 0xff && head[1] === 0xd8 ? 'JPEG' : head[0] === 0x89 && head[1] === 0x50 ? 'PNG' : 'not an image';
      lines.push(`  screenshots/${name}: ${lstatSync(path).size} bytes, ${kind} (cap 262144)`);
    }
  } else {
    lines.push('  screenshots/: MISSING');
  }
  return lines.join('\n');
}

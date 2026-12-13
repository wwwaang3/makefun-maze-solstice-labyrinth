import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const SUBMISSION_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function syncStaticDirectory(srcName: string, targetDir: string): void {
  const srcPath = join(repoRoot, srcName);
  const dstPath = join(targetDir, srcName);
  if (existsSync(dstPath)) {
    rmSync(dstPath, { recursive: true, force: true });
  }
  if (existsSync(srcPath)) {
    cpSync(srcPath, dstPath, { recursive: true });
  } else {
    mkdirSync(dstPath, { recursive: true });
  }
}

mkdirSync(outputDir, { recursive: true });
syncStaticDirectory('game', outputDir);
syncStaticDirectory('screenshots', outputDir);

try {
  const dossierBytes = buildDossier(outputDir, SUBMISSION_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
  console.log(`Wrote dossier.json (${dossierBytes.byteLength} bytes) to ${outputDir}`);
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`Submission gate refused output (${error.limit ?? 'input'}): ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}

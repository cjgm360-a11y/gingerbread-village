// Copies the single-file build to the repository root so index.html can be
// opened directly (double-click, offline) or through any static preview host.
import { copyFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'dist', 'index.html');
const dest = join(root, 'index.html');
copyFileSync(src, dest);
const kb = (statSync(dest).size / 1024).toFixed(0);
console.log(`index.html updated (${kb} KB, self-contained)`);

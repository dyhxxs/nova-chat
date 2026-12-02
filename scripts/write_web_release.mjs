import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(await readFile(path.join(root, 'apps/mobile/app.json'), 'utf8'));
const release = { version: config.expo.version, versionCode: config.expo.android.versionCode,
  releaseNotes: config.expo.extra?.releaseNotes ?? '' };
await writeFile(path.join(root, 'apps/mobile/dist/web/version.json'), JSON.stringify(release) + '\n');
console.log(`Web release manifest written: ${release.version}`);

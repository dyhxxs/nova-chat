import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { appUpdatePolicy, webUpdatePolicy } from '../src/appUpdate.js';
import { loadConfig } from '../src/config.js';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
describe('independent app and web release policies', () => {
  it('publishes optional release notes while preserving the supported minimum', () => {
    const policy = appUpdatePolicy(loadConfig({ NODE_ENV: 'test', NOVA_MINIMUM_APP_VERSION_CODE: '40',
      NOVA_LATEST_APP_VERSION: '1.1.39', NOVA_LATEST_APP_VERSION_CODE: '41', NOVA_APP_DOWNLOAD_URL: 'https://gateway.test/app.apk', NOVA_APP_RELEASE_NOTES: '聊天记录日历' }));
    expect(policy).toMatchObject({ minimumVersionCode: 40, latestVersionCode: 41, releaseNotes: '聊天记录日历' });
  });
  it('reads the currently deployed web manifest and detects a subsequent deployment', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'nova-web-update-')); dirs.push(dir);
    const file = path.join(dir, 'version.json');
    expect(webUpdatePolicy(dir)).toBeNull();
    writeFileSync(file, JSON.stringify({ version: '1.1.39', versionCode: 41 }));
    expect(webUpdatePolicy(dir)?.versionCode).toBe(41);
    writeFileSync(file, JSON.stringify({ version: '1.1.40', versionCode: 42 }));
    expect(webUpdatePolicy(dir)?.versionCode).toBe(42);
    writeFileSync(file, '{bad json'); expect(webUpdatePolicy(dir)).toBeNull();
    writeFileSync(file, 'x'.repeat(17000)); expect(webUpdatePolicy(dir)).toBeNull();
  });
});

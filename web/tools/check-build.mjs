import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { showInLibrary } from './catalog-policy.mjs';
const fixture = resolve('.tmp/web-check-input');
await mkdir(fixture, { recursive: true });
const file = resolve(fixture, 'Expedition-33-Demo.trd');
function rejected(message) {
  const result = spawnSync(process.execPath, ['web/tools/build.mjs', '.tmp/web-check-output', fixture], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, message);
}
await writeFile(file, 'version https://git-lfs.github.com/spec/v1\noid sha256:' + '0'.repeat(64) + '\nsize 655360\n');
rejected(/Unresolved Git LFS image/);
const bytes = Buffer.alloc(655360);
await writeFile(file, bytes);
rejected(/Invalid TRD geometry or system sector/);
bytes[0x8e7] = 0x10;
await writeFile(file, bytes);
rejected(/Image differs from committed content/);
const catalogue = JSON.parse(await readFile('.tmp/web-site/catalog.json', 'utf8'));
const tracked = execFileSync('git', ['ls-files', '-z', '--', ':(icase)*.trd'], {encoding:'utf8'}).split('\0').filter(Boolean);
const source = JSON.parse(await readFile('toolkit/trd_catalog.json', 'utf8'));
const expected = tracked.filter(path => {
  const entry = source.images.find(image => image.path === path);
  return showInLibrary(path, entry, source.groups[entry?.group]);
});
assert.deepEqual(catalogue.images.map(image => image.path).sort(), [...expected].sort());
const demoIndex = catalogue.images.findIndex(image => image.path === 'Expedition-33-Demo.trd');
const games = catalogue.images[demoIndex + 1];
assert.equal(catalogue.images[0].path, 'Expedition-33-Demo.trd');
assert.equal(games.path, 'elektronika.trd', 'Games must immediately follow Expedition 33');
assert.equal(games.name, 'elektronika.trd');
assert.equal(games.category, 'Games');
assert.equal(games.sha256, 'ef2b1a23a41de6fe7774464d7e7c6bfab21399843009493a3b5b1fe4edd41b1f');
assert.equal(games.version, '0.7.1+menu-fonts.2');
assert.equal(games.url, `disks/elektronika.trd?sha256=${games.sha256}`);
assert.equal(games.source.url, 'https://github.com/tuklusan/game-and-watch-zx-spectrum');
assert.deepEqual(catalogue.images.filter(image => image !== games).map(image => image.path),
  [...expected].filter(path => path !== games.path).sort(), 'Existing disk ordering must be retained');
assert.equal(catalogue.images.filter(image => image.root).length, expected.filter(path => !path.includes('/')).length);
for (const path of ['ZX-audiobook-IMA-ADPCM-direct-test.trd', 'ZX-audiobook-IMA3-compact-tables.trd',
  'ZX-music-Entertainer-IMA3.trd', 'ZX-music-Sea-Foam-RAM-auto.trd']) {
  assert(!catalogue.images.some(image => image.path === path), `${path} is a legacy PDM audition`);
  assert.equal((await readFile(resolve('.tmp/web-site/disks', path))).length, 655360, 'Historical direct downloads remain intact');
}
for (const path of ['Expedition-33-Demo.trd', 'ZX-music-Entertainer-AY.trd', 'ZX-audiobook-OHenry-AY50-test.trd',
  'ZX-audiobook-YM2149-voice-test.trd', 'ZX-video-refined_part02.trd']) {
  assert(catalogue.images.some(image => image.path === path), `${path} must remain available`);
}
assert(!catalogue.images.some(image => image.path.startsWith('audiobook-beeper/')));
for (const image of catalogue.images) assert.match(image.sha256, /^[a-f0-9]{64}$/);
assert(!catalogue.images.some(image => image.path === 'ZX-Music-Menu.trd'));
assert.deepEqual(await readFile('.tmp/web-site/disks/ZX-Music-Menu.trd'),await readFile('.tmp/web-site/disks/Expedition-33-Demo.trd'));
console.log(`Build guards pass: LFS pointer, invalid TRD, uncommitted content; ${expected.length} visible images, ${tracked.length - expected.length} archived PDM images.`);

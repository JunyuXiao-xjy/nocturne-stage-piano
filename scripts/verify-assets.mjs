import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('public/samples/manifest.json', root)));
for (const file of manifest.files) {
  const bytes = await readFile(new URL('public/samples/' + file.filename, root));
  assert.equal(bytes.length, file.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
}
const original = 'C:/Users/xjy/Desktop/piano/output/';
for (const filename of ['piano_keys.glb', 'keymap.json']) {
  const bytes = await readFile(new URL('public/models/' + filename, root));
  const originalBytes = await readFile(original + filename);
  assert.deepEqual(bytes, originalBytes, `${filename} changed`);
}
const glb = await readFile(new URL('public/models/piano_keys.glb', root));
const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
const keymap = JSON.parse(await readFile(new URL('public/models/keymap.json', root)));
assert.equal(keymap.keys.length, 88);
assert.equal(keymap.keys.filter(k => model.nodes.some(node => node.name === k.node)).length, 88);
console.log(JSON.stringify({ samples: manifest.files.length, sampleBytes: manifest.files.reduce((sum, f) => sum + f.bytes, 0), hashesVerified: true, originalModelAndKeymapUnchanged: true, keyNodes: 88, highlightOnly: keymap.keys.filter(k => k.maxDeg === 0).map(k => k.note) }, null, 2));

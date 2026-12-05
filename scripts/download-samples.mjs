import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../public/samples/', import.meta.url);
const base = 'https://raw.githubusercontent.com/Tonejs/audio/master/salamander/';
const readmeResponse = await fetch(base + 'README', { signal: AbortSignal.timeout(30000) });
if (!readmeResponse.ok) throw new Error(`License request failed: ${readmeResponse.status}. STOP. No synth fallback.`);
const readme = await readmeResponse.text();
if (!readme.includes('creativecommons.org/licenses/by/3.0/') || !readme.includes('Alexander Holm')) {
  throw new Error('License evidence mismatch. STOP before downloading samples.');
}
await writeFile(new URL('LICENSE-Salamander.txt', root), readme);
const names = ['A0', ...Array.from({ length: 7 }, (_, i) => ['C', 'Ds', 'Fs', 'A'].map(n => n + (i + 1))).flat(), 'C8'];
const files = [];
for (const name of names) {
  const filename = name + '.mp3';
  const response = await fetch(base + filename, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Download failed for ${filename}: ${response.status}. STOP. No synth fallback.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 1000 || (bytes.toString('ascii', 0, 3) !== 'ID3' && bytes[0] !== 0xff)) {
    throw new Error(`Invalid MP3: ${filename}. STOP. No synth fallback.`);
  }
  await writeFile(new URL(filename, root), bytes);
  files.push({ filename, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), source: base + filename });
  console.log(`${filename}: ${bytes.length} bytes`);
}
await writeFile(new URL('manifest.json', root), JSON.stringify({ name: 'Salamander Grand Piano', author: 'Alexander Holm', license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/', licenseEvidence: base + 'README', changes: 'Selected 30 MP3 files from the Tone.js distribution; audio bytes unmodified.', files }, null, 2));
console.log(`Downloaded ${files.length} verified samples, ${files.reduce((sum, f) => sum + f.bytes, 0)} bytes.`);

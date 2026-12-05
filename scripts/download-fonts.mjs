import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'public/fonts');
await mkdir(output, { recursive: true });
const inputs = [
  'index.html', 'src/main.ts', 'src/core/flow.ts', 'src/views/flatPiano.ts',
  'src/views/scene3d.ts', 'src/views/keyAnimator.ts',
];
const source = (await Promise.all(inputs.map(path => readFile(resolve(root, path), 'utf8')))).join('\n');
const glyphs = new Set(Array.from(source));
for (let code = 0x20; code <= 0x7e; code++) glyphs.add(String.fromCharCode(code));
const text = [...glyphs].filter(char => char !== '\n' && char !== '\r' && char !== '\t').join('');

const families = [
  { family: 'Noto Sans SC', weights: '300;500', slug: 'NotoSansSC', license: 'notosanssc' },
  { family: 'Noto Serif SC', weights: '400', slug: 'NotoSerifSC', license: 'notoserifsc' },
];
const fontFaces = [];
for (const family of families) {
  const query = new URLSearchParams();
  query.set('family', `${family.family}:wght@${family.weights}`);
  query.set('text', text);
  query.set('display', 'swap');
  const cssResponse = await fetch(`https://fonts.googleapis.com/css2?${query}`, {
    headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  });
  if (!cssResponse.ok) throw new Error(`无法获取 ${family.family} CSS：HTTP ${cssResponse.status}`);
  const css = await cssResponse.text();
  const blocks = css.match(/@font-face\s*\{[^}]+\}/g) ?? [];
  if (!blocks.length) throw new Error(`${family.family} 未返回可嵌入字体规则`);
  for (const block of blocks) {
    const remote = block.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
    if (!remote) throw new Error(`${family.family} 字体规则缺少本地化源`);
    const fontResponse = await fetch(remote);
    if (!fontResponse.ok) throw new Error(`${family.family} 字体下载失败：HTTP ${fontResponse.status}`);
    const bytes = Buffer.from(await fontResponse.arrayBuffer());
    if (bytes.subarray(0, 4).toString('ascii') !== 'wOF2') throw new Error(`${family.family} 字体文件不是有效 WOFF2`);
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    const filename = `${family.slug}-${hash}.woff2`;
    await writeFile(resolve(output, filename), bytes);
    fontFaces.push(block.replace(remote, `./${filename}`));
  }
  const licenseResponse = await fetch(`https://raw.githubusercontent.com/google/fonts/main/ofl/${family.license}/OFL.txt`);
  if (!licenseResponse.ok) throw new Error(`${family.family} 许可证下载失败：HTTP ${licenseResponse.status}`);
  await writeFile(resolve(output, `LICENSE-${family.slug}.txt`), await licenseResponse.text());
}
await writeFile(resolve(output, 'fonts.css'), `/* Local subsetted Noto fonts. Source: Google Fonts, SIL Open Font License 1.1. */\n${fontFaces.join('\n\n')}\n`);
console.log(JSON.stringify({ glyphs: [...glyphs].length, localFiles: fontFaces.length, families: families.map(value => value.family), bytes: fontFaces.reduce((sum, block) => sum + Buffer.byteLength(block), 0) }, null, 2));


import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist-standalone');
const output = resolve(process.argv[2] ?? join(root, '..', '..', '钢琴舞台.html'));

const MIME = {
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
  '.json': 'application/json',
  '.mid': 'audio/midi',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function dataUri(file) {
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
  return `data:${type};base64,${readFileSync(file).toString('base64')}`;
}

function escapeInlineScript(code) {
  return code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

rmSync(dist, { recursive: true, force: true });
const { build } = await import('vite');
await build({ configFile: join(root, 'vite.standalone.config.ts'), logLevel: 'warn' });

const all = walk(dist);
const byRel = new Map(all.map(file => [relative(dist, file).split(sep).join('/'), file]));

let html = readFileSync(join(dist, 'index.html'), 'utf8');
html = html.replace(/<link[^>]*rel=["'](?:manifest|apple-touch-icon)["'][^>]*>\s*/gi, '');

const inlineCss = (href, baseDir) => {
  const file = byRel.get(href);
  if (!file) return false;
  let css = readFileSync(file, 'utf8');
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, _quote, ref) => {
    if (/^(data:|https?:)/i.test(ref)) return match;
    const target = byRel.get(relative(baseDir, resolve(dirname(file), ref)).split(sep).join('/'))
      ?? byRel.get(ref.replace(/^\.\//, '').replace(/^\//, ''));
    return target ? `url(${dataUri(target)})` : match;
  });
  html = html.replace(new RegExp(`<link[^>]*href=["']\\.?\\/?${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`, 'i'), () => `<style>${css}</style>`);
  return true;
};

for (const href of ['fonts/fonts.css', ...[...byRel.keys()].filter(p => p.endsWith('.css'))]) inlineCss(href, dist);

const scriptMatch = html.match(/<script[^>]*src=["']\.?\/?([^"']+\.js)["'][^>]*><\/script>/i);
if (!scriptMatch) throw new Error('未找到入口脚本');
const appCode = readFileSync(byRel.get(scriptMatch[1]), 'utf8');

const runtime = [...byRel.entries()]
  .filter(([path]) => !path.endsWith('.js') && !path.endsWith('.css') && path !== 'index.html' && path !== 'fonts/fonts.css')
  .map(([path, file]) => [path, readFileSync(file).toString('base64')]);

const assetMap = `{${runtime.map(([path, base64]) => `${JSON.stringify(path)}:${JSON.stringify(base64)}`).join(',\n')}}`;

const shim = `(function(){
var A=${assetMap};
var M={'.mp3':'audio/mpeg','.glb':'model/gltf-binary','.hdr':'application/octet-stream','.json':'application/json','.mid':'audio/midi','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.txt':'text/plain'};
function key(u){
  u=String(u);
  if(/^(data|blob):/i.test(u))return null;
  var base=location.href.replace(/[^/]*$/,'');
  if(u.indexOf(base)===0)u=u.slice(base.length);
  else if(/^[a-z][a-z0-9+.-]*:/i.test(u)){
    try{var p=new URL(u).pathname,bp=new URL(base).pathname;u=p.indexOf(bp)===0?p.slice(bp.length):p.replace(/^\\//,'');}catch(e){return null;}
  }
  u=u.split('?')[0].split('#')[0].replace(/^\\.\\//,'').replace(/^\\//,'');
  return Object.prototype.hasOwnProperty.call(A,u)?u:null;
}
function type(k){var i=k.lastIndexOf('.');return M[k.slice(i).toLowerCase()]||'application/octet-stream';}
function bytes(b64){var bin=atob(b64),n=bin.length,out=new Uint8Array(n);for(var i=0;i<n;i++)out[i]=bin.charCodeAt(i);return out;}
var nativeFetch=window.fetch?window.fetch.bind(window):null;
window.fetch=function(input,init){
  var url=typeof input==='string'?input:(input&&input.url)||String(input);
  var k=key(url);
  if(k)return Promise.resolve(new Response(bytes(A[k]),{status:200,statusText:'OK',headers:{'Content-Type':type(k)}}));
  if(!nativeFetch)return Promise.reject(new Error('offline'));
  return nativeFetch(input,init);
};
})();`;

html = html.replace(scriptMatch[0], () => `<script>${shim}</script>\n<script type="module">${escapeInlineScript(appCode)}</script>`);

const leftovers = [...html.matchAll(/<(?:script|link)[^>]*(?:src|href)=["']([^"']+)["']/gi)]
  .map(match => match[1])
  .filter(url => !url.startsWith('data:'));
if (leftovers.length) throw new Error(`仍有未内联的外部引用: ${leftovers.join(', ')}`);

writeFileSync(output, html);
const mb = (Buffer.byteLength(html) / 1048576).toFixed(1);
console.log(`standalone -> ${output} (${mb} MB, ${runtime.length} 个内嵌资源)`);
if (!existsSync(output)) throw new Error('输出失败');

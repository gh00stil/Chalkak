// node build.js
//  - index.html, manifest.webmanifest (repo root) : the app served by GitHub Pages (main or gh-pages, / root)
//  - artifact/index.html                          : page body for the Claude artifact version (not committed)
//  - dist/                                        : the same app as a self-contained folder (for gh-pages / other hosts)
const fs = require('fs'), path = require('path'); const d = __dirname;
const part = (file, a, b) => { const s = fs.readFileSync(path.join(d, file), 'utf8'); return s.slice(s.indexOf(a), s.indexOf(b)); };
const parser = part('src/parser.js', '/*PARSER_START*/', '/*PARSER_END*/');
const plan = part('src/statement.js', '/*STATEMENT_START*/', '/*STATEMENT_END*/') + '\n' + fs.readFileSync(path.join(d, 'src/plan.js'), 'utf8');
const body = fs.readFileSync(path.join(d, 'src/app.html'), 'utf8').replace('/*@@PARSER@@*/', () => parser).replace('/*@@PLAN@@*/', () => plan);

fs.mkdirSync(path.join(d, 'artifact'), { recursive: true });
fs.writeFileSync(path.join(d, 'artifact/index.html'), body);

const head = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><link rel="manifest" href="manifest.webmanifest"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style></head><body>';
const site = head + body + '</body></html>';
const manifest = JSON.stringify({ name: '찰칵 가계부', short_name: '찰칵 가계부', lang: 'ko', start_url: './', scope: './', display: 'standalone', background_color: '#F3F5F2', theme_color: '#0E7A68',
  icons: [{ src: 'icons/white-180.png', sizes: '180x180', type: 'image/png' }, { src: 'icons/white-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }, null, 1);
fs.writeFileSync(path.join(d, 'index.html'), site);
fs.writeFileSync(path.join(d, 'manifest.webmanifest'), manifest);
fs.writeFileSync(path.join(d, '.nojekyll'), '');

const dist = path.join(d, 'dist'); fs.rmSync(dist, { recursive: true, force: true }); fs.mkdirSync(dist);
fs.writeFileSync(path.join(dist, 'index.html'), site);
fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), manifest);
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
for (const dir of ['ocr', 'icons', 'lib']) fs.cpSync(path.join(d, dir), path.join(dist, dir), { recursive: true });
console.log('built', site.length);

const fs=require('fs'),path=require('path');const d=__dirname;
let parser=fs.readFileSync(path.join(d,'src/parser.js'),'utf8');
parser=parser.slice(parser.indexOf('/*PARSER_START*/'),parser.indexOf('/*PARSER_END*/'));
let stmt=fs.readFileSync(path.join(d,'src/statement.js'),'utf8');stmt=stmt.slice(stmt.indexOf('/*STATEMENT_START*/'),stmt.indexOf('/*STATEMENT_END*/'));
const plan=stmt+'\n'+fs.readFileSync(path.join(d,'src/plan.js'),'utf8');
const html=fs.readFileSync(path.join(d,'src/app.html'),'utf8').replace('/*@@PARSER@@*/',()=>parser).replace('/*@@PLAN@@*/',()=>plan);
fs.writeFileSync(path.join(d,'index.html'),html);console.log('built',html.length);
// standalone copy for your own web address (GitHub Pages, Netlify …): full document + manifest, no login needed
const dist=path.join(d,'dist');fs.rmSync(dist,{recursive:true,force:true});fs.mkdirSync(dist);
const head='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><link rel="manifest" href="manifest.webmanifest"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style></head><body>';
fs.writeFileSync(path.join(dist,'index.html'),head+html+'</body></html>');
fs.writeFileSync(path.join(dist,'manifest.webmanifest'),JSON.stringify({name:'찰칵 가계부',short_name:'찰칵 가계부',lang:'ko',start_url:'./',scope:'./',display:'standalone',background_color:'#F3F5F2',theme_color:'#0E7A68',icons:[{src:'icons/white-180.png',sizes:'180x180',type:'image/png'},{src:'icons/white-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]},null,1));
fs.writeFileSync(path.join(dist,'.nojekyll'),'');
for(const dir of ['ocr','icons','lib'])fs.cpSync(path.join(d,dir),path.join(dist,dir),{recursive:true});
console.log('dist ready');

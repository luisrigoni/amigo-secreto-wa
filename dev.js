/*
 * Servidor local: serve public/ e /api/acao como na Vercel.
 * Sem SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY, usa banco em memória.
 *   node dev.js   →  http://localhost:3000
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
if (!process.env.SUPABASE_URL) process.env.REPO_MEMORIA = '1';
const handler = require('./api/acao');

const PUBLICO = path.join(__dirname, 'public');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const porta = Number(process.env.PORT) || 3000;

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/acao') {
    let corpo = '';
    req.on('data', (c) => (corpo += c));
    req.on('end', () => { req.body = corpo; handler(req, res); });
    return;
  }
  let arq = path.normalize(path.join(PUBLICO, url.pathname));
  if (!arq.startsWith(PUBLICO) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) {
    arq = path.join(PUBLICO, 'index.html'); // rotas /c/:codigo, /p, /admin
  }
  res.setHeader('Content-Type', TIPOS[path.extname(arq)] || 'application/octet-stream');
  fs.createReadStream(arq).pipe(res);
}).listen(porta, () => {
  console.log(`http://localhost:${porta}  (${process.env.REPO_MEMORIA ? 'banco em memória' : 'Supabase'})`);
});

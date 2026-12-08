/* Função serverless da Vercel: POST /api/acao  { acao: "...", ...dados } */
'use strict';
const { criarServico } = require('../lib/servico');

let servico;
function obterServico() {
  if (servico) return servico;
  // Nomes próprios ou os criados pela integração Supabase da Vercel.
  const env = process.env;
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
  let repo;
  if (url && chave) {
    repo = require('../lib/repo-supabase').criarRepoSupabase(url, chave);
  } else if (process.env.REPO_MEMORIA === '1') {
    repo = require('../lib/repo-memoria').criarRepoMemoria();
  } else {
    throw new Error('Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
  }
  servico = criarServico(repo);
  return servico;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end(JSON.stringify({ erro: 'Use POST.' }));
  }
  let corpo = req.body;
  if (typeof corpo === 'string') { try { corpo = JSON.parse(corpo); } catch { corpo = null; } }
  const { acao, ...dados } = corpo || {};
  let r;
  try {
    r = await obterServico().executar(acao, dados);
  } catch (e) {
    console.error(e);
    r = { status: 500, corpo: { erro: 'Servidor não configurado.' } };
  }
  res.statusCode = r.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(r.corpo));
};

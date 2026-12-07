/* Repositório no Supabase (PostgREST), usando a chave secreta do servidor. */
'use strict';
const { createClient } = require('@supabase/supabase-js');

function criarRepoSupabase(url, chave) {
  const db = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  const ok = ({ data, error }) => {
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data;
  };
  return {
    async inserirEvento(ev) { ok(await db.from('eventos').insert(ev)); },
    async buscarEvento(filtro) {
      let q = db.from('eventos').select('*');
      for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
      return ok(await q.maybeSingle());
    },
    async atualizarEvento(id, campos) {
      if (Object.keys(campos).length) ok(await db.from('eventos').update(campos).eq('id', id));
    },
    async listarParticipantes(eventoId) {
      return ok(await db.from('participantes').select('*').eq('evento_id', eventoId).order('criado_em'));
    },
    async buscarParticipantePorToken(h) {
      return ok(await db.from('participantes').select('*').eq('token_hash', h).maybeSingle());
    },
    async inserirParticipantes(lista) {
      // Adultos antes dos menores (chave estrangeira responsavel_id).
      const ordenada = [...lista].sort((a, b) => (a.responsavel_id ? 1 : 0) - (b.responsavel_id ? 1 : 0));
      ok(await db.from('participantes').insert(ordenada));
    },
    async atualizarParticipante(id, campos) { ok(await db.from('participantes').update(campos).eq('id', id)); },
    async removerParticipante(id) { ok(await db.from('participantes').delete().eq('id', id)); },
    async listarRestricoes(eventoId) { return ok(await db.from('restricoes').select('*').eq('evento_id', eventoId)); },
    async inserirRestricao(r) { ok(await db.from('restricoes').upsert(r, { ignoreDuplicates: true })); },
    async removerRestricao(r) {
      ok(await db.from('restricoes').delete().eq('evento_id', r.evento_id).eq('a', r.a).eq('b', r.b));
    },
    async aplicarSorteio(eventoId, pares) { ok(await db.rpc('aplicar_sorteio', { p_evento: eventoId, p_pares: pares })); },
    async limparSorteio(eventoId) {
      ok(await db.from('participantes').update({ amigo_id: null }).eq('evento_id', eventoId));
      ok(await db.from('eventos').update({ status: 'aberto', sorteado_em: null }).eq('id', eventoId));
    },
  };
}
module.exports = { criarRepoSupabase };

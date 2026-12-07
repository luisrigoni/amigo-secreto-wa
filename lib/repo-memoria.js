/* Repositório em memória: mesmo contrato do Supabase, para testes e dev local. */
'use strict';
function criarRepoMemoria() {
  const eventos = new Map();
  let participantes = [];
  let restricoes = [];
  const copia = (x) => (x ? JSON.parse(JSON.stringify(x)) : null);
  const removerCascata = (id) => {
    const filhos = participantes.filter((p) => p.responsavel_id === id).map((p) => p.id);
    participantes = participantes.filter((p) => p.id !== id && !filhos.includes(p.id));
    const fora = new Set([id, ...filhos]);
    restricoes = restricoes.filter((r) => !fora.has(r.a) && !fora.has(r.b));
    for (const p of participantes) if (fora.has(p.amigo_id)) p.amigo_id = null;
  };
  return {
    async inserirEvento(ev) { eventos.set(ev.id, { sorteado_em: null, ...copia(ev) }); },
    async buscarEvento(filtro) {
      const [k, v] = Object.entries(filtro)[0];
      return copia([...eventos.values()].find((e) => e[k] === v));
    },
    async atualizarEvento(id, campos) { Object.assign(eventos.get(id), copia(campos)); },
    async listarParticipantes(eventoId) {
      return copia(participantes.filter((p) => p.evento_id === eventoId));
    },
    async buscarParticipantePorToken(h) { return copia(participantes.find((p) => p.token_hash === h)); },
    async inserirParticipantes(lista) {
      for (const p of lista) {
        if (p.telefone && participantes.some((x) => x.evento_id === p.evento_id && x.telefone === p.telefone)) {
          throw Object.assign(new Error('duplicado'), { code: '23505' });
        }
      }
      participantes.push(...lista.map((p) => ({ amigo_id: null, ...copia(p) })));
    },
    async atualizarParticipante(id, campos) { Object.assign(participantes.find((p) => p.id === id), copia(campos)); },
    async removerParticipante(id) { removerCascata(id); },
    async listarRestricoes(eventoId) { return copia(restricoes.filter((r) => r.evento_id === eventoId)); },
    async inserirRestricao(r) {
      if (!restricoes.some((x) => x.evento_id === r.evento_id && x.a === r.a && x.b === r.b)) restricoes.push(copia(r));
    },
    async removerRestricao(r) {
      restricoes = restricoes.filter((x) => !(x.evento_id === r.evento_id && x.a === r.a && x.b === r.b));
    },
    async aplicarSorteio(eventoId, pares) {
      const ps = participantes.filter((p) => p.evento_id === eventoId);
      if (ps.length !== pares.length || !ps.every((p) => pares.some((x) => x.id === p.id))) {
        throw new Error('A lista de participantes mudou durante o sorteio. Tente de novo.');
      }
      for (const { id, amigo } of pares) ps.find((p) => p.id === id).amigo_id = amigo;
      Object.assign(eventos.get(eventoId), { status: 'sorteado', sorteado_em: new Date().toISOString() });
    },
    async limparSorteio(eventoId) {
      for (const p of participantes) if (p.evento_id === eventoId) p.amigo_id = null;
      Object.assign(eventos.get(eventoId), { status: 'aberto', sorteado_em: null });
    },
  };
}
module.exports = { criarRepoMemoria };

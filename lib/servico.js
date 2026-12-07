/*
 * Regras do Amigo Secreto. Recebe um "repo" (Supabase em produção, memória
 * nos testes e no desenvolvimento local) e expõe as ações chamadas pela API.
 *
 * Acesso por tokens secretos (nunca guardados em claro, só o sha256):
 *  - token do organizador: administra o evento;
 *  - token do participante adulto: vê/edita a própria inscrição e a dos menores
 *    sob sua responsabilidade e, depois do sorteio, os resultados deles.
 */
'use strict';
const crypto = require('crypto');
const S = require('./sorteio');

class ErroApp extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}
const falha = (status, msg) => { throw new ErroApp(status, msg); };

const LIMITES = { nome: 60, evento: 80, valor: 40, obs: 300, dependentes: 10, participantes: 300 };
const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789';

function novoToken() { return crypto.randomBytes(24).toString('base64url'); }
function hash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function novoCodigo() {
  const bytes = crypto.randomBytes(10);
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
}

function texto(valor, campo, max, obrigatorio) {
  const t = S.limpar(valor);
  if (obrigatorio && !t) falha(400, `Informe ${campo}.`);
  if (t.length > max) falha(400, `${campo[0].toUpperCase() + campo.slice(1)} muito longo (máx. ${max}).`);
  return t || null;
}
function telefone(valor) {
  const t = S.normalizarTelefone(valor);
  if (t.length < 10 || t.length > 15) falha(400, 'Informe um WhatsApp válido, com DDD.');
  return t;
}
function data(valor) {
  if (!valor) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || isNaN(Date.parse(valor))) falha(400, 'Data inválida.');
  return valor;
}

function eventoPublico(ev) {
  return { nome: ev.nome, valor: ev.valor, data: ev.data, obs: ev.obs, status: ev.status, codigo: ev.codigo };
}

function criarServico(repo) {
  async function eventoPorAdmin(tokenAdmin) {
    const ev = tokenAdmin && await repo.buscarEvento({ admin_hash: hash(tokenAdmin) });
    if (!ev) falha(403, 'Link de organizador inválido.');
    return ev;
  }
  async function participantePorToken(token) {
    const p = token && await repo.buscarParticipantePorToken(hash(token));
    if (!p) falha(403, 'Link de participante inválido. Peça um novo ao organizador.');
    const ev = await repo.buscarEvento({ id: p.evento_id });
    return { p, ev };
  }
  const exigirAberto = (ev) => {
    if (ev.status !== 'aberto') falha(409, 'O sorteio já foi feito; as inscrições estão fechadas.');
  };

  function nomeComResponsavel(p, porId) {
    if (!p) return null;
    const resp = p.responsavel_id && porId.get(p.responsavel_id);
    return { nome: p.nome, responsavel: resp ? resp.nome : null };
  }

  /** Grupos de família: cada adulto com seus dependentes. */
  function familias(participantes) {
    const grupos = new Map();
    for (const p of participantes) {
      const raiz = p.responsavel_id || p.id;
      if (!grupos.has(raiz)) grupos.set(raiz, []);
      grupos.get(raiz).push(p.id);
    }
    return [...grupos.values()];
  }

  const acoes = {
    // ---------- Organizador ----------
    async criarEvento(d) {
      const tokenAdmin = novoToken();
      const ev = {
        id: crypto.randomUUID(),
        codigo: novoCodigo(),
        admin_hash: hash(tokenAdmin),
        nome: texto(d.nome, 'o nome do amigo secreto', LIMITES.evento, true),
        valor: texto(d.valor, 'o valor', LIMITES.valor),
        data: data(d.data),
        obs: texto(d.obs, 'as observações', LIMITES.obs),
        ciclo_unico: !!d.cicloUnico,
        familia_separada: !!d.familiaSeparada,
        status: 'aberto',
      };
      await repo.inserirEvento(ev);
      return { codigo: ev.codigo, tokenAdmin };
    },

    async painelAdmin({ tokenAdmin }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      const [ps, rs] = await Promise.all([repo.listarParticipantes(ev.id), repo.listarRestricoes(ev.id)]);
      return {
        evento: { ...eventoPublico(ev), cicloUnico: ev.ciclo_unico, familiaSeparada: ev.familia_separada, sorteadoEm: ev.sorteado_em },
        participantes: ps.map((p) => ({ id: p.id, nome: p.nome, telefone: p.telefone, responsavelId: p.responsavel_id })),
        restricoes: rs.map((r) => [r.a, r.b]),
      };
    },

    async atualizarEvento({ tokenAdmin, ...d }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      const campos = {};
      if ('nome' in d) campos.nome = texto(d.nome, 'o nome do amigo secreto', LIMITES.evento, true);
      if ('valor' in d) campos.valor = texto(d.valor, 'o valor', LIMITES.valor);
      if ('data' in d) campos.data = data(d.data);
      if ('obs' in d) campos.obs = texto(d.obs, 'as observações', LIMITES.obs);
      if ('cicloUnico' in d || 'familiaSeparada' in d) {
        exigirAberto(ev);
        if ('cicloUnico' in d) campos.ciclo_unico = !!d.cicloUnico;
        if ('familiaSeparada' in d) campos.familia_separada = !!d.familiaSeparada;
      }
      await repo.atualizarEvento(ev.id, campos);
      return { ok: true };
    },

    async removerParticipante({ tokenAdmin, id }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      exigirAberto(ev);
      const ps = await repo.listarParticipantes(ev.id);
      if (!ps.some((p) => p.id === id)) falha(404, 'Participante não encontrado.');
      await repo.removerParticipante(id);
      return { ok: true };
    },

    async adicionarRestricao({ tokenAdmin, a, b }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      exigirAberto(ev);
      if (!a || !b || a === b) falha(400, 'Escolha duas pessoas diferentes.');
      const ids = new Set((await repo.listarParticipantes(ev.id)).map((p) => p.id));
      if (!ids.has(a) || !ids.has(b)) falha(404, 'Participante não encontrado.');
      const [x, y] = a < b ? [a, b] : [b, a];
      await repo.inserirRestricao({ evento_id: ev.id, a: x, b: y });
      return { ok: true };
    },

    async removerRestricao({ tokenAdmin, a, b }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      const [x, y] = a < b ? [a, b] : [b, a];
      await repo.removerRestricao({ evento_id: ev.id, a: x, b: y });
      return { ok: true };
    },

    async sortear({ tokenAdmin }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      exigirAberto(ev);
      const ps = await repo.listarParticipantes(ev.id);
      if (ps.length < 3) falha(400, 'São necessários pelo menos 3 participantes.');
      const restricoes = (await repo.listarRestricoes(ev.id)).map((r) => [r.a, r.b]);
      if (ev.familia_separada) {
        for (const fam of familias(ps)) {
          for (let i = 0; i < fam.length; i++) for (let j = i + 1; j < fam.length; j++) restricoes.push([fam[i], fam[j]]);
        }
      }
      let mapa;
      try {
        mapa = S.sortear(ps.map((p) => p.id), restricoes, { cicloUnico: ev.ciclo_unico });
      } catch (e) {
        const porId = new Map(ps.map((p) => [p.id, p.nome]));
        falha(422, e.message.replace(/"([0-9a-f-]{36})"/g, (_, id) => `"${porId.get(id) || id}"`));
      }
      await repo.aplicarSorteio(ev.id, [...mapa].map(([id, amigo]) => ({ id, amigo })));
      return { ok: true, total: ps.length };
    },

    async reabrir({ tokenAdmin }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      await repo.limparSorteio(ev.id);
      return { ok: true };
    },

    async novoLinkParticipante({ tokenAdmin, id }) {
      const ev = await eventoPorAdmin(tokenAdmin);
      const p = (await repo.listarParticipantes(ev.id)).find((x) => x.id === id);
      if (!p) falha(404, 'Participante não encontrado.');
      if (p.responsavel_id) falha(400, 'Menores não têm link próprio: o resultado aparece no link do responsável.');
      const token = novoToken();
      await repo.atualizarParticipante(p.id, { token_hash: hash(token) });
      return { token, nome: p.nome, telefone: p.telefone };
    },

    // ---------- Convite e participante ----------
    async verConvite({ codigo }) {
      const ev = codigo && await repo.buscarEvento({ codigo: String(codigo).toLowerCase() });
      if (!ev) falha(404, 'Convite não encontrado. Confira o link com o organizador.');
      const total = (await repo.listarParticipantes(ev.id)).length;
      return { evento: eventoPublico(ev), total };
    },

    async entrar({ codigo, nome, telefone: tel, dependentes = [] }) {
      const ev = codigo && await repo.buscarEvento({ codigo: String(codigo).toLowerCase() });
      if (!ev) falha(404, 'Convite não encontrado.');
      exigirAberto(ev);
      if (!Array.isArray(dependentes) || dependentes.length > LIMITES.dependentes) falha(400, `Máximo de ${LIMITES.dependentes} dependentes.`);
      const existentes = await repo.listarParticipantes(ev.id);
      if (existentes.length + 1 + dependentes.length > LIMITES.participantes) falha(400, 'Limite de participantes atingido.');
      const telefoneN = telefone(tel);
      if (existentes.some((p) => p.telefone === telefoneN)) {
        falha(409, 'Este WhatsApp já está inscrito. Use o link que você recebeu ou peça um novo ao organizador.');
      }
      const token = novoToken();
      const adulto = { id: crypto.randomUUID(), evento_id: ev.id, responsavel_id: null,
        nome: texto(nome, 'seu nome', LIMITES.nome, true), telefone: telefoneN, token_hash: hash(token) };
      const menores = dependentes.map((n) => ({ id: crypto.randomUUID(), evento_id: ev.id, responsavel_id: adulto.id,
        nome: texto(n, 'o nome do dependente', LIMITES.nome, true), telefone: null, token_hash: null }));
      await repo.inserirParticipantes([adulto, ...menores]);
      return { token };
    },

    async meuPainel({ token }) {
      const { p, ev } = await participantePorToken(token);
      const ps = await repo.listarParticipantes(ev.id);
      const porId = new Map(ps.map((x) => [x.id, x]));
      const meus = [p, ...ps.filter((x) => x.responsavel_id === p.id)];
      const sorteado = ev.status === 'sorteado';
      return {
        evento: eventoPublico(ev),
        total: ps.length,
        eu: { id: p.id, nome: p.nome, telefone: p.telefone },
        pessoas: meus.map((x) => ({
          id: x.id,
          nome: x.nome,
          dependente: !!x.responsavel_id,
          amigo: sorteado ? nomeComResponsavel(porId.get(x.amigo_id), porId) : null,
        })),
      };
    },

    async adicionarDependente({ token, nome }) {
      const { p, ev } = await participantePorToken(token);
      exigirAberto(ev);
      const ps = await repo.listarParticipantes(ev.id);
      if (ps.filter((x) => x.responsavel_id === p.id).length >= LIMITES.dependentes) falha(400, `Máximo de ${LIMITES.dependentes} dependentes.`);
      await repo.inserirParticipantes([{ id: crypto.randomUUID(), evento_id: ev.id, responsavel_id: p.id,
        nome: texto(nome, 'o nome do dependente', LIMITES.nome, true), telefone: null, token_hash: null }]);
      return { ok: true };
    },

    async removerDependente({ token, id }) {
      const { p, ev } = await participantePorToken(token);
      exigirAberto(ev);
      const dep = (await repo.listarParticipantes(ev.id)).find((x) => x.id === id && x.responsavel_id === p.id);
      if (!dep) falha(404, 'Dependente não encontrado.');
      await repo.removerParticipante(id);
      return { ok: true };
    },

    async atualizarMeusDados({ token, nome, telefone: tel }) {
      const { p, ev } = await participantePorToken(token);
      exigirAberto(ev);
      const campos = { nome: texto(nome, 'seu nome', LIMITES.nome, true), telefone: telefone(tel) };
      const ps = await repo.listarParticipantes(ev.id);
      if (ps.some((x) => x.id !== p.id && x.telefone === campos.telefone)) falha(409, 'Este WhatsApp já está inscrito.');
      await repo.atualizarParticipante(p.id, campos);
      return { ok: true };
    },

    async sair({ token }) {
      const { p, ev } = await participantePorToken(token);
      exigirAberto(ev);
      await repo.removerParticipante(p.id);
      return { ok: true };
    },
  };

  /** Executa uma ação pelo nome; erros de negócio viram {status, erro}. */
  async function executar(nome, dados) {
    const fn = Object.prototype.hasOwnProperty.call(acoes, nome) && acoes[nome];
    if (!fn) return { status: 404, corpo: { erro: 'Ação desconhecida.' } };
    try {
      return { status: 200, corpo: await fn(dados && typeof dados === 'object' ? dados : {}) };
    } catch (e) {
      if (e instanceof ErroApp) return { status: e.status, corpo: { erro: e.message } };
      if (e && e.code === '23505') return { status: 409, corpo: { erro: 'Este WhatsApp já está inscrito.' } };
      console.error(e);
      return { status: 500, corpo: { erro: 'Erro inesperado. Tente de novo em instantes.' } };
    }
  }

  return { acoes, executar };
}

module.exports = { criarServico, ErroApp, hash };

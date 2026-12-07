/*
 * Núcleo do sorteio: quem tira quem, com restrições. Funções puras.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sorteio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Utilidades ----------
  const INVISIVEIS = /[‎‏‪-‮⁦-⁩﻿ ]/g;

  function limpar(txt) {
    return String(txt || '').replace(INVISIVEIS, ' ').replace(/\s+/g, ' ').trim();
  }

  function chave(nome) {
    return limpar(nome).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  /** Mantém só dígitos; acrescenta DDI 55 em números brasileiros sem DDI. */
  function normalizarTelefone(txt) {
    const digitos = String(txt || '').replace(/\D/g, '');
    if (!digitos) return '';
    const temMais = /^\s*\+/.test(String(txt));
    if (!temMais && (digitos.length === 10 || digitos.length === 11)) return '55' + digitos;
    return digitos;
  }

  // ---------- Sorteio ----------
  function numeroAleatorio(max) {
    // Inteiro uniforme em [0, max) usando CSPRNG quando disponível.
    const c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : null;
    if (!c) return Math.floor(Math.random() * max);
    const limite = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    do { c.getRandomValues(buf); } while (buf[0] >= limite);
    return buf[0] % max;
  }

  function embaralhar(arr, rnd = numeroAleatorio) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /**
   * Sorteia quem tira quem.
   * @param {string[]} ids        identificadores únicos dos participantes
   * @param {Array<[string,string]>} restricoes pares que não podem se tirar (nos dois sentidos)
   * @param {object} opcoes { cicloUnico: bool, rnd: fn }
   * @returns {Map<string,string>} doador -> amigo secreto
   * @throws Error se não houver sorteio possível
   */
  function sortear(ids, restricoes = [], opcoes = {}) {
    const rnd = opcoes.rnd || numeroAleatorio;
    const n = ids.length;
    if (n < 2) throw new Error('São necessários pelo menos 2 participantes.');
    if (new Set(ids).size !== n) throw new Error('Há participantes repetidos.');

    const proibido = new Set();
    for (const [a, b] of restricoes) {
      proibido.add(a + '\u0000' + b);
      proibido.add(b + '\u0000' + a);
    }
    const pode = (a, b) => a !== b && !proibido.has(a + '\u0000' + b);

    // 1) Amostragem por rejeição: uniforme entre todos os sorteios válidos.
    //    Sem restrições, ~37% das permutações já servem (ou 1/n na roda única).
    const tentativas = opcoes.tentativas ?? 20000;
    for (let t = 0; t < tentativas; t++) {
      const res = new Map();
      if (opcoes.cicloUnico) {
        const ordem = embaralhar(ids, rnd);
        for (let i = 0; i < n; i++) res.set(ordem[i], ordem[(i + 1) % n]);
      } else {
        const alvo = embaralhar(ids, rnd);
        ids.forEach((a, i) => res.set(a, alvo[i]));
      }
      let ok = true;
      for (const [a, b] of res) if (!pode(a, b)) { ok = false; break; }
      if (ok) return res;
    }

    // 2) Restrições muito apertadas: busca com retrocesso (sempre acha, se existir).

    if (opcoes.cicloUnico) {
      // Uma única roda: A→B→C→…→A. Busca com retrocesso a partir de ordem aleatória.
      const ordem = embaralhar(ids, rnd);
      const inicio = ordem[0];
      const usados = new Set([inicio]);
      const caminho = [inicio];
      let passos = 0;
      const busca = () => {
        if (++passos > 200000) return false;
        const atual = caminho[caminho.length - 1];
        if (caminho.length === n) return pode(atual, inicio);
        for (const prox of embaralhar(ordem.slice(1), rnd)) {
          if (usados.has(prox) || !pode(atual, prox)) continue;
          usados.add(prox); caminho.push(prox);
          if (busca()) return true;
          usados.delete(prox); caminho.pop();
        }
        return false;
      };
      if (!busca()) throw new Error('Não foi possível formar uma roda única com essas restrições.');
      const res = new Map();
      for (let i = 0; i < n; i++) res.set(caminho[i], caminho[(i + 1) % n]);
      return res;
    }

    // Emparelhamento com retrocesso, começando pelos doadores mais restritos.
    const opcoesDe = new Map(ids.map((a) => [a, ids.filter((b) => pode(a, b))]));
    for (const [a, lst] of opcoesDe) {
      if (!lst.length) throw new Error(`"${a}" não pode tirar ninguém com essas restrições.`);
    }
    const doadores = embaralhar(ids, rnd).sort((a, b) => opcoesDe.get(a).length - opcoesDe.get(b).length);
    const res = new Map();
    const tomados = new Set();
    let passos = 0;
    const busca = (i) => {
      if (++passos > 200000) return false;
      if (i === n) return true;
      const a = doadores[i];
      for (const b of embaralhar(opcoesDe.get(a), rnd)) {
        if (tomados.has(b)) continue;
        tomados.add(b); res.set(a, b);
        if (busca(i + 1)) return true;
        tomados.delete(b); res.delete(a);
      }
      return false;
    };
    if (!busca(0)) throw new Error('Não existe sorteio possível com essas restrições.');
    return res;
  }

  return { limpar, chave, normalizarTelefone, sortear, embaralhar, numeroAleatorio };
});

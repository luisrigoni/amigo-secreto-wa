/*
 * Núcleo do amigo secreto: leitura de participantes, sorteio e codificação
 * dos links secretos. Funções puras, usadas pelo navegador e pelos testes (Node).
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

  const RE_TELEFONE = /^\+?[\d\s().-]{8,}$/;
  function pareceTelefone(txt) {
    const t = limpar(txt);
    return RE_TELEFONE.test(t) && t.replace(/\D/g, '').length >= 10;
  }

  // ---------- Leitura da exportação de conversa do WhatsApp ----------
  // Android: "07/12/2026 10:15 - Nome: mensagem"
  // iOS:     "[07/12/2026, 10:15:32] Nome: mensagem"
  const RE_ANDROID = /^(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}),? (\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap]\.?\s?[Mm]\.?)?) - (.*)$/;
  const RE_IOS = /^\[(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}),? (\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap]\.?\s?[Mm]\.?)?)\] (.*)$/;

  // Eventos de sistema que citam participantes (pt-BR e en).
  const EVENTOS = [
    { re: /^(.+?) adicionou (.+)$/, grupos: [1, 2] },
    { re: /^(.+?) added (.+)$/, grupos: [1, 2] },
    { re: /^(.+?) entrou usando o link de convite deste grupo$/, grupos: [1] },
    { re: /^(.+?) joined using this group's invite link$/, grupos: [1] },
    { re: /^(.+?) entrou$/, grupos: [1] },
    { re: /^(.+?) joined$/, grupos: [1] },
  ];
  const SAIDAS = [
    { re: /^(.+?) saiu$/, grupo: 1 },
    { re: /^(.+?) left$/, grupo: 1 },
    { re: /^.+? removeu (.+)$/, grupo: 1 },
    { re: /^.+? removed (.+)$/, grupo: 1 },
  ];
  const IGNORAR = /^(voc[eê]|you)$/i;

  function dividirLista(txt) {
    // "Ana, Bruno e Carla" / "Ana, Bruno and Carla"
    return limpar(txt).split(/,\s*|\s+e\s+|\s+and\s+/).map(limpar).filter(Boolean);
  }

  /**
   * Extrai participantes de uma exportação de conversa.
   * Retorna [{nome, telefone, mensagens, saiu}] em ordem de primeira aparição.
   */
  function lerExportacaoWhatsApp(texto) {
    const mapa = new Map();
    const tocar = (bruto, contarMsg) => {
      const nome = limpar(bruto).replace(/^~\s*/, '');
      if (!nome || IGNORAR.test(nome) || nome.length > 60) return null;
      const k = pareceTelefone(nome) ? normalizarTelefone(nome) : chave(nome);
      let p = mapa.get(k);
      if (!p) {
        p = {
          nome: pareceTelefone(nome) ? '' : nome,
          telefone: pareceTelefone(nome) ? normalizarTelefone(nome) : '',
          mensagens: 0,
          saiu: false,
        };
        mapa.set(k, p);
      }
      if (contarMsg) p.mensagens++;
      return p;
    };

    for (const linhaBruta of String(texto || '').split(/\r?\n/)) {
      const linha = linhaBruta.replace(INVISIVEIS, ' ').trim();
      const m = linha.match(RE_IOS) || linha.match(RE_ANDROID);
      if (!m) continue;
      const corpo = limpar(m[3]);
      const sep = corpo.indexOf(': ');
      if (sep > 0) {
        const p = tocar(corpo.slice(0, sep), true);
        if (p) p.saiu = false;
        continue;
      }
      let tratado = false;
      for (const s of SAIDAS) {
        const mm = corpo.match(s.re);
        if (mm) {
          const p = tocar(mm[s.grupo], false);
          if (p) p.saiu = true;
          tratado = true;
          break;
        }
      }
      if (tratado) continue;
      for (const ev of EVENTOS) {
        const mm = corpo.match(ev.re);
        if (!mm) continue;
        for (const g of ev.grupos) {
          for (const nome of dividirLista(mm[g])) {
            const p = tocar(nome, false);
            if (p) p.saiu = false;
          }
        }
        break;
      }
    }
    return [...mapa.values()];
  }

  // ---------- Leitura de lista colada ----------
  /**
   * Uma pessoa por linha: "Nome", "Nome - telefone", "Nome; telefone",
   * "Nome, telefone", "Nome<TAB>telefone" ou só o telefone.
   */
  function lerLista(texto) {
    const out = [];
    let linhas = String(texto || '').split(/\r?\n/).filter((l) => limpar(l));
    // Lista do cabeçalho do grupo no WhatsApp Web: "Ana, Bruno, +55 11 9…, Você"
    if (linhas.length === 1 && limpar(linhas[0]).split(/,\s*/).length >= 3) {
      linhas = limpar(linhas[0]).split(/,\s*/);
    }
    // CSV gerado por ferramentas/listar-membros.js: cabeçalho "nome;telefone"
    if (linhas.length && /^nome\s*[;,]\s*telefone/i.test(limpar(linhas[0]))) linhas.shift();
    for (const bruta of linhas) {
      const linha = limpar(limpar(bruta).replace(/^[-*•\d]+[.)]\s+/, '').replace(/[\s;,|\t-]+$/, ''));
      if (!linha || IGNORAR.test(linha)) continue;
      if (pareceTelefone(linha)) {
        out.push({ nome: '', telefone: normalizarTelefone(linha) });
        continue;
      }
      const m = linha.match(/^(.*?)(?:\s*[-–;,|\t:]\s*|\s+)(\+?[\d\s().-]{8,})$/);
      if (m && pareceTelefone(m[2])) {
        out.push({ nome: limpar(m[1]), telefone: normalizarTelefone(m[2]) });
      } else {
        out.push({ nome: linha, telefone: '' });
      }
    }
    return out;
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

  // ---------- Links secretos ----------
  // O conteúdo vai no fragmento (#) da URL: não é enviado a nenhum servidor.
  // É ofuscado (não criptografado) para não ser lido "de relance".
  const SAL = 'amigo-secreto-wa';

  function paraBytes(str) { return new TextEncoder().encode(str); }
  function deBytes(bytes) { return new TextDecoder().decode(bytes); }

  function b64url(bytes) {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function deB64url(txt) {
    const b64 = txt.replace(/-/g, '+').replace(/_/g, '/');
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  function xor(bytes, semente) {
    const k = paraBytes(SAL + semente);
    return bytes.map((b, i) => b ^ k[i % k.length] ^ ((i * 31) & 0xff));
  }

  function codificarRevelacao(dados) {
    const semente = String(numeroAleatorio(1e9)).padStart(9, '0');
    const corpo = xor(paraBytes(JSON.stringify(dados)), semente);
    return semente + b64url(corpo);
  }

  function decodificarRevelacao(codigo) {
    const semente = codigo.slice(0, 9);
    const corpo = xor(deB64url(codigo.slice(9)), semente);
    return JSON.parse(deBytes(corpo));
  }

  return {
    limpar, chave, normalizarTelefone, pareceTelefone,
    lerExportacaoWhatsApp, lerLista,
    sortear, embaralhar, numeroAleatorio,
    codificarRevelacao, decodificarRevelacao,
  };
});

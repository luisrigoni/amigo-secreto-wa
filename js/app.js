/* Interface do organizador e tela de revelação. */
(function () {
  'use strict';
  const S = window.Sorteio;
  const $ = (sel) => document.querySelector(sel);
  const CHAVE = 'amigo-secreto-wa:v1';

  // ---------------- Tela de revelação ----------------
  const hash = location.hash;
  if (hash.startsWith('#r=')) {
    $('#revelacao').hidden = false;
    try {
      const d = S.decodificarRevelacao(decodeURIComponent(hash.slice(3)));
      document.title = 'Seu amigo secreto';
      $('#rev-grupo').textContent = d.g ? 'Amigo secreto · ' + d.g : 'Amigo secreto';
      $('#rev-nome').textContent = d.n;
      $('#rev-botao').onclick = () => {
        $('#rev-botao').hidden = true;
        $('#rev-resultado').hidden = false;
        $('#rev-amigo').textContent = d.a;
        const det = [];
        if (d.v) det.push('Valor sugerido: ' + d.v);
        if (d.d) det.push('Troca de presentes: ' + formatarData(d.d));
        if (d.o) det.push(d.o);
        $('#rev-detalhes').innerHTML = det.map(escapar).join('<br>');
      };
    } catch (e) {
      $('#rev-nome').textContent = '';
      document.querySelector('#revelacao h1').textContent = 'Link inválido';
      $('#rev-botao').hidden = true;
    }
    return;
  }

  // ---------------- Painel do organizador ----------------
  $('#organizador').hidden = false;
  if (location.protocol === 'file:') $('#aviso-local').hidden = false;

  let estado = carregar() || {
    cfg: { grupo: '', valor: '', data: '', obs: '' },
    pessoas: [],      // {id, nome, telefone, ativo}
    restricoes: [],   // [idA, idB]
    resultado: null,  // [{id, nome, telefone, link, enviado}]
    opcoes: { roda: false, ver: false },
  };

  function salvar() { localStorage.setItem(CHAVE, JSON.stringify(estado)); }
  function carregar() { try { return JSON.parse(localStorage.getItem(CHAVE)); } catch { return null; } }
  function novoId() { return Math.random().toString(36).slice(2, 10); }
  function escapar(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function formatarData(iso) { const [a, m, d] = String(iso).split('-'); return d && m && a ? `${d}/${m}/${a}` : iso; }
  function formatarTelefone(t) {
    const m = String(t).match(/^55(\d{2})(\d{4,5})(\d{4})$/);
    return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (t ? '+' + t : '');
  }
  const rotulo = (p) => p.nome || formatarTelefone(p.telefone) || '(sem nome)';

  // Configuração
  for (const campo of ['grupo', 'valor', 'data', 'obs']) {
    const el = $('#cfg-' + campo);
    el.value = estado.cfg[campo] || '';
    el.oninput = () => { estado.cfg[campo] = el.value; salvar(); };
  }
  $('#opt-roda').checked = !!estado.opcoes.roda;
  $('#opt-ver').checked = !!estado.opcoes.ver;
  $('#opt-roda').onchange = (e) => { estado.opcoes.roda = e.target.checked; salvar(); };
  $('#opt-ver').onchange = (e) => { estado.opcoes.ver = e.target.checked; salvar(); renderEnvios(); };

  // Participantes
  function adicionarPessoas(lista) {
    let novos = 0;
    for (const p of lista) {
      const tel = p.telefone || '';
      const k = S.chave(p.nome);
      const existente = estado.pessoas.find((x) =>
        (tel && x.telefone === tel) || (k && S.chave(x.nome) === k));
      if (existente) {
        if (!existente.telefone && tel) existente.telefone = tel;
        if (!existente.nome && p.nome) existente.nome = p.nome;
        continue;
      }
      estado.pessoas.push({ id: novoId(), nome: p.nome || '', telefone: tel, ativo: p.saiu ? false : true });
      novos++;
    }
    salvar(); render();
    return novos;
  }

  $('#arquivo').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      let texto;
      if (/\.zip$/i.test(f.name)) texto = await window.extrairTextoDoZip(await f.arrayBuffer());
      else texto = await f.text();
      const ehConversa = S.lerExportacaoWhatsApp(texto);
      const lista = ehConversa.length >= 2 ? ehConversa : S.lerLista(texto);
      if (!estado.cfg.grupo) {
        const m = f.name.match(/(?:Conversa do WhatsApp com|WhatsApp Chat with|membros-)\s*(.+?)\.(?:txt|zip|csv)$/i);
        if (m) { estado.cfg.grupo = m[1]; $('#cfg-grupo').value = m[1]; }
      }
      const n = adicionarPessoas(lista);
      mostrarErro(n ? '' : 'Nenhum participante novo encontrado nesse arquivo.');
    } catch (err) {
      mostrarErro(err.message);
    }
    e.target.value = '';
  };
  $('#btn-lista').onclick = () => { adicionarPessoas(S.lerLista($('#lista').value)); $('#lista').value = ''; };
  $('#btn-novo').onclick = () => { estado.pessoas.push({ id: novoId(), nome: '', telefone: '', ativo: true }); salvar(); render(); };
  $('#btn-limpar').onclick = () => {
    if (!confirm('Apagar todos os participantes, restrições e o sorteio?')) return;
    estado.pessoas = []; estado.restricoes = []; estado.resultado = null; salvar(); render();
  };

  function renderTabela() {
    const tb = $('#tabela tbody');
    tb.innerHTML = '';
    for (const p of estado.pessoas) {
      const tr = document.createElement('tr');
      if (!p.ativo) tr.className = 'fora';
      tr.innerHTML = `<td><input type="checkbox" ${p.ativo ? 'checked' : ''}></td>
        <td><input class="nome" value="${escapar(p.nome)}" placeholder="Nome"></td>
        <td><input class="tel" inputmode="tel" value="${escapar(formatarTelefone(p.telefone))}" placeholder="DDD + número"></td>
        <td><button title="Remover">✕</button></td>`;
      const [chk, nome, tel, rm] = tr.querySelectorAll('input, button');
      chk.onchange = () => { p.ativo = chk.checked; salvar(); render(); };
      nome.onchange = () => { p.nome = S.limpar(nome.value); salvar(); renderRestricoes(); };
      tel.onchange = () => { p.telefone = S.normalizarTelefone(tel.value); tel.value = formatarTelefone(p.telefone); salvar(); };
      rm.onclick = () => {
        estado.pessoas = estado.pessoas.filter((x) => x !== p);
        estado.restricoes = estado.restricoes.filter(([a, b]) => a !== p.id && b !== p.id);
        salvar(); render();
      };
      tb.appendChild(tr);
    }
    const ativos = estado.pessoas.filter((p) => p.ativo).length;
    $('#contagem').textContent = `${ativos} participante(s) de ${estado.pessoas.length}`;
  }

  // Restrições
  function renderRestricoes() {
    const ativos = estado.pessoas.filter((p) => p.ativo);
    for (const sel of ['#res-a', '#res-b']) {
      $(sel).innerHTML = ativos.map((p) => `<option value="${p.id}">${escapar(rotulo(p))}</option>`).join('');
    }
    const porId = new Map(estado.pessoas.map((p) => [p.id, p]));
    estado.restricoes = estado.restricoes.filter(([a, b]) => porId.has(a) && porId.has(b));
    const ul = $('#restricoes');
    ul.innerHTML = '';
    estado.restricoes.forEach(([a, b], i) => {
      const li = document.createElement('li');
      li.innerHTML = `${escapar(rotulo(porId.get(a)))} × ${escapar(rotulo(porId.get(b)))} <button>remover</button>`;
      li.querySelector('button').onclick = () => { estado.restricoes.splice(i, 1); salvar(); renderRestricoes(); };
      ul.appendChild(li);
    });
  }
  $('#btn-res').onclick = () => {
    const a = $('#res-a').value, b = $('#res-b').value;
    if (!a || !b || a === b) return;
    if (!estado.restricoes.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) {
      estado.restricoes.push([a, b]); salvar(); renderRestricoes();
    }
  };

  // Sorteio
  function mostrarErro(msg) { $('#erro').textContent = msg || ''; }

  $('#btn-sortear').onclick = () => {
    mostrarErro('');
    const ativos = estado.pessoas.filter((p) => p.ativo);
    const semNome = ativos.filter((p) => !p.nome && !p.telefone);
    if (semNome.length) return mostrarErro('Há participantes sem nome nem telefone. Preencha ou remova.');
    const rotulos = ativos.map(rotulo);
    const dup = rotulos.filter((r, i) => rotulos.findIndex((x) => S.chave(x) === S.chave(r)) !== i);
    if (dup.length) return mostrarErro('Nomes repetidos: ' + [...new Set(dup)].join(', ') + '. Diferencie-os (ex.: sobrenome).');
    if (estado.resultado && !confirm('Já existe um sorteio. Substituir por um novo?')) return;

    const ids = new Set(ativos.map((p) => p.id));
    const restricoes = estado.restricoes.filter(([a, b]) => ids.has(a) && ids.has(b));
    let mapa;
    try {
      mapa = S.sortear([...ids], restricoes, { cicloUnico: estado.opcoes.roda });
    } catch (err) {
      const porId = new Map(ativos.map((p) => [p.id, rotulo(p)]));
      return mostrarErro(err.message.replace(/"([a-z0-9]+)"/g, (_, id) => `"${porId.get(id) || id}"`));
    }
    const base = location.href.split('#')[0];
    const porId = new Map(ativos.map((p) => [p.id, p]));
    estado.resultado = ativos.map((p) => {
      const dados = { g: estado.cfg.grupo, n: rotulo(p), a: rotulo(porId.get(mapa.get(p.id))),
        v: estado.cfg.valor, d: estado.cfg.data, o: estado.cfg.obs };
      return { id: p.id, nome: rotulo(p), telefone: p.telefone, amigo: dados.a,
        link: base + '#r=' + encodeURIComponent(S.codificarRevelacao(dados)), enviado: false };
    });
    salvar(); renderEnvios();
    $('#secao-envio').scrollIntoView({ behavior: 'smooth' });
  };

  function mensagem(r) {
    const linhas = [`🎁 *Amigo Secreto${estado.cfg.grupo ? ' · ' + estado.cfg.grupo : ''}*`, '',
      `Olá, ${r.nome}! O sorteio foi feito. Abra o link abaixo para descobrir quem você tirou (só você deve abrir):`, '', r.link];
    if (estado.cfg.valor) linhas.push('', `💰 Valor sugerido: ${estado.cfg.valor}`);
    if (estado.cfg.data) linhas.push(`📅 Troca: ${formatarData(estado.cfg.data)}`);
    return linhas.join('\n');
  }

  function renderEnvios() {
    const sec = $('#secao-envio');
    sec.hidden = !estado.resultado;
    if (!estado.resultado) return;
    const box = $('#envios');
    box.innerHTML = '';
    for (const r of estado.resultado) {
      const div = document.createElement('div');
      div.className = 'envio' + (r.enviado ? ' feito' : '');
      div.innerHTML = `<div class="quem">${escapar(r.nome)}
          <small>${r.telefone ? escapar(formatarTelefone(r.telefone)) : 'sem número — copie e envie manualmente'}
          ${estado.opcoes.ver ? ' · tirou <b>' + escapar(r.amigo) + '</b>' : ''}</small></div>
        <button class="wa" ${r.telefone ? '' : 'disabled'}>Enviar no WhatsApp</button>
        <button class="copiar">Copiar mensagem</button>`;
      const [wa, cp] = div.querySelectorAll('button');
      const marcar = () => { r.enviado = true; salvar(); div.classList.add('feito'); };
      wa.onclick = () => {
        window.open(`https://wa.me/${r.telefone}?text=${encodeURIComponent(mensagem(r))}`, '_blank');
        marcar();
      };
      cp.onclick = async () => {
        try { await navigator.clipboard.writeText(mensagem(r)); cp.textContent = 'Copiado!'; }
        catch { prompt('Copie a mensagem:', mensagem(r)); }
        marcar();
      };
      box.appendChild(div);
    }
  }

  $('#btn-refazer').onclick = () => {
    if (!confirm('Descartar o sorteio atual? Links já enviados continuarão mostrando o resultado antigo.')) return;
    estado.resultado = null; salvar(); renderEnvios();
  };
  $('#btn-backup').onclick = () => {
    // Backup com os links (não o resultado em claro), para reenviar se alguém perder.
    const linhas = ['nome;telefone;link'].concat(estado.resultado.map((r) => `${r.nome};${r.telefone};${r.link}`));
    const blob = new Blob([linhas.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `amigo-secreto-${(estado.cfg.grupo || 'grupo').replace(/\W+/g, '-')}.csv`;
    a.click();
  };

  function render() { renderTabela(); renderRestricoes(); renderEnvios(); }
  render();
})();

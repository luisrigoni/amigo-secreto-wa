/* Front-end do Amigo Secreto: rotas "/", "/c/<codigo>", "/p#<token>", "/admin#<token>". */
(function () {
  'use strict';
  const app = document.getElementById('app');
  const ORIGEM = location.origin;

  // ---------- utilidades ----------
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtData = (iso) => { if (!iso) return ''; const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; };
  const fmtTel = (t) => { const m = String(t || '').match(/^55(\d{2})(\d{4,5})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (t ? '+' + t : ''); };
  const wa = (texto, tel) => `https://wa.me/${tel || ''}?text=${encodeURIComponent(texto)}`;
  const linkConvite = (codigo) => `${ORIGEM}/c/${codigo}`;
  const linkParticipante = (token) => `${ORIGEM}/p#${token}`;
  const linkAdmin = (token) => `${ORIGEM}/admin#${token}`;

  async function api(acao, dados = {}) {
    const r = await fetch('/api/acao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, ...dados }) });
    let corpo = {};
    try { corpo = await r.json(); } catch { /* resposta vazia */ }
    if (!r.ok) throw new Error(corpo.erro || 'Falha de comunicação. Tente de novo.');
    return corpo;
  }

  const guardado = {
    ler(k) { try { return JSON.parse(localStorage.getItem('amigo-secreto:' + k)) || {}; } catch { return {}; } },
    pôr(k, chave, valor) { const o = this.ler(k); o[chave] = valor; localStorage.setItem('amigo-secreto:' + k, JSON.stringify(o)); },
    tirar(k, chave) { const o = this.ler(k); delete o[chave]; localStorage.setItem('amigo-secreto:' + k, JSON.stringify(o)); },
  };

  function detalhes(ev) {
    const l = [];
    if (ev.valor) l.push(`💰 Valor sugerido: <b>${esc(ev.valor)}</b>`);
    if (ev.data) l.push(`📅 Troca: <b>${fmtData(ev.data)}</b>`);
    if (ev.obs) l.push(`📝 ${esc(ev.obs)}`);
    return l.length ? `<p>${l.join('<br>')}</p>` : '';
  }
  function detalhesTexto(ev) {
    const l = [];
    if (ev.valor) l.push(`💰 Valor sugerido: ${ev.valor}`);
    if (ev.data) l.push(`📅 Troca: ${fmtData(ev.data)}`);
    if (ev.obs) l.push(`📝 ${ev.obs}`);
    return l.join('\n');
  }

  function erro(el, e) { el.textContent = e ? (e.message || e) : ''; }

  async function copiar(texto, botao) {
    try { await navigator.clipboard.writeText(texto); const t = botao.textContent; botao.textContent = 'Copiado!'; setTimeout(() => (botao.textContent = t), 1500); }
    catch { prompt('Copie:', texto); }
  }

  /** Liga botões com data-acao a funções; trata erro e estado "ocupado". */
  function ligar(raiz, mapa, elErro) {
    raiz.querySelectorAll('[data-acao]').forEach((b) => {
      const fn = mapa[b.dataset.acao];
      if (!fn) return;
      b.addEventListener('click', async (ev) => {
        ev.preventDefault();
        if (b.disabled) return;
        b.disabled = true;
        try { if (elErro) erro(elErro, ''); await fn(b, ev); }
        catch (e) { if (elErro) erro(elErro, e); else alert(e.message); }
        finally { b.disabled = false; }
      });
    });
  }

  // ---------- tela: criar ----------
  function telaCriar() {
    document.title = 'Amigo Secreto';
    const org = guardado.ler('organizador');
    const insc = guardado.ler('inscricoes');
    const meus = [
      ...Object.entries(org).map(([cod, v]) => `<li><a href="/admin#${esc(v.token)}">${esc(v.nome)}</a> <span class="dica">(organizador)</span></li>`),
      ...Object.entries(insc).map(([cod, v]) => `<li><a href="/p#${esc(v.token)}">${esc(v.nome)}</a> <span class="dica">(participante)</span></li>`),
    ];
    app.innerHTML = `
      ${meus.length ? `<section class="cartao"><h2>Seus amigos secretos neste aparelho</h2><ul>${meus.join('')}</ul></section>` : ''}
      <section class="cartao">
        <h2>Criar um amigo secreto</h2>
        <p class="dica">Você recebe um link de convite para mandar no grupo do WhatsApp. Cada pessoa se inscreve e pode incluir os menores sob sua responsabilidade.</p>
        <form id="f">
          <label>Nome do amigo secreto<input name="nome" required maxlength="80" placeholder="Natal da Família Silva"></label>
          <div class="grade">
            <label>Valor sugerido<input name="valor" maxlength="40" placeholder="R$ 100"></label>
            <label>Data da troca<input name="data" type="date"></label>
          </div>
          <label>Observações<input name="obs" maxlength="300" placeholder="Ceia na casa da vó, às 20h"></label>
          <button class="primario grande" data-acao="criar">Criar e gerar convite</button>
          <p class="erro" id="erro"></p>
        </form>
      </section>`;
    ligar(app, {
      async criar() {
        const f = document.getElementById('f');
        if (!f.reportValidity()) return;
        const d = Object.fromEntries(new FormData(f));
        const r = await api('criarEvento', d);
        guardado.pôr('organizador', r.codigo, { token: r.tokenAdmin, nome: d.nome });
        location.href = linkAdmin(r.tokenAdmin);
      },
    }, document.getElementById('erro'));
  }

  // ---------- tela: convite ----------
  async function telaConvite(codigo) {
    const { evento: ev, total } = await api('verConvite', { codigo });
    document.title = 'Convite · ' + ev.nome;
    const ja = guardado.ler('inscricoes')[ev.codigo];
    let html = `<section class="cartao centro">
        <p class="rotulo">Convite para o amigo secreto</p>
        <h1>${esc(ev.nome)}</h1>${detalhes(ev)}
        <p class="dica">${total} pessoa(s) inscrita(s) até agora.</p>
      </section>`;
    if (ja) {
      html += `<section class="cartao"><p>Você já se inscreveu neste aparelho.</p>
        <a class="botao primario" href="/p#${esc(ja.token)}">Ver minha inscrição</a></section>`;
    } else if (ev.status !== 'aberto') {
      html += `<section class="cartao"><p><b>As inscrições estão encerradas:</b> o sorteio já foi feito.</p>
        <p class="dica">Se você se inscreveu, abra o seu link pessoal. Perdeu? Peça um novo ao organizador.</p></section>`;
    } else {
      html += `<section class="cartao">
        <h2>Participar</h2>
        <form id="f">
          <label>Seu nome<input name="nome" required maxlength="60" autocomplete="name"></label>
          <label>Seu WhatsApp (com DDD)<input name="telefone" required inputmode="tel" autocomplete="tel" placeholder="(11) 91234-5678"></label>
          <h3>Menores sob sua responsabilidade</h3>
          <p class="dica">Filhos ou outros menores que vão participar. Você verá o resultado deles no seu link.</p>
          <div id="deps"></div>
          <button data-acao="maisDep">+ Adicionar menor</button>
          <button class="primario grande" data-acao="entrar">Confirmar inscrição</button>
          <p class="erro" id="erro"></p>
        </form></section>`;
    }
    app.innerHTML = html;
    const deps = document.getElementById('deps');
    ligar(app, {
      maisDep() {
        const div = document.createElement('div');
        div.className = 'linha sem-quebra';
        div.innerHTML = '<input class="dep" maxlength="60" placeholder="Nome do menor"><button type="button" title="Remover">✕</button>';
        div.querySelector('button').onclick = () => div.remove();
        deps.appendChild(div);
        div.querySelector('input').focus();
      },
      async entrar() {
        const f = document.getElementById('f');
        if (!f.reportValidity()) return;
        const d = Object.fromEntries(new FormData(f));
        d.dependentes = [...deps.querySelectorAll('.dep')].map((i) => i.value.trim()).filter(Boolean);
        const r = await api('entrar', { codigo: ev.codigo, ...d });
        guardado.pôr('inscricoes', ev.codigo, { token: r.token, nome: ev.nome });
        sessionStorage.setItem('amigo-secreto:novo', '1');
        location.href = linkParticipante(r.token);
      },
    }, document.getElementById('erro'));
  }

  // ---------- tela: participante ----------
  async function telaParticipante(token) {
    const d = await api('meuPainel', { token });
    const ev = d.evento;
    guardado.pôr('inscricoes', ev.codigo, { token, nome: ev.nome });
    document.title = ev.nome;
    const aberto = ev.status === 'aberto';
    const novo = sessionStorage.getItem('amigo-secreto:novo');
    sessionStorage.removeItem('amigo-secreto:novo');
    const meuLink = linkParticipante(token);

    let html = `<section class="cartao">
        <p class="rotulo">${esc(ev.nome)}</p>
        <h1>Olá, ${esc(d.eu.nome)}!</h1>${detalhes(ev)}
      </section>`;

    if (aberto) {
      html += `<section class="cartao ${novo ? 'destaque' : ''}">
          <h2>${novo ? '✅ Inscrição confirmada!' : 'Aguardando o sorteio'}</h2>
          <p><b>Guarde este link:</b> é por ele que você verá quem tirou${d.pessoas.length > 1 ? ' (você e seus dependentes)' : ''}. Ninguém mais deve abri-lo.</p>
          <div class="linha">
            <a class="botao wa" target="_blank" href="${esc(wa(`🎁 Meu link do amigo secreto "${ev.nome}" (não encaminhe):\n${meuLink}`, d.eu.telefone))}">Mandar o link para mim no WhatsApp</a>
            <button data-acao="copiarLink">Copiar link</button>
          </div>
          <p class="dica">${d.total} pessoa(s) inscrita(s) até agora.</p>
        </section>
        <section class="cartao">
          <h2>Quem participa por você</h2>
          <ul class="familia">
            ${d.pessoas.map((p) => `<li>${esc(p.nome)} ${p.dependente ? `<span class="dica">(menor)</span> <button data-acao="removerDep" data-id="${esc(p.id)}">remover</button>` : '<span class="dica">(você)</span>'}</li>`).join('')}
          </ul>
          <div class="linha sem-quebra"><input id="novoDep" maxlength="60" placeholder="Nome do menor"><button data-acao="addDep">+ Adicionar menor</button></div>
          <details><summary>Corrigir meus dados</summary>
            <label>Nome<input id="meuNome" maxlength="60" value="${esc(d.eu.nome)}"></label>
            <label>WhatsApp<input id="meuTel" inputmode="tel" value="${esc(fmtTel(d.eu.telefone))}"></label>
            <button data-acao="salvarDados">Salvar</button>
          </details>
          <p class="erro" id="erro"></p>
          <button class="perigo" data-acao="sair">Sair do amigo secreto</button>
        </section>`;
    } else {
      html += `<section class="cartao"><h2>O sorteio foi feito! 🎉</h2>
          <p class="dica">Revele longe de olhares curiosos.</p>
          ${d.pessoas.map((p, i) => `<div class="revelar" id="rev${i}">
              <p><b>${p.dependente ? esc(p.nome) : 'Você'}</b>${p.dependente ? ' <span class="dica">(sob sua responsabilidade)</span>' : ''}</p>
              <button class="primario" data-acao="revelar" data-i="${i}">Revelar quem ${p.dependente ? esc(p.nome) + ' tirou' : 'você tirou'}</button>
              <p class="amigo" hidden>${p.amigo ? esc(p.amigo.nome) : '—'}</p>
              ${p.amigo && p.amigo.responsavel ? `<p class="dica" hidden>menor sob responsabilidade de ${esc(p.amigo.responsavel)}</p>` : ''}
            </div>`).join('')}
          <p class="dica">Guarde este link: ele é o seu comprovante. Não encaminhe.</p>
        </section>`;
    }
    app.innerHTML = html;
    const recarregar = () => telaParticipante(token);
    ligar(app, {
      copiarLink: (b) => copiar(meuLink, b),
      async addDep() {
        const nome = document.getElementById('novoDep').value;
        await api('adicionarDependente', { token, nome });
        await recarregar();
      },
      async removerDep(b) {
        if (!confirm('Remover este menor do amigo secreto?')) return;
        await api('removerDependente', { token, id: b.dataset.id });
        await recarregar();
      },
      async salvarDados() {
        await api('atualizarMeusDados', { token, nome: document.getElementById('meuNome').value, telefone: document.getElementById('meuTel').value });
        await recarregar();
      },
      async sair() {
        if (!confirm('Sair do amigo secreto? Seus dependentes também serão removidos.')) return;
        await api('sair', { token });
        guardado.tirar('inscricoes', ev.codigo);
        location.href = linkConvite(ev.codigo);
      },
      revelar(b) {
        const box = document.getElementById('rev' + b.dataset.i);
        box.querySelectorAll('[hidden]').forEach((x) => (x.hidden = false));
        b.hidden = true;
      },
    }, document.getElementById('erro'));
  }

  // ---------- tela: organizador ----------
  async function telaAdmin(tokenAdmin) {
    const d = await api('painelAdmin', { tokenAdmin });
    const ev = d.evento;
    guardado.pôr('organizador', ev.codigo, { token: tokenAdmin, nome: ev.nome });
    document.title = 'Organizar · ' + ev.nome;
    const aberto = ev.status === 'aberto';
    const porId = new Map(d.participantes.map((p) => [p.id, p]));
    const adultos = d.participantes.filter((p) => !p.responsavelId);
    const depsDe = (id) => d.participantes.filter((p) => p.responsavelId === id);
    const rotulo = (p) => p.responsavelId ? `${p.nome} (menor, de ${porId.get(p.responsavelId)?.nome || '?'})` : p.nome;
    const convite = linkConvite(ev.codigo);
    const msgConvite = `🎁 *Amigo Secreto: ${ev.nome}*\n\nInscreva-se neste link (e inclua seus filhos menores, se forem participar):\n${convite}` + (detalhesTexto(ev) ? '\n\n' + detalhesTexto(ev) : '');
    const msgSorteio = `🎁 *Amigo Secreto: ${ev.nome}*\n\nO sorteio foi feito! Abra o seu link pessoal (o que você recebeu ao se inscrever) para ver quem você tirou.\nPerdeu o link? Me chame no privado.` + (detalhesTexto(ev) ? '\n\n' + detalhesTexto(ev) : '');
    const opcoes = d.participantes.map((p) => `<option value="${esc(p.id)}">${esc(rotulo(p))}</option>`).join('');

    app.innerHTML = `
      <section class="cartao">
        <p class="rotulo">Painel do organizador</p>
        <h1>${esc(ev.nome)}</h1>${detalhes(ev)}
        <p><b>Status:</b> ${aberto ? 'inscrições abertas' : `sorteado em ${new Date(ev.sorteadoEm).toLocaleString('pt-BR')}`}</p>
        <p class="aviso">Este é o seu link de organizador. Guarde-o e não compartilhe:
          <button data-acao="copiarAdmin">Copiar link do organizador</button></p>
      </section>

      ${aberto ? `<section class="cartao">
        <h2>1. Convide o grupo</h2>
        <p class="link">${esc(convite)}</p>
        <div class="linha">
          <a class="botao wa" target="_blank" href="${esc(wa(msgConvite))}">Enviar convite no WhatsApp</a>
          <button data-acao="copiarConvite">Copiar convite</button>
        </div>
        <p class="dica">No WhatsApp, escolha o grupo para enviar.</p>
      </section>` : ''}

      <section class="cartao">
        <h2>${aberto ? '2. ' : ''}Inscritos: ${d.participantes.length}</h2>
        <button data-acao="atualizar">↻ Atualizar lista</button>
        <ul class="familia">
          ${adultos.map((a) => `<li><b>${esc(a.nome)}</b> <span class="dica">${esc(fmtTel(a.telefone))}</span>
              <button data-acao="novoLink" data-id="${esc(a.id)}" title="Gera um novo link pessoal e invalida o anterior">Reenviar link</button>
              ${aberto ? `<button class="perigo" data-acao="remover" data-id="${esc(a.id)}">remover</button>` : ''}
              ${depsDe(a.id).length ? `<ul>${depsDe(a.id).map((m) => `<li>${esc(m.nome)} <span class="dica">(menor)</span>
                ${aberto ? `<button class="perigo" data-acao="remover" data-id="${esc(m.id)}">remover</button>` : ''}</li>`).join('')}</ul>` : ''}
            </li>`).join('') || '<li class="dica">Ninguém se inscreveu ainda.</li>'}
        </ul>
      </section>

      ${aberto ? `<section class="cartao">
        <h2>3. Regras do sorteio</h2>
        <label class="check"><input type="checkbox" id="familia" ${ev.familiaSeparada ? 'checked' : ''}> Responsável e seus menores não se tiram (nem irmãos entre si)</label>
        <label class="check"><input type="checkbox" id="ciclo" ${ev.cicloUnico ? 'checked' : ''}> Roda única (A tira B, B tira C… até voltar em A)</label>
        <h3>Pares que não podem se tirar</h3>
        <div class="linha"><select id="resA">${opcoes}</select><span>×</span><select id="resB">${opcoes}</select><button data-acao="addRes">Adicionar</button></div>
        <ul>${d.restricoes.map(([a, b]) => `<li>${esc(rotulo(porId.get(a)))} × ${esc(rotulo(porId.get(b)))}
          <button data-acao="remRes" data-a="${esc(a)}" data-b="${esc(b)}">remover</button></li>`).join('')}</ul>
      </section>

      <section class="cartao">
        <h2>4. Sortear</h2>
        <p class="dica">O sorteio fecha as inscrições. Ninguém, nem você, vê o resultado dos outros: cada adulto vê o seu e o dos seus menores no próprio link.</p>
        <button class="primario grande" data-acao="sortear">Sortear agora</button>
      </section>` : `<section class="cartao">
        <h2>Avise o grupo</h2>
        <a class="botao wa" target="_blank" href="${esc(wa(msgSorteio))}">Avisar no WhatsApp que o sorteio foi feito</a>
        <p class="dica">Se alguém perdeu o link, use “Reenviar link” na lista acima.</p>
        <details><summary>Desfazer o sorteio</summary>
          <p class="dica">Reabre as inscrições e apaga o resultado. Quem já viu quem tirou vai precisar ser avisado.</p>
          <button class="perigo" data-acao="reabrir">Desfazer sorteio e reabrir inscrições</button>
        </details>
      </section>`}

      <section class="cartao">
        <details><summary>Editar dados do amigo secreto</summary>
          <form id="fe">
            <label>Nome<input name="nome" required maxlength="80" value="${esc(ev.nome)}"></label>
            <div class="grade">
              <label>Valor sugerido<input name="valor" maxlength="40" value="${esc(ev.valor)}"></label>
              <label>Data da troca<input name="data" type="date" value="${esc(ev.data)}"></label>
            </div>
            <label>Observações<input name="obs" maxlength="300" value="${esc(ev.obs)}"></label>
            <button data-acao="salvarEvento">Salvar</button>
          </form>
        </details>
      </section>
      <p class="erro" id="erro"></p>`;

    const recarregar = () => telaAdmin(tokenAdmin);
    const opcao = async (campo, el) => {
      try { await api('atualizarEvento', { tokenAdmin, [campo]: el.checked }); }
      catch (e) { el.checked = !el.checked; erro(document.getElementById('erro'), e); }
    };
    const fam = document.getElementById('familia');
    if (fam) fam.onchange = () => opcao('familiaSeparada', fam);
    const ciclo = document.getElementById('ciclo');
    if (ciclo) ciclo.onchange = () => opcao('cicloUnico', ciclo);

    ligar(app, {
      copiarAdmin: (b) => copiar(linkAdmin(tokenAdmin), b),
      copiarConvite: (b) => copiar(msgConvite, b),
      atualizar: recarregar,
      async remover(b) {
        const p = porId.get(b.dataset.id);
        const n = depsDe(p.id).length;
        if (!confirm(`Remover ${p.nome}${n ? ` e ${n} menor(es) sob sua responsabilidade` : ''}?`)) return;
        await api('removerParticipante', { tokenAdmin, id: p.id });
        await recarregar();
      },
      async novoLink(b) {
        const p = porId.get(b.dataset.id);
        if (!confirm(`Gerar um novo link para ${p.nome}? O link anterior deixa de funcionar.`)) return;
        const r = await api('novoLinkParticipante', { tokenAdmin, id: p.id });
        const msg = `🎁 *Amigo Secreto: ${ev.nome}*\n\n${r.nome}, este é o seu novo link pessoal (não encaminhe):\n${linkParticipante(r.token)}`;
        window.open(wa(msg, r.telefone), '_blank');
      },
      async addRes() {
        await api('adicionarRestricao', { tokenAdmin, a: document.getElementById('resA').value, b: document.getElementById('resB').value });
        await recarregar();
      },
      async remRes(b) { await api('removerRestricao', { tokenAdmin, a: b.dataset.a, b: b.dataset.b }); await recarregar(); },
      async sortear() {
        if (!confirm(`Sortear com ${d.participantes.length} participantes? As inscrições serão fechadas.`)) return;
        await api('sortear', { tokenAdmin });
        await recarregar();
      },
      async reabrir() {
        if (!confirm('Desfazer o sorteio e reabrir as inscrições?')) return;
        await api('reabrir', { tokenAdmin });
        await recarregar();
      },
      async salvarEvento() {
        const f = document.getElementById('fe');
        if (!f.reportValidity()) return;
        await api('atualizarEvento', { tokenAdmin, ...Object.fromEntries(new FormData(f)) });
        await recarregar();
      },
    }, document.getElementById('erro'));
  }

  // ---------- roteamento ----------
  async function rotear() {
    const caminho = location.pathname.replace(/\/+$/, '');
    const hash = location.hash.slice(1);
    try {
      const m = caminho.match(/^\/c\/([a-z0-9]+)$/i);
      if (m) return await telaConvite(m[1]);
      if (caminho === '/p' && hash) return await telaParticipante(hash);
      if (caminho === '/admin' && hash) return await telaAdmin(hash);
      return telaCriar();
    } catch (e) {
      app.innerHTML = `<section class="cartao"><h2>Não foi possível abrir</h2><p class="erro">${esc(e.message)}</p><a href="/">Ir para o início</a></section>`;
    }
  }
  window.addEventListener('hashchange', rotear);
  rotear();
})();

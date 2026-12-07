const test = require('node:test');
const assert = require('node:assert/strict');
const { criarServico } = require('../lib/servico');
const { criarRepoMemoria } = require('../lib/repo-memoria');

async function cenario() {
  const repo = criarRepoMemoria();
  const s = criarServico(repo);
  const ok = async (acao, d) => {
    const r = await s.executar(acao, d);
    assert.equal(r.status, 200, `${acao}: ${JSON.stringify(r.corpo)}`);
    return r.corpo;
  };
  const falha = async (acao, d, status, re) => {
    const r = await s.executar(acao, d);
    assert.equal(r.status, status, `${acao}: ${JSON.stringify(r.corpo)}`);
    if (re) assert.match(r.corpo.erro, re);
  };
  const { codigo, tokenAdmin } = await ok('criarEvento', { nome: 'Natal', valor: 'R$ 50', data: '2026-12-24' });
  return { s, repo, ok, falha, codigo, tokenAdmin };
}

test('fluxo completo: convite, menores, sorteio e revelação', async () => {
  const { ok, falha, codigo, tokenAdmin } = await cenario();
  const conv = await ok('verConvite', { codigo });
  assert.equal(conv.evento.nome, 'Natal');
  assert.equal(conv.total, 0);

  const ana = (await ok('entrar', { codigo, nome: 'Ana', telefone: '(11) 91234-5678', dependentes: ['Joãozinho', 'Mariazinha'] })).token;
  const bia = (await ok('entrar', { codigo, nome: 'Bia', telefone: '21 99876-5432' })).token;
  const caio = (await ok('entrar', { codigo, nome: 'Caio', telefone: '31988887777', dependentes: [] })).token;
  await ok('adicionarDependente', { token: caio, nome: 'Pedrinho' });

  await falha('entrar', { codigo, nome: 'Ana 2', telefone: '11912345678' }, 409, /já está inscrito/);
  await falha('entrar', { codigo, nome: '', telefone: '11900000000' }, 400, /nome/);
  await falha('entrar', { codigo, nome: 'X', telefone: '123' }, 400, /WhatsApp/);
  await falha('entrar', { codigo: 'naoexiste', nome: 'X', telefone: '11900000000' }, 404);

  const painel = await ok('painelAdmin', { tokenAdmin });
  assert.equal(painel.participantes.length, 6);
  const menores = painel.participantes.filter((p) => p.responsavelId);
  assert.equal(menores.length, 3);

  // Antes do sorteio, ninguém tem resultado.
  const antes = await ok('meuPainel', { token: ana });
  assert.deepEqual(antes.pessoas.map((p) => [p.nome, p.dependente, p.amigo]),
    [['Ana', false, null], ['Joãozinho', true, null], ['Mariazinha', true, null]]);

  await ok('atualizarEvento', { tokenAdmin, familiaSeparada: true });
  await ok('sortear', { tokenAdmin });
  await falha('entrar', { codigo, nome: 'Davi', telefone: '11955554444' }, 409, /encerradas|já foi feito/);
  await falha('adicionarDependente', { token: bia, nome: 'Zé' }, 409);
  await falha('sortear', { tokenAdmin }, 409);

  // O painel do organizador nunca expõe resultados.
  assert.ok(!JSON.stringify(await ok('painelAdmin', { tokenAdmin })).includes('amigo'));

  // Cada adulto vê o seu e o dos seus menores; família separada respeitada; todos recebem.
  const familia = { Ana: ['Ana', 'Joãozinho', 'Mariazinha'], Bia: ['Bia'], Caio: ['Caio', 'Pedrinho'] };
  const recebidos = [];
  for (const [quem, tok] of [['Ana', ana], ['Bia', bia], ['Caio', caio]]) {
    const p = await ok('meuPainel', { token: tok });
    assert.deepEqual(p.pessoas.map((x) => x.nome), familia[quem]);
    for (const x of p.pessoas) {
      assert.ok(x.amigo && x.amigo.nome);
      assert.ok(!familia[quem].includes(x.amigo.nome), `${x.nome} tirou alguém da própria família`);
      recebidos.push(x.amigo.nome);
      if (['Joãozinho', 'Mariazinha'].includes(x.amigo.nome)) assert.equal(x.amigo.responsavel, 'Ana');
      if (x.amigo.nome === 'Pedrinho') assert.equal(x.amigo.responsavel, 'Caio');
    }
  }
  assert.deepEqual(recebidos.sort(), ['Ana', 'Bia', 'Caio', 'Joãozinho', 'Mariazinha', 'Pedrinho']);

  // Reabrir apaga o resultado.
  await ok('reabrir', { tokenAdmin });
  assert.equal((await ok('meuPainel', { token: bia })).pessoas[0].amigo, null);
});

test('permissões: tokens inválidos e menores de outra família', async () => {
  const { ok, falha, codigo, tokenAdmin } = await cenario();
  const ana = (await ok('entrar', { codigo, nome: 'Ana', telefone: '11912345678', dependentes: ['Joãozinho'] })).token;
  const bia = (await ok('entrar', { codigo, nome: 'Bia', telefone: '21998765432' })).token;
  await falha('painelAdmin', { tokenAdmin: 'x' }, 403);
  await falha('painelAdmin', { tokenAdmin: ana }, 403);
  await falha('meuPainel', { token: tokenAdmin }, 403);
  await falha('meuPainel', {}, 403);
  const joao = (await ok('meuPainel', { token: ana })).pessoas[1].id;
  await falha('removerDependente', { token: bia, id: joao }, 404);
  await falha('acaoInexistente', {}, 404);
  await falha('toString', {}, 404);
});

test('novo link invalida o anterior; menores não têm link', async () => {
  const { ok, falha, codigo, tokenAdmin } = await cenario();
  const velho = (await ok('entrar', { codigo, nome: 'Ana', telefone: '11912345678', dependentes: ['Joãozinho'] })).token;
  const painel = await ok('painelAdmin', { tokenAdmin });
  const ana = painel.participantes.find((p) => !p.responsavelId);
  const menor = painel.participantes.find((p) => p.responsavelId);
  const r = await ok('novoLinkParticipante', { tokenAdmin, id: ana.id });
  assert.equal(r.telefone, '5511912345678');
  await falha('meuPainel', { token: velho }, 403);
  assert.equal((await ok('meuPainel', { token: r.token })).eu.nome, 'Ana');
  await falha('novoLinkParticipante', { tokenAdmin, id: menor.id }, 400, /Menores/);
});

test('remover adulto remove seus menores e as restrições deles', async () => {
  const { ok, codigo, tokenAdmin } = await cenario();
  await ok('entrar', { codigo, nome: 'Ana', telefone: '11912345678', dependentes: ['Joãozinho'] });
  await ok('entrar', { codigo, nome: 'Bia', telefone: '21998765432' });
  let p = await ok('painelAdmin', { tokenAdmin });
  const ana = p.participantes.find((x) => x.nome === 'Ana');
  const bia = p.participantes.find((x) => x.nome === 'Bia');
  const joao = p.participantes.find((x) => x.nome === 'Joãozinho');
  await ok('adicionarRestricao', { tokenAdmin, a: bia.id, b: joao.id });
  await ok('removerParticipante', { tokenAdmin, id: ana.id });
  p = await ok('painelAdmin', { tokenAdmin });
  assert.deepEqual(p.participantes.map((x) => x.nome), ['Bia']);
  assert.equal(p.restricoes.length, 0);
});

test('restrições impossíveis e mínimo de participantes', async () => {
  const { ok, falha, codigo, tokenAdmin } = await cenario();
  await ok('entrar', { codigo, nome: 'Ana', telefone: '11912345678', dependentes: ['Joãozinho'] });
  await falha('sortear', { tokenAdmin }, 400, /pelo menos 3/);
  await ok('entrar', { codigo, nome: 'Bia', telefone: '21998765432' });
  await ok('atualizarEvento', { tokenAdmin, familiaSeparada: true });
  // Ana+Joãozinho (família) e Bia: Ana e Joãozinho só poderiam tirar Bia.
  await falha('sortear', { tokenAdmin }, 422, /Não existe sorteio possível|não pode tirar/);
});

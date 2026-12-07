const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/sorteio.js');

test('lê exportação Android e iOS, com eventos de sistema', () => {
  const txt = [
    '01/12/2026 10:00 - As mensagens e as chamadas são protegidas com a criptografia de ponta a ponta.',
    '01/12/2026 10:01 - Ana criou o grupo "Família"',
    '01/12/2026 10:02 - Ana adicionou Bruno, Carla e +55 11 98765-4321',
    '01/12/2026 10:03 - Bruno: Oi gente: tudo bem?',
    '[02/12/2026, 09:15:32] ‎Carla: 🎄',
    '02/12/2026 11:00 - Diego entrou usando o link de convite deste grupo',
    '02/12/2026 12:00 - Eva saiu',
    '02/12/2026 12:01 - Você adicionou Fábio',
    'continuação de mensagem sem cabeçalho',
  ].join('\n');
  const r = S.lerExportacaoWhatsApp(txt);
  const nomes = r.map((p) => p.nome || p.telefone);
  assert.deepEqual(nomes, ['Ana', 'Bruno', 'Carla', '5511987654321', 'Diego', 'Eva', 'Fábio']);
  assert.equal(r.find((p) => p.nome === 'Eva').saiu, true);
  assert.equal(r.find((p) => p.nome === 'Bruno').mensagens, 1);
});

test('lê lista colada, CSV e linha de membros do WhatsApp Web', () => {
  assert.deepEqual(S.lerLista('Ana - (11) 91234-5678\nBruno\n21 99876-5432\nCarla; +351 912 345 678'), [
    { nome: 'Ana', telefone: '5511912345678' },
    { nome: 'Bruno', telefone: '' },
    { nome: '', telefone: '5521998765432' },
    { nome: 'Carla', telefone: '351912345678' },
  ]);
  assert.deepEqual(S.lerLista('nome;telefone\nAna;5511912345678\nBia;'), [
    { nome: 'Ana', telefone: '5511912345678' },
    { nome: 'Bia', telefone: '' },
  ]);
  assert.deepEqual(S.lerLista('Ana, Bruno, +55 21 99876-5432, Você').map((p) => p.nome || p.telefone),
    ['Ana', 'Bruno', '5521998765432']);
});

test('sorteio: ninguém tira a si mesmo, todos dão e recebem, respeita restrições', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const restr = [['a', 'b'], ['c', 'd']];
  for (let k = 0; k < 500; k++) {
    const m = S.sortear(ids, restr);
    assert.equal(m.size, ids.length);
    assert.equal(new Set(m.values()).size, ids.length);
    for (const [x, y] of m) {
      assert.notEqual(x, y);
      for (const [p, q] of restr) assert.ok(!((x === p && y === q) || (x === q && y === p)));
    }
  }
});

test('roda única forma um só ciclo', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (let k = 0; k < 200; k++) {
    const m = S.sortear(ids, [['a', 'b']], { cicloUnico: true });
    let atual = 'a', passos = 0;
    do { atual = m.get(atual); passos++; } while (atual !== 'a');
    assert.equal(passos, ids.length);
  }
});

test('distribuição aproximadamente uniforme', () => {
  const cont = {};
  for (let k = 0; k < 6000; k++) {
    const alvo = S.sortear(['a', 'b', 'c', 'd'], []).get('a');
    cont[alvo] = (cont[alvo] || 0) + 1;
  }
  for (const v of ['b', 'c', 'd']) assert.ok(cont[v] > 1700 && cont[v] < 2300, JSON.stringify(cont));
});

test('erros: poucos participantes e restrições impossíveis', () => {
  assert.throws(() => S.sortear(['a'], []), /pelo menos 2/);
  assert.throws(() => S.sortear(['a', 'b'], [['a', 'b']]), /não pode tirar ninguém/);
  assert.throws(() => S.sortear(['a', 'b', 'c'], [['a', 'b'], ['a', 'c']]), /não pode tirar ninguém/);
});

test('link secreto: ida e volta, sem nomes legíveis', () => {
  const d = { g: 'Família', n: 'João', a: 'Márcia 🎁', v: 'R$ 100', d: '2026-12-24' };
  const cod = S.codificarRevelacao(d);
  assert.deepEqual(S.decodificarRevelacao(cod), d);
  assert.ok(!cod.includes('rcia') && !/TcOhcmNpYQ/.test(cod));
  assert.match(cod, /^[0-9]{9}[A-Za-z0-9_-]+$/);
});

test('uniforme entre todos os sorteios válidos (4 pessoas = 9 desarranjos)', () => {
  const cont = new Map();
  for (let k = 0; k < 18000; k++) {
    const m = S.sortear(['a', 'b', 'c', 'd'], []);
    const k2 = ['a', 'b', 'c', 'd'].map((x) => m.get(x)).join('');
    cont.set(k2, (cont.get(k2) || 0) + 1);
  }
  assert.equal(cont.size, 9);
  for (const v of cont.values()) assert.ok(v > 1700 && v < 2300, [...cont].join(' '));
});

test('plano B (retrocesso) também respeita as regras', () => {
  const ids = 'abcdefgh'.split('');
  const restr = [['a', 'b'], ['a', 'c'], ['a', 'd'], ['a', 'e'], ['a', 'f'], ['c', 'd']];
  for (const cicloUnico of [false, true]) {
    const m = S.sortear(ids, restr, { tentativas: 0, cicloUnico });
    assert.equal(new Set(m.values()).size, ids.length);
    for (const [x, y] of m) {
      assert.notEqual(x, y);
      for (const [p, q] of restr) assert.ok(!((x === p && y === q) || (x === q && y === p)));
    }
  }
});

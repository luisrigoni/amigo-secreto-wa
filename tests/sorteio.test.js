const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../lib/sorteio.js');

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

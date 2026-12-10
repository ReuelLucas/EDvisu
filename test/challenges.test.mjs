// Gera muitas perguntas com sementes diferentes e confere invariantes: a resposta certa existe e é única,
// as alternativas são distintas, e o mesmo desafio com a mesma semente sai idêntico (desafio do dia).
import { makeRound, makeChallenge, TYPES, dailySeed } from '../src/challenges/index.js';
import { makeRng } from '../src/challenges/rng.js';
import { ordenarCorrect, ordenarVerdict } from '../src/challenges/codeChallenges.js';
import { STRUCTURES } from '../src/structures/index.js';
import { applyOp, contents, sameContents, initialState } from '../src/challenges/catalog.js';

let failures = 0;
const fail = (msg) => { failures += 1; if (failures <= 15) console.error('FALHA:', msg); };
const count = {};

for (const t of TYPES) {
  for (let seed = 1; seed <= 300; seed += 1) {
    const rng = makeRng(`${t.id}-${seed}`);
    const ch = makeChallenge(t.id, rng);
    if (!ch) { fail(`${t.id} seed ${seed}: não gerou pergunta`); continue; }
    count[t.id] = (count[t.id] ?? 0) + 1;
    const where = `${t.id} seed ${seed} (${ch.structureId})`;
    if (!ch.prompt || !ch.explain) fail(`${where}: sem prompt/explain`);
    if (ch.options) {
      const texts = ch.options.map((o) => o.text);
      if (new Set(texts).size !== texts.length) fail(`${where}: alternativas repetidas ${JSON.stringify(texts)}`);
      if (ch.options.length < 3 || ch.options.length > 4) fail(`${where}: ${ch.options.length} alternativas`);
      if (ch.options.filter((o) => o.id === ch.correctId).length !== 1) fail(`${where}: resposta certa não é única`);
    }
    if (t.id === 'lacuna') {
      const correct = ch.options.find((o) => o.id === ch.correctId).text;
      if (correct !== ch.original) fail(`${where}: certa diferente da original`);
      if (ch.options.filter((o) => o.text === ch.original).length !== 1) fail(`${where}: original duplicada`);
    }
    if (t.id === 'bug') {
      if (ch.lines[ch.bugIndex].trim() !== ch.bug || ch.bug === ch.original) fail(`${where}: bug inválido`);
      const diff = ch.lines.map((l, i) => i).filter((i) => ch.lines[i].trim() !== ch.lines[i].trim() || i === ch.bugIndex);
      if (diff.length !== 1) fail(`${where}: mais de uma linha alterada`);
    }
    if (t.id === 'ordenar') {
      // monta uma resposta correta e uma errada
      const left = [...ch.shuffled];
      const picks = ch.expected.map((txt) => { const i = left.findIndex((l) => l.text === txt); return left.splice(i, 1)[0].key; });
      if (!ordenarCorrect(ch, picks)) fail(`${where}: ordem certa recusada`);
      if (ordenarCorrect(ch, ch.shuffled.map((l) => l.key))) fail(`${where}: embaralhada igual à original`);
    }
    if (t.id === 'preveja') {
      const ok = ch.options.find((o) => o.id === ch.correctId).text;
      if (!ch.options.some((o) => o.text === ok)) fail(`${where}: sem certa`);
      if (!ch.nextText || ch.before === ch.after) fail(`${where}: sem linha/snapshots`);
    }
    if (t.id === 'posicao') {
      if (!(ch.correct >= 0 && ch.correct < 11) || ch.slots.length !== 11) fail(`${where}: posição inválida`);
    }
    if (t.id === 'operacao') {
      if (sameContents(ch.before, ch.after)) fail(`${where}: antes = depois`);
    }
    if (t.id === 'estado') {
      // a solução prometida existe: reaplica no motor
      const s = STRUCTURES.find((x) => x.id === ch.structureId);
      if (!ch.explain.startsWith('Uma solução:')) fail(`${where}: sem solução`);
      if (sameContents(ch.target, contents(s, ch.start))) fail(`${where}: alvo = início`);
      let st = ch.start;
      ch.solution.forEach(({ op, valor }) => { st = applyOp(s, st, op, valor).list; });
      if (!sameContents(contents(s, st), ch.target)) fail(`${where}: a solução prometida não chega ao alvo`);
      if (ch.solution.length > ch.limit) fail(`${where}: solução maior que o limite`);
    }
  }
}

// ordenar: alternativas válidas são aceitas (declaração constante antes do if) e as inválidas, não
{
  const expected = ['    if(li == NULL || li->qtd == 0)', '        return 1;', '    int i = 0;', '    while(i < li->qtd - 1){', '        li->dados[i] = li->dados[i + 1];', '        i++;', '    }', '    li->qtd--;', '    return 0;'];
  const mk = (order) => ({ expected, shuffled: order.map((t, key) => ({ key, text: t })) });
  const pick = (order) => order.map((_, k) => k);
  const alt = ['    int i = 0;', ...expected.filter((t) => t !== '    int i = 0;')];
  if (!ordenarVerdict(mk(expected), pick(expected)).exact) fail('ordem da listagem deve ser exata');
  const v = ordenarVerdict(mk(alt), pick(alt));
  if (!v.ok || v.exact) fail('declaração constante antes do if deveria ser aceita como alternativa');
  const lateDecl = [...expected.filter((t) => t !== '    int i = 0;'), '    int i = 0;'];
  if (ordenarVerdict(mk(lateDecl), pick(lateDecl)).ok) fail('declaração depois do uso não pode ser aceita');
  const swapped = [...expected]; [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  if (ordenarVerdict(mk(swapped), pick(swapped)).ok) fail('return antes do if não pode ser aceito');
  const afterWhile = ['    if(li == NULL || li->qtd == 0)', '        return 1;', '    while(i < li->qtd - 1){', '    int i = 0;', '        li->dados[i] = li->dados[i + 1];', '        i++;', '    }', '    li->qtd--;', '    return 0;'];
  if (ordenarVerdict(mk(afterWhile), pick(afterWhile)).ok) fail('declaração dentro/depois do while não pode ser aceita');
}

// ordenar: trocas de linhas independentes (aceitas) e dependentes (recusadas)
{
  const ver = (expected, order) => ordenarVerdict({ expected, shuffled: order.map((t, key) => ({ key, text: t })) }, order.map((_, k) => k));
  const ins = ['    ha->itens[livre] = valor;', '    ha->qtd++;', '    return 1;'];
  if (!ver(ins, [ins[1], ins[0], ins[2]]).ok) fail('gravar o valor e incrementar qtd podem vir em qualquer ordem');
  if (ver(ins, [ins[2], ins[0], ins[1]]).ok) fail('return não pode vir antes');
  const cria = ['    ha->TABLE_SIZE = TABLE_SIZE;', '    ha->qtd = 0;', '    ha->itens = malloc(TABLE_SIZE * sizeof(int));'];
  if (!ver(cria, [cria[1], cria[0], cria[2]]).ok) fail('TABLE_SIZE e qtd são independentes');
  const push = ['    novo->prox = li->inicio;', '    li->inicio = novo;'];
  if (ver(push, [push[1], push[0]]).ok) fail('li->inicio = novo antes de novo->prox = li->inicio perde a lista');
  const rem = ['    aux = li->inicio;', '    li->inicio = aux->prox;', '    free(aux);'];
  if (ver(rem, [rem[1], rem[0], rem[2]]).ok) fail('usar aux antes de atribuir não pode');
  if (ver(rem, [rem[0], rem[2], rem[1]]).ok) fail('free(aux) antes de ler aux->prox não pode');
  const dois = ['    a->prox = x;', '    b->prox = y;'];
  if (ver(dois, [dois[1], dois[0]]).ok) fail('a e b podem ser o mesmo nó: não é seguro trocar');
}

// determinismo: mesma semente, mesmas perguntas (desafio do dia)
const a = JSON.stringify(makeRound({ type: 'mix', seed: dailySeed(new Date(2026, 11, 3)) }).map((c) => [c.type, c.structureId, c.prompt, c.explain]));
const b = JSON.stringify(makeRound({ type: 'mix', seed: dailySeed(new Date(2026, 11, 3)) }).map((c) => [c.type, c.structureId, c.prompt, c.explain]));
const c = JSON.stringify(makeRound({ type: 'mix', seed: dailySeed(new Date(2026, 11, 4)) }).map((c2) => [c2.type, c2.structureId, c2.prompt, c2.explain]));
if (a !== b) fail('mesma semente gerou rodadas diferentes');
if (a === c) fail('dias diferentes geraram a mesma rodada');
const round = makeRound({ type: 'mix', seed: 'x' });
if (round.length !== 5 || new Set(round.map((r) => r.type)).size !== 5) fail('rodada mista deve ter 5 tipos diferentes');

// cobertura: cada estrutura aparece em pelo menos uma pergunta de cada tipo aplicável
for (const t of TYPES.filter((x) => ['preveja', 'lacuna', 'ordenar', 'bug', 'operacao', 'estado'].includes(x.id))) {
  const seen = new Set();
  for (let seed = 0; seed < 400 && seen.size < STRUCTURES.length; seed += 1) {
    const ch = makeChallenge(t.id, makeRng(`cov-${t.id}-${seed}`));
    if (ch) seen.add(ch.structureId);
  }
  const miss = STRUCTURES.map((s) => s.id).filter((id) => !seen.has(id));
  if (miss.length) console.log(`aviso: ${t.id} sem perguntas para ${miss.join(', ')}`);
}

console.log('perguntas geradas:', JSON.stringify(count));
if (failures) { console.error(`${failures} falhas`); process.exit(1); }
console.log('ok (desafios): invariantes conferidas em', Object.values(count).reduce((x, y) => x + y, 0), 'perguntas');

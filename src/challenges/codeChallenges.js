// Desafios sobre o CÓDIGO C das listagens: ordenar linhas, completar a lacuna e achar o bug.
// As alternativas erradas e o bug nascem de MUTAÇÕES da linha verdadeira (trocar prox por ant,
// == por !=, ++ por --...), então toda função da listagem rende perguntas sem escrever nada à mão.
import { independent } from './independence.js';
import { codeLines } from './catalog';

// nomes de campos que existem nesta estrutura (só trocamos um campo por outro que de fato existe)
export function fieldNames(s) {
  const names = new Set();
  (s.structs ?? []).forEach((st) => st.cells.forEach((c) => names.add(c.name)));
  ['qtd', 'prox', 'ant', 'inicio', 'final', 'topo'].forEach((n) => {
    if ((s.listing.FUNCTIONS && JSON.stringify(s.listing.FUNCTIONS).includes(`->${n}`))) names.add(n);
  });
  return names;
}

const SWAP_FIELDS = [['inicio', 'final'], ['final', 'inicio'], ['prox', 'ant'], ['ant', 'prox'], ['topo', 'qtd'], ['qtd', 'topo']];
const TOKEN_RULES = [
  [/==/, '!='], [/!=/, '=='],
  [/<=/, '<'], [/>=/, '>'],
  [/(?<![<>=!-])<(?![=])/, '<='], [/(?<![<>=!-])>(?![=])/, '>='],
  [/\+\+/, '--'], [/--/, '++'],
  [/ \+ 1/, ' - 1'], [/ - 1/, ' + 1'],
  [/return 0;/, 'return 1;'], [/return 1;/, 'return 0;'],
  [/&&/, '||'], [/\|\|/, '&&'],
  [/= 0;/, '= 1;'], [/= 1;/, '= 0;'], [/= -1;/, '= 0;'],
  [/ % /, ' / '],
  [/ \+ (?!1\b)/, ' - '], [/ - (?!1\b)/, ' + '],
  [/ - 1\b(?!\))/, ''],
];

// variáveis (parâmetros e locais) de uma função, com o tipo: serve para trocar uma por outra do mesmo tipo
export function localsOf(texts) {
  const out = [];
  const re = /\b(int|char|long|No\s*\*|Hash\s*\*|[A-Z]\w*\s*\*+|struct \w+\s*\*+)\s*(\w+)\s*(?==|,|\)|;|\[)/g;
  texts.forEach((t) => {
    let m;
    while ((m = re.exec(t))) out.push({ type: m[1].replace(/\s+/g, ''), name: m[2] });
  });
  return out;
}

// todas as variações plausíveis (e diferentes) de uma linha de C
// Mutações que NÃO mudam o comportamento (verificado com gcc em tools/mutation-check.mjs) não podem virar
// "alternativa errada" nem "bug", senão o jogo marca como erro um código que na prática funciona igual:
//  - `i < ha->TABLE_SIZE` → `<=`: o índice é sempre tirado com `% TABLE_SIZE`, a volta extra repete a posição;
//  - `ha == NULL || ha->qtd == ha->TABLE_SIZE` → `&&`: com a tabela cheia o laço já devolve 0 do mesmo jeito;
//  - `return` dentro de guarda `if (ha == NULL)`, `if (novo == NULL)` ou `if (livre == -1)`: caminho inalcançável
//    para uma tabela válida (a tabela do visualizador nunca é NULL, nem o malloc falha, nem há vaga faltando).
const UNREACHABLE_GUARD = /^if \((?:ha|novo) == NULL\)$|^if \(livre == -1\)$/;
const isEquivalent = (t, to, prev) => {
  if (/\bi < ha->TABLE_SIZE\b/.test(t) && /\bi <= ha->TABLE_SIZE\b/.test(to)) return true;
  if (/^if \(ha == NULL \|\| ha->qtd == ha->TABLE_SIZE\)/.test(t) && /&&/.test(to)) return true;
  if (/^if \(ha == NULL \|\| ha->qtd == ha->TABLE_SIZE\)$/.test(prev.trim()) && /^return\b/.test(t)) return true;
  if (UNREACHABLE_GUARD.test(prev.trim()) && /^return\b/.test(t)) return true;
  return false;
};

export function mutants(line, names, prev = '', locals = []) {
  const t = line.trim();
  const out = new Set();
  TOKEN_RULES.forEach(([re, to]) => {
    if (re.test(t)) out.add(t.replace(re, to));
  });
  SWAP_FIELDS.forEach(([from, to]) => {
    if (names.has(from) && names.has(to) && new RegExp(`->${from}\\b`).test(t)) out.add(t.replace(new RegExp(`->${from}\\b`), `->${to}`));
  });
  // trocar uma variável por outra do mesmo tipo (só se a variável aparece uma vez na linha)
  // (não em índices de vetor, em contas com `%` nem em comparações com -1: ali a troca pode dar o mesmo resultado)
  if (!/^(int|char|long|No|Hash|struct)\b/.test(t) && !/ % |== -1|^for\b/.test(t)) {
    locals.forEach((a) => locals.forEach((b) => {
      if (a.name === b.name || a.type !== b.type) return;
      const hits = t.match(new RegExp(`(?<![\\w>.])${a.name}\\b`, 'g'));
      if (hits?.length === 1) {
        const m = t.replace(new RegExp(`(?<![\\w>.])${a.name}\\b`), b.name);
        if (!new RegExp(`\\[[^\\]]*\\b${b.name}\\b[^\\]]*\\]`).test(m)) out.add(m);
      }
    }));
  }
  const side = /^(\w+)->(\w+) = (\w+);$/.exec(t);
  if (side && !/^(NULL|\d+)$/.test(side[3])) out.add(`${side[3]}->${side[2]} = ${side[1]};`);
  out.delete(t);
  // atribuição de uma variável a ela mesma (`aux = aux;`) ou declaração que usa a própria variável não é uma alternativa plausível
  const silly = (m) => /^(\w+(?:->\w+)*)\s*=\s*\1;$/.test(m) || /^[\w*]+\s+\*?(\w+)\s*=\s*\1\b/.test(m);
  return [...out].filter((m) => !isEquivalent(t, m, prev) && !silly(m));
}

const functionPool = (s, min, max) =>
  Object.keys(s.listing.FUNCTIONS).filter((fn) => {
    const n = codeLines(s, fn).length;
    return n >= min && n <= max;
  });

const isBrace = (text) => text.trim() === '}' || text.trim() === '{';
const indentOf = (text) => text.match(/^\s*/)[0];

// ---------- ordenar as linhas ----------
export function genOrdenar(rng, s) {
  const pool = functionPool(s, 6, 20);
  if (!pool.length) return null;
  const fn = rng.pick(pool);
  const lines = codeLines(s, fn);
  const signature = lines[0].text;
  const body = lines.slice(1, lines[lines.length - 1].text.trim() === '}' ? -1 : undefined).map((l) => l.text);
  if (body.length < 4 || body.length > 18) return null;
  const base = body.map((text, k) => ({ key: k, text }));
  const make = (shuffled) => ({ expected: body, shuffled });
  let shuffled = null;
  for (let tries = 0; tries < 40 && !shuffled; tries += 1) {
    const cand = rng.shuffle(base);
    if (!ordenarVerdict(make(cand), cand.map((l) => l.key)).ok) shuffled = cand;
  }
  if (!shuffled) return null;
  return {
    type: 'ordenar',
    structureId: s.id,
    fn,
    prompt: `As linhas de ${fn}() estão embaralhadas. Toque nelas na ordem em que aparecem no código.`,
    signature,
    expected: body,
    shuffled,
    explain: `Esta é a ordem de ${fn}() no código da listagem.`,
  };
}
// Declaração com valor constante no nível principal da função (ex.: `int i = 0;`): pode vir em qualquer ponto
// ANTES do primeiro uso da variável sem mudar o programa. As demais linhas têm de seguir a ordem da listagem.
const FREE_DECL = /^\s*(?:unsigned\s+)?(?:int|long|char|float|double)\s+(\w+)\s*=\s*(?:-?\d+|'[^']*'|NULL)\s*;\s*$/;

export function ordenarVerdict(ch, picked) {
  const texts = picked.map((k) => ch.shuffled.find((l) => l.key === k).text);
  const exp = ch.expected;
  if (texts.length !== exp.length) return { ok: false };
  if (texts.every((t, i) => t === exp[i])) return { ok: true, exact: true };
  const indent = (t) => t.match(/^\s*/)[0].length;
  const top = Math.min(...exp.map(indent));
  const isFree = (t) => FREE_DECL.test(t) && indent(t) === top;
  const rest = (arr) => arr.filter((t) => !isFree(t));
  const r1 = rest(texts);
  const r2 = rest(exp);
  if (r1.length !== r2.length) return { ok: false };
  // posição de cada linha na ordem do código (k-ésima ocorrência de um texto repetido ↔ k-ésima do original)
  const used = new Set();
  const pos = r1.map((t) => {
    const j = r2.findIndex((u, k) => u === t && !used.has(k));
    if (j !== -1) used.add(j);
    return j;
  });
  if (pos.includes(-1)) return { ok: false };
  let swapped = false;
  for (let a = 0; a < pos.length; a += 1) {
    for (let b = a + 1; b < pos.length; b += 1) {
      if (pos[a] > pos[b]) {
        if (!independent(r1[a], r1[b])) return { ok: false };
        swapped = true;
      }
    }
  }
  if (JSON.stringify(texts.filter(isFree).sort()) !== JSON.stringify(exp.filter(isFree).sort())) return { ok: false };
  const bad = texts.some((t, i) => {
    if (!isFree(t)) return false;
    const name = FREE_DECL.exec(t)[1];
    const use = texts.findIndex((u, j) => j !== i && new RegExp(`\\b${name}\\b`).test(u));
    return use !== -1 && use < i;
  });
  if (bad) return { ok: false };
  return {
    ok: true,
    exact: false,
    note: swapped
      ? 'Sua ordem também é válida: as linhas trocadas não dependem uma da outra (não leem nem alteram o mesmo dado), então o resultado é o mesmo. A ordem abaixo é a do código da listagem.'
      : 'Sua ordem também é válida: a declaração com valor constante pode vir antes, desde que seja antes do primeiro uso. A ordem abaixo é a do código da listagem.',
  };
}
export const ordenarCorrect = (ch, picked) => ordenarVerdict(ch, picked).ok;

// Alternativas erradas para "Complete a linha": as mutações da linha e, quando há poucas (linhas simples como
// `ha->qtd++;`), mutações das mutações (dois erros de uma vez), que continuam sendo linhas diferentes da certa.
export function wrongOptions(line, names, prev, locals) {
  const t = line.trim();
  const first = mutants(t, names, prev, locals);
  // guardas de NULL / tabela cheia ficam só com as mutações simples (duas trocas juntas podem se anular)
  if (first.length >= 3 || /NULL|qtd == ha->TABLE_SIZE/.test(t)) return first;
  const out = new Set(first);
  first.forEach((m) => mutants(m, names, prev, locals).forEach((m2) => { if (m2 !== t) out.add(m2); }));
  return [...out];
}

// ---------- completar a lacuna (a–d) ----------
export function genLacuna(rng, s) {
  const names = fieldNames(s);
  const options = [];
  functionPool(s, 4, 24).forEach((fn) => {
    const lines = codeLines(s, fn);
    lines.forEach((l, idx) => {
      if (l.id && idx > 0 && !isBrace(l.text) && wrongOptions(l.text, names, lines[idx - 1].text, localsOf(lines.map((x) => x.text))).length >= 2) options.push({ fn, lines, idx });
    });
  });
  if (!options.length) return null;
  const { fn, lines, idx } = rng.pick(options);
  const original = lines[idx].text.trim();
  const wrong = rng.shuffle(wrongOptions(original, names, lines[idx - 1].text, localsOf(lines.map((x) => x.text)))).slice(0, 3);
  const choices = rng.shuffle([original, ...wrong]).map((text, i) => ({ id: 'abcd'[i], text }));
  return {
    type: 'lacuna',
    structureId: s.id,
    fn,
    prompt: `Falta uma linha em ${fn}(). Qual delas completa o código corretamente?`,
    lines: lines.map((l, i) => (i === idx ? `${indentOf(l.text)}/* ??? */` : l.text)),
    blankIndex: idx,
    options: choices,
    correctId: choices.find((c) => c.text === original).id,
    original,
    explain: `No código da listagem a linha é: ${original}`,
  };
}

// ---------- ache o bug ----------
export function genBug(rng, s) {
  const names = fieldNames(s);
  const options = [];
  functionPool(s, 4, 24).forEach((fn) => {
    const lines = codeLines(s, fn);
    lines.forEach((l, idx) => {
      if (l.id && idx > 0 && !isBrace(l.text) && mutants(l.text, names, lines[idx - 1].text, localsOf(lines.map((x) => x.text))).length >= 1) options.push({ fn, lines, idx });
    });
  });
  if (!options.length) return null;
  const { fn, lines, idx } = rng.pick(options);
  const original = lines[idx].text.trim();
  const bug = rng.pick(mutants(original, names, lines[idx - 1].text, localsOf(lines.map((x) => x.text))));
  return {
    type: 'bug',
    structureId: s.id,
    fn,
    prompt: `Esta cópia de ${fn}() tem UMA linha com erro. Toque na linha errada.`,
    lines: lines.map((l, i) => (i === idx ? `${indentOf(l.text)}${bug}` : l.text)),
    bugIndex: idx,
    original,
    bug,
    explain: `A linha com erro era: ${bug}. No código correto: ${original}`,
  };
}

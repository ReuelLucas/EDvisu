// Desafios sobre o ESTADO da memória: prever o próximo passo, achar a posição no hash,
// descobrir qual operação ocorreu e chegar a um estado final. A resposta certa sai SEMPRE
// do próprio motor de passos do EDvisu (os mesmos snapshots que a tela desenha), nunca de um gabarito escrito à mão.
import { AKINDS, hashPos, sondagemPos, REM } from '../arrayModel';
import { KINDS, addressOf } from '../memoryModel';
import {
  applyOp, codeLines, contents, initialState, isHash, mutatingOps, needsValue, presentValues, randomValue, readingOps,
  sameContents, slotDisplay,
} from './catalog';

const choose = (rng, s, state, op) => {
  if (!needsValue(s, op)) return undefined;
  const present = presentValues(s, state);
  if (/^(remov|busca)/.test(op) && present.length && rng.next() < 0.75) return rng.pick(present);
  return randomValue(s, rng);
};

// estado de partida variado: o estado inicial da estrutura + 0 a 2 inserções/remoções aleatórias
function warmup(rng, s) {
  let state = initialState(s);
  const ops = mutatingOps(s);
  for (let i = rng.int(0, 2); i > 0; i -= 1) {
    const op = rng.pick(ops);
    const r = applyOp(s, state, op, choose(rng, s, state, op));
    if (!r.list.destroyed) state = r.list;
  }
  return state;
}

const label = (op, valor) => `${op}(${valor === undefined ? '' : typeof valor === 'string' ? `'${valor}'` : valor})`;

// ---------- 1. preveja o próximo passo ----------

function observe(snap) {
  const out = {};
  if (snap.view === 'array') {
    const m = snap.mem;
    const dv = AKINDS[m.type].descVar;
    Object.entries(m.fields).forEach(([name, v]) => {
      if (typeof v === 'number') out[`f.${name}`] = { label: `${dv}->${name}`, kind: 'int', value: v };
    });
    if (['listaVet', 'pilhaVet', 'filaVet'].includes(m.type)) {
      m.dados.forEach((v, i) => { out[`d.${i}`] = { label: `${dv}->dados[${i}]`, kind: 'cell', value: v === null ? undefined : v }; });
    }
    if (m.type === 'hashOpen' || m.type === 'hashChar') {
      m.slots.forEach((_, i) => { out[`s.${i}`] = { label: `${dv}->itens[${i}]`, kind: 'slot', value: slotDisplay(m, i) }; });
    }
    snap.vars.forEach((v) => {
      if (v.kind === 'int') out[`v.${v.name}`] = { label: v.name, kind: 'int', value: v.value };
    });
    return out;
  }
  const l = snap.list;
  const dv = KINDS[l.kind].descVar;
  l.desc.fields.forEach((f) => { out[`d.${f.name}`] = { label: `${dv}->${f.name}`, kind: f.kind === 'ptr' ? 'ptr' : 'int', value: f.value }; });
  Object.values(l.nodes).forEach((n) => {
    if (l.freed.includes(n.id)) return;
    ['prox', 'ant'].forEach((f) => {
      if (f in n) out[`n.${n.id}.${f}`] = { label: `${f} do ${n.valor === undefined ? 'nó novo' : `nó ${n.valor}`} (${addressOf(n.id)})`, kind: 'ptr', value: n[f] };
    });
  });
  snap.vars.forEach((v) => {
    if (v.role === 'desc') return;
    if (v.kind === 'ptr') out[`v.${v.name}`] = { label: v.name, kind: 'ptr', value: v.uninit ? undefined : v.target };
    if (v.kind === 'int') out[`v.${v.name}`] = { label: v.name, kind: 'int', value: v.value };
  });
  return out;
}

const ptrText = (list, id) => {
  if (id === null) return 'NULL';
  const v = list.nodes[id]?.valor;
  return v === undefined ? `o nó novo (${addressOf(id)})` : `o nó ${v} (${addressOf(id)})`;
};

const stripFocus = (snap) =>
  (snap.view === 'array'
    ? { ...snap, focus: { cell: null, cells: [], field: null } }
    : { ...snap, focusEdge: null, focusField: null });

const uniq = (arr) => [...new Set(arr)];

function previsaoOptions(rng, o, before, after, snap) {
  const prev = before[o.key]?.value;
  if (o.kind === 'ptr') {
    const live = Object.keys(snap.list.nodes).filter((id) => !snap.list.freed.includes(id));
    const cand = [o.value, prev, null, ...rng.shuffle(live)].filter((x) => x !== undefined && (x === null || snap.list.nodes[x]));
    const correctText = ptrText(snap.list, o.value);
    return uniq(cand.map((id) => ptrText(snap.list, id))).slice(0, 4).map((text) => ({ text, correct: text === correctText }));
  }
  if (o.kind === 'slot') {
    const m = snap.mem;
    const pool = uniq([o.value, before[o.key]?.value, 'VAZIO', ...(m.type === 'hashOpen' ? ['REMOVIDO'] : []), ...m.slots.map((_, i) => slotDisplay(m, i))]);
    const picks = uniq([o.value, ...rng.shuffle(pool)]).slice(0, 4);
    return picks.map((text) => ({ text, correct: text === o.value }));
  }
  const v = Number(o.value);
  const extras = snap.view === 'array' && snap.mem.dados ? snap.mem.dados.filter((x) => x !== null).map(Number) : [];
  const nums = uniq([v, prev === undefined ? null : Number(prev), v + 1, v - 1, v + 2, v - 2, ...rng.shuffle(extras)].filter((x) => x !== null && Number.isFinite(x) && x >= (v < 0 ? -2 : 0)));
  const picks = uniq([v, ...nums.slice(0, 6)]).slice(0, 4);
  return picks.map((n) => ({ text: String(n), correct: n === v }));
}

export function genPreveja(rng, s) {
  const warm = warmup(rng, s);
  const op = rng.pick([...mutatingOps(s), ...readingOps(s)]);
  const valor = choose(rng, s, warm, op);
  const { steps } = applyOp(s, warm, op, valor);
  const cands = [];
  for (let k = 1; k < steps.length - 1; k += 1) {
    const a = steps[k];
    const b = steps[k + 1];
    if (a.fn !== b.fn || !b.line || b.line === 'sig' || b.crash || a.crash) continue;
    const text = codeLines(s, b.fn).find((l) => l.id === b.line)?.text;
    if (!text) continue;
    const before = observe(a);
    const after = observe(b);
    const changed = Object.keys(after).filter((key) => {
      const x = before[key];
      const y = after[key];
      if (!x || y.value === undefined || JSON.stringify(x.value) === JSON.stringify(y.value)) return false;
      if (y.kind === 'ptr' && y.value !== null && (b.list.freed.includes(y.value) || !b.list.nodes[y.value])) return false;
      return true;
    });
    if (changed.length) cands.push({ k, text, before, after, changed });
  }
  if (!cands.length) return null;
  // prefere perguntas sobre ponteiros/posições do que sobre contadores (qtd++), que são fáceis demais
  const rich = cands.filter((x) => x.changed.some((k) => x.after[k].kind !== 'int'));
  const c = rng.pick(rich.length && rng.next() < 0.75 ? rich : cands);
  const key = rng.pick(c.changed.flatMap((k) => (c.after[k].kind === 'int' ? [k] : [k, k, k])));
  const o = c.after[key];
  const b = steps[c.k + 1];
  const opts = previsaoOptions(rng, { ...o, key }, c.before, c.after, b);
  if (opts.length < 3) return null;
  const options = rng.shuffle(opts).map((x, i) => ({ id: 'abcd'[i], text: x.text, correct: x.correct }));
  const correct = options.find((x) => x.correct);
  const question = o.kind === 'ptr'
    ? `Depois de executar esta linha, para onde ${o.label} passa a apontar?`
    : `Depois de executar esta linha, qual será o valor de ${o.label}?`;
  return {
    type: 'preveja',
    structureId: s.id,
    call: label(op, valor),
    fn: b.fn,
    nextLine: b.line,
    nextText: c.text.trim(),
    before: stripFocus(steps[c.k]),
    after: b,
    prompt: question,
    options: options.map(({ id, text }) => ({ id, text })),
    correctId: correct.id,
    explain: b.message,
  };
}

// ---------- 2. em que posição cai? (tabelas hash) ----------

const homeOf = (v) => hashPos(typeof v === 'string' ? v.charCodeAt(0) : v, 11);

export function genPosicao(rng, s) {
  if (!isHash(s)) return null;
  const insert = s.buttons.withValue[0];
  let state = initialState(s);
  for (let i = rng.int(1, 3); i > 0; i -= 1) state = applyOp(s, state, insert, randomValue(s, rng)).list;
  const home = new Set(state.slots.map((v, i) => (v !== null && v !== undefined ? i : -1)));
  let v;
  for (let tries = 0; tries < 60; tries += 1) {
    v = randomValue(s, rng);
    if (s.input === 'char' || home.has(homeOf(v)) || rng.next() < 0.15) {
      const after = applyOp(s, state, insert, v).list;
      const changed = after.slots.map((x, i) => (x !== state.slots[i] ? i : -1)).filter((i) => i >= 0);
      if (changed.length === 1) {
        const idx = changed[0];
        const h = homeOf(v);
        const m = state;
        let explain;
        if (m.type === 'hashChain') {
          explain = `${v} % 11 = ${h}. Na hash encadeada o nó entra no início da lista da posição ${h}, mesmo que ela já tenha nós.`;
        } else if (m.type === 'hashChar') {
          explain = `'${v}' vale ${v.charCodeAt(0)} em ASCII e ${v.charCodeAt(0)} % 11 = ${h}. Sem colisão, o caractere vai direto para a posição ${h}.`;
        } else {
          const seq = [];
          for (let i = 0; i < 11; i += 1) {
            const n = sondagemPos(m.strategy, h, v, i, 11);
            const busy = m.slots[n] !== null && m.slots[n] !== REM;
            seq.push(`i=${i}: posição ${n} (${busy ? 'ocupada' : 'livre'})`);
            if (!busy) break;
          }
          explain = `${v} % 11 = ${h}. ${seq.join(' → ')}.`;
        }
        const formula = {
          hashChain: 'posição = valor % 11 (a colisão não desloca: o nó entra na lista da posição).',
          hashChar: "posição = código ASCII do char % 11.",
        }[m.type] ?? {
          linear: 'posição = (pos + i) % 11, com pos = valor % 11, e i = 0, 1, 2...',
          quad: 'posição = (pos + 2*i + 5*i*i) % 11, com pos = valor % 11 (fórmula dos slides).',
          duplo: 'posição = (pos + i*H2) % 11, com pos = valor % 11 e H2 = (valor % 10) + 1.',
        }[m.strategy];
        return {
          type: 'posicao',
          structureId: s.id,
          prompt: `Em qual posição do vetor ${typeof v === 'string' ? `o char '${v}'` : `o valor ${v}`} será inserido?`,
          formula,
          slots: Array.from({ length: 11 }, (_, i) => slotDisplay(m, i)),
          value: v,
          correct: idx,
          explain,
        };
      }
    }
  }
  return null;
}

// ---------- 3. qual operação gerou isto? ----------

export function genOperacao(rng, s) {
  const state = warmup(rng, s);
  const before = contents(s, state);
  const ops = mutatingOps(s);
  const op = rng.pick(ops);
  const valor = choose(rng, s, state, op);
  const r = applyOp(s, state, op, valor);
  const after = contents(s, r.list);
  if (sameContents(before, after)) return null;
  const seen = new Set([label(op, valor)]);
  const wrong = [];
  rng.shuffle(ops.flatMap((o) => (needsValue(s, o) ? [[o, valor ?? randomValue(s, rng)], [o, randomValue(s, rng)]] : [[o, undefined]]))).forEach(([o, v]) => {
    const text = label(o, v);
    if (seen.has(text) || wrong.length >= 3) return;
    const alt = contents(s, applyOp(s, state, o, v).list);
    if (sameContents(alt, after)) return;
    seen.add(text);
    wrong.push(text);
  });
  if (wrong.length < 2) return null;
  const options = rng.shuffle([label(op, valor), ...wrong]).map((text, i) => ({ id: 'abcd'[i], text }));
  return {
    type: 'operacao',
    structureId: s.id,
    prompt: 'Qual operação transformou a estrutura do "antes" no "depois"?',
    before,
    after,
    options,
    correctId: options.find((o) => o.text === label(op, valor)).id,
    explain: r.steps[0].message,
  };
}

// ---------- 4. chegue ao estado final ----------

export function genEstado(rng, s) {
  const start = initialState(s);
  const ops = mutatingOps(s);
  const k = rng.int(2, 3);
  let state = start;
  const solution = [];
  const steps = [];
  for (let i = 0; i < k; i += 1) {
    let done = false;
    for (let tries = 0; tries < 20 && !done; tries += 1) {
      const op = rng.pick(ops);
      const valor = choose(rng, s, state, op);
      const next = applyOp(s, state, op, valor).list;
      if (!next.destroyed && !sameContents(contents(s, next), contents(s, state))) {
        state = next;
        solution.push(label(op, valor));
        steps.push({ op, valor });
        done = true;
      }
    }
    if (!done) return null;
  }
  const target = contents(s, state);
  if (sameContents(target, contents(s, start))) return null;
  return {
    type: 'estado',
    structureId: s.id,
    prompt: `Deixe a estrutura exatamente como no alvo usando no máximo ${k} operações.`,
    start,
    target,
    limit: k,
    ops,
    solution: steps,
    explain: `Uma solução: ${solution.join(', ')}.`,
  };
}

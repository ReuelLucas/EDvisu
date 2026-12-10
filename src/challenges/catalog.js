// Ponte entre os desafios e o resto do EDvisu: criar estado inicial, aplicar uma operação e
// descrever o conteúdo de uma estrutura de forma comparável. Nada aqui desenha na tela.
import { STRUCTURES } from '../structures';
import { createList, traverse } from '../memoryModel';
import { REM, validMask } from '../arrayModel';

export const isHash = (s) => s.group === 'hash';

// operações que alteram o conteúdo (as demais só leem ou destroem)
const MUTATING = /^(insere|inserir|remov|push|pop|enqueue|dequeue)/;
export const mutatingOps = (s) => Object.keys(s.operations).filter((n) => MUTATING.test(n));
export const readingOps = (s) => Object.keys(s.operations).filter((n) => /^(busca|peek)/.test(n));
export const needsValue = (s, op) => Boolean(s.operations[op].needsValue);

export function initialState(s, empty = false) {
  return s.create ? s.create(empty) : createList(s.kind, empty ? [] : s.initialValues);
}

// aplica a operação e devolve { list (novo estado), steps }
export const applyOp = (s, state, op, valor) => s.operations[op].build(state, valor);

const slotText = (m, i) => {
  const v = m.slots[i];
  if (m.type === 'hashChain') {
    const out = [];
    for (let id = v; id; id = m.heap[id].prox) out.push(m.heap[id].valor);
    return out.length ? out.join(' → ') : 'NULL';
  }
  if (v === null || v === undefined) return 'VAZIO';
  if (v === REM) return 'REMOVIDO';
  return String(v);
};
export const slotDisplay = slotText;

// Conteúdo comparável da estrutura: { kind:'seq'|'slots', items:[texto...] }
export function contents(s, state) {
  if (state.destroyed || state.parts?.desc === 'none') return { kind: 'seq', items: ['(destruída)'] };
  if (s.view !== 'array') return { kind: 'seq', items: traverse(state).map((id) => String(state.nodes[id].valor)) };
  if (state.type === 'listaVet') return { kind: 'seq', items: state.dados.slice(0, state.fields.qtd).map(String) };
  if (state.type === 'pilhaVet') return { kind: 'seq', items: state.dados.slice(0, state.fields.topo).map(String) };
  if (state.type === 'filaVet') {
    const { inicio, qtd } = state.fields;
    return { kind: 'seq', items: Array.from({ length: qtd }, (_, k) => String(state.dados[(inicio + k) % state.max])) };
  }
  return { kind: 'slots', items: state.slots.map((_, i) => slotText(state, i)) };
}

export const sameContents = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// valores guardados agora (para escolher um valor que EXISTE em busca/remoção)
export function presentValues(s, state) {
  if (state.destroyed) return [];
  if (s.view !== 'array') return traverse(state).map((id) => state.nodes[id].valor);
  if (state.type === 'hashChain') return Object.values(state.heap).map((n) => n.valor);
  if (state.type === 'hashChar') return state.slots.filter((v) => v !== null);
  if (state.type === 'hashOpen') return state.slots.filter((v) => v !== null && v !== REM);
  return validMask(state).map((ok, i) => (ok ? state.dados[i] : null)).filter((v) => v !== null);
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
// valor aleatório no formato que a estrutura aceita (int, natural >= 0 ou 1 char)
export function randomValue(s, rng) {
  if (s.input === 'char') return rng.pick([...LETTERS]);
  if (s.input === 'natural') return rng.int(1, 60);
  return rng.int(5, 99);
}

export const structureById = (id) => STRUCTURES.find((s) => s.id === id);

// código C: linhas de uma função da listagem, sem comentários nem linhas em branco
export function codeLines(s, fn) {
  const all = s.listing.FUNCTIONS[fn] ?? [];
  return all.filter((l) => l.text.trim() !== '' && !l.text.trim().startsWith('//'));
}

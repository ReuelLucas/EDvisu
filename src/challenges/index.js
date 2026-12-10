// Gera uma "rodada" de desafios (perguntas prontas, com a resposta certa já calculada pelo motor do EDvisu).
import { STRUCTURES } from '../structures';
import { isHash } from './catalog';
import { genBug, genLacuna, genOrdenar } from './codeChallenges';
import { genEstado, genOperacao, genPosicao, genPreveja } from './stateChallenges';
import { makeRng, todayKey } from './rng';

export const TYPES = [
  { id: 'preveja', name: 'Preveja o próximo passo', blurb: 'O que a próxima linha vai fazer na memória?', gen: genPreveja },
  { id: 'posicao', name: 'Em que posição cai?', blurb: 'Clique na posição do vetor onde a chave vai parar (só tabelas hash).', gen: genPosicao, only: isHash },
  { id: 'lacuna', name: 'Complete a linha', blurb: 'Uma linha da função sumiu: escolha a certa entre a, b, c e d.', gen: genLacuna },
  { id: 'ordenar', name: 'Ordene as linhas', blurb: 'As linhas da função estão embaralhadas: coloque na ordem.', gen: genOrdenar },
  { id: 'bug', name: 'Ache o bug', blurb: 'Uma linha foi alterada: toque nela.', gen: genBug },
  { id: 'operacao', name: 'Qual operação foi?', blurb: 'Veja o antes e o depois e descubra a operação.', gen: genOperacao },
  { id: 'estado', name: 'Chegue ao estado final', blurb: 'Monte o estado alvo com poucas operações.', gen: genEstado },
];
export const typeById = (id) => TYPES.find((t) => t.id === id);

export const ROUND_SIZE = 5;

// Cria uma pergunta do tipo `type`. Alguns sorteios não rendem pergunta boa (ex.: nada mudou): sorteia de novo.
export function makeChallenge(type, rng, structures = STRUCTURES) {
  const t = typeById(type);
  const pool = t.only ? structures.filter(t.only) : structures;
  if (!pool.length) return null;
  for (let tries = 0; tries < 80; tries += 1) {
    const s = rng.pick(pool);
    try {
      const ch = t.gen(rng, s);
      if (ch) return ch;
    } catch (e) {
      // sorteio inválido para esta estrutura: tenta outro
    }
  }
  return null;
}

// tipo 'mix' = um de cada tipo, embaralhados (usado no desafio do dia)
export function makeRound({ type = 'mix', seed, structureIds = null, size = ROUND_SIZE }) {
  const rng = makeRng(seed ?? Math.floor(Math.random() * 2 ** 32));
  const structures = structureIds?.length ? STRUCTURES.filter((s) => structureIds.includes(s.id)) : STRUCTURES;
  const kinds = type === 'mix' ? rng.shuffle(TYPES.map((t) => t.id)).slice(0, size) : Array(size).fill(type);
  const out = [];
  kinds.forEach((k) => {
    const ch = makeChallenge(k, rng, structures) ?? makeChallenge(k, rng, STRUCTURES);
    if (ch) out.push(ch);
  });
  return out;
}

export const dailySeed = (date = new Date()) => `edvisu-${todayKey(date)}`;

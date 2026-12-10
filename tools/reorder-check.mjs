// Teste de mutação do C autoral das hashes: aplica CADA mutação que o modo Desafio usa como alternativa errada
// (ou como "bug") em cada linha, compila com gcc e compara o comportamento com o original em sequências aleatórias.
// Mutação cujo comportamento NÃO muda ("sobrevivente") é equivalente ao original: seria um falso "errado" no jogo.
// Uso (na raiz do projeto, precisa de gcc):  npx esbuild tools/mutation-check.mjs --bundle --platform=node --format=esm --outfile=/tmp/mut.mjs && node /tmp/mut.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STRUCTURES } from '../src/structures/index.js';
import { independent } from '../src/challenges/independence.js';

const dir = mkdtempSync(join(tmpdir(), 'edvisu-mut-'));
let seed = 7;
const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };

const VARIANTS = [
  { id: 'hash-linear', file: 'hash_linear', suf: 'SondagemLinear', kind: 'int' },
  { id: 'hash-quad', file: 'hash_quadratica', suf: 'SondagemQuadratica', kind: 'int' },
  { id: 'hash-duplo', file: 'hash_duplo', suf: 'DuploHash', kind: 'int' },
  { id: 'hash-encadeada', file: 'hash_encadeada', suf: 'Encadeada', kind: 'chain' },
  { id: 'hash', file: 'hash_char', suf: 'SemColisao', kind: 'char' },
];

const driver = (v) => {
  if (v.kind === 'int') return `
int main(){ Hash *ha = criaHash(11); char op[4]; int w;
  while (scanf("%3s %d", op, &w) == 2) { int out = -1, r;
    if (op[0]=='I') r = insereHash_${v.suf}(ha, w); else if (op[0]=='B') r = buscaHash_${v.suf}(ha, w, &out); else r = removeHash_${v.suf}(ha, w);
    printf("%d %d %d |", r, out, ha->qtd); for (int i = 0; i < ha->TABLE_SIZE; i++) printf(" %d", ha->itens[i]); printf("\\n"); }
  liberaHash(ha); return 0; }`;
  if (v.kind === 'chain') return `
int main(){ Hash *ha = criaHash(11); char op[4]; int w;
  while (scanf("%3s %d", op, &w) == 2) { int out = -1, r;
    if (op[0]=='I') r = insereHash_${v.suf}(ha, w); else if (op[0]=='B') r = buscaHash_${v.suf}(ha, w, &out); else r = removeHash_${v.suf}(ha, w);
    printf("%d %d %d |", r, out, ha->qtd);
    for (int i = 0; i < ha->TABLE_SIZE; i++) { printf(" ["); for (No *n = ha->itens[i]; n != NULL; n = n->prox) printf("%d,", n->valor); printf("]"); } printf("\\n"); }
  liberaHash(ha); return 0; }`;
  return `
int main(){ Hash *ha = criaHash(11); char op[4]; char w;
  while (scanf("%3s %c", op, &w) == 2) { char out = 0; int r;
    if (op[0]=='I') r = insereHash_SemColisao_Rejeita(ha, w); else if (op[0]=='S') r = insereHash_SemColisao_Sobrescreve(ha, w);
    else if (op[0]=='B') r = buscaHash_SemColisao(ha, w, &out); else r = removeHash_SemColisao(ha, w);
    printf("%d %d %d |", r, out, ha->qtd); for (int i = 0; i < ha->TABLE_SIZE; i++) printf(" %d", ha->itens[i]); printf("\\n"); }
  liberaHash(ha); return 0; }`;
};

const inputs = (v) => {
  const runs = [];
  for (let r = 0; r < 40; r += 1) {
    const cmds = [];
    for (let k = 0; k < 40; k += 1) {
      if (v.kind === 'char') cmds.push(`${'ISBR'[rnd(4)]} ${'abclmwxyz1'[rnd(10)]}`);
      else cmds.push(`${'IIIBBRR'[rnd(7)]} ${[0, 11, 22, 5, 16, 27, 38, 4, 15, 9, 20, 31, 42, 53, 64, 10, 21][rnd(17)]}`);
    }
    runs.push(cmds.join('\n') + '\n');
  }
  return runs;
};

const run = (bin, input) => {
  try {
    return execFileSync(bin, { input, timeout: 3000, stdio: ['pipe', 'pipe', 'ignore'] }).toString();
  } catch (e) {
    return `CRASH/TIMEOUT ${e.status ?? e.signal ?? ''}`;
  }
};


const stmt = (l) => /;\s*$/.test(l) && !/^\s*(return|break|continue)\b/.test(l) && !/^\s*(for|if|while|else)\b/.test(l);
const indent = (l) => l.match(/^\s*/)[0].length;
let total = 0; const ok = []; const unsound = []; const missed = []; let accepted = 0;
for (const v of VARIANTS) {
  const src = readFileSync(`tools/autoral/${v.file}.c`, 'utf8').split('\n');
  const s = STRUCTURES.find((x) => x.id === v.id);
  const chave = s.listing.FUNCTIONS.chaveDivisao.map((l) => l.text).join('\n');
  const build = (lines, tag) => {
    writeFileSync(join(dir, `${tag}.c`), `#include <stdio.h>\n#include <stdlib.h>\n${chave}\n${lines.join('\n')}\n${driver(v)}`);
    try { execFileSync('gcc', ['-w', '-O0', '-o', join(dir, tag), join(dir, `${tag}.c`)], { stdio: 'ignore' }); return join(dir, tag); } catch { return null; }
  };
  const base = build(src, 'base');
  const ins = inputs(v);
  const expected = ins.map((i) => run(base, i));
  for (let i = 1; i < src.length - 1; i += 1) {
    const [a1, b1] = [src[i], src[i + 1]];
    if (!stmt(a1) || !stmt(b1) || indent(a1) !== indent(b1) || a1.trim() === b1.trim()) continue;
    // a linha anterior não pode ser cabeçalho sem chaves (if/for/else sem {)
    if (/^\s*(if|for|while|else)\b[^{]*$/.test(src[i - 1])) continue;
    total += 1;
    const lines = [...src]; lines[i] = b1; lines[i + 1] = a1;
    const bin = build(lines, `s${total}`);
    const same = !!bin && ins.every((x, j) => run(bin, x) === expected[j]);
    const mine = independent(a1, b1);
    const tag = `${v.file}.c:${i + 1}-${i + 2}  ${a1.trim()}  <->  ${b1.trim()}`;
    if (mine) accepted += 1;
    if (mine && !same) unsound.push(tag);
    if (!mine && same) missed.push(tag);
  }
}
console.log(`${total} trocas de linhas vizinhas testadas com gcc; o jogo aceita ${accepted}`);
console.log(`ACEITAS MAS ERRADAS (bug do jogo): ${unsound.length}`); unsound.forEach((x) => console.log('  ', x));
console.log(`válidas que o jogo ainda recusa (conservador): ${missed.length}`); missed.forEach((x) => console.log('  ', x));
process.exit(unsound.length ? 1 : 0);

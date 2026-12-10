// Duas instruções simples de C são "independentes" quando trocá-las de lugar não muda o resultado.
// Análise propositalmente conservadora (na dúvida, DEPENDEM): só aceitamos como alternativa válida
// em "Ordene as linhas" uma troca que tenha certeza de ser inofensiva. Ver tools/reorder-check.mjs,
// que confere com gcc que toda troca aceita aqui de fato compila e se comporta igual.

const KEYWORDS = new Set(['int', 'long', 'char', 'float', 'double', 'unsigned', 'struct', 'sizeof', 'NULL', 'return', 'VAZIO', 'REMOVIDO']);
// funções sem efeito colateral (só calculam um número)
const PURE_CALL = /^(chave\w*|sondagem\w*|sizeof)$/;

export const isSimpleStatement = (t) => {
  const s = t.trim();
  return /;$/.test(s) && !/^(return|break|continue|goto)\b/.test(s) && !/^(for|if|while|else|do|switch|case)\b/.test(s) && !/[{}]/.test(s);
};

// caminho de acesso: base + campos (índices [..] são descartados: v[i] e v[j] contam como o mesmo caminho)
const parsePath = (expr) => {
  const m = /^\s*\(?\s*([A-Za-z_]\w*)((?:\s*(?:->|\.)\s*\w+|\s*\[[^\]]*\])*)\s*\)?\s*$/.exec(expr);
  if (!m) return null;
  const fields = [...m[2].matchAll(/(?:->|\.)\s*(\w+)/g)].map((x) => x[1]);
  return { base: m[1], fields };
};

const readsOf = (expr) => {
  const out = [];
  const re = /\b([A-Za-z_]\w*)((?:\s*(?:->|\.)\s*\w+)*)/g;
  let m;
  while ((m = re.exec(expr))) {
    const after = expr.slice(re.lastIndex).trimStart();
    if (KEYWORDS.has(m[1]) || after.startsWith('(')) continue;
    out.push({ base: m[1], fields: [...m[2].matchAll(/(?:->|\.)\s*(\w+)/g)].map((x) => x[1]) });
  }
  return out;
};

const calls = (expr) => [...expr.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]);

// { reads, writes, impure } ou null se não deu para entender a instrução
export function effects(text) {
  const s = text.trim().replace(/;$/, '');
  const impure = calls(s).some((c) => !PURE_CALL.test(c));
  const type = '(?:(?:unsigned\\s+)?(?:int|long|char|float|double)|struct\\s+\\w+|No)\\s*\\**\\s*';
  let m = new RegExp(`^(?:${type})?([^=]+?)\\s*(=|[-+*/%]=)\\s*(?!=)(.+)$`).exec(s);
  if (m && !/[=!<>]$/.test(m[1])) {
    const w = parsePath(m[1]);
    if (!w) return null;
    const reads = readsOf(m[3]);
    // índices e caminho do lado esquerdo também são lidos
    readsOf(m[1].replace(/^\s*\w+/, (b) => b)).forEach((r) => { if (r.fields.join() !== w.fields.join() || r.base !== w.base) reads.push(r); });
    if (m[2] !== '=') reads.push(w);
    const idx = [...m[1].matchAll(/\[([^\]]*)\]/g)].flatMap((x) => readsOf(x[1]));
    return { reads: [...reads, ...idx], writes: [w], impure };
  }
  m = /^(?:(\+\+|--)\s*(.+)|(.+?)\s*(\+\+|--))$/.exec(s);
  if (m) {
    const w = parsePath(m[2] ?? m[3]);
    if (!w) return null;
    return { reads: [w], writes: [w], impure };
  }
  return null;
}

// possível sobreposição: mesma variável com um caminho prefixo do outro, ou ponteiros diferentes
// apontando (talvez) para o mesmo nó com campos sobrepostos
const overlap = (a, b) => {
  const n = Math.min(a.fields.length, b.fields.length);
  const prefix = a.fields.slice(0, n).join('.') === b.fields.slice(0, n).join('.');
  if (a.base === b.base) return prefix;
  return a.fields.length > 0 && b.fields.length > 0 && prefix;
};

export function independent(ta, tb) {
  if (!isSimpleStatement(ta) || !isSimpleStatement(tb)) return false;
  const a = effects(ta);
  const b = effects(tb);
  if (!a || !b || a.impure || b.impure) return false;
  const clash = (w, others) => w.some((x) => others.some((y) => overlap(x, y)));
  if (clash(a.writes, [...b.reads, ...b.writes])) return false;
  if (clash(b.writes, [...a.reads, ...a.writes])) return false;
  return true;
}

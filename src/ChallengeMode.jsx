// Modo Desafio: perguntas geradas a partir das listagens e dos snapshots do EDvisu.
// Sem login: o progresso fica só no navegador (localStorage, ver challenges/storage.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrayVariablesPanel } from './ArrayView';
import { CodePanel, LocalsStrip, captionStyle, titleStyle } from './Panels';
import { SnapshotCanvas } from './SnapshotCanvas';
import { STRUCTURES } from './structures';
import { applyOp, contents, isHash, needsValue, sameContents, structureById } from './challenges/catalog';
import { ordenarVerdict } from './challenges/codeChallenges';
import { TYPES, dailySeed, makeRound, typeById, ROUND_SIZE } from './challenges/index';
import { todayKey } from './challenges/rng';
import { loadProgress, recordRound } from './challenges/storage';

const OK = '#16a34a';
const BAD = '#dc2626';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const card = { background: '#ffffff', borderWidth: 1, borderStyle: 'solid', borderColor: '#e5e7eb', borderRadius: 10, padding: 14, color: '#1f2937', textAlign: 'left' };
const btn = { padding: '8px 14px', borderWidth: 1, borderStyle: 'solid', borderColor: '#d1d5db', borderRadius: 8, background: '#ffffff', color: '#1f2937', fontSize: 14, cursor: 'pointer', textAlign: 'left' };
const primary = { ...btn, background: '#1d4ed8', borderColor: '#1d4ed8', color: '#ffffff', fontWeight: 600, textAlign: 'center' };
const mono = { fontFamily: MONO, fontSize: 13, lineHeight: '20px' };
const codeBox = { ...mono, background: '#f3f4f6', borderWidth: 1, borderStyle: 'solid', borderColor: '#e5e7eb', borderRadius: 8, padding: '8px 0', overflowX: 'auto' };

// ---------- peças pequenas ----------

function Choice({ letter, children, state, disabled, onClick, code }) {
  const colors = state === 'right' ? { borderColor: OK, background: '#f0fdf4' } : state === 'wrong' ? { borderColor: BAD, background: '#fef2f2' } : {};
  return (
    <button type="button" data-testid="choice" disabled={disabled} onClick={onClick} style={{ ...btn, ...(code ? mono : {}), ...colors, display: 'flex', gap: 10, alignItems: 'baseline', width: '100%', cursor: disabled ? 'default' : 'pointer' }}>
      <strong style={{ color: '#6b7280', minWidth: 16 }}>{letter})</strong>
      <span style={{ overflowWrap: 'anywhere' }}>{children}</span>
    </button>
  );
}

function CodeLines({ lines, onPick, mark, disabled }) {
  return (
    <div style={codeBox}>
      {lines.map((text, i) => {
        const m = mark?.(i);
        const style = {
          ...mono, display: 'block', width: '100%', whiteSpace: 'pre', textAlign: 'left', borderTop: 0, borderRight: 0, borderBottom: 0, borderLeft: `4px solid ${m ?? 'transparent'}`,
          background: m === OK ? '#f0fdf4' : m === BAD ? '#fef2f2' : 'transparent', padding: onPick ? '6px 10px' : '3px 10px', color: '#1f2937',
          cursor: onPick && !disabled ? 'pointer' : 'default', minHeight: 0,
        };
        return onPick ? (
          <button key={i} type="button" className="edv-line" data-testid="codeline" disabled={disabled} onClick={() => onPick(i)} style={style}>{text}</button>
        ) : (
          <div key={i} style={style}>{text}</div>
        );
      })}
    </div>
  );
}

// conteúdo da estrutura (antes/depois/alvo): sequência de caixas ou as 11 posições do vetor
function ContentsView({ c, label }) {
  const box = { ...mono, borderWidth: 1, borderStyle: 'solid', borderColor: '#9ca3af', borderRadius: 6, padding: '4px 10px', background: '#fff', minWidth: 28, textAlign: 'center' };
  return (
    <div>
      {label && <div style={{ ...captionStyle, margin: '0 0 4px', fontWeight: 600 }}>{label}</div>}
      {c.kind === 'slots' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 4 }}>
          {c.items.map((t, i) => (
            <div key={i} style={{ ...mono, fontSize: 12, borderWidth: 1, borderStyle: 'solid', borderColor: '#9ca3af', borderRadius: 6, background: '#fff', overflow: 'hidden' }}>
              <div style={{ background: '#f3f4f6', color: '#6b7280', padding: '1px 6px', fontSize: 11 }}>[{i}]</div>
              <div style={{ padding: '3px 6px', color: t === 'VAZIO' || t === 'NULL' ? '#9ca3af' : '#111827', fontWeight: t === 'VAZIO' || t === 'NULL' ? 400 : 700 }}>{t}</div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {c.items.length === 0 && <span style={{ ...captionStyle, margin: 0 }}>vazia</span>}
          {c.items.map((t, i) => (
            <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {i > 0 && <span style={{ color: '#9ca3af' }}>→</span>}
              <span style={box}>{t}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const optionState = (ch, answered, id) => {
  if (!answered) return undefined;
  if (id === ch.correctId) return 'right';
  return answered.picked === id ? 'wrong' : undefined;
};

// ---------- perguntas ----------

function Preveja({ ch, answered, onAnswer }) {
  const s = structureById(ch.structureId);
  const snap = answered ? ch.after : ch.before;
  const isArray = snap.view === 'array';
  return (
    <div className="edv-two">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
        <div style={card}>
          <div style={{ ...captionStyle, margin: '0 0 6px' }}>Estamos executando <code>{ch.call}</code> e a próxima linha é:</div>
          <div style={{ ...codeBox, padding: '6px 10px', background: '#fef3c7', borderColor: '#fcd34d' }}>{ch.nextText}</div>
          <p style={{ margin: '10px 0 0', fontWeight: 600, fontSize: 15 }}>{ch.prompt}</p>
        </div>
        <div style={{ display: 'grid', gap: 6 }}>
          {ch.options.map((o) => (
            <Choice key={o.id} letter={o.id} code state={optionState(ch, answered, o.id)} disabled={Boolean(answered)} onClick={() => onAnswer(o.id === ch.correctId, o.id)}>
              {o.text}
            </Choice>
          ))}
        </div>
        <div style={{ ...card, padding: 0, display: 'flex', flexDirection: 'column' }}>
          {!isArray && <LocalsStrip fn={snap.fn} vars={snap.vars} previousVars={null} />}
          <div style={{ position: 'relative', height: 340 }}>
            <div style={{ position: 'absolute', inset: 0 }}><SnapshotCanvas snapshot={snap} /></div>
          </div>
          <div style={{ ...captionStyle, margin: 0, padding: '6px 12px', borderTop: '1px solid #e5e7eb' }}>
            {answered ? 'Estado DEPOIS da linha.' : 'Estado ANTES da linha (ela ainda não executou).'}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
        <CodePanel listing={s.listing} fn={ch.fn} line={ch.nextLine} />
        {isArray && <ArrayVariablesPanel snapshot={snap} previous={null} cardStyle={card} titleStyle={titleStyle} captionStyle={captionStyle} />}
      </div>
    </div>
  );
}

function Posicao({ ch, answered, onAnswer }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={card}>
        <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>{ch.prompt}</p>
        <p style={{ ...captionStyle, margin: '6px 0 0' }}>Dica: {ch.formula}</p>
        {typeof ch.value === 'string' && <p style={{ ...captionStyle, margin: '4px 0 0' }}>ASCII: '{ch.value}' = {ch.value.charCodeAt(0)}</p>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(86px, 1fr))', gap: 6 }}>
        {ch.slots.map((t, i) => {
          const right = answered && i === ch.correct;
          const wrong = answered && answered.picked === i && i !== ch.correct;
          return (
            <button
              key={i}
              type="button"
              data-testid="slot"
              disabled={Boolean(answered)}
              onClick={() => onAnswer(i === ch.correct, i)}
              style={{ ...btn, ...mono, padding: 0, overflow: 'hidden', textAlign: 'center', borderColor: right ? OK : wrong ? BAD : '#9ca3af', background: right ? '#f0fdf4' : wrong ? '#fef2f2' : '#fff', cursor: answered ? 'default' : 'pointer' }}
            >
              <div style={{ background: '#f3f4f6', color: '#6b7280', fontSize: 11, padding: '2px 0' }}>[{i}]</div>
              <div style={{ padding: '8px 4px', fontSize: 12, fontWeight: t === 'VAZIO' || t === 'NULL' ? 400 : 700, color: t === 'VAZIO' || t === 'NULL' ? '#9ca3af' : '#111827' }}>{t}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Lacuna({ ch, answered, onAnswer }) {
  const s = structureById(ch.structureId);
  const shown = answered ? ch.lines.map((l, i) => (i === ch.blankIndex ? l.replace('/* ??? */', ch.original) : l)) : ch.lines;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={card}>
        <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>{ch.prompt}</p>
        <p style={{ ...captionStyle, margin: '4px 0 0' }}>{s.label}</p>
      </div>
      <CodeLines lines={shown} mark={(i) => (i === ch.blankIndex ? (answered ? OK : '#f59e0b') : undefined)} />
      <div style={{ display: 'grid', gap: 6 }}>
        {ch.options.map((o) => (
          <Choice key={o.id} letter={o.id} code state={optionState(ch, answered, o.id)} disabled={Boolean(answered)} onClick={() => onAnswer(o.id === ch.correctId, o.id)}>
            {o.text}
          </Choice>
        ))}
      </div>
    </div>
  );
}

function Bug({ ch, answered, onAnswer }) {
  const mark = (i) => {
    if (!answered) return undefined;
    if (i === ch.bugIndex) return BAD;
    return answered.picked === i ? '#f59e0b' : undefined;
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={card}><p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>{ch.prompt}</p></div>
      <CodeLines lines={ch.lines} mark={mark} disabled={Boolean(answered)} onPick={(i) => onAnswer(i === ch.bugIndex, i)} />
      {answered && <p style={{ ...captionStyle, margin: 0 }}>Em vermelho: a linha com erro. Em laranja: a que você escolheu, quando diferente.</p>}
    </div>
  );
}

function Ordenar({ ch, answered, onAnswer }) {
  const [picked, setPicked] = useState([]); // keys na ordem escolhida
  const left = ch.shuffled.filter((l) => !picked.includes(l.key));
  const textOf = (k) => ch.shuffled.find((l) => l.key === k).text;
  const done = picked.length === ch.shuffled.length;
  const check = () => {
    const v = ordenarVerdict(ch, picked);
    onAnswer(v.ok, picked, v.note);
  };
  const wrongAt = (i) => answered && !answered.correct && textOf(picked[i]) !== ch.expected[i];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={card}>
        <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>{ch.prompt}</p>
        <div style={{ ...codeBox, marginTop: 8, padding: '4px 10px', whiteSpace: 'pre' }}>{ch.signature}</div>
      </div>
      <div>
        <div style={{ ...captionStyle, margin: '0 0 4px' }}>Sua ordem (toque numa linha para tirá-la):</div>
        <div style={{ ...codeBox, minHeight: 40 }}>
          {picked.length === 0 && <div style={{ ...captionStyle, margin: 0, padding: '6px 10px' }}>nenhuma linha ainda</div>}
          {picked.map((k, i) => (
            <button
              key={k}
              type="button"
              className="edv-line"
              disabled={Boolean(answered)}
              onClick={() => setPicked((p) => p.filter((x) => x !== k))}
              style={{ ...mono, display: 'block', width: '100%', whiteSpace: 'pre', textAlign: 'left', borderTop: 0, borderRight: 0, borderBottom: 0, borderLeft: `4px solid ${answered ? (wrongAt(i) ? BAD : OK) : '#2563eb'}`, background: 'transparent', padding: '6px 10px', color: '#1f2937', cursor: answered ? 'default' : 'pointer', minHeight: 0 }}
            >
              {textOf(k)}
            </button>
          ))}
        </div>
      </div>
      {!answered && (
        <div>
          <div style={{ ...captionStyle, margin: '0 0 4px' }}>Linhas disponíveis:</div>
          <div style={{ ...codeBox, minHeight: 40 }}>
            {left.map((l) => (
              <button key={l.key} type="button" className="edv-line" data-testid="pool-line" onClick={() => setPicked((p) => [...p, l.key])} style={{ ...mono, display: 'block', width: '100%', whiteSpace: 'pre', textAlign: 'left', borderTop: 0, borderRight: 0, borderBottom: 0, borderLeft: '4px solid transparent', background: 'transparent', padding: '6px 10px', color: '#1f2937', cursor: 'pointer', minHeight: 0 }}>
                {l.text}
              </button>
            ))}
          </div>
        </div>
      )}
      {answered && (
        <div>
          <div style={{ ...captionStyle, margin: '0 0 4px' }}>Ordem correta:</div>
          <CodeLines lines={ch.expected} mark={() => OK} />
        </div>
      )}
      {!answered && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" data-testid="check" style={primary} disabled={!done} onClick={check}>Conferir</button>
          <button type="button" style={btn} onClick={() => setPicked([])} disabled={picked.length === 0}>Limpar</button>
        </div>
      )}
    </div>
  );
}

function Operacao({ ch, answered, onAnswer }) {
  const s = structureById(ch.structureId);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={card}>
        <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 15 }}>{ch.prompt}</p>
        <p style={{ ...captionStyle, margin: 0 }}>{s.label}</p>
      </div>
      <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <ContentsView c={ch.before} label="Antes" />
        <ContentsView c={ch.after} label="Depois" />
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        {ch.options.map((o) => (
          <Choice key={o.id} letter={o.id} code state={optionState(ch, answered, o.id)} disabled={Boolean(answered)} onClick={() => onAnswer(o.id === ch.correctId, o.id)}>
            {o.text}
          </Choice>
        ))}
      </div>
    </div>
  );
}

function Estado({ ch, answered, onAnswer }) {
  const s = structureById(ch.structureId);
  const isText = s.input === 'char';
  const isNatural = s.input === 'natural';
  const [stack, setStack] = useState([{ state: ch.start, label: 'início' }]);
  const [input, setInput] = useState(isText ? 'k' : '40');
  const cur = stack[stack.length - 1].state;
  const used = stack.length - 1;
  const parsed = isText ? input.trim() : input.trim() === '' ? Number.NaN : Number(input);
  const validInput = isText ? /^[A-Za-z0-9]$/.test(parsed) : Number.isInteger(parsed) && (!isNatural || parsed >= 0);
  const locked = Boolean(answered) || used >= ch.limit;

  const run = (op) => {
    if (locked) return;
    const valor = needsValue(s, op) ? parsed : undefined;
    const next = applyOp(s, cur, op, valor).list;
    const label = `${op}(${valor === undefined ? '' : isText ? `'${valor}'` : valor})`;
    setStack((st) => [...st, { state: next, label }]);
    const now = contents(s, next);
    if (sameContents(now, ch.target)) onAnswer(true, null);
    else if (used + 1 >= ch.limit) onAnswer(false, null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={card}>
        <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 15 }}>{ch.prompt}</p>
        <p style={{ ...captionStyle, margin: 0 }}>{s.label} · operações usadas: {used} de {ch.limit}</p>
      </div>
      <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ContentsView c={ch.target} label="Alvo" />
        <ContentsView c={contents(s, cur)} label="Agora" />
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {ch.ops.some((o) => needsValue(s, o)) && (
          <>
            <label htmlFor="estado-valor" style={{ fontSize: 13 }}>{isText ? 'char:' : 'valor:'}</label>
            <input
              id="estado-valor"
              type={isText ? 'text' : 'number'}
              maxLength={isText ? 1 : undefined}
              min={isNatural ? 0 : undefined}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              style={{ width: isText ? 52 : 76, padding: '6px 8px', borderWidth: 1, borderStyle: 'solid', borderColor: '#d1d5db', borderRadius: 6, color: '#1f2937', background: '#fff' }}
            />
          </>
        )}
        {ch.ops.map((op) => (
          <button key={op} type="button" data-testid="op" style={{ ...btn, ...mono, fontSize: 12, opacity: locked || (needsValue(s, op) && !validInput) ? 0.45 : 1 }} disabled={locked || (needsValue(s, op) && !validInput)} onClick={() => run(op)}>
            {op}
          </button>
        ))}
      </div>
      {stack.length > 1 && (
        <div style={{ ...captionStyle, margin: 0 }}>Feito até agora: {stack.slice(1).map((x) => x.label).join(' → ')}</div>
      )}
      {!answered && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={btn} disabled={used === 0} onClick={() => setStack((st) => st.slice(0, -1))}>Desfazer</button>
          <button type="button" style={btn} disabled={used === 0} onClick={() => setStack([{ state: ch.start, label: 'início' }])}>Recomeçar</button>
          <button type="button" data-testid="giveup" style={btn} onClick={() => onAnswer(false, null)}>Desistir (ver uma solução)</button>
        </div>
      )}
    </div>
  );
}

const QUESTIONS = { preveja: Preveja, posicao: Posicao, lacuna: Lacuna, bug: Bug, ordenar: Ordenar, operacao: Operacao, estado: Estado };

// ---------- telas ----------

function Menu({ progress, onStart }) {
  const allIds = STRUCTURES.map((s) => s.id);
  const [selected, setSelected] = useState(allIds); // estruturas que podem aparecer nas perguntas
  const today = todayKey();
  const doneToday = progress.daily?.date === today ? progress.daily : null;
  const ids = selected.length === allIds.length ? null : selected;
  const toggle = (id) => setSelected((cur) => (cur.includes(id) ? (cur.length > 1 ? cur.filter((x) => x !== id) : cur) : [...cur, id]));
  const presets = [
    ['Todas', allIds],
    ['Encadeadas (listas, pilha, fila)', STRUCTURES.filter((s) => s.group === 'encadeada').map((s) => s.id)],
    ['Em vetor', STRUCTURES.filter((s) => s.group === 'vetor' && !isHash(s)).map((s) => s.id)],
    ['Tabelas hash', STRUCTURES.filter(isHash).map((s) => s.id)],
  ].filter(([, list]) => list.length);
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const chip = (on) => ({ ...btn, padding: '6px 12px', fontSize: 13, background: on ? '#111827' : '#ffffff', color: on ? '#ffffff' : '#1f2937', borderColor: on ? '#111827' : '#d1d5db' });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 980 }}>
      <div>
        <h2 style={{ margin: '0 0 4px', fontSize: 22, color: '#111827', textAlign: 'left' }}>Modo Desafio</h2>
        <p style={{ ...captionStyle, margin: 0 }}>
          Rodadas de {ROUND_SIZE} perguntas sobre as estruturas e o código C. Sem login: o seu progresso fica só neste navegador.
        </p>
      </div>
      <div style={{ ...card, borderColor: '#93c5fd', background: '#eff6ff', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 240px' }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>Desafio do dia</div>
          <div style={{ ...captionStyle, margin: '2px 0 0' }}>
            {ROUND_SIZE} perguntas mistas, iguais para todos hoje ({today}). {doneToday ? `Você fez ${doneToday.score}/${doneToday.size} hoje.` : 'Ainda não feito hoje.'}
          </div>
        </div>
        <button type="button" style={primary} onClick={() => onStart({ type: 'mix', seed: dailySeed(), daily: true })}>
          {doneToday ? 'Refazer o do dia' : 'Jogar o do dia'}
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="structure-filter">
        <div style={{ fontSize: 14, fontWeight: 600 }}>
          Estruturas nas perguntas <span style={{ ...captionStyle, fontWeight: 400 }}>({selected.length} de {allIds.length}; vale para as rodadas por tipo, o desafio do dia é sempre misto)</span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {presets.map(([name, list]) => (
            <button key={name} type="button" data-testid="preset" onClick={() => setSelected(list)} aria-pressed={same(selected, list)} style={{ ...btn, padding: '6px 12px', fontSize: 13, fontWeight: 600, borderColor: same(selected, list) ? '#2563eb' : '#d1d5db', background: same(selected, list) ? '#eff6ff' : '#ffffff' }}>
              {name}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {STRUCTURES.map((st) => (
            <button key={st.id} type="button" data-testid="structure-chip" aria-pressed={selected.includes(st.id)} onClick={() => toggle(st.id)} style={chip(selected.includes(st.id))}>
              {st.label}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
        {TYPES.map((t) => {
          const disabled = Boolean(t.only) && ids && !STRUCTURES.filter((s) => ids.includes(s.id)).some(t.only);
          const best = progress.best[t.id];
          return (
            <button key={t.id} type="button" disabled={disabled} onClick={() => onStart({ type: t.id, structureIds: ids })} style={{ ...card, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{t.name}</div>
              <div style={{ ...captionStyle, margin: '4px 0 0' }}>{t.blurb}</div>
              <div style={{ ...captionStyle, margin: '6px 0 0', color: '#1d4ed8' }}>{best ? `Melhor: ${best.score}/${best.size}` : disabled ? 'Só para tabelas hash' : 'Ainda não jogado'}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch (e2) {
      return false;
    }
  }
}

function Result({ round, score, onAgain, onMenu }) {
  const [copied, setCopied] = useState(null);
  const size = round.items.length;
  const name = round.daily ? `Desafio do dia ${todayKey()}` : typeById(round.type).name;
  const text = `EDvisu · ${name} · ${score}/${size}`;
  const msg = score === size ? 'Perfeito!' : score >= size - 1 ? 'Quase perfeito.' : score >= Math.ceil(size / 2) ? 'Bom trabalho.' : 'Vale rever as estruturas no modo Explorar e tentar de novo.';
  return (
    <div style={{ ...card, maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontSize: 14, color: '#6b7280' }}>{name}</div>
      <div style={{ fontSize: 40, fontWeight: 700 }}>{score}/{size}</div>
      <div>{msg}</div>
      <div style={{ ...mono, background: '#f3f4f6', borderRadius: 8, padding: '8px 10px' }}>{text}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" style={primary} onClick={async () => setCopied((await copyText(text)) ? 'Copiado!' : 'Não consegui copiar: selecione o texto acima.')}>Copiar resultado</button>
        <button type="button" style={btn} onClick={onAgain}>Jogar de novo</button>
        <button type="button" style={btn} onClick={onMenu}>Menu</button>
      </div>
      {copied && <div style={{ ...captionStyle, margin: 0 }}>{copied}</div>}
    </div>
  );
}

function Play({ round, onFinish, onQuit }) {
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState(null); // { correct, picked }
  const [results, setResults] = useState([]); // acerto (true/false) de cada pergunta, pelo índice
  const total = round.items.length;
  const ch = round.items[index];
  const Question = QUESTIONS[ch.type];
  const score = results.filter(Boolean).length;

  // Só funções puras dentro dos setState: em modo dev o React as executa 2x (StrictMode),
  // e contar o ponto dentro delas dobrava a nota (6/5).
  const answer = (correct, picked, note) => {
    setAnswered((a) => a ?? { correct, picked, note });
    setResults((r) => {
      if (r[index] !== undefined) return r;
      const next = [...r];
      next[index] = correct;
      return next;
    });
  };
  const next = () => {
    if (index + 1 >= total) onFinish(score);
    else {
      setIndex(index + 1);
      setAnswered(null);
    }
  };
  const t = typeById(ch.type);
  const feedbackRef = useRef(null);
  // leva o resultado da resposta para a tela (no celular ele fica abaixo da dobra)
  useEffect(() => {
    if (answered) feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [answered]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 1100 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>Pergunta {index + 1} de {total}</strong>
        <span style={{ ...captionStyle, margin: 0 }}>{t.name} · acertos: {score}</span>
        <div style={{ flex: '1 1 120px', height: 6, background: '#e5e7eb', borderRadius: 3, minWidth: 80 }}>
          <div style={{ width: `${((index + (answered ? 1 : 0)) / total) * 100}%`, height: '100%', background: '#1d4ed8', borderRadius: 3 }} />
        </div>
        <button type="button" style={btn} onClick={onQuit}>Sair</button>
      </div>
      <Question key={index} ch={ch} answered={answered} onAnswer={answer} />
      {answered && (
        <div ref={feedbackRef} style={{ ...card, borderColor: answered.correct ? OK : BAD, background: answered.correct ? '#f0fdf4' : '#fef2f2' }}>
          <div style={{ fontWeight: 700, color: answered.correct ? OK : BAD }}>{answered.correct ? 'Correto!' : 'Não foi dessa vez.'}</div>
          <div style={{ marginTop: 4, fontSize: 14, lineHeight: 1.45 }}>{answered.note ?? ch.explain}</div>
          <div style={{ marginTop: 10 }}>
            <button type="button" data-testid="next" style={primary} onClick={next}>{index + 1 >= total ? 'Ver resultado' : 'Próxima'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ChallengeMode() {
  const [progress, setProgress] = useState(loadProgress);
  const [round, setRound] = useState(null); // { type, daily, items, structureIds }
  const [result, setResult] = useState(null); // pontuação da rodada que acabou
  const roundId = useRef(0);

  const start = useCallback(({ type, seed, daily = false, structureIds = null }) => {
    const items = makeRound({ type, seed, structureIds });
    setResult(null);
    roundId.current += 1;
    setRound({ id: roundId.current, type, daily, items, structureIds });
  }, []);

  const finish = (score) => {
    setProgress((p) => recordRound(p, { type: round.daily ? 'daily' : round.type, score, size: round.items.length, dayKey: round.daily ? todayKey() : null }));
    setResult(score);
  };

  if (!round) return <Menu progress={progress} onStart={start} />;
  if (round.items.length === 0) {
    return (
      <div style={card}>
        Não consegui gerar perguntas para essa combinação.
        <div style={{ marginTop: 8 }}><button type="button" style={btn} onClick={() => setRound(null)}>Voltar ao menu</button></div>
      </div>
    );
  }
  if (result !== null) {
    return (
      <Result
        round={round}
        score={result}
        onAgain={() => start({ type: round.type, structureIds: round.structureIds })}
        onMenu={() => { setRound(null); setResult(null); }}
      />
    );
  }
  return <Play key={round.id} round={round} onFinish={finish} onQuit={() => setRound(null)} />;
}

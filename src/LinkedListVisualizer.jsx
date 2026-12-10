import { useEffect, useState } from 'react';
import { ArrayVariablesPanel } from './ArrayView';
import { ChallengeMode } from './ChallengeMode';
import { SnapshotCanvas } from './SnapshotCanvas';
import { CodePanel, LocalsStrip, MemoryPanel, StructPanel, VariablesPanel, captionStyle, titleStyle } from './Panels';
import { GROUPS, STRUCTURES, getStructure } from './structures';
import { useStepper } from './useStepper';

const buttonStyle = {
  padding: '6px 12px',
  border: '1px solid #d1d5db',
  borderRadius: 6,
  background: '#ffffff',
  color: '#1f2937',
  fontSize: 13,
  cursor: 'pointer',
};
const disabledStyle = { opacity: 0.45, cursor: 'not-allowed' };
const cardStyle = { background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: 10 };
const cardStyleP = { ...cardStyle, padding: 12 };

const ANIMATIONS = `
.react-flow__node { transition: transform 0.45s ease; }
@keyframes edv-pop {
  0%   { transform: scale(0.2); box-shadow: 0 0 0 0 rgba(22,163,74,0.55); }
  55%  { transform: scale(1.35); box-shadow: 0 0 0 7px rgba(22,163,74,0.18); }
  100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(22,163,74,0); }
}
@keyframes edv-fade { from { opacity: 1; } to { opacity: 0.55; } }
.edv-born { animation: edv-pop 0.6s ease-out; }
.edv-died { animation: edv-fade 0.6s ease-out forwards; }

/* modo Desafio: pergunta + desenho à esquerda, código à direita */
.edv-two { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 12px; }

/* celular / tablet estreito: uma coluna que rola a página, em vez da grade fixa de 2 colunas */
@media (max-width: 900px) {
  .edv-root { position: static !important; display: block !important; min-height: 100svh; padding: 10px !important; overflow-x: hidden; }
  .edv-nav { flex-wrap: nowrap !important; overflow-x: auto; padding-bottom: 8px; margin-bottom: 10px; -webkit-overflow-scrolling: touch; }
  .edv-nav > *, .edv-nav button { flex: none; white-space: nowrap; }
  .edv-root button:not(.react-flow__controls-button):not(.edv-line) { min-height: 40px; padding: 8px 12px !important; }
  .edv-root input[type=number], .edv-root input[type=text] { font-size: 16px; min-height: 40px; box-sizing: border-box; }
  .edv-two { grid-template-columns: minmax(0, 1fr); }
  .edv-main { margin-bottom: 12px; }
  .edv-canvas { flex: none !important; height: 52vh; min-height: 320px; }
  .edv-scroll svg { min-width: 700px; }
  .edv-scroll { justify-content: flex-start !important; align-items: flex-start !important; -webkit-overflow-scrolling: touch; }
  .edv-stepper { flex-wrap: wrap; }
  .edv-stepper input[type=range] { flex: 1 1 100% !important; order: 5; }
  .edv-aside { overflow: visible !important; }
  .edv-iniciar { margin-left: 0 !important; }
}
`;

function Btn({ disabled, style, mono, ...props }) {
  return (
    <button
      type="button"
      disabled={disabled}
      style={{
        ...buttonStyle,
        ...(mono ? { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12 } : {}),
        ...(disabled ? disabledStyle : {}),
        ...style,
      }}
      {...props}
    />
  );
}

// Uma estrutura de dados completa: botões, desenho, passo a passo e painéis laterais.
function StructureView({ structure }) {
  const stepper = useStepper(structure);
  const { snapshot, previousSnapshot, index, total, isPlaying, next, prev } = stepper;
  // entrada: inteiro (padrão) ou um único char (tabelas hash de char)
  const isText = structure.input === 'char';
  const isNatural = structure.input === 'natural'; // inteiro >= 0 (hashes de sondagem: -1 e -2 são marcações)
  const [input, setInput] = useState(isText ? 'l' : '60');
  const [startEmpty, setStartEmpty] = useState(false);
  const restart = (empty) => {
    setStartEmpty(empty);
    stepper.reset(empty);
  };

  // estruturas de char recebem 1 letra ou dígito; as demais, um inteiro
  const parsed = isText ? input.trim() : input.trim() === '' ? Number.NaN : Number(input);
  const validInput = isText ? /^[A-Za-z0-9]$/.test(parsed) : Number.isInteger(parsed) && (!isNatural || parsed >= 0);
  const stepping = total > 1;
  const { listing } = structure;
  const hasValueButtons = structure.buttons.withValue.length > 0;
  const isArray = structure.view === 'array';
  // criaHash e similares só fazem sentido com a estrutura destruída; as demais, só com ela viva
  const blocked = (name) => (structure.operations[name].onlyWhenDestroyed ? !stepper.destroyed : stepper.destroyed);

  // Setas ← → navegam pelos passos (exceto quando o foco está num campo de entrada)
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.target.tagName === 'INPUT') return;
      if (event.key === 'ArrowRight') next();
      if (event.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [next, prev]);

  return (
    <>
      <main className="edv-main" style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {hasValueButtons && (
            <>
              <label htmlFor="valor" style={{ fontSize: 13 }}>
                {isText ? 'char:' : 'valor:'}
              </label>
              <input
                id="valor"
                type={isText ? 'text' : 'number'}
                maxLength={isText ? 1 : undefined}
                min={isNatural ? 0 : undefined}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                style={{ width: isText ? 52 : 70, padding: '6px 8px', border: '1px solid #d1d5db', borderRadius: 6, color: '#1f2937', background: '#fff' }}
              />
              {structure.buttons.withValue.map((name) => (
                <Btn key={name} mono disabled={!validInput || blocked(name)} onClick={() => stepper.run(name, parsed)}>
                  {name}
                </Btn>
              ))}
              <span style={{ width: 1, alignSelf: 'stretch', background: '#d1d5db', margin: '0 4px' }} />
            </>
          )}
          {structure.buttons.without.map((name) => (
            <Btn key={name} mono disabled={blocked(name)} onClick={() => stepper.run(name)}>
              {name}
            </Btn>
          ))}
          <span className="edv-iniciar" style={{ marginLeft: 'auto', fontSize: 13 }}>Iniciar:</span>
          <Btn onClick={() => restart(false)} style={startEmpty ? undefined : { outline: '2px solid #2563eb' }}>
            com valores
          </Btn>
          <Btn onClick={() => restart(true)} style={startEmpty ? { outline: '2px solid #2563eb' } : undefined}>
            vazia
          </Btn>
          <Btn onClick={() => stepper.reset(startEmpty)}>Reiniciar</Btn>
        </div>

        <div className="edv-canvas" style={{ ...cardStyle, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {!isArray && <LocalsStrip fn={snapshot.fn} vars={snapshot.vars} previousVars={previousSnapshot?.vars ?? null} />}
          <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
            <div style={{ position: 'absolute', inset: 0 }}>
              <SnapshotCanvas snapshot={snapshot} />
            </div>
          </div>
        </div>

        {/* A cada passo: a explicação do que a linha em execução faz (o código fica no painel lateral) */}
        <div
          style={{
            ...cardStyle,
            padding: '10px 12px',
            fontSize: 14,
            lineHeight: 1.45,
            ...(snapshot.crash ? { borderColor: '#dc2626', background: '#fef2f2' } : {}),
          }}
        >
          {stepping && (
            <div style={{ fontSize: 11, fontWeight: 700, color: snapshot.crash ? '#dc2626' : '#6b7280', marginBottom: 4 }}>
              PASSO {index + 1} DE {total}
              {snapshot.crash ? ' · FALHA DE SEGMENTAÇÃO' : ''}
            </div>
          )}
          {snapshot.message}
          {!stepping && structure.initialNote && <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>{structure.initialNote}</div>}
          {!stepping && structure.limitation && <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>{structure.limitation}</div>}
        </div>

        <div className="edv-stepper" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Btn disabled={!stepping || index === 0} onClick={prev}>
            ◀ Voltar
          </Btn>
          <Btn disabled={!stepping} onClick={stepper.togglePlay}>
            {isPlaying ? '⏸ Pausar' : '▶ Reproduzir'}
          </Btn>
          <Btn disabled={!stepping || index >= total - 1} onClick={next}>
            Avançar ▶
          </Btn>
          <input
            type="range"
            min={0}
            max={Math.max(total - 1, 0)}
            value={index}
            disabled={!stepping}
            onChange={(e) => stepper.goTo(Number(e.target.value))}
            style={{ flex: 1 }}
          />
        </div>
      </main>

      <aside className="edv-aside" style={{ display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', minHeight: 0 }}>
        <CodePanel listing={listing} fn={snapshot.fn} line={snapshot.line} />
        {isArray ? (
          <ArrayVariablesPanel snapshot={snapshot} previous={previousSnapshot} cardStyle={cardStyleP} titleStyle={titleStyle} captionStyle={captionStyle} />
        ) : (
          <>
            <VariablesPanel
              vars={snapshot.vars}
              previousVars={previousSnapshot?.vars ?? null}
              list={snapshot.list}
              ghosts={snapshot.ghosts}
              previousList={previousSnapshot?.list ?? null}
            />
            <MemoryPanel list={snapshot.list} ghosts={snapshot.ghosts} previousList={previousSnapshot?.list ?? null} />
          </>
        )}
        <StructPanel structure={structure} />
      </aside>
    </>
  );
}

export function LinkedListVisualizer() {
  const [structureId, setStructureId] = useState(STRUCTURES[0].id);
  const [mode, setMode] = useState('explorar'); // 'explorar' (passo a passo) ou 'desafio' (jogos)
  const structure = getStructure(structureId);

  return (
    <div
      className="edv-root"
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 400px',
        gridTemplateRows: 'auto minmax(0, 1fr)',
        gap: 12,
        padding: 16,
        // ocupa a janela inteira, ignorando limites de largura/margem do #root do template do Vite
        position: 'fixed',
        inset: 0,
        boxSizing: 'border-box',
        background: '#f9fafb',
        color: '#1f2937',
        textAlign: 'left',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <style>{ANIMATIONS}</style>

      {/* seletor de estrutura: cada uma traz o seu código C e as suas funções */}
      <nav className="edv-nav" style={{ gridColumn: '1 / -1', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }} aria-label="Estruturas de dados">
        <strong style={{ fontSize: 14, marginRight: 8 }}>EDvisu</strong>
        <span style={{ display: 'inline-flex', gap: 4, marginRight: 10 }} role="group" aria-label="Modo">
          {[['explorar', 'Explorar'], ['desafio', 'Desafio']].map(([id, text]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              style={{
                ...buttonStyle,
                ...(mode === id ? { background: '#111827', color: '#fff', border: '1px solid #111827', fontWeight: 600 } : {}),
              }}
            >
              {text}
            </button>
          ))}
        </span>
        {mode === 'explorar' && GROUPS.map((g) => (
          <span key={g.id} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginRight: 10 }}>
            <span style={{ fontSize: 11, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.4 }}>{g.label}</span>
            {STRUCTURES.filter((s) => s.group === g.id).map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={s.id === structureId}
                onClick={() => setStructureId(s.id)}
                style={{
                  ...buttonStyle,
                  ...(s.id === structureId ? { background: '#1d4ed8', color: '#fff', borderColor: '#1d4ed8', fontWeight: 600 } : {}),
                }}
              >
                {s.label}
              </button>
            ))}
          </span>
        ))}
      </nav>

      {mode === 'explorar' ? (
        <StructureView key={structure.id} structure={structure} />
      ) : (
        <div className="edv-challenge" style={{ gridColumn: '1 / -1', overflowY: 'auto', minHeight: 0, paddingBottom: 16 }}>
          <ChallengeMode />
        </div>
      )}
    </div>
  );
}

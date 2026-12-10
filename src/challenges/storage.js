// Progresso só no navegador (localStorage), sem login e sem servidor.
// Tudo em try/catch: o localStorage pode falhar (aba anônima, dados bloqueados) e o jogo precisa funcionar sem ele.
const KEY = 'edvisu:desafios:v1';
const EMPTY = { best: {}, rounds: 0, daily: null };

export function loadProgress() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object') return { ...EMPTY, ...raw, best: { ...(raw.best ?? {}) } };
  } catch (e) {
    // sem armazenamento: segue sem salvar
  }
  return { ...EMPTY, best: {} };
}

export function saveProgress(progress) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(progress));
  } catch (e) {
    // ignora
  }
}

// registra o fim de uma rodada: melhor placar por tipo e o desafio do dia
export function recordRound(progress, { type, score, size, dayKey = null }) {
  const best = { ...progress.best };
  if ((best[type]?.score ?? -1) < score) best[type] = { score, size };
  const daily = dayKey ? { date: dayKey, score, size } : progress.daily;
  const next = { ...progress, best, rounds: progress.rounds + 1, daily };
  saveProgress(next);
  return next;
}

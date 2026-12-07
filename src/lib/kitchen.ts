// Regras do modo cozinha, espelhadas no nativo (Kitchen.kt): mudar uma exige mudar a outra.

export type KStep = {
  id: string;
  /** Tempo decorrido em que a etapa bate. */
  atMs: number;
  label: string;
  /** > 0: repete a cada tantos ms depois de [atMs]. */
  everyMs?: number;
  /** Criada pelo "Adiar 1 min" da notificação. */
  snoozed?: boolean;
};

export type KWatch = {
  id: string;
  tab: string;
  /** Só para a notificação nativa. */
  tabName?: string;
  name: string;
  running: boolean;
  /** Epoch do início da corrida atual. */
  since: number;
  accMs: number;
  steps: KStep[];
  /** Ocorrências (tempo decorrido) que já receberam OK. */
  acked: number[];
  voice: boolean;
  /** Falso só vibra. Ausente = true (salvos antes da opção). */
  sound?: boolean;
  /** 0 = automático. */
  warnMs: number;
  createdAt: number;
  /** Início da rodada desde o último zero, para o histórico. */
  startedAt?: number;
};

export type WatchStatus = 'ready' | 'running' | 'paused';

export const statusOf = (w: KWatch): WatchStatus => (w.running ? 'running' : w.accMs > 0 ? 'paused' : 'ready');

/** Quanto a etapa batida fica vermelha e tocando sem OK. */
export const ALERT_WINDOW_MS = 60_000;

export const elapsedOf = (w: Pick<KWatch, 'running' | 'since' | 'accMs'>, now = Date.now()) =>
  w.accMs + (w.running ? Math.max(0, now - w.since) : 0);

function nextAfter(s: KStep, e: number): number | null {
  if (s.atMs > e) return s.atMs;
  if (!s.everyMs || s.everyMs <= 0) return null;
  return s.atMs + (Math.floor((e - s.atMs) / s.everyMs) + 1) * s.everyMs;
}

function lastUpTo(s: KStep, e: number): number | null {
  if (s.atMs > e) return null;
  if (!s.everyMs || s.everyMs <= 0) return s.atMs;
  return s.atMs + Math.floor((e - s.atMs) / s.everyMs) * s.everyMs;
}

const hits = (s: KStep, at: number) => s.atMs === at || (!!s.everyMs && at > s.atMs && (at - s.atMs) % s.everyMs === 0);

export type Occ = { atMs: number; label: string };

function occAt(steps: KStep[], at: number | null): Occ | null {
  if (at == null) return null;
  const labels = [...new Set(steps.filter((s) => hits(s, at)).map((s) => s.label))];
  return { atMs: at, label: labels.join(' e ') };
}

const min = (xs: (number | null)[]) => xs.reduce<number | null>((a, x) => (x == null ? a : a == null ? x : Math.min(a, x)), null);
const max = (xs: (number | null)[]) => xs.reduce<number | null>((a, x) => (x == null ? a : a == null ? x : Math.max(a, x)), null);

export const nextOcc = (w: KWatch, e: number) => occAt(w.steps, min(w.steps.map((s) => nextAfter(s, e))));
export const lastOcc = (w: KWatch, e: number) => occAt(w.steps, max(w.steps.map((s) => lastUpTo(s, e))));

export type Phase = {
  elapsed: number;
  mode: 'normal' | 'yellow' | 'red';
  alert: Occ | null;
  next: Occ | null;
  /** Progresso (0..1) da etapa anterior até a próxima. */
  progress: number;
  done: boolean;
};

export function warnWindow(w: KWatch, prevAt: number, nextAt: number) {
  if (w.warnMs > 0) return w.warnMs;
  return Math.max(10_000, Math.min(30_000, 0.25 * (nextAt - prevAt)));
}

export function phaseOf(w: KWatch, now = Date.now()): Phase {
  const e = elapsedOf(w, now);
  const last = lastOcc(w, e);
  const next = nextOcc(w, e);
  const prevAt = last?.atMs ?? 0;
  const yellow = !!next && w.running && next.atMs - e <= warnWindow(w, prevAt, next.atMs);
  // o amarelo da próxima etapa encurta o vermelho da anterior
  // pausado não toca (o nativo encerra o aviso), então também não fica vermelho parado
  const red = !yellow && w.running && !!last && e - last.atMs < ALERT_WINDOW_MS && !w.acked.includes(last.atMs);
  return {
    elapsed: e,
    mode: red ? 'red' : yellow ? 'yellow' : 'normal',
    alert: red ? last : null,
    next,
    progress: next ? Math.min(1, Math.max(0, (e - prevAt) / (next.atMs - prevAt))) : 1,
    done: !next && !red,
  };
}

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const ss = String(sec).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Arredonda para cima: não mostra 0:00 antes de bater. */
export const fmtLeft = (ms: number) => fmtClock(Math.ceil(ms / 1000) * 1000);

/** Como no teclado do timer: "430" = 4:30. */
export function digitsToMs(d: string): number {
  const p = d.replace(/\D/g, '').slice(-6).padStart(6, '0');
  return (Number(p.slice(0, 2)) * 3600 + Number(p.slice(2, 4)) * 60 + Number(p.slice(4, 6))) * 1000;
}

export function msToDigits(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h}${String(m).padStart(2, '0')}${String(sec).padStart(2, '0')}`.replace(/^0+/, '');
}

export function fmtDigits(d: string): string {
  const p = d.replace(/\D/g, '').slice(-6);
  if (!p) return '';
  const pad = p.padStart(6, '0');
  const h = Number(pad.slice(0, 2)), m = Number(pad.slice(2, 4)), s = pad.slice(4, 6);
  return h ? `${h}:${pad.slice(2, 4)}:${s}` : `${m}:${s}`;
}

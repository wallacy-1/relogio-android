// Regras do modo academia, espelhadas no nativo (Gym.kt): mudar uma exige mudar a outra.

import { ALERT_WINDOW_MS } from './kitchen';

export type GymState = {
  active: boolean;
  startedAt: number;
  /** Séries feitas em cada exercício; o último é o atual. */
  sets: number[];
  restMs: number;
  phase: 'set' | 'rest';
  /** Epoch do início da série ou do descanso atual. */
  phaseAt: number;
  restEndsAt: number;
  restSumMs: number;
  restCount: number;
  /** Quem escreveu por último (app ou notificação) vence na sincronização. */
  updatedAt: number;
};

export const REST_OPTIONS = [60_000, 90_000, 120_000, 180_000];
export const WARN_MS = 10_000;

export const IDLE: GymState = {
  active: false,
  startedAt: 0,
  sets: [0],
  restMs: 90_000,
  phase: 'set',
  phaseAt: 0,
  restEndsAt: 0,
  restSumMs: 0,
  restCount: 0,
  updatedAt: 0,
};

export type GymPhase =
  | { mode: 'idle' }
  | { mode: 'set'; setMs: number }
  | { mode: 'rest'; leftMs: number; warn: boolean }
  | { mode: 'red'; overMs: number };

/** Sem OK, o vermelho some depois da janela e a série conta desde o fim do descanso. */
export function gymPhase(g: GymState, now = Date.now()): GymPhase {
  if (!g.active) return { mode: 'idle' };
  if (g.phase === 'rest') {
    if (now < g.restEndsAt) return { mode: 'rest', leftMs: g.restEndsAt - now, warn: g.restEndsAt - now <= WARN_MS };
    if (now - g.restEndsAt < ALERT_WINDOW_MS) return { mode: 'red', overMs: now - g.restEndsAt };
    return { mode: 'set', setMs: now - g.restEndsAt };
  }
  return { mode: 'set', setMs: Math.max(0, now - g.phaseAt) };
}

/** Descanso que de fato aconteceu: depois da janela do vermelho, vale só até o fim previsto. */
export function restTaken(g: GymState, now = Date.now()) {
  if (g.phase !== 'rest') return 0;
  const end = now - g.restEndsAt >= ALERT_WINDOW_MS ? g.restEndsAt : now;
  return Math.max(0, end - g.phaseAt);
}

export const totalSets = (g: GymState) => g.sets.reduce((a, b) => a + b, 0);

export const setsWord = (n: number) => (n === 1 ? 'série' : 'séries');

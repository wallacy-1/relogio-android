import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { IDLE, restTaken, totalSets, type GymState } from '@/lib/gym';
import ClockNative from '@/lib/native';

import { useHistory } from './history';

export type GymSummary = { elapsedMs: number; sets: number[]; avgRestMs: number };

type GymStore = GymState & {
  start: () => void;
  done: () => void;
  skipRest: () => void;
  undo: () => void;
  nextExercise: () => void;
  setRest: (ms: number) => void;
  end: () => GymSummary;
  pull: () => void;
};

const pick = (s: GymStore): GymState => ({
  active: s.active,
  startedAt: s.startedAt,
  sets: s.sets,
  restMs: s.restMs,
  phase: s.phase,
  phaseAt: s.phaseAt,
  restEndsAt: s.restEndsAt,
  restSumMs: s.restSumMs,
  restCount: s.restCount,
  updatedAt: s.updatedAt,
});

const bump = (sets: number[], d: number) => [...sets.slice(0, -1), Math.max(0, sets[sets.length - 1] + d)];

export const useGym = create<GymStore>()(
  persist(
    (set, get) => {
      const write = (patch: Partial<GymState>) => {
        set({ ...patch, updatedAt: Date.now() });
        ClockNative?.setGym(JSON.stringify(pick(get())));
      };
      const leaveRest = (now: number): Partial<GymState> => {
        const g = get();
        if (g.phase !== 'rest') return {};
        return { restSumMs: g.restSumMs + restTaken(g, now), restCount: g.restCount + 1 };
      };
      return {
        ...IDLE,
        start: () => {
          const now = Date.now();
          write({ ...IDLE, restMs: get().restMs, active: true, startedAt: now, phaseAt: now });
        },
        done: () => {
          const now = Date.now();
          write({ ...leaveRest(now), sets: bump(get().sets, 1), phase: 'rest', phaseAt: now, restEndsAt: now + get().restMs });
        },
        skipRest: () => {
          const now = Date.now();
          if (get().phase === 'rest') write({ ...leaveRest(now), phase: 'set', phaseAt: now });
        },
        undo: () => {
          const g = get();
          write({ sets: bump(g.sets, -1), ...(g.phase === 'rest' ? { phase: 'set', phaseAt: Date.now() } : {}) });
        },
        nextExercise: () => {
          const g = get();
          if (g.sets[g.sets.length - 1] > 0) write({ sets: [...g.sets, 0] });
        },
        setRest: (ms) => {
          const g = get();
          const now = Date.now();
          const resting = g.phase === 'rest' && now < g.restEndsAt;
          write({ restMs: ms, ...(resting ? { restEndsAt: Math.max(now + 1000, g.phaseAt + ms) } : {}) });
        },
        end: () => {
          const g = get();
          const now = Date.now();
          const summary: GymSummary = {
            elapsedMs: now - g.startedAt,
            sets: g.sets.filter((n) => n > 0),
            avgRestMs: g.restCount ? g.restSumMs / g.restCount : 0,
          };
          if (totalSets(g) > 0) {
            useHistory.getState().add({ kind: 'stopwatch', at: now, label: 'Academia', elapsedMs: summary.elapsedMs, laps: 0, startedAt: g.startedAt, sets: summary.sets });
          }
          write({ ...IDLE, restMs: g.restMs });
          return summary;
        },
        pull: () => {
          const raw = ClockNative?.getGym();
          if (!raw) return;
          let native: GymState;
          try {
            native = { ...IDLE, ...JSON.parse(raw) };
          } catch {
            return;
          }
          // o mais recente vence; nativo vazio (app atualizado) recebe o estado do app
          if (native.updatedAt > get().updatedAt) set(native);
          else if (native.updatedAt < get().updatedAt) ClockNative?.setGym(JSON.stringify(pick(get())));
        },
      };
    },
    {
      name: 'gym',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => pick(s),
    },
  ),
);

export function useGymSync() {
  useEffect(() => {
    const pull = () => useGym.getState().pull();
    const unsubHydrate = useGym.persist.onFinishHydration(pull);
    if (useGym.persist.hasHydrated()) pull();
    const sub = ClockNative?.addListener('onGymChange', pull);
    const app = AppState.addEventListener('change', (s) => s === 'active' && pull());
    return () => {
      unsubHydrate();
      sub?.remove();
      app.remove();
    };
  }, []);
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { ALERT_WINDOW_MS, elapsedOf, lastOcc, type KStep, type KWatch } from '@/lib/kitchen';
import ClockNative from '@/lib/native';
import { uid } from '@/lib/time';

import { useHistory } from './history';

export type StopwatchMode = 'standard' | 'kitchen' | 'gym';

export type KTab = { id: string; name: string };

export type StepDraft = Omit<KStep, 'id' | 'snoozed'>;

/** Também é o formato de uma receita salva. */
export type WatchDraft = { name: string; steps: StepDraft[]; voice: boolean; warnMs: number; sound?: boolean };

export type Recipe = WatchDraft & { id: string };

const min = (m: number, s = 0) => (m * 60 + s) * 1000;

const FIRST_TAB: KTab = { id: 'tab-cozinha', name: 'Cozinha' };

const DEFAULT_RECIPES: Recipe[] = [
  { id: 'r-bife', name: 'Bife', voice: true, warnMs: 0, steps: [{ atMs: min(4), label: 'Virar' }, { atMs: min(8), label: 'Tirar do fogo' }] },
  { id: 'r-ovo', name: 'Ovo cozido', voice: true, warnMs: 0, steps: [{ atMs: min(6, 30), label: 'Gema mole' }, { atMs: min(9), label: 'Gema dura' }] },
  {
    id: 'r-arroz', name: 'Arroz', voice: true, warnMs: 0,
    steps: [{ atMs: min(12), label: 'Conferir a água' }, { atMs: min(18), label: 'Desligar o fogo' }, { atMs: min(23), label: 'Soltar com garfo' }],
  },
  { id: 'r-macarrao', name: 'Macarrão', voice: true, warnMs: 0, steps: [{ atMs: min(8), label: 'Provar' }, { atMs: min(10), label: 'Escorrer' }] },
  { id: 'r-risoto', name: 'Risoto', voice: true, warnMs: 0, steps: [{ atMs: min(2), everyMs: min(2), label: 'Mexer' }, { atMs: min(18), label: 'Provar' }] },
];

type KitchenState = {
  mode: StopwatchMode;
  tabs: KTab[];
  activeTab: string;
  watches: KWatch[];
  recipes: Recipe[];
  lastRemoved: KWatch | null;
  setMode: (m: StopwatchMode) => void;
  setTab: (id: string) => void;
  addTab: (name: string, copyFrom?: string) => string;
  renameTab: (id: string, name: string) => void;
  duplicateTab: (id: string) => void;
  moveTab: (id: string, dir: -1 | 1) => void;
  removeTab: (id: string) => void;
  resetTab: (id: string) => void;
  create: (draft: WatchDraft, alreadyMs: number, start: boolean) => string;
  update: (id: string, draft: WatchDraft, adjustMs: number) => void;
  toggle: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
  undoRemove: () => void;
  ack: (id: string, occ: number) => void;
  saveRecipe: (draft: WatchDraft) => void;
  deleteRecipe: (id: string) => void;
  pull: () => void;
};

function cleanSteps(steps: (StepDraft | KStep)[]): KStep[] {
  return steps
    .filter((s) => s.atMs > 0)
    .map((s) => ({
      ...s,
      id: 'id' in s && typeof s.id === 'string' && s.id ? s.id : uid(),
      label: s.label.trim() || 'Etapa',
      everyMs: s.everyMs && s.everyMs > 0 ? s.everyMs : undefined,
    }))
    .sort((a, b) => a.atMs - b.atMs);
}

/** Só interessam OKs de avisos que ainda podem estar na tela. */
const pruneAcked = (w: KWatch) => {
  const floor = elapsedOf(w) - 2 * ALERT_WINDOW_MS;
  return w.acked.filter((a) => a >= floor);
};

/** As etapas avulsas do "Adiar 1 min" eram só daquela rodada. */
const zeroed = (w: KWatch): KWatch => ({
  ...w,
  running: false,
  since: 0,
  accMs: 0,
  acked: [],
  startedAt: undefined,
  steps: w.steps.filter((s) => !s.snoozed),
});

function logRound(w: KWatch) {
  const e = elapsedOf(w);
  if (e <= 0) return;
  useHistory.getState().add({ kind: 'stopwatch', at: Date.now(), label: w.name, elapsedMs: e, laps: 0, startedAt: w.startedAt ?? w.createdAt });
}

export const useKitchen = create<KitchenState>()(
  persist(
    (set, get) => {
      const push = () => {
        const { watches, tabs } = get();
        ClockNative?.setKitchen(JSON.stringify(watches.map((w) => ({ ...w, tabName: tabs.find((t) => t.id === w.tab)?.name ?? '' }))));
      };
      const write = (watches: KWatch[]) => {
        set({ watches });
        push();
      };
      const edit = (id: string, fn: (w: KWatch) => KWatch) => write(get().watches.map((w) => (w.id === id ? fn(w) : w)));
      return {
        mode: 'standard',
        tabs: [FIRST_TAB],
        activeTab: FIRST_TAB.id,
        watches: [],
        recipes: DEFAULT_RECIPES,
        lastRemoved: null,
        setMode: (mode) => set({ mode }),
        setTab: (activeTab) => set({ activeTab }),
        addTab: (name, copyFrom) => {
          const tab: KTab = { id: uid(), name: name.trim() || `Aba ${get().tabs.length + 1}` };
          const now = Date.now();
          const copies = copyFrom
            ? get().watches.filter((w) => w.tab === copyFrom).map((w) => ({ ...zeroed(w), id: uid(), tab: tab.id, createdAt: now }))
            : [];
          const at = copyFrom ? get().tabs.findIndex((t) => t.id === copyFrom) + 1 : get().tabs.length;
          const tabs = [...get().tabs];
          tabs.splice(at > 0 ? at : tabs.length, 0, tab);
          set({ tabs, activeTab: tab.id });
          write([...get().watches, ...copies]);
          return tab.id;
        },
        renameTab: (id, name) => {
          if (!name.trim()) return;
          set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, name: name.trim() } : t)) });
          push();
        },
        duplicateTab: (id) => {
          const t = get().tabs.find((x) => x.id === id);
          if (t) get().addTab(`${t.name} (cópia)`, id);
        },
        moveTab: (id, dir) => {
          const tabs = [...get().tabs];
          const i = tabs.findIndex((t) => t.id === id);
          const j = i + dir;
          if (i < 0 || j < 0 || j >= tabs.length) return;
          [tabs[i], tabs[j]] = [tabs[j], tabs[i]];
          set({ tabs });
        },
        removeTab: (id) => {
          get().watches.filter((w) => w.tab === id).forEach(logRound);
          let tabs = get().tabs.filter((t) => t.id !== id);
          if (!tabs.length) tabs = [{ ...FIRST_TAB, id: uid() }];
          const i = Math.max(0, get().tabs.findIndex((t) => t.id === id) - 1);
          set({ tabs, activeTab: get().activeTab === id ? tabs[Math.min(i, tabs.length - 1)].id : get().activeTab });
          write(get().watches.filter((w) => w.tab !== id));
        },
        resetTab: (id) => {
          get().watches.filter((w) => w.tab === id).forEach(logRound);
          write(get().watches.map((w) => (w.tab === id ? zeroed(w) : w)));
        },
        create: (draft, alreadyMs, start) => {
          const now = Date.now();
          const inTab = get().watches.filter((w) => w.tab === get().activeTab).length;
          const w: KWatch = {
            id: uid(),
            tab: get().activeTab,
            name: draft.name.trim() || `Panela ${inTab + 1}`,
            running: start,
            since: now,
            accMs: Math.max(0, alreadyMs),
            steps: cleanSteps(draft.steps),
            acked: [],
            voice: draft.voice,
            sound: draft.sound !== false,
            warnMs: draft.warnMs,
            createdAt: now,
            startedAt: start ? now - Math.max(0, alreadyMs) : undefined,
          };
          // etapa que já passou ao criar não toca
          const skipped = lastOcc(w, w.accMs);
          if (skipped) w.acked = [skipped.atMs];
          write([...get().watches, w]);
          return w.id;
        },
        update: (id, draft, adjustMs) =>
          edit(id, (w) => {
            const now = Date.now();
            const before = elapsedOf(w, now);
            const after = Math.max(0, before + adjustMs);
            const next: KWatch = {
              ...w,
              name: draft.name.trim() || w.name,
              steps: cleanSteps(draft.steps),
              voice: draft.voice,
              sound: draft.sound !== false,
              warnMs: draft.warnMs,
              accMs: after,
              since: now,
            };
            // etapa pulada ao adiantar o tempo não toca nem fica vermelha
            const skipped = lastOcc(next, after);
            const acked = pruneAcked(next);
            if (skipped && skipped.atMs > before && !acked.includes(skipped.atMs)) acked.push(skipped.atMs);
            return { ...next, acked };
          }),
        toggle: (id) =>
          edit(id, (w) => {
            if (w.running) return { ...w, running: false, accMs: elapsedOf(w) };
            const now = Date.now();
            return { ...w, running: true, since: now, startedAt: w.startedAt ?? now - w.accMs };
          }),
        reset: (id) =>
          edit(id, (w) => {
            logRound(w);
            return zeroed(w);
          }),
        remove: (id) => {
          const w = get().watches.find((x) => x.id === id);
          if (!w) return;
          logRound(w);
          set({ lastRemoved: w });
          write(get().watches.filter((x) => x.id !== id));
        },
        undoRemove: () => {
          const w = get().lastRemoved;
          if (!w || get().watches.some((x) => x.id === w.id)) return;
          set({ lastRemoved: null });
          // a aba pode ter sido excluída nesse meio-tempo
          const tab = get().tabs.some((t) => t.id === w.tab) ? w.tab : get().activeTab;
          // o registro no histórico fica: desfazer é raro e o histórico é só consulta
          write([...get().watches, { ...w, tab }].sort((a, b) => a.createdAt - b.createdAt));
        },
        ack: (id, occ) => edit(id, (w) => (w.acked.includes(occ) ? w : { ...w, acked: [...pruneAcked(w), occ] })),
        saveRecipe: (draft) => {
          const name = draft.name.trim();
          if (!name) return;
          const r: Recipe = { ...draft, name, id: uid(), steps: cleanSteps(draft.steps).map(({ atMs, label, everyMs }) => ({ atMs, label, everyMs })) };
          // mesmo nome substitui: salvar de novo é ajustar a receita
          set({ recipes: [r, ...get().recipes.filter((x) => x.name.toLowerCase() !== name.toLowerCase())] });
        },
        deleteRecipe: (id) => set({ recipes: get().recipes.filter((r) => r.id !== id) }),
        pull: () => {
          if (!ClockNative) return;
          let native: KWatch[];
          try {
            native = JSON.parse(ClockNative.getKitchen());
          } catch {
            return;
          }
          // arquivo nativo vazio com lista no app: app atualizado ou dados apagados; o app manda
          if (!native.length && get().watches.length) return push();
          const tabs = get().tabs;
          const known = new Set(tabs.map((t) => t.id));
          set({
            watches: native.map(({ tabName: _n, ...w }) => ({
              ...w,
              tab: w.tab && known.has(w.tab) ? w.tab : tabs[0].id,
              steps: cleanSteps(w.steps ?? []),
              acked: w.acked ?? [],
            })),
          });
        },
      };
    },
    {
      name: 'kitchen',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ mode, tabs, activeTab, watches, recipes }) => ({ mode, tabs, activeTab, watches, recipes }),
      // v0 não tinha abas: tudo vai para a primeira, "Cozinha"
      migrate: (persisted, version) => {
        const s = (persisted ?? {}) as Partial<KitchenState>;
        if (version < 1) {
          const tabs = s.tabs?.length ? s.tabs : [FIRST_TAB];
          return { ...s, tabs, activeTab: tabs[0].id, watches: (s.watches ?? []).map((w) => ({ ...w, tab: w.tab ?? tabs[0].id })) };
        }
        return s;
      },
    },
  ),
);

export function useKitchenSync() {
  useEffect(() => {
    const pull = () => useKitchen.getState().pull();
    const unsubHydrate = useKitchen.persist.onFinishHydration(pull);
    if (useKitchen.persist.hasHydrated()) pull();
    const sub = ClockNative?.addListener('onKitchenChange', pull);
    const app = AppState.addEventListener('change', (s) => s === 'active' && pull());
    return () => {
      unsubHydrate();
      sub?.remove();
      app.remove();
    };
  }, []);
}

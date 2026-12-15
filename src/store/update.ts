import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import ClockNative, { type UpdateStatus } from '@/lib/native';
import { compareVersions, fetchLatestRelease, type Release } from '@/lib/update';

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

export type InstallResult = 'ok' | 'missing' | 'corrupt';

type UpdateState = {
  latest: Release | null;
  checkedAt: number;
  skipped: string;
  open: boolean;
  checking: boolean;
  dl: UpdateStatus | null;
  /** manual: ignora o intervalo e abre o aviso mesmo se a versão foi pulada. Retorna se há versão nova. */
  check: (manual?: boolean) => Promise<boolean>;
  download: () => void;
  install: () => InstallResult;
  refreshDownload: () => void;
  close: (skip: boolean) => void;
};

export const currentVersion = () => ClockNative?.getAppVersion() ?? '0';

export const useUpdate = create<UpdateState>()(
  persist(
    (set, get) => ({
      latest: null,
      checkedAt: 0,
      skipped: '',
      open: false,
      checking: false,
      dl: null,

      check: async (manual = false) => {
        if (!ClockNative || get().checking) return false;
        const s = get();
        let latest = s.latest;
        if (manual || Date.now() - s.checkedAt > CHECK_EVERY_MS) {
          set({ checking: true });
          try {
            latest = await fetchLatestRelease();
            set({ checkedAt: Date.now() });
          } catch {
            if (manual) {
              set({ checking: false });
              throw new Error('offline');
            }
          }
          set({ checking: false });
        }
        const newer = !!latest && compareVersions(latest.version, currentVersion()) > 0;
        if (!newer) {
          ClockNative.clearUpdate();
          set({ latest: null, dl: null });
          return false;
        }
        set({ latest });
        get().refreshDownload();
        if (manual || latest!.version !== get().skipped) set({ open: true });
        return true;
      },

      download: () => {
        const { latest } = get();
        if (!latest || !ClockNative) return;
        ClockNative.downloadUpdate(latest.url, latest.version);
        get().refreshDownload();
      },

      install: () => {
        const r = ClockNative?.installUpdate(get().latest?.sha256 ?? '') ?? 'missing';
        get().refreshDownload();
        return r;
      },

      refreshDownload: () => {
        const dl = ClockNative?.getUpdateStatus() ?? null;
        set({ dl: dl && dl.version === get().latest?.version ? dl : null });
      },

      close: (skip) => set({ open: false, ...(skip ? { skipped: get().latest?.version ?? '' } : {}) }),
    }),
    {
      name: 'update',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ latest, checkedAt, skipped }) => ({ latest, checkedAt, skipped }),
    },
  ),
);

export function useUpdateCheck() {
  useEffect(() => {
    const run = () => useUpdate.getState().check().catch(() => {});
    const unsub = useUpdate.persist.onFinishHydration(run);
    if (useUpdate.persist.hasHydrated()) run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => {
      unsub();
      sub.remove();
    };
  }, []);
}

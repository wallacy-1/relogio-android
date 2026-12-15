import { Caprasimo_400Regular } from '@expo-google-fonts/caprasimo';
import { Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold } from '@expo-google-fonts/figtree';
import { useFonts } from 'expo-font';
import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { UpdateSheet } from '@/components/UpdateSheet';
import ClockNative from '@/lib/native';
import { useAlarms } from '@/store/alarms';
import { syncSettingsToNative, useSettings } from '@/store/settings';
import { useTimers } from '@/store/timers';
import { useUpdateCheck } from '@/store/update';
import { useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Mantém JS e nativo em dia: alarmes, timers vencidos e toque em andamento. */
function useNativeSync() {
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  useEffect(() => {
    const goRinging = () => {
      if (pathRef.current !== '/ringing') router.navigate('/ringing');
    };
    const refresh = () => {
      useAlarms.getState().load();
      useTimers.getState().reconcile();
      useTimers.getState().sweep();
      if (ClockNative?.getRinging()) goRinging();
    };
    syncSettingsToNative();
    // espera a navegação montar; num cold start pelo toque o deep link já abre /ringing
    const first = setTimeout(refresh, 300);

    const appSub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    const ringSub = ClockNative?.addListener('onRingStart', goRinging);
    const snoozeSub = ClockNative?.addListener('onSnoozeChange', () => useAlarms.getState().loadSnoozes());
    const sweep = setInterval(() => useTimers.getState().sweep(), 1000);
    return () => {
      clearTimeout(first);
      appSub.remove();
      ringSub?.remove();
      snoozeSub?.remove();
      clearInterval(sweep);
    };
  }, []);
}

/** Boas-vindas ou app depende do AsyncStorage já lido. */
function useSettingsHydrated() {
  const [hydrated, setHydrated] = useState(() => useSettings.persist.hasHydrated());
  useEffect(() => {
    const unsub = useSettings.persist.onFinishHydration(() => setHydrated(true));
    if (useSettings.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);
  return hydrated;
}

export default function RootLayout() {
  const t = useTheme();
  const [fontsLoaded] = useFonts({ Caprasimo_400Regular, Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold });
  const hydrated = useSettingsHydrated();
  const onboarded = useSettings((s) => s.onboarded);
  const loaded = fontsLoaded && hydrated;

  useNativeSync();
  useUpdateCheck();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(t.bg).catch(() => {});
  }, [t.bg]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  if (!loaded) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg }, animation: 'fade_from_bottom' }}>
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="alarm/[id]" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="history" />
          <Stack.Screen name="settings" />
        </Stack.Protected>
        {/* fora dos guards: um toque sempre precisa abrir sua tela */}
        <Stack.Screen name="ringing" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
      {onboarded && <UpdateSheet />}
    </SafeAreaProvider>
  );
}

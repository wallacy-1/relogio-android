import { useEffect, useState } from 'react';
import { AppState, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { Blob, Btn } from '@/components/ui';
import ClockNative, { type Permissions } from '@/lib/native';
import { useSettings } from '@/store/settings';
import { alpha, useTheme } from '@/theme';

const readPerms = () => ClockNative?.getPermissions() ?? null;

function PermRow({ icon, title, text, ok, onAllow }: { icon: IconName; title: string; text: string; ok: boolean; onAllow: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 14, padding: 16, borderRadius: 28, backgroundColor: t.surface }}>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: ok ? alpha(t.accent2, 30) : alpha(t.accent, 24),
        }}
      >
        <Icon name={ok ? 'check' : icon} size={22} color={ok ? t.accent2Text : t.accentText} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt font="bold" size={15}>
          {title}
        </Txt>
        <Txt size={13} style={{ lineHeight: 18 }}>
          {text}
        </Txt>
        {ok ? (
          <Txt font="semibold" size={13} color={t.accent2Text} style={{ marginTop: 4 }}>
            Permitido
          </Txt>
        ) : (
          <Btn label="Permitir" variant="secondary" style={{ alignSelf: 'flex-start', marginTop: 6 }} onPress={onAllow} accessibilityLabel={`Permitir ${title.toLowerCase()}`} />
        )}
      </View>
    </View>
  );
}

export default function WelcomeScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const finish = () => useSettings.getState().set({ onboarded: true });
  const [perms, setPerms] = useState<Permissions | null>(readPerms);
  const [askedNotif, setAskedNotif] = useState(false);

  // o diálogo do sistema e as telas de configuração não avisam o JS; relê periodicamente
  useEffect(() => {
    const refresh = () => setPerms(readPerms());
    const poll = setInterval(refresh, 1000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      clearInterval(poll);
      sub.remove();
    };
  }, []);

  const allowNotifications = () => {
    // o diálogo some depois de negado; aí resta a tela do sistema
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33 && !askedNotif) {
      setAskedNotif(true);
      ClockNative?.requestNotifications();
    } else {
      ClockNative?.openNotificationSettings();
    }
  };

  const allOk = !!perms && perms.notifications && perms.exactAlarms && perms.fullScreen;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, overflow: 'hidden' }}>
      <Blob size={320} color={alpha(t.accent, 22)} style={{ top: -140, right: -110 }} />
      <Blob size={220} color={alpha(t.accent2, 24)} style={{ top: 120, left: -120 }} />

      <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: 20, paddingTop: insets.top + 48, paddingBottom: 20 }}>
        <View style={{ gap: 10, marginBottom: 14 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent }}>
            <Icon name="alarm" size={32} color={t.onAccent} />
          </View>
          <Txt font="heading" size={34} accessibilityRole="header" style={{ marginTop: 8 }}>
            Boas-vindas ao Relógio
          </Txt>
          <Txt size={15} style={{ lineHeight: 21 }}>
            Alarmes, timers e cronômetro num só lugar. Para tudo tocar na hora certa, mesmo com o app fechado, precisamos de algumas permissões.
          </Txt>
        </View>

        {perms ? (
          <>
            <PermRow
              icon="bell"
              title="Notificações"
              text="Mostra alarmes, timers e o cronômetro em andamento."
              ok={perms.notifications}
              onAllow={allowNotifications}
            />
            <PermRow
              icon="alarm"
              title="Alarmes exatos"
              text="Garante que o alarme toque no minuto certo, sem atrasos do sistema."
              ok={perms.exactAlarms}
              onAllow={() => ClockNative?.openExactAlarmSettings()}
            />
            <PermRow
              icon="maximize"
              title="Tela cheia"
              text="Abre a tela do alarme por cima de tudo, mesmo com o celular bloqueado."
              ok={perms.fullScreen}
              onAllow={() => ClockNative?.openFullScreenSettings()}
            />
          </>
        ) : (
          <View style={{ padding: 16, borderRadius: 28, backgroundColor: t.surface }}>
            <Txt size={13} style={{ lineHeight: 18 }}>
              Módulo nativo indisponível nesta build. Gere um development build para os alarmes tocarem com o app fechado.
            </Txt>
          </View>
        )}
      </ScrollView>

      <View style={{ gap: 4, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 + insets.bottom }}>
        <Btn label={allOk ? 'Começar' : 'Continuar mesmo assim'} variant={allOk ? 'primary' : 'secondary'} size={16} style={{ paddingVertical: 14 }} onPress={finish} />
        {!allOk && perms && (
          <Txt size={12} style={{ textAlign: 'center', opacity: 0.75, marginTop: 6 }}>
            Dá para permitir depois em Configurações.
          </Txt>
        )}
      </View>
    </View>
  );
}

import { Pressable, View } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { tap } from '@/components/ui';
import { useKitchen, type StopwatchMode } from '@/store/kitchen';
import { alpha, useTheme } from '@/theme';

import { Sheet } from './Sheet';

const MODES: { value: StopwatchMode; label: string; desc: string; icon: IconName }[] = [
  { value: 'standard', label: 'Padrão', desc: 'Um cronômetro só, grande e simples.', icon: 'stopwatch' },
  { value: 'kitchen', label: 'Cozinha', desc: 'Vários cronômetros com nome e etapas que avisam sem parar a contagem.', icon: 'pot' },
  { value: 'gym', label: 'Academia', desc: 'Conta suas séries e o descanso entre elas, com aviso quando ele acaba.', icon: 'dumbbell' },
];

export function ModeButton({ onPress }: { onPress: () => void }) {
  const t = useTheme();
  const mode = useKitchen((s) => s.mode);
  const m = MODES.find((x) => x.value === mode) ?? MODES[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Modo atual: ${m.label}. Trocar modo`}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingLeft: 10,
        paddingRight: 12,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: t.divider,
        backgroundColor: pressed ? alpha(t.text, 10) : t.surface,
      })}
    >
      <Icon name={m.icon} size={19} strokeWidth={2.25} />
      <Txt font="semibold" size={14}>
        {m.label}
      </Txt>
      <Icon name="chevronDown" size={15} strokeWidth={2.5} />
    </Pressable>
  );
}

export function ModeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const mode = useKitchen((s) => s.mode);
  return (
    <Sheet visible={visible} onClose={onClose} title="Modo do cronômetro">
      <View accessibilityRole="radiogroup" style={{ gap: 14 }}>
        {MODES.map((m) => {
          const on = m.value === mode;
          return (
            <Pressable
              key={m.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => {
                tap();
                useKitchen.getState().setMode(m.value);
                onClose();
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                padding: 16,
                borderRadius: 24,
                borderWidth: 2,
                borderColor: on ? t.accent : t.surface,
                backgroundColor: on ? t.tagAccentBg : pressed ? alpha(t.text, 10) : t.surface,
              })}
            >
              <View style={{ width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accent : t.bg }}>
                <Icon name={m.icon} size={26} color={on ? t.onAccent : t.text} strokeWidth={2.25} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt font="bold" size={17}>
                  {m.label}
                </Txt>
                <Txt size={14} color={alpha(t.text, 76)}>
                  {m.desc}
                </Txt>
              </View>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: on ? 0 : 2,
                  borderColor: alpha(t.text, 35),
                  backgroundColor: on ? t.accent : 'transparent',
                }}
              >
                {on && <Icon name="check" size={14} color={t.onAccent} strokeWidth={3} />}
              </View>
            </Pressable>
          );
        })}
        <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 4, marginTop: 2 }}>
          <Icon name="info" size={16} color={alpha(t.text, 74)} strokeWidth={2.25} />
          <Txt size={13} color={alpha(t.text, 74)} style={{ flex: 1 }}>
            Trocar de modo não pausa nada. O que está rodando continua rodando.
          </Txt>
        </View>
      </View>
    </Sheet>
  );
}

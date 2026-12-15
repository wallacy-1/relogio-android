import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon, type IconName } from '@/components/Icon';
import { Sheet } from '@/components/kitchen/Sheet';
import { Txt } from '@/components/Txt';
import { Btn, tap } from '@/components/ui';
import { gymPhase, REST_OPTIONS, setsWord, type GymPhase } from '@/lib/gym';
import { fmtClock, fmtLeft } from '@/lib/kitchen';
import { useNow } from '@/lib/useNow';
import { useGym, type GymSummary } from '@/store/gym';
import { alpha, useTheme } from '@/theme';

const RED = { bg: '#b3261e', fg: '#fff8f0', sub: 'rgba(255,248,240,0.88)' };
const YELLOW = { bg: '#f7d978', border: '#8a6400', fg: '#201e1d', track: 'rgba(32,30,29,0.22)' };

const RING = 200;
const STROKE = 12;
const R = (RING - STROKE) / 2;
const C = 2 * Math.PI * R;

function Press({ label, onPress, style, children }: { label?: string; onPress: () => void; style: (pressed: boolean) => object; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => style(pressed)}
    >
      {children}
    </Pressable>
  );
}

function RestRing({ leftMs, totalMs, warn }: { leftMs: number; totalMs: number; warn: boolean }) {
  const t = useTheme();
  const fg = warn ? YELLOW.fg : t.text;
  const frac = totalMs > 0 ? Math.min(1, leftMs / totalMs) : 0;
  return (
    <View style={{ width: RING, height: RING }}>
      <Svg width={RING} height={RING} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={RING / 2} cy={RING / 2} r={R} fill="none" stroke={warn ? YELLOW.track : alpha(t.text, 14)} strokeWidth={STROKE} />
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={R}
          fill="none"
          stroke={warn ? YELLOW.fg : t.accent}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={`${C} ${C}`}
          strokeDashoffset={C * (1 - frac)}
        />
      </Svg>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <Txt font="bold" size={15} color={fg}>
          {warn ? 'Prepare-se' : 'Descanso'}
        </Txt>
        <Txt font="heading" size={54} color={fg} tabular>
          {fmtLeft(leftMs)}
        </Txt>
      </View>
    </View>
  );
}

function PhaseCard({ p, next, restMs, onSkip }: { p: GymPhase; next: number; restMs: number; onSkip: () => void }) {
  const t = useTheme();
  const muted = alpha(t.text, 72);
  const warn = p.mode === 'rest' && p.warn;
  const bg = p.mode === 'red' ? RED.bg : warn ? YELLOW.bg : t.surface;
  const border = p.mode === 'red' ? RED.bg : warn ? YELLOW.border : t.surface;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20, borderRadius: 28, borderWidth: 2, borderColor: border, backgroundColor: bg }}
    >
      {p.mode === 'idle' && (
        <>
          <Txt font="heading" size={80} tabular>
            0:00
          </Txt>
          <Txt size={15} color={muted} style={{ textAlign: 'center', maxWidth: 270, lineHeight: 22 }}>
            A cada Série feita o descanso começa sozinho e a contagem sobe.
          </Txt>
        </>
      )}
      {p.mode === 'set' && (
        <>
          <Txt font="semibold" size={15} color={muted}>
            Fazendo agora
          </Txt>
          <Txt font="heading" size={56} style={{ textAlign: 'center' }}>
            Série {next}
          </Txt>
          <Txt font="semibold" size={20} tabular>
            {fmtClock(p.setMs)}
          </Txt>
          <Txt size={14} color={muted} style={{ textAlign: 'center', maxWidth: 260, lineHeight: 20 }}>
            Terminou? Toque em Série feita e descanse {fmtClock(restMs)}.
          </Txt>
        </>
      )}
      {p.mode === 'rest' && (
        <>
          <RestRing leftMs={p.leftMs} totalMs={restMs} warn={p.warn} />
          <Txt font="semibold" size={14} color={warn ? YELLOW.fg : t.text}>
            Depois: série {next}
          </Txt>
          <Press onPress={onSkip} style={(pressed) => ({ height: 44, paddingHorizontal: 18, justifyContent: 'center', borderRadius: 999, backgroundColor: pressed ? alpha(t.text, 10) : 'transparent' })}>
            <Txt font="bold" size={15} color={warn ? YELLOW.fg : t.text} style={{ textDecorationLine: 'underline' }}>
              Pular descanso
            </Txt>
          </Press>
        </>
      )}
      {p.mode === 'red' && (
        <>
          <Icon name="bell" size={40} color={RED.fg} strokeWidth={2.5} />
          <Txt font="heading" size={42} color={RED.fg} style={{ textAlign: 'center' }}>
            Hora da série {next}
          </Txt>
          <Txt font="semibold" size={16} color={RED.sub} tabular>
            Descanso acabou há {fmtClock(p.overMs)}
          </Txt>
          <Press onPress={onSkip} style={(pressed) => ({ marginTop: 8, height: 52, paddingHorizontal: 36, justifyContent: 'center', borderRadius: 999, backgroundColor: RED.fg, opacity: pressed ? 0.85 : 1 })}>
            <Txt font="bold" size={17} color={RED.bg}>
              OK, bora
            </Txt>
          </Press>
        </>
      )}
    </View>
  );
}

function SmallBtn({ label, a11y, icon, flex, width, onPress }: { label: string; a11y?: string; icon?: IconName; flex?: boolean; width?: number; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press
      label={a11y ?? label}
      onPress={onPress}
      style={(pressed) => ({
        ...(flex ? { flex: 1 } : { width }),
        height: 52,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        borderRadius: 18,
        backgroundColor: pressed ? alpha(t.text, 16) : t.surface,
      })}
    >
      <Txt font={label === '−1' ? 'bold' : 'semibold'} size={label === '−1' ? 17 : 15} numberOfLines={1}>
        {label}
      </Txt>
      {icon && <Icon name={icon} size={16} />}
    </Press>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, gap: 2, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: t.surface }}>
      <Txt font="semibold" size={13} color={alpha(t.text, 72)}>
        {label}
      </Txt>
      <Txt font="heading" size={28} tabular>
        {value}
      </Txt>
    </View>
  );
}

function SummarySheet({ summary, onClose }: { summary: GymSummary | null; onClose: () => void }) {
  const t = useTheme();
  const s = summary ?? { elapsedMs: 0, sets: [], avgRestMs: 0 };
  const total = s.sets.reduce((a, b) => a + b, 0);
  return (
    <Sheet visible={!!summary} onClose={onClose} title="Treino salvo" subtitle={total ? 'Fica no histórico do cronômetro.' : 'Nenhuma série feita, então não entrou no histórico.'}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Stat label="Tempo" value={fmtClock(s.elapsedMs)} />
        <Stat label="Séries" value={String(total)} />
        <Stat label="Exercícios" value={String(s.sets.length)} />
        <Stat label="Descanso médio" value={fmtClock(s.avgRestMs)} />
      </View>
      {s.sets.length > 0 && (
        <ScrollView style={{ maxHeight: 220 }}>
          {s.sets.map((n, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 42, borderBottomWidth: 1, borderBottomColor: t.divider }}>
              <Txt font="semibold" size={16}>
                Exercício {i + 1}
              </Txt>
              <Txt size={16}>
                {n} {setsWord(n)}
              </Txt>
            </View>
          ))}
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn
          label="Ver histórico"
          size={16}
          style={{ flex: 1, height: 56 }}
          onPress={() => {
            onClose();
            router.push('/history');
          }}
        />
        <Btn label="OK" variant="primary" size={16} style={{ flex: 1, height: 56 }} onPress={onClose} />
      </View>
    </Sheet>
  );
}

export function GymView() {
  const t = useTheme();
  const g = useGym();
  const now = useNow(1000, g.active).getTime();
  const p = gymPhase(g, now);
  const [summary, setSummary] = useState<GymSummary | null>(null);
  const here = g.sets[g.sets.length - 1] ?? 0;
  const muted = alpha(t.text, 72);

  return (
    <View style={{ flex: 1, gap: 14, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <Txt font="semibold" size={14} color={muted}>
            Exercício {g.sets.length}
          </Txt>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }} accessible accessibilityLabel={`${here} ${setsWord(here)} neste exercício`}>
            <Txt font="heading" size={52} tabular>
              {here}
            </Txt>
            <Txt font="bold" size={19}>
              {setsWord(here)}
            </Txt>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Txt font="semibold" size={14} color={muted}>
            Treino
          </Txt>
          <Txt font="bold" size={26} tabular>
            {fmtClock(g.active ? now - g.startedAt : 0)}
          </Txt>
        </View>
      </View>

      {g.sets.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: -4 }} contentContainerStyle={{ gap: 6 }}>
          {g.sets.map((n, i) => {
            const cur = i === g.sets.length - 1;
            return (
              <View key={i} style={{ height: 28, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 999, backgroundColor: cur ? t.text : t.surface }}>
                <Txt font={cur ? 'bold' : 'semibold'} size={13} color={cur ? t.bg : alpha(t.text, 80)}>
                  Ex. {i + 1} · {n}
                </Txt>
              </View>
            );
          })}
        </ScrollView>
      )}

      <PhaseCard p={p} next={here + 1} restMs={g.restMs} onSkip={g.skipRest} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Txt font="semibold" size={14} color={muted} style={{ marginRight: 4 }}>
          Descanso
        </Txt>
        {REST_OPTIONS.map((ms) => {
          const on = ms === g.restMs;
          return (
            <Pressable
              key={ms}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Descanso de ${fmtClock(ms)}`}
              onPress={() => {
                tap();
                g.setRest(ms);
              }}
              style={({ pressed }) => ({
                flex: 1,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 999,
                borderWidth: 2,
                borderColor: on ? t.accent : t.surface,
                backgroundColor: on ? t.tagAccentBg : pressed ? alpha(t.text, 16) : t.surface,
              })}
            >
              <Txt font={on ? 'bold' : 'semibold'} size={15} color={on ? t.tagAccentText : t.text} tabular>
                {fmtClock(ms)}
              </Txt>
            </Pressable>
          );
        })}
      </View>

      <Press
        onPress={g.active ? g.done : g.start}
        style={(pressed) => ({
          height: 76,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          borderRadius: 28,
          backgroundColor: t.accent,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Icon name={g.active ? 'check' : 'play'} size={g.active ? 26 : 22} color={t.onAccent} strokeWidth={3} />
        <Txt font="bold" size={21} color={t.onAccent}>
          {g.active ? 'Série feita' : 'Começar treino'}
        </Txt>
      </Press>

      {g.active && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: -4 }}>
          <SmallBtn label="−1" a11y="Desfazer última série" width={64} onPress={g.undo} />
          <SmallBtn label="Próximo exercício" icon="chevronRight" flex onPress={g.nextExercise} />
          <SmallBtn label="Encerrar" width={104} onPress={() => setSummary(g.end())} />
        </View>
      )}

      <SummarySheet summary={summary} onClose={() => setSummary(null)} />
    </View>
  );
}

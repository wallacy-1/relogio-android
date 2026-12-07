import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Animated, Easing, Pressable, ScrollView, View } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { tap } from '@/components/ui';
import { fmtClock, fmtLeft, phaseOf, statusOf, type KWatch } from '@/lib/kitchen';
import { useNow } from '@/lib/useNow';
import { useKitchen } from '@/store/kitchen';
import { alpha, shadow, useTheme } from '@/theme';

import { TabMenuSheet, TabNameSheet } from './TabSheets';

type Pal = { bg: string; fg: string; border: string; sub: string; track: string; fill: string };

// Vermelho e amarelo fixos nos dois temas; diferem também em claridade, não só no tom.
const RED: Pal = { bg: '#b3261e', fg: '#fff8f0', border: '#b3261e', sub: 'rgba(255,248,240,0.88)', track: 'rgba(255,248,240,0.4)', fill: '#fff8f0' };
const YELLOW: Pal = { bg: '#f7d978', fg: '#201e1d', border: '#8a6400', sub: 'rgba(32,30,29,0.8)', track: 'rgba(32,30,29,0.22)', fill: '#201e1d' };

// Alturas fixas: o card não muda de tamanho ao trocar de estado.
const SLOT_H = 44;
const CHIPS_H = 26;
const BTN = 48;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Bell({ color }: { color: string }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 520, easing: Easing.linear, useNativeDriver: true }),
        Animated.delay(580),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  const rotate = v.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: ['0deg', '-16deg', '14deg', '-10deg', '6deg', '0deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name="bell" size={22} color={color} strokeWidth={2.4} />
    </Animated.View>
  );
}

function RoundBtn({ icon, label, pal, filled, onPress }: { icon: IconName; label: string; pal: Pal; filled?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: BTN,
        height: BTN,
        borderRadius: BTN / 2,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: filled ? 0 : 1.5,
        borderColor: pal.track,
        backgroundColor: filled ? t.accent : pressed ? alpha(pal.fg, 12) : 'transparent',
        opacity: filled && pressed ? 0.88 : 1,
      })}
    >
      <Icon name={icon} size={icon === 'restart' ? 20 : 18} color={filled ? t.onAccent : pal.fg} strokeWidth={icon === 'restart' ? 2.5 : undefined} />
    </Pressable>
  );
}

function Chip({ pal, icon, text, strong, done }: { pal: Pal; icon?: IconName; text: string; strong?: boolean; done?: boolean }) {
  return (
    <View
      style={{
        height: CHIPS_H,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: strong ? pal.fg : pal.track,
        opacity: done ? 0.6 : 1,
        flexShrink: 0,
      }}
    >
      {done ? <Icon name="check" size={12} color={pal.fg} strokeWidth={3} /> : icon ? <Icon name={icon} size={12} color={pal.fg} strokeWidth={2.5} /> : null}
      <Txt font="semibold" size={12} color={pal.fg} tabular numberOfLines={1} style={{ textDecorationLine: done ? 'line-through' : 'none' }}>
        {text}
      </Txt>
    </View>
  );
}

function WatchCard({ w, now }: { w: KWatch; now: number }) {
  const t = useTheme();
  const p = phaseOf(w, now);
  const status = statusOf(w);
  const pal: Pal =
    p.mode === 'red' ? RED
      : p.mode === 'yellow' ? YELLOW
        : { bg: t.surface, fg: t.text, border: t.surface, sub: alpha(t.text, 74), track: alpha(t.text, 16), fill: t.accent };
  const repeats = w.steps.filter((s) => s.everyMs);
  const fixed = w.steps.filter((s) => !s.everyMs);
  const { toggle, ack, reset, remove } = useKitchen.getState();

  const confirmRemove = () =>
    Alert.alert(`Excluir “${w.name}”?`, 'Some desta aba. Dá para desfazer logo em seguida.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => remove(w.id) },
    ]);

  const menu = () => {
    tap();
    Alert.alert(
      w.name,
      status === 'ready' ? 'Pronto, esperando o play' : `${fmtClock(p.elapsed)} ${status === 'running' ? 'no fogo' : 'pausado'}`,
      [
        { text: 'Editar', onPress: () => router.push(`/kitchen/${w.id}`) },
        status === 'ready' ? { text: 'Voltar', style: 'cancel' as const } : { text: 'Reiniciar', onPress: () => reset(w.id) },
        { text: 'Excluir', style: 'destructive', onPress: confirmRemove },
      ],
      { cancelable: true },
    );
  };

  let slot: ReactNode;
  if (p.alert) {
    const alert = p.alert;
    slot = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Silenciar ${alert.label} de ${w.name}`}
        onPress={() => {
          tap();
          ack(w.id, alert.atMs);
        }}
        style={({ pressed }) => ({
          height: SLOT_H,
          borderRadius: 14,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: pressed ? '#f3e3d6' : '#fff8f0',
        })}
      >
        <Bell color="#8f1d17" />
        <Txt font="heading" size={19} color="#8f1d17" numberOfLines={1} style={{ flex: 1 }}>
          {alert.label.toUpperCase()}
        </Txt>
        <Txt font="bold" size={13} color="#8f1d17" tabular>
          há {fmtClock(p.elapsed - alert.atMs)}
        </Txt>
      </Pressable>
    );
  } else {
    const line =
      status === 'ready'
        ? w.steps.length
          ? `Pronto · ${plural(w.steps.length, 'etapa', 'etapas')} · ▶ para começar`
          : 'Pronto · ▶ para começar'
        : status === 'paused'
          ? `Pausado em ${fmtClock(p.elapsed)}${p.next ? ` · ${p.next.label} às ${fmtClock(p.next.atMs)}` : ''}`
          : p.next
            ? `${p.next.label} em ${fmtLeft(p.next.atMs - p.elapsed)}`
            : w.steps.length
              ? 'Etapas concluídas'
              : 'Sem etapas';
    const bar = status !== 'ready' && !!p.next;
    slot = (
      <View style={{ height: SLOT_H, justifyContent: 'center', gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Txt font="semibold" size={14} color={pal.sub} numberOfLines={1} style={{ flexShrink: 1 }}>
            {line}
          </Txt>
          {status === 'running' && p.next && (
            <Txt size={14} color={pal.sub} tabular>
              às {fmtClock(p.next.atMs)}
            </Txt>
          )}
        </View>
        {bar && (
          <View style={{ height: 6, borderRadius: 3, backgroundColor: pal.track, overflow: 'hidden', opacity: status === 'paused' ? 0.6 : 1 }}>
            <View style={{ height: '100%', width: `${p.progress * 100}%`, borderRadius: 3, backgroundColor: pal.fill }} />
          </View>
        )}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${w.name}${w.sound === false ? ', sem som' : ''}, ${fmtClock(p.elapsed)}. Toque para editar, segure para mais opções`}
      onPress={() => {
        tap();
        router.push(`/kitchen/${w.id}`);
      }}
      onLongPress={menu}
      style={{ borderRadius: 28, paddingVertical: 14, paddingLeft: 18, paddingRight: 14, gap: 10, backgroundColor: pal.bg, borderWidth: 2, borderColor: pal.border }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ height: 20, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Txt font="semibold" size={15} color={pal.fg} numberOfLines={1} style={{ flexShrink: 1 }}>
              {w.name}
            </Txt>
            {w.sound === false && <Icon name="mute" size={15} color={pal.sub} strokeWidth={2.4} />}
            {p.mode === 'yellow' && (
              <View style={{ height: 20, paddingHorizontal: 8, borderRadius: 999, justifyContent: 'center', backgroundColor: '#201e1d' }}>
                <Txt font="bold" size={11} color="#f7d978" style={{ letterSpacing: 0.5 }}>
                  QUASE
                </Txt>
              </View>
            )}
          </View>
          <Txt font="heading" size={40} color={pal.fg} tabular style={{ lineHeight: 46, opacity: status === 'ready' ? 0.45 : 1 }}>
            {fmtClock(p.elapsed)}
          </Txt>
        </View>
        {status === 'running' ? (
          <RoundBtn icon="pause" label={`Pausar ${w.name}`} pal={pal} onPress={() => toggle(w.id)} />
        ) : status === 'paused' ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <RoundBtn icon="restart" label={`Reiniciar ${w.name}`} pal={pal} onPress={() => reset(w.id)} />
            <RoundBtn icon="play" label={`Continuar ${w.name}`} pal={pal} onPress={() => toggle(w.id)} />
          </View>
        ) : (
          <RoundBtn icon="play" label={`Iniciar ${w.name}`} pal={pal} filled onPress={() => toggle(w.id)} />
        )}
      </View>

      {slot}

      <View style={{ height: CHIPS_H, flexDirection: 'row', gap: 6, overflow: 'hidden' }}>
        {repeats.map((s) => (
          <Chip key={s.id} pal={pal} icon="repeat" text={`a cada ${fmtClock(s.everyMs!)} · ${s.label}`} />
        ))}
        {fixed.map((s) => (
          <Chip key={s.id} pal={pal} text={`${fmtClock(s.atMs)} ${s.label}`} strong={p.next?.atMs === s.atMs} done={status !== 'ready' && s.atMs <= p.elapsed} />
        ))}
      </View>
    </Pressable>
  );
}

function Empty({ tabName }: { tabName: string }) {
  const t = useTheme();
  const recipes = useKitchen((s) => s.recipes);
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 32, paddingHorizontal: 12 }}>
      <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="pot" size={42} strokeWidth={2} />
      </View>
      <Txt font="heading" size={22} style={{ textAlign: 'center' }}>
        {tabName} está vazia
      </Txt>
      <Txt size={15} color={alpha(t.text, 74)} style={{ textAlign: 'center' }}>
        Monte uma vez e reuse: os cronômetros ficam salvos nesta aba, prontos para o play.
      </Txt>
      {recipes.length > 0 && (
        <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 12 }}>
          <Txt kicker color={alpha(t.text, 72)}>
            Adicionar de uma receita
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {recipes.map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                accessibilityLabel={`Adicionar ${r.name}`}
                onPress={() => {
                  tap();
                  useKitchen.getState().create(r, 0, false);
                }}
                style={({ pressed }) => ({
                  height: 40,
                  paddingLeft: 8,
                  paddingRight: 14,
                  borderRadius: 999,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor: alpha(t.accent2, pressed ? 40 : 28),
                })}
              >
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="plus" size={14} strokeWidth={3} />
                </View>
                <Txt font="semibold" size={14}>
                  {r.name}
                </Txt>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

function UndoBar() {
  const t = useTheme();
  const last = useKitchen((s) => s.lastRemoved);
  useEffect(() => {
    if (!last) return;
    const h = setTimeout(() => useKitchen.setState({ lastRemoved: null }), 5000);
    return () => clearTimeout(h);
  }, [last]);
  if (!last) return null;
  return (
    <View
      style={[
        { position: 'absolute', left: 16, right: 16, bottom: 84, borderRadius: 16, paddingLeft: 16, paddingRight: 6, height: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: t.dark ? '#f9f4ed' : '#201e1d' },
        shadow.md,
      ]}
    >
      <Txt font="semibold" size={14} color={t.dark ? '#201e1d' : '#f5ead8'} numberOfLines={1} style={{ flex: 1 }}>
        {last.name} excluído
      </Txt>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tap();
          useKitchen.getState().undoRemove();
        }}
        style={{ height: 44, paddingHorizontal: 12, justifyContent: 'center' }}
      >
        <Txt font="bold" size={14} color={t.dark ? '#8c491a' : '#f6a06b'}>
          Desfazer
        </Txt>
      </Pressable>
    </View>
  );
}

function TabsRow({ now, current, onMenu, onNew }: { now: number; current: string; onMenu: () => void; onNew: () => void }) {
  const t = useTheme();
  const tabs = useKitchen((s) => s.tabs);
  const watches = useKitchen((s) => s.watches);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingLeft: 16, paddingRight: 8, paddingVertical: 4 }}>
        {tabs.map((tab) => {
          const on = tab.id === current;
          const mine = watches.filter((w) => w.tab === tab.id);
          const running = mine.filter((w) => w.running).length;
          const hot = !on && mine.some((w) => phaseOf(w, now).mode !== 'normal');
          const fg = on ? t.onAccent : t.text;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${tab.name}${running ? `, ${running} rodando` : ''}${hot ? ', etapa batendo' : ''}`}
              onPress={() => {
                tap();
                useKitchen.getState().setTab(tab.id);
              }}
              onLongPress={() => {
                tap();
                useKitchen.getState().setTab(tab.id);
                onMenu();
              }}
              style={({ pressed }) => ({
                height: 40,
                paddingHorizontal: 14,
                borderRadius: 999,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: on ? t.accent : pressed ? alpha(t.text, 12) : t.surface,
              })}
            >
              <Txt font={on ? 'bold' : 'semibold'} size={14} color={fg} numberOfLines={1}>
                {tab.name}
              </Txt>
              {running > 0 && (
                <View style={{ minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? alpha(t.onAccent, 22) : alpha(t.text, 12) }}>
                  <Txt font="bold" size={11} color={fg} tabular>
                    {running}
                  </Txt>
                </View>
              )}
              {hot && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#d93025' }} />}
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Nova aba"
          onPress={() => {
            tap();
            onNew();
          }}
          style={({ pressed }) => ({
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: alpha(t.text, 35),
            backgroundColor: pressed ? alpha(t.text, 8) : 'transparent',
          })}
        >
          <Icon name="plus" size={18} strokeWidth={2.5} />
        </Pressable>
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Opções da aba"
        onPress={() => {
          tap();
          onMenu();
        }}
        style={({ pressed }) => ({
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? alpha(t.text, 12) : 'transparent',
        })}
      >
        <Icon name="more" size={22} strokeWidth={3} />
      </Pressable>
    </View>
  );
}

export function KitchenView() {
  const t = useTheme();
  const tabs = useKitchen((s) => s.tabs);
  const activeTab = useKitchen((s) => s.activeTab);
  const watches = useKitchen((s) => s.watches);
  const now = useNow(250, watches.some((w) => w.running)).getTime();
  // aba salva pode ter sumido (excluída noutro lugar): cai na primeira
  const tab = tabs.find((x) => x.id === activeTab) ?? tabs[0];
  const list = watches.filter((w) => w.tab === tab.id);
  const [menu, setMenu] = useState(false);
  const [naming, setNaming] = useState<{ renameId?: string } | null>(null);

  return (
    <View style={{ flex: 1 }}>
      <TabsRow now={now} current={tab.id} onMenu={() => setMenu(true)} onNew={() => setNaming({})} />
      <ScrollView contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 96 }} showsVerticalScrollIndicator={false}>
        {list.length === 0 ? <Empty tabName={tab.name} /> : list.map((w) => <WatchCard key={w.id} w={w} now={now} />)}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Novo cronômetro em ${tab.name}`}
        onPress={() => {
          tap();
          if (tab.id !== activeTab) useKitchen.getState().setTab(tab.id);
          router.push('/kitchen/new');
        }}
        style={({ pressed }) => [
          {
            position: 'absolute',
            right: 16,
            bottom: 16,
            height: 56,
            paddingLeft: 18,
            paddingRight: 22,
            borderRadius: 999,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: t.accent,
            opacity: pressed ? 0.88 : 1,
          },
          shadow.md,
        ]}
      >
        <Icon name="plus" size={22} color={t.onAccent} strokeWidth={3} />
        <Txt font="heading" size={18} color={t.onAccent}>
          Novo
        </Txt>
      </Pressable>
      <UndoBar />
      {menu && (
        <TabMenuSheet
          tabId={tab.id}
          onClose={() => setMenu(false)}
          onRename={() => {
            setMenu(false);
            setNaming({ renameId: tab.id });
          }}
        />
      )}
      {naming && <TabNameSheet renameId={naming.renameId} onClose={() => setNaming(null)} />}
    </View>
  );
}

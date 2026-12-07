import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { Seg, StackHeader, tap, Toggle } from '@/components/ui';
import { digitsToMs, elapsedOf, fmtClock, fmtDigits, msToDigits, type KWatch } from '@/lib/kitchen';
import { uid } from '@/lib/time';
import { useKitchen, type Recipe, type StepDraft, type WatchDraft } from '@/store/kitchen';
import { alpha, fonts, useTheme } from '@/theme';

type Row = { key: string; digits: string; label: string; repeat: boolean };

const rowsOf = (steps: { atMs: number; label: string; everyMs?: number }[]): Row[] =>
  steps.map((s) => ({ key: uid(), digits: msToDigits(s.everyMs || s.atMs), label: s.label, repeat: !!s.everyMs }));

const WARN = [
  { value: 0, label: 'Auto' },
  { value: 30000, label: '30s' },
  { value: 60000, label: '1 min' },
];

const QUICK = [2, 5, 10];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Txt kicker color={alpha(t.text, 72)} accessibilityRole="header">
        {title}
      </Txt>
      {children}
    </View>
  );
}

function StepRow({ row, autoFocus, onChange, onRemove }: { row: Row; autoFocus: boolean; onChange: (r: Row) => void; onRemove: () => void }) {
  const t = useTheme();
  const labelRef = useRef<TextInput>(null);
  const shown = fmtDigits(row.digits);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        paddingLeft: 10,
        paddingRight: 4,
        borderRadius: 18,
        backgroundColor: row.repeat ? t.tagAccent2Bg : t.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 82, height: 44, paddingHorizontal: 8, borderRadius: 12, backgroundColor: t.bg }}>
        {row.repeat && <Icon name="repeat" size={14} strokeWidth={2.5} />}
        <TextInput
          value={shown}
          onChangeText={(txt) => onChange({ ...row, digits: txt.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6) })}
          onSubmitEditing={() => labelRef.current?.focus()}
          keyboardType="number-pad"
          returnKeyType="next"
          placeholder="0:00"
          placeholderTextColor={alpha(t.text, 45)}
          autoFocus={autoFocus}
          accessibilityLabel={row.repeat ? 'Repetir a cada (minutos e segundos)' : 'Tempo da etapa (minutos e segundos)'}
          style={{ flex: 1, minWidth: 48, padding: 0, textAlign: 'center', fontFamily: fonts.bold, fontSize: 16, color: t.text, fontVariant: ['tabular-nums'] }}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <TextInput
          ref={labelRef}
          value={row.label}
          onChangeText={(label) => onChange({ ...row, label })}
          placeholder={row.repeat ? 'Ex.: Mexer' : 'Ex.: Virar'}
          placeholderTextColor={alpha(t.text, 45)}
          returnKeyType="done"
          maxLength={40}
          accessibilityLabel="Nome da etapa"
          style={{ padding: 0, fontFamily: fonts.semibold, fontSize: 16, color: t.text }}
        />
        {row.repeat && (
          <Txt size={12} font="semibold" color={t.accent2Text}>
            {shown ? `repete a cada ${shown}` : 'repete'}
          </Txt>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remover etapa ${row.label || ''}`.trim()}
        onPress={() => {
          tap();
          onRemove();
        }}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? alpha(t.text, 10) : 'transparent' })}
      >
        <Icon name="close" size={18} color={alpha(t.text, 72)} />
      </Pressable>
    </View>
  );
}

function Stepper({ value, onChange, signed }: { value: number; onChange: (v: number) => void; signed?: boolean }) {
  const t = useTheme();
  const text = signed && value !== 0 ? `${value > 0 ? '+' : '−'}${fmtClock(Math.abs(value))}` : fmtClock(value);
  const btn = (delta: number, label: string, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={() => {
        tap();
        onChange(signed ? value + delta : Math.max(0, value + delta));
      }}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        borderWidth: 1.5,
        borderColor: t.divider,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? alpha(t.text, 10) : t.bg,
      })}
    >
      <Txt font="bold" size={15}>
        {label}
      </Txt>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 20, backgroundColor: t.surface }}>
      {btn(-60000, '−1', 'Menos 1 minuto')}
      <Txt font="heading" size={30} tabular style={{ flex: 1, textAlign: 'center' }}>
        {text}
      </Txt>
      {btn(60000, '+1', 'Mais 1 minuto')}
    </View>
  );
}

export default function KitchenEditScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const danger = t.dark ? '#ff9b8f' : '#8f1d17';
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const watch = useKitchen((s) => s.watches.find((w) => w.id === id));
  const recipes = useKitchen((s) => s.recipes);

  // estado inicial lido uma vez: a lista ao vivo continua mudando enquanto se edita
  const [initial] = useState<KWatch | undefined>(watch);
  const [name, setName] = useState(initial?.name ?? '');
  const [rows, setRows] = useState<Row[]>(() => (initial ? rowsOf(initial.steps) : []));
  const [sound, setSound] = useState(initial?.sound ?? true);
  const [voice, setVoice] = useState(initial?.voice ?? true);
  const [warnMs, setWarnMs] = useState(initial?.warnMs ?? 0);
  const [timeMs, setTimeMs] = useState(0);
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);

  const draft = (): WatchDraft => ({
    name,
    sound,
    voice,
    warnMs,
    steps: rows
      .map((r): StepDraft | null => {
        const ms = digitsToMs(r.digits);
        if (ms <= 0) return null;
        return r.repeat ? { atMs: ms, everyMs: ms, label: r.label } : { atMs: ms, label: r.label };
      })
      .filter((s): s is StepDraft => !!s),
  });

  const example = useMemo(() => {
    const first = rows.find((r) => r.label.trim())?.label.trim().toLowerCase() || 'virar';
    return `“${name.trim() || 'Bife'}: ${first}”`;
  }, [rows, name]);

  if (!isNew && !initial) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: t.bg }}>
        <StackHeader title="Cronômetro" close />
        <Txt style={{ padding: 24 }}>Esse cronômetro foi excluído.</Txt>
      </View>
    );
  }

  const applyRecipe = (r: Recipe) => {
    tap();
    setRecipeId(r.id);
    setName(r.name);
    setRows(rowsOf(r.steps));
    setSound(r.sound ?? true);
    setVoice(r.voice);
    setWarnMs(r.warnMs);
  };

  const addRow = (repeat: boolean) => {
    tap();
    const key = uid();
    setFocusKey(key);
    setRows((rs) => [...rs, { key, digits: '', label: '', repeat }]);
  };

  const addQuick = (minutes: number) => {
    if (!initial) return;
    tap();
    const at = Math.ceil((elapsedOf(initial) + timeMs) / 1000) * 1000 + minutes * 60000;
    setRows((rs) => [...rs, { key: uid(), digits: msToDigits(at), label: 'Conferir', repeat: false }]);
  };

  const save = (start: boolean) => {
    tap();
    const d = draft();
    if (isNew) {
      useKitchen.getState().create(d, timeMs, start);
      useKitchen.getState().setMode('kitchen');
    } else if (initial) {
      useKitchen.getState().update(initial.id, d, timeMs);
    }
    router.back();
  };

  const saveRecipe = () => {
    tap();
    if (!name.trim()) {
      Alert.alert('Dê um nome', 'A receita precisa de um nome para aparecer na lista.');
      return;
    }
    useKitchen.getState().saveRecipe(draft());
    Alert.alert('Receita salva', `“${name.trim()}” aparece nas receitas da próxima vez.`);
  };

  const confirmDeleteRecipe = (r: Recipe) => {
    tap();
    Alert.alert(`Apagar a receita “${r.name}”?`, 'Os cronômetros já criados não mudam.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: () => {
          useKitchen.getState().deleteRecipe(r.id);
          if (recipeId === r.id) setRecipeId(null);
        },
      },
    ]);
  };

  const confirmRemove = () => {
    if (!initial) return;
    tap();
    Alert.alert(`Excluir “${initial.name}”?`, 'Some da aba. Dá para desfazer logo em seguida.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          useKitchen.getState().remove(initial.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: t.bg }}>
      <StackHeader title={isNew ? 'Novo cronômetro' : 'Editar cronômetro'} close />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, gap: 22 }}
      >
        {isNew && recipes.length > 0 && (
          <Section title="Receitas">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              {recipes.map((r) => {
                const on = r.id === recipeId;
                return (
                  <Pressable
                    key={r.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityHint="Segure para apagar a receita"
                    onPress={() => applyRecipe(r)}
                    onLongPress={() => confirmDeleteRecipe(r)}
                    style={({ pressed }) => ({
                      height: 40,
                      paddingHorizontal: 14,
                      borderRadius: 999,
                      justifyContent: 'center',
                      borderWidth: on ? 2 : 1.5,
                      borderColor: on ? t.accent : t.divider,
                      backgroundColor: on ? t.tagAccentBg : pressed ? alpha(t.text, 8) : 'transparent',
                    })}
                  >
                    <Txt font="semibold" size={14}>
                      {r.name}
                    </Txt>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Section>
        )}

        <Section title="Nome">
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={isNew ? `Panela ${useKitchen.getState().watches.filter((w) => w.tab === useKitchen.getState().activeTab).length + 1}` : 'Nome'}
            placeholderTextColor={alpha(t.text, 45)}
            maxLength={40}
            accessibilityLabel="Nome"
            style={{
              height: 52,
              paddingHorizontal: 16,
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: t.divider,
              backgroundColor: t.surface,
              fontFamily: fonts.semibold,
              fontSize: 17,
              color: t.text,
            }}
          />
        </Section>

        <Section title={isNew ? 'Já está no fogo há' : 'Ajustar tempo'}>
          <Stepper value={timeMs} onChange={setTimeMs} signed={!isNew} />
          <Txt size={13} color={alpha(t.text, 72)}>
            {isNew ? 'Esqueceu de iniciar? Ajuste e o tempo começa daí.' : `Fica em ${fmtClock(Math.max(0, (initial ? elapsedOf(initial) : 0) + timeMs))} ao salvar.`}
          </Txt>
        </Section>

        <Section title="Etapas">
          {rows.map((r) => (
            <StepRow
              key={r.key}
              row={r}
              autoFocus={r.key === focusKey}
              onChange={(nr) => setRows((rs) => rs.map((x) => (x.key === r.key ? nr : x)))}
              onRemove={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
            />
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[
              { repeat: false, label: 'Etapa', icon: 'plus' as const },
              { repeat: true, label: 'Repetir a cada…', icon: 'repeat' as const },
            ].map((b) => (
              <Pressable
                key={b.label}
                accessibilityRole="button"
                onPress={() => addRow(b.repeat)}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 48,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderStyle: 'dashed',
                  borderColor: alpha(t.text, 35),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  backgroundColor: pressed ? alpha(t.text, 8) : 'transparent',
                })}
              >
                <Icon name={b.icon} size={16} strokeWidth={2.5} />
                <Txt font="semibold" size={14}>
                  {b.label}
                </Txt>
              </Pressable>
            ))}
          </View>
          {!isNew && initial?.running && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Txt size={13} font="semibold" color={alpha(t.text, 72)}>
                Conferir daqui a
              </Txt>
              {QUICK.map((m) => (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityLabel={`Adicionar etapa Conferir daqui a ${m} minutos`}
                  onPress={() => addQuick(m)}
                  style={({ pressed }) => ({
                    height: 36,
                    paddingHorizontal: 12,
                    borderRadius: 999,
                    justifyContent: 'center',
                    backgroundColor: alpha(t.accent2, pressed ? 40 : 26),
                  })}
                >
                  <Txt font="bold" size={13}>
                    +{m} min
                  </Txt>
                </Pressable>
              ))}
            </View>
          )}
        </Section>

        <Section title="Aviso">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
            <View style={{ flex: 1 }}>
              <Txt font="semibold" size={15}>
                Tocar som
              </Txt>
              <Txt size={13} color={alpha(t.text, 72)}>
                {sound ? 'Bipe até alguém dar OK' : 'Sem som: só vibra e fica vermelho'}
              </Txt>
            </View>
            <Toggle value={sound} onChange={setSound} label="Tocar som" />
          </View>
          {sound && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
              <View style={{ flex: 1 }}>
                <Txt font="semibold" size={15}>
                  Falar o nome da etapa
                </Txt>
                <Txt size={13} color={alpha(t.text, 72)}>
                  {example}
                </Txt>
              </View>
              <Toggle value={voice} onChange={setVoice} label="Falar o nome da etapa" />
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
            <Txt font="semibold" size={15} style={{ flex: 1 }}>
              Ficar amarelo antes
            </Txt>
            <Seg options={WARN} value={warnMs} onChange={setWarnMs} />
          </View>
        </Section>

        <Pressable
          accessibilityRole="button"
          accessibilityHint="Aparece nas receitas ao criar um cronômetro"
          onPress={saveRecipe}
          style={({ pressed }) => ({
            height: 48,
            borderRadius: 999,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            backgroundColor: pressed ? alpha(t.text, 8) : 'transparent',
          })}
        >
          <Icon name="copy" size={17} strokeWidth={2.25} />
          <Txt font="semibold" size={15}>
            Salvar como receita
          </Txt>
        </Pressable>
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 + insets.bottom, borderTopWidth: 1, borderTopColor: t.divider }}>
        <Pressable
          accessibilityRole="button"
          onPress={isNew ? () => save(false) : confirmRemove}
          style={({ pressed }) => ({
            height: 56,
            paddingHorizontal: 22,
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: t.divider,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: pressed ? alpha(t.text, 8) : 'transparent',
          })}
        >
          {!isNew && <Icon name="trash" size={17} color={danger} strokeWidth={2.25} />}
          <Txt font="semibold" size={15} color={isNew ? t.text : danger}>
            {isNew ? 'Salvar' : 'Excluir'}
          </Txt>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={isNew ? 'Salva e já começa a contar' : undefined}
          onPress={() => save(true)}
          style={({ pressed }) => ({
            flex: 1,
            height: 56,
            borderRadius: 999,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            backgroundColor: t.accent,
            opacity: pressed ? 0.88 : 1,
          })}
        >
          {isNew && <Icon name="play" size={18} color={t.onAccent} />}
          <Txt font="heading" size={18} color={t.onAccent}>
            {isNew ? 'Iniciar' : 'Salvar'}
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}

import { useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { tap } from '@/components/ui';
import { useKitchen } from '@/store/kitchen';
import { alpha, fonts, useTheme } from '@/theme';

import { Sheet } from './Sheet';

const SUGGESTIONS = ['Café da manhã', 'Almoço', 'Jantar', 'Lanche da tarde', 'Bolo', 'Churrasco'];

function Option({ icon, label, desc, danger, onPress }: { icon: IconName; label: string; desc?: string; danger?: boolean; onPress: () => void }) {
  const t = useTheme();
  const fg = danger ? (t.dark ? '#ff9b8f' : '#8f1d17') : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 10,
        marginHorizontal: -8,
        borderRadius: 18,
        backgroundColor: pressed ? alpha(t.text, 8) : 'transparent',
      })}
    >
      <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? alpha('#b3261e', 18) : t.surface }}>
        <Icon name={icon} size={21} color={fg} strokeWidth={2.25} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt font="bold" size={16} color={fg}>
          {label}
        </Txt>
        {desc ? (
          <Txt size={13} color={danger ? fg : alpha(t.text, 74)}>
            {desc}
          </Txt>
        ) : null}
      </View>
    </Pressable>
  );
}

const plural = (n: number) => (n === 1 ? '1 cronômetro' : `${n} cronômetros`);

export function TabMenuSheet({ tabId, onClose, onRename }: { tabId: string; onClose: () => void; onRename: () => void }) {
  const tabs = useKitchen((s) => s.tabs);
  const all = useKitchen((s) => s.watches);
  const watches = all.filter((w) => w.tab === tabId);
  const i = tabs.findIndex((t) => t.id === tabId);
  const tab = tabs[i];
  if (!tab) return null;
  const running = watches.filter((w) => w.running).length;
  const k = useKitchen.getState();

  const confirmDelete = () =>
    Alert.alert(`Excluir a aba “${tab.name}”?`, watches.length ? `Os ${plural(watches.length)} dela também são apagados.` : undefined, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          k.removeTab(tab.id);
          onClose();
        },
      },
    ]);

  return (
    <Sheet visible onClose={onClose} title={tab.name} subtitle={`${plural(watches.length)}${running ? ` · ${running} rodando` : ''}`}>
      <View style={{ gap: 2 }}>
        {watches.length > 0 && (
          <Option
            icon="restart"
            label="Reiniciar todos"
            desc={`Zera e pausa ${watches.length === 1 ? 'o cronômetro' : `os ${watches.length}`}. Nomes e etapas ficam para a próxima vez.`}
            onPress={() => {
              k.resetTab(tab.id);
              onClose();
            }}
          />
        )}
        <Option icon="pencil" label="Renomear" onPress={onRename} />
        <Option
          icon="copy"
          label="Duplicar aba"
          desc="Cópia zerada, boa para variar um cardápio."
          onPress={() => {
            k.duplicateTab(tab.id);
            onClose();
          }}
        />
        {i > 0 && <Option icon="back" label="Mover para a esquerda" onPress={() => k.moveTab(tab.id, -1)} />}
        {i < tabs.length - 1 && <Option icon="chevronRight" label="Mover para a direita" onPress={() => k.moveTab(tab.id, 1)} />}
        <Option icon="trash" label="Excluir aba" desc="Pede confirmação." danger onPress={confirmDelete} />
      </View>
    </Sheet>
  );
}

export function TabNameSheet({ renameId, onClose }: { renameId?: string; onClose: () => void }) {
  const t = useTheme();
  const tabs = useKitchen((s) => s.tabs);
  const activeTab = useKitchen((s) => s.activeTab);
  const watches = useKitchen((s) => s.watches);
  const editing = tabs.find((x) => x.id === renameId);
  const source = tabs.find((x) => x.id === activeTab);
  const sourceCount = watches.filter((w) => w.tab === activeTab).length;
  const [name, setName] = useState(editing?.name ?? '');
  const [copy, setCopy] = useState(false);

  const submit = () => {
    tap();
    const k = useKitchen.getState();
    if (editing) k.renameTab(editing.id, name);
    else k.addTab(name, copy ? activeTab : undefined);
    onClose();
  };

  const radio = (on: boolean, label: string, desc: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 20,
        borderWidth: 2,
        borderColor: on ? t.accent : t.surface,
        backgroundColor: on ? t.tagAccentBg : t.surface,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt font="bold" size={16}>
          {label}
        </Txt>
        <Txt size={13} color={alpha(t.text, 76)}>
          {desc}
        </Txt>
      </View>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: on ? 0 : 2,
          borderColor: alpha(t.text, 35),
          backgroundColor: on ? t.accent : 'transparent',
        }}
      >
        {on && <Icon name="check" size={13} color={t.onAccent} strokeWidth={3} />}
      </View>
    </Pressable>
  );

  return (
    <Sheet visible onClose={onClose} title={editing ? 'Renomear aba' : 'Nova aba'}>
      <View style={{ gap: 8 }}>
        <Txt kicker color={alpha(t.text, 72)}>
          Nome
        </Txt>
        <TextInput
          value={name}
          onChangeText={setName}
          autoFocus
          placeholder={editing ? editing.name : `Aba ${tabs.length + 1}`}
          placeholderTextColor={alpha(t.text, 45)}
          maxLength={30}
          returnKeyType="done"
          onSubmitEditing={submit}
          accessibilityLabel="Nome da aba"
          style={{
            height: 52,
            paddingHorizontal: 16,
            borderRadius: 16,
            borderWidth: 2,
            borderColor: t.accent,
            backgroundColor: t.surface,
            fontFamily: fonts.semibold,
            fontSize: 17,
            color: t.text,
          }}
        />
        {!editing && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {SUGGESTIONS.filter((s) => !tabs.some((x) => x.name.toLowerCase() === s.toLowerCase())).map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                onPress={() => {
                  tap();
                  setName(s);
                }}
                style={({ pressed }) => ({
                  height: 36,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  justifyContent: 'center',
                  borderWidth: 1.5,
                  borderColor: t.divider,
                  backgroundColor: pressed ? alpha(t.text, 8) : 'transparent',
                })}
              >
                <Txt font="semibold" size={13}>
                  {s}
                </Txt>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {!editing && source && sourceCount > 0 && (
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          <Txt kicker color={alpha(t.text, 72)}>
            Começar com
          </Txt>
          {radio(!copy, 'Aba vazia', 'Você adiciona os cronômetros depois.', () => setCopy(false))}
          {radio(copy, 'Copiar de outra aba', `${source.name} · ${plural(sourceCount)}, zerados`, () => setCopy(true))}
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={submit}
        style={({ pressed }) => ({ height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent, opacity: pressed ? 0.88 : 1 })}
      >
        <Txt font="heading" size={18} color={t.onAccent}>
          {editing ? 'Salvar' : 'Criar aba'}
        </Txt>
      </Pressable>
    </Sheet>
  );
}

import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';

import { Sheet } from '@/components/kitchen/Sheet';
import { Txt } from '@/components/Txt';
import { Btn } from '@/components/ui';
import { currentVersion, useUpdate, type InstallResult } from '@/store/update';
import { alpha, useTheme } from '@/theme';

const mb = (bytes: number) => (bytes / 1_048_576).toFixed(1).replace('.', ',');

export function UpdateSheet() {
  const t = useTheme();
  const { latest, open, dl, download, install, refreshDownload, close } = useUpdate();
  const [installProblem, setProblem] = useState<InstallResult | null>(null);
  const running = dl?.status === 'running';
  const problem = installProblem ?? (dl?.status === 'failed' ? 'failed' : null);

  useEffect(() => {
    if (!open || !running) return;
    const id = setInterval(refreshDownload, 500);
    return () => clearInterval(id);
  }, [open, running, refreshDownload]);

  useEffect(() => {
    if (!open) return;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refreshDownload());
    return () => sub.remove();
  }, [open, refreshDownload]);

  if (!latest) return null;

  const onInstall = () => {
    const r = install();
    setProblem(r === 'ok' ? null : r);
  };
  const onDownload = () => {
    setProblem(null);
    download();
  };

  const total = dl?.total && dl.total > 0 ? dl.total : latest.size;
  const pct = running && total ? Math.min(1, (dl?.done ?? 0) / total) : 0;

  return (
    <Sheet visible={open} onClose={() => close(!dl)} title={`Nova versão ${latest.version}`} subtitle={`Você está na ${currentVersion()}`}>
      {latest.notes.length > 0 && (
        <View style={{ gap: 6, padding: 16, borderRadius: 24, backgroundColor: t.surface }}>
          {latest.notes.map((n, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <Txt size={14} color={t.accentText}>
                •
              </Txt>
              <Txt size={14} style={{ flex: 1, lineHeight: 20 }}>
                {n}
              </Txt>
            </View>
          ))}
        </View>
      )}

      {running && (
        <View style={{ gap: 6, marginHorizontal: 4 }}>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: alpha(t.text, 12), overflow: 'hidden' }}>
            <View style={{ width: `${pct * 100}%`, height: 8, borderRadius: 4, backgroundColor: t.accent }} />
          </View>
          <Txt size={13} color={alpha(t.text, 74)}>
            Baixando · {mb(dl?.done ?? 0)} de {mb(total)} MB. Pode sair do app, o download continua.
          </Txt>
        </View>
      )}

      {problem && (
        <Txt size={13} style={{ marginHorizontal: 4, lineHeight: 18 }}>
          {problem === 'corrupt' ? 'O arquivo baixado veio com defeito. Baixe de novo.' : 'O download falhou. Confira a internet e tente de novo.'}
        </Txt>
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
        {!running && <Btn label="Agora não" variant="ghost" size={16} onPress={() => close(!dl)} />}
        {dl?.status === 'done' && problem !== 'corrupt' ? (
          <Btn label="Instalar" icon="check" variant="primary" size={16} onPress={onInstall} />
        ) : running ? (
          <Btn label="Esconder" variant="secondary" size={16} onPress={() => close(false)} />
        ) : (
          <Btn label={problem ? 'Baixar de novo' : `Atualizar · ${mb(latest.size)} MB`} variant="primary" size={16} onPress={onDownload} />
        )}
      </View>
    </Sheet>
  );
}

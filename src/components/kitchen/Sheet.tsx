import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt } from '@/components/Txt';
import { alpha, useTheme } from '@/theme';

export function Sheet({ visible, onClose, title, subtitle, children }: { visible: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* edge-to-edge: a janela não encolhe com o teclado, então o espaço vem daqui */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable accessibilityLabel="Fechar" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(32,30,29,0.52)' }} />
        <View
          style={{
            backgroundColor: t.bg,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            paddingTop: 12,
            paddingHorizontal: 20,
            paddingBottom: 24 + insets.bottom,
            gap: 14,
          }}
        >
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: alpha(t.text, 24), alignSelf: 'center' }} />
          <View style={{ marginHorizontal: 4, marginTop: 4, gap: 2 }}>
            <Txt font="heading" size={22} accessibilityRole="header">
              {title}
            </Txt>
            {subtitle ? (
              <Txt size={14} color={alpha(t.text, 74)}>
                {subtitle}
              </Txt>
            ) : null}
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

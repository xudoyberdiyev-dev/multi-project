import { validateBarcode } from '@multishop/shared/barcode';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, StyleSheet, View } from 'react-native';
import { useI18n } from '../i18n';
import { colors, space } from '../theme';
import { Banner, Button, Field, Loading, Txt } from '../ui/components';
import { createScanGate } from './scan-gate';

/** Poyabzal qutilarida uchraydigan formatlar (EAN/UPC) va ichki yorliqlar uchun Code 128. */
export const SCAN_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'];

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Normallashtirilgan kod (bo'shliqsiz, katta harf). Modalni chaqiruvchi yopadi. */
  onCode: (code: string) => void;
}

/**
 * Kamera bilan shtrix-kod skaneri (expo-camera). Ruxsat birinchi ochilganda so'raladi; rad etilsa —
 * sozlamalarga havola va qo'lda kiritish maydoni (kamera bo'lmasa ham ishlaydi).
 */
export function BarcodeScannerModal({ visible, onClose, onCode }: Props) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {visible ? <ScannerBody onClose={onClose} onCode={onCode} /> : null}
    </Modal>
  );
}

function ScannerBody({ onClose, onCode }: Omit<Props, 'visible'>) {
  const { t } = useI18n();
  const [permission, requestPermission] = useCameraPermissions();
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const gate = useRef(createScanGate()).current;
  const asked = useRef(false);

  // Foydalanuvchi "Skanerlash" ni bosdi — ruxsat hali so'ralmagan bo'lsa, bir marta so'raymiz.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !asked.current) {
      asked.current = true;
      void requestPermission();
    }
  }, [permission, requestPermission]);

  const submitManual = () => {
    const check = validateBarcode(manual);
    if (!check.ok) {
      setManualError(t('scanner.invalid'));
      return;
    }
    setManualError(null);
    onCode(check.code);
  };

  const onScanned = ({ data }: { data: string }) => {
    const check = validateBarcode(data);
    if (!check.ok || !gate.accept(check.code)) return;
    try {
      onCode(check.code);
    } finally {
      gate.release();
    }
  };

  let camera: React.ReactNode;
  if (!permission) {
    camera = <Loading />;
  } else if (permission.granted) {
    camera = (
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: SCAN_TYPES }}
        onBarcodeScanned={onScanned}
        testID="scanner-camera"
      />
    );
  } else if (permission.canAskAgain) {
    camera = (
      <View style={styles.gap}>
        <Txt>{t('scanner.permissionNeeded')}</Txt>
        <Button
          title={t('scanner.allow')}
          onPress={() => void requestPermission()}
          testID="scanner-allow"
        />
      </View>
    );
  } else {
    camera = (
      <View style={styles.gap}>
        <Banner text={t('scanner.permissionDenied')} />
        <Button
          title={t('scanner.openSettings')}
          variant="secondary"
          onPress={() => void Linking.openSettings()}
          testID="scanner-settings"
        />
      </View>
    );
  }

  return (
    <View style={styles.full} testID="scanner-modal">
      <Txt variant="h2">{t('scanner.title')}</Txt>
      {permission?.granted ? <Txt variant="small">{t('scanner.hint')}</Txt> : null}
      <View style={styles.cameraBox}>{camera}</View>
      <Field
        label={t('scanner.manual')}
        value={manual}
        onChangeText={(v) => {
          setManual(v);
          setManualError(null);
        }}
        placeholder={t('scanner.manualPlaceholder')}
        autoCapitalize="characters"
        onSubmitEditing={submitManual}
        error={manualError ?? undefined}
        testID="scanner-manual"
      />
      <Button
        title={t('scanner.submit')}
        variant="secondary"
        onPress={submitManual}
        disabled={!manual.trim()}
        testID="scanner-manual-submit"
      />
      <Button title={t('common.close')} variant="ghost" onPress={onClose} testID="scanner-close" />
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.bg, padding: space.lg, gap: space.sm },
  cameraBox: { flex: 1, minHeight: 240, justifyContent: 'center' },
  camera: { flex: 1 },
  gap: { gap: space.sm },
});

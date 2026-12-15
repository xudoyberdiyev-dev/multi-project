import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../../i18n';
import type { MenuStackParams } from '../../navigation/types';
import { MOBILE_REPORTS } from '../../reports/report-view';
import { Card, Screen, Txt } from '../../ui/components';

type Props = NativeStackScreenProps<MenuStackParams, 'Reports'>;

/** S-70 (qisqartirilgan): mobil uchun asosiy hisobotlar ro'yxati, faqat ko'rish. */
export function ReportsScreen({ navigation }: Props) {
  const { t } = useI18n();
  return (
    <Screen>
      <Txt variant="muted">{t('reports.readOnly')}</Txt>
      {MOBILE_REPORTS.map((name) => (
        <Card
          key={name}
          onPress={() => navigation.navigate('Report', { name })}
          testID={`report-${name}`}
        >
          <Txt variant="h2">{t(`reports.names.${name}`)}</Txt>
        </Card>
      ))}
    </Screen>
  );
}

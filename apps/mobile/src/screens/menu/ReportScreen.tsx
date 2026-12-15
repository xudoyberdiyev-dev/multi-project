import type { Currency } from '@multishop/shared/api-types';
import { formatDate, todayTashkent } from '@multishop/shared/format';
import { buildReportQuery, FILTERS } from '@multishop/shared/reports';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type { MenuStackParams } from '../../navigation/types';
import { columnTitle, formatCell, isIsoDate, reportCards } from '../../reports/report-view';
import { useEndpoints } from '../../services';
import {
  Button,
  Card,
  Chips,
  Empty,
  ErrorView,
  Field,
  KeyValue,
  Loading,
  Screen,
  Section,
  SwitchRow,
  Txt,
} from '../../ui/components';

type Props = NativeStackScreenProps<MenuStackParams, 'Report'>;

const monthStart = (today: string) => `${today.slice(0, 8)}01`;

/**
 * Bitta hisobot: valyuta, davr (kerak bo'lsa), qarzdorlarda "faqat muddati o'tganlar".
 * Jadval telefon uchun kartochkalarga aylantiriladi: birinchi ustun — sarlavha.
 */
export function ReportScreen({ route, navigation }: Props) {
  const { t, locale } = useI18n();
  const api = useEndpoints();
  const { name } = route.params;
  const filters = FILTERS[name];
  const today = todayTashkent();
  const [currency, setCurrency] = useState<Currency>('UZS');
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [applied, setApplied] = useState({ from: monthStart(today), to: today });
  const datesValid = isIsoDate(from) && isIsoDate(to);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t(`reports.names.${name}`) });
  }, [navigation, name, t]);

  const query = buildReportQuery(name, {
    currency,
    from: applied.from,
    to: applied.to,
    locationId: '',
    productId: '',
    saleKind: '',
    groupBy: '',
    overdueOnly,
    sort: 'volume',
    limit: '20',
  });
  const report = useQuery({
    queryKey: ['report', name, query],
    queryFn: () => api.reports.get(name, query),
  });
  const labels = { UZS: t('enums.currency.UZS'), USD: t('enums.currency.USD') };
  const r = report.data;
  const cards = r ? reportCards(r) : null;
  const [head, ...rest] = r?.columns ?? [];

  return (
    <Screen refreshing={report.isRefetching} onRefresh={() => void report.refetch()}>
      <Section title={t('reports.currency')}>
        <Chips<Currency>
          value={currency}
          onChange={setCurrency}
          options={[
            { value: 'UZS', label: t('enums.currencyName.UZS') },
            { value: 'USD', label: t('enums.currencyName.USD') },
          ]}
        />
      </Section>
      {filters.includes('period') ? (
        <Card>
          <Field
            label={t('reports.from')}
            value={from}
            onChangeText={setFrom}
            autoCapitalize="none"
          />
          <Field label={t('reports.to')} value={to} onChangeText={setTo} autoCapitalize="none" />
          {!datesValid ? <Txt variant="error">{t('reports.invalidDate')}</Txt> : null}
          <Button
            title={t('reports.show')}
            variant="secondary"
            disabled={!datesValid}
            onPress={() => setApplied({ from, to })}
          />
        </Card>
      ) : null}
      {filters.includes('overdueOnly') ? (
        <SwitchRow
          label={t('reports.overdueOnly')}
          value={overdueOnly}
          onValueChange={setOverdueOnly}
        />
      ) : null}

      {report.isLoading ? (
        <Loading />
      ) : report.error ? (
        <ErrorView error={report.error} onRetry={() => void report.refetch()} />
      ) : r && cards && head ? (
        <>
          {r.from && r.to ? (
            <Txt variant="muted">
              {t('reports.period', { from: formatDate(r.from), to: formatDate(r.to) })}
            </Txt>
          ) : null}
          {r.totals ? (
            <Card testID="report-totals">
              <Txt variant="h2">{t('reports.totals')}</Txt>
              {r.columns
                .filter((c) => r.totals?.[c.key] !== undefined && r.totals?.[c.key] !== null)
                .map((c) => (
                  <KeyValue
                    key={c.key}
                    label={columnTitle(c, locale)}
                    value={formatCell(r.totals?.[c.key], c, r.currency, labels)}
                  />
                ))}
            </Card>
          ) : null}
          {cards.rows.length === 0 ? <Empty text={t('reports.empty')} /> : null}
          {cards.rows.map((row, i) => (
            <Card key={i}>
              <Txt variant="h2">{formatCell(row[head.key], head, r.currency, labels)}</Txt>
              {rest.map((c) => (
                <KeyValue
                  key={c.key}
                  label={columnTitle(c, locale)}
                  value={formatCell(row[c.key], c, r.currency, labels)}
                />
              ))}
            </Card>
          ))}
          {cards.truncated ? (
            <Txt variant="small">
              {t('reports.rowsShown', { shown: cards.rows.length, total: cards.total })}
            </Txt>
          ) : null}
        </>
      ) : (
        <Empty text={t('reports.empty')} />
      )}
    </Screen>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import type { Currency, CustomerPaymentInput, PaymentMethod } from '@multishop/shared/api-types';
import { PAYMENT_METHODS } from '@multishop/shared/api-types';
import { isValidMoneyInput } from '@multishop/shared/money';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { shareReceipt } from '../../api/receipt';
import {
  buildCustomerPayment,
  defaultDebtCurrency,
  exceedsDebt,
  type PaymentFormValues,
} from '../../customers/payment';
import { useI18n } from '../../i18n';
import type { CustomersStackParams } from '../../navigation/types';
import { useEndpoints } from '../../services';
import {
  Banner,
  Button,
  Card,
  Chips,
  ErrorView,
  Field,
  KeyValue,
  Loading,
  Screen,
  Section,
  Txt,
  useMoney,
} from '../../ui/components';
import { useSubmit } from '../../ui/hooks';

type Props = NativeStackScreenProps<CustomersStackParams, 'CustomerPayment'>;

/** S-43 To'lov qabul qilish: qarz valyutasi, to'lov valyutasi/usuli/summasi → `POST /customer-payments`. */
export function CustomerPaymentScreen({ route, navigation }: Props) {
  const { t, locale } = useI18n();
  const api = useEndpoints();
  const money = useMoney();
  const queryClient = useQueryClient();
  const { id } = route.params;
  const customer = useQuery({ queryKey: ['customer', id], queryFn: () => api.customers.get(id) });
  const [done, setDone] = useState<{ id: string; number: string } | null>(null);
  const [shareError, setShareError] = useState<unknown>(null);

  const schema = z.object({
    debtCurrency: z.enum(['UZS', 'USD']),
    payCurrency: z.enum(['UZS', 'USD']),
    method: z.enum(['CASH', 'CARD', 'CLICK_PAYME']),
    amount: z.string().refine(isValidMoneyInput, t('sales.invalidAmount')),
    note: z.string().max(500),
  });
  const form = useForm<PaymentFormValues>({
    resolver: zodResolver(schema),
    values: customer.data
      ? {
          debtCurrency: defaultDebtCurrency(customer.data.balances),
          payCurrency: defaultDebtCurrency(customer.data.balances),
          method: 'CASH',
          amount: '',
          note: '',
        }
      : undefined,
    resetOptions: { keepDirtyValues: true },
  });
  const watched = useWatch({ control: form.control });
  const send = useSubmit((body: CustomerPaymentInput, key: string) =>
    api.customers.payment(body, key),
  );

  if (customer.isLoading) return <Loading />;
  const c = customer.data;
  if (!c) {
    return (
      <Screen>
        <ErrorView error={customer.error} onRetry={() => void customer.refetch()} />
      </Screen>
    );
  }

  const onSubmit = form.handleSubmit(async (values) => {
    const body = buildCustomerPayment(id, values);
    if (!body) {
      form.setError('amount', { message: t('sales.invalidAmount') });
      return;
    }
    const doc = await send.submit(body);
    if (!doc) return;
    setDone({ id: doc.id, number: doc.number });
    form.reset({ ...values, amount: '', note: '' });
    await queryClient.invalidateQueries({ queryKey: ['customer', id] });
    void queryClient.invalidateQueries({ queryKey: ['customers'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  });

  const values = watched as PaymentFormValues;
  const currencies: { value: Currency; label: string }[] = [
    { value: 'UZS', label: t('enums.currencyName.UZS') },
    { value: 'USD', label: t('enums.currencyName.USD') },
  ];

  return (
    <Screen>
      <Txt variant="title">{c.name}</Txt>
      <Card>
        {c.balances.map((b) => (
          <KeyValue
            key={b.currency}
            label={t('customers.debt')}
            value={money(b.debt, b.currency)}
          />
        ))}
      </Card>
      {done ? (
        <Card>
          <Banner tone="success" text={t('customers.paymentDone', { number: done.number })} />
          {shareError ? <ErrorView error={shareError} /> : null}
          <Button
            title={t('sales.receiptShare')}
            variant="secondary"
            onPress={() =>
              void shareReceipt(
                api,
                done.id,
                done.number,
                '80',
                locale,
                t('sales.receiptShare'),
              ).catch(setShareError)
            }
          />
          <Button title={t('common.done')} variant="ghost" onPress={() => navigation.goBack()} />
        </Card>
      ) : null}

      <Section title={t('customers.debtCurrency')}>
        <Controller
          control={form.control}
          name="debtCurrency"
          render={({ field }) => (
            <Chips<Currency> value={field.value} onChange={field.onChange} options={currencies} />
          )}
        />
      </Section>
      <Section title={t('customers.paymentCurrency')}>
        <Controller
          control={form.control}
          name="payCurrency"
          render={({ field }) => (
            <Chips<Currency> value={field.value} onChange={field.onChange} options={currencies} />
          )}
        />
        {values.debtCurrency && values.payCurrency && values.debtCurrency !== values.payCurrency ? (
          <Txt variant="small">{t('customers.paymentHint')}</Txt>
        ) : null}
      </Section>
      <Section title={t('customers.method')}>
        <Controller
          control={form.control}
          name="method"
          render={({ field }) => (
            <Chips<PaymentMethod>
              value={field.value}
              onChange={field.onChange}
              options={PAYMENT_METHODS.map((m) => ({
                value: m,
                label: t(`enums.paymentMethod.${m}`),
              }))}
            />
          )}
        />
      </Section>
      <Controller
        control={form.control}
        name="amount"
        render={({ field, fieldState }) => (
          <Field
            label={t('sales.amount')}
            value={field.value ?? ''}
            onChangeText={field.onChange}
            keyboardType="decimal-pad"
            error={fieldState.error?.message}
            testID="payment-amount"
          />
        )}
      />
      {values.amount && exceedsDebt(values, c.balances) ? (
        <Banner text={t('customers.overpay')} />
      ) : null}
      <Controller
        control={form.control}
        name="note"
        render={({ field }) => (
          <Field label={t('common.note')} value={field.value ?? ''} onChangeText={field.onChange} />
        )}
      />
      {send.error ? <ErrorView error={send.error} /> : null}
      <Button
        title={send.error ? t('common.resend') : t('customers.submitPayment')}
        onPress={() => void onSubmit()}
        loading={send.isPending}
        testID="payment-submit"
      />
    </Screen>
  );
}

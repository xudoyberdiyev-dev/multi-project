'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import {
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  Select,
  Spinner,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { locationsApi } from '@/lib/api/endpoints';
import type { Location, LocationType } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { qk, useLocations } from '@/lib/queries';

const TYPES: LocationType[] = ['WAREHOUSE', 'STORE'];

/** S-36 Joylar (ombor, do'kon). Huquq: settings.manage. */
export default function LocationsPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const locations = useLocations();
  const [name, setName] = useState('');
  const [type, setType] = useState<LocationType>('STORE');
  const create = useMutation({
    mutationFn: () => locationsApi.create({ name: name.trim(), type }),
    onSuccess: () => {
      setName('');
      void queryClient.invalidateQueries({ queryKey: qk.locations });
    },
  });
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('locations.title')} />
      <Card>
        <form
          className="mb-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <Input
            className="flex-1"
            aria-label={t('locations.new')}
            placeholder={t('locations.new')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Select
            aria-label={t('common.type')}
            className="w-40"
            value={type}
            onChange={(e) => setType(e.target.value as LocationType)}
          >
            {TYPES.map((x) => (
              <option key={x} value={x}>
                {t(`enums.locationType.${x}`)}
              </option>
            ))}
          </Select>
          <Button type="submit" disabled={!name.trim() || create.isPending}>
            {t('common.add')}
          </Button>
        </form>
        {create.error ? <ErrorBox error={create.error} /> : null}
        {locations.isLoading ? <Spinner label={t('common.loading')} /> : null}
        {locations.error ? <ErrorBox error={locations.error} /> : null}
        {locations.data?.length ? (
          <Table>
            <thead className="bg-slate-50">
              <tr>
                <Th>{t('common.name')}</Th>
                <Th>{t('common.type')}</Th>
                <Th>{t('common.status')}</Th>
                <Th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {locations.data.map((l) => (
                <LocationRow key={l.id} location={l} />
              ))}
            </tbody>
          </Table>
        ) : null}
      </Card>
    </div>
  );
}

function LocationRow({ location }: { location: Location }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [name, setName] = useState(location.name);
  const [type, setType] = useState<LocationType>(location.type);
  const update = useMutation({
    mutationFn: (body: { name?: string; type?: LocationType; isActive?: boolean }) =>
      locationsApi.update(location.id, body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: qk.locations }),
  });
  const dirty = name.trim() !== location.name || type !== location.type;
  return (
    <>
      <tr>
        <Td>
          <Input
            aria-label={t('common.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Td>
        <Td>
          <Select
            aria-label={t('common.type')}
            value={type}
            onChange={(e) => setType(e.target.value as LocationType)}
          >
            {TYPES.map((x) => (
              <option key={x} value={x}>
                {t(`enums.locationType.${x}`)}
              </option>
            ))}
          </Select>
        </Td>
        <Td>
          <Badge tone={location.isActive ? 'green' : 'gray'}>
            {location.isActive ? t('common.active') : t('common.inactive')}
          </Badge>
        </Td>
        <Td className="whitespace-nowrap text-right">
          <Button
            size="sm"
            variant="secondary"
            disabled={!dirty || !name.trim() || update.isPending}
            onClick={() => update.mutate({ name: name.trim(), type })}
          >
            {t('common.save')}
          </Button>{' '}
          <Button
            size="sm"
            variant="ghost"
            disabled={update.isPending}
            onClick={() => update.mutate({ isActive: !location.isActive })}
          >
            {location.isActive ? t('common.inactive') : t('common.active')}
          </Button>
        </Td>
      </tr>
      {update.error ? (
        <tr>
          <Td colSpan={4}>
            <ErrorBox error={update.error} />
          </Td>
        </tr>
      ) : null}
    </>
  );
}

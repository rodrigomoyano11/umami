import { Button, Column, Text } from '@umami/react-zen';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, type FormEvent, useId, useState } from 'react';
import { Panel } from '@/components/common/Panel';
import { useApi } from '@/components/hooks';
import {
  type BusinessProfileReport,
  MAX_BUSINESS_PROFILE_CSV_BYTES,
} from '@/lib/business-profile/schema';
import styles from './BusinessProfilePage.module.css';

const REPORT_DATES = /(\d{4}-\d{2}-\d{2})\s+-\s+(\d{4}-\d{2}-\d{2})(?:\s+-\s+[^/\\]+)?\.csv$/i;

export function BusinessProfileImport({
  websiteId,
  onImported,
}: {
  websiteId: string;
  onImported: (report: BusinessProfileReport) => void;
}) {
  const t = useTranslations('businessProfile');
  const { post, useMutation } = useApi();
  const id = useId();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const upload = useMutation({
    mutationFn: async (file: File): Promise<BusinessProfileReport> => {
      if (file.size > MAX_BUSINESS_PROFILE_CSV_BYTES) {
        throw Object.assign(new Error(), { code: 'report_too_large' });
      }

      return post(`/websites/${websiteId}/business-profile`, {
        csv: await file.text(),
        startDate,
        endDate,
      });
    },
  });
  const errorCode = upload.error && 'code' in upload.error ? upload.error.code : undefined;
  const errorLabel =
    errorCode === 'invalid_csv'
      ? 'invalidCsv'
      : errorCode === 'profile_mismatch'
        ? 'wrongProfile'
        : errorCode === 'report_too_large'
          ? 'reportTooLarge'
          : 'importFailed';

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const dates = event.currentTarget.files?.[0]?.name.match(REPORT_DATES);

    setStartDate(dates?.[1] ?? '');
    setEndDate(dates?.[2] ?? '');
    upload.reset();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('csv');

    if (!(file instanceof File) || upload.isPending) {
      return;
    }

    upload.mutate(file, {
      onSuccess: report => {
        form.reset();
        setStartDate('');
        setEndDate('');
        onImported(report);
      },
    });
  }

  return (
    <Panel title={t('importTitle')} description={t('importDescription')}>
      <form
        aria-label={t('importTitle')}
        method="post"
        action={`${process.env.basePath || ''}/api/websites/${websiteId}/business-profile`}
        onSubmit={handleSubmit}
      >
        <Column gap="4">
          <div className={styles.importFields}>
            <label className={styles.field}>
              <span>{t('csvFile')}</span>
              <input
                className={styles.input}
                type="file"
                name="csv"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                aria-describedby={`${id}-format`}
                disabled={upload.isPending}
                required
              />
            </label>
            <label className={styles.field}>
              <span>{t('startDate')}</span>
              <input
                className={styles.input}
                type="date"
                name="startDate"
                value={startDate}
                max={endDate || undefined}
                onChange={event => {
                  setStartDate(event.currentTarget.value);
                  upload.reset();
                }}
                disabled={upload.isPending}
                required
              />
            </label>
            <label className={styles.field}>
              <span>{t('endDate')}</span>
              <input
                className={styles.input}
                type="date"
                name="endDate"
                value={endDate}
                min={startDate || undefined}
                onChange={event => {
                  setEndDate(event.currentTarget.value);
                  upload.reset();
                }}
                disabled={upload.isPending}
                required
              />
            </label>
          </div>
          <Text id={`${id}-format`} size="sm" color="muted">
            {t('exportFormat')}
          </Text>
          <div>
            <Button type="submit" variant="primary" isDisabled={upload.isPending}>
              {upload.isPending ? t('importing') : t('importCsv')}
            </Button>
          </div>
          <div role="status">{upload.isSuccess && <Text size="sm">{t('imported')}</Text>}</div>
          {upload.isError && (
            <div role="alert">
              <Text>{t(errorLabel)}</Text>
            </div>
          )}
        </Column>
      </form>
    </Panel>
  );
}

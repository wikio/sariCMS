'use client';

import { useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  CircleAlert, CircleCheck, FileJson, FileSpreadsheet, FileUp,
  LoaderCircle, Pause, RefreshCw,
} from 'lucide-react';
import { cmsAdminCreate, cmsAdminList, cmsAdminUpdate } from '@/lib/cms-admin';
import {
  BULK_IMPORT_SCHEMAS,
  applyImportColumnMap,
  createDefaultColumnMap,
  findImportMatch,
  getImportSchema,
  makeImportTemplate,
  parseImportFile,
  validateImportRecords,
  type ImportModule,
  type ParsedRecord,
} from '@/lib/bulk-content-import';

type ImportReport = {
  created: number;
  updated: number;
  failed: Array<{ row?: number; message: string }>;
  skipped: number;
  stopped: boolean;
};

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_RECORDS = 1000;

export default function BulkContentImporter() {
  const locale = useLocale();
  const t = useTranslations('admin.bulkImport');
  const fileInput = useRef<HTMLInputElement>(null);
  const stopRef = useRef(false);
  const [moduleKey, setModuleKey] = useState<ImportModule>('news');
  const [selectedFieldsByModule, setSelectedFieldsByModule] = useState<Record<ImportModule, string[]>>(() => Object.fromEntries(
    BULK_IMPORT_SCHEMAS.map((item) => [item.key, item.fields.map((field) => field.key)]),
  ) as Record<ImportModule, string[]>);
  const [columnMapByModule, setColumnMapByModule] = useState<Partial<Record<ImportModule, Record<string, string>>>>({});
  const [matchFieldsByModule, setMatchFieldsByModule] = useState<Record<ImportModule, string[]>>(() => Object.fromEntries(
    BULK_IMPORT_SCHEMAS.map((item) => [item.key, item.matchFields]),
  ) as Record<ImportModule, string[]>);
  const [updateExistingByModule, setUpdateExistingByModule] = useState<Partial<Record<ImportModule, boolean>>>({});
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [fileName, setFileName] = useState('');
  const [rawRows, setRawRows] = useState<Record<string, unknown>[] | null>(null);
  const [parseError, setParseError] = useState('');
  const [skipInvalid, setSkipInvalid] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<ImportReport | null>(null);
  const schema = getImportSchema(moduleKey);
  const selectedFields = selectedFieldsByModule[moduleKey] || schema.fields.map((field) => field.key);
  const matchFields = matchFieldsByModule[moduleKey] || schema.matchFields;
  const updateExisting = updateExistingByModule[moduleKey] ?? false;
  const sourceColumns = useMemo(() => rawRows?.[0] ? Object.keys(rawRows[0]) : [], [rawRows]);
  const allMappedRows = useMemo(() => rawRows ? applyImportColumnMap(rawRows, columnMap) : null, [rawRows, columnMap]);
  const mappedRows = useMemo(() => rawRows
    ? applyImportColumnMap(rawRows, columnMap, selectedFields)
    : null, [rawRows, columnMap, selectedFields]);
  const records = useMemo<ParsedRecord[]>(() => mappedRows
    ? validateImportRecords(moduleKey, mappedRows, locale)
    : [], [mappedRows, moduleKey, locale]);
  const invalidCount = records.filter((record) => record.errors.length).length;
  const warningCount = records.reduce((total, record) => total + record.warnings.length, 0);
  const validCount = records.length - invalidCount;

  const reset = () => {
    if (running) return;
    setFileName('');
    setRawRows(null);
    setColumnMap({});
    setColumnMapByModule({});
    setParseError('');
    setReport(null);
    setSkipInvalid(false);
    setProgress(0);
    if (fileInput.current) fileInput.current.value = '';
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    setReport(null);
    setSkipInvalid(false);
    setParseError('');
    setRawRows(null);
    setFileName(file.name);
    if (file.size > MAX_FILE_BYTES) {
      setParseError(t('fileTooLarge', { size: '5 Mo' }));
      return;
    }
    try {
      const parsed = parseImportFile(await file.text(), file.name);
      if (!parsed.length) throw new Error(t('emptyFile'));
      if (parsed.length > MAX_RECORDS) throw new Error(t('tooManyRecords', { count: MAX_RECORDS }));
      const currentSchema = getImportSchema(moduleKey);
      const initialMap = createDefaultColumnMap(Object.keys(parsed[0] || {}), currentSchema.fields);
      setColumnMap(initialMap);
      setColumnMapByModule({ [moduleKey]: initialMap });
      setRawRows(parsed);
    } catch (error) {
      setParseError(error instanceof Error ? error.message : t('parseError'));
    }
  };

  const downloadTemplate = (format: 'csv' | 'json') => {
    const body = makeImportTemplate(schema, format, selectedFields);
    const blob = new Blob([format === 'csv' ? `\uFEFF${body}` : body], {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${schema.resource}-modele.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const startImport = async () => {
    if (!rawRows || !validCount || matchFields.length === 0 || (invalidCount > 0 && !skipInvalid)) return;
    const message = t('confirmImport', {
      count: validCount,
      module: t(`modules.${moduleKey}`),
      action: updateExisting ? t('updateActionWithUpdates') : t('updateAction'),
    });
    if (!window.confirm(message)) return;
    stopRef.current = false;
    setRunning(true);
    setProgress(0);
    setReport(null);
    const failed: ImportReport['failed'] = [];
    let created = 0;
    let updated = 0;
    let skippedExisting = 0;
    let attempted = 0;
    const toImport = records.filter((record) => record.errors.length === 0);
    try {
      const existing: Record<string, unknown>[] = [];
      for (let page = 1; page <= 500; page += 1) {
        const chunk = await cmsAdminList<Record<string, unknown>>(schema.resource, { page, limit: 100 });
        existing.push(...chunk);
        if (chunk.length < 100) break;
        if (page === 500) throw new Error(t('tooManyExistingRecords'));
      }
      for (const record of toImport) {
        if (stopRef.current) break;
        attempted += 1;
        try {
          const compareRow = allMappedRows?.[record.rowNumber - 2] || {};
          const compareCandidate = { ...record.payload, ...compareRow };
          for (const field of matchFields) {
            if (!Object.hasOwn(compareRow, field)) delete compareCandidate[field];
          }
          const result = findImportMatch(compareCandidate, existing, matchFields);
          if (result.missingFields.length) {
            failed.push({ row: fileName.toLowerCase().endsWith('.csv') ? record.rowNumber : record.rowNumber - 1, message: t('missingMatchValues', { fields: result.missingFields.join(', ') }) });
          } else if (result.ambiguous) {
            failed.push({ row: fileName.toLowerCase().endsWith('.csv') ? record.rowNumber : record.rowNumber - 1, message: t('ambiguousMatch') });
          } else if (result.match) {
            if (!updateExisting) {
              skippedExisting += 1;
            } else if (result.match.id === undefined || result.match.id === null) {
              failed.push({ row: fileName.toLowerCase().endsWith('.csv') ? record.rowNumber : record.rowNumber - 1, message: t('matchedRecordMissingId') });
            } else {
              const updatedItem = await cmsAdminUpdate<Record<string, unknown>>(schema.resource, String(result.match.id), record.payload);
              const existingIndex = existing.indexOf(result.match);
              if (existingIndex >= 0) existing[existingIndex] = {
                ...result.match,
                ...record.payload,
                ...(updatedItem && typeof updatedItem === 'object' ? updatedItem : {}),
              };
              updated += 1;
            }
          } else {
            const createdItem = await cmsAdminCreate<Record<string, unknown>>(schema.resource, record.payload);
            existing.push({
              ...record.payload,
              ...(createdItem && typeof createdItem === 'object' ? createdItem : {}),
            });
            created += 1;
          }
        } catch (error) {
          failed.push({
            row: fileName.toLowerCase().endsWith('.csv') ? record.rowNumber : record.rowNumber - 1,
            message: error instanceof Error ? error.message : t('unknownError'),
          });
        }
        setProgress(attempted);
      }
    } catch (error) {
      failed.push({
        message: t('lookupError', { message: error instanceof Error ? error.message : t('unknownError') }),
      });
    } finally {
      const stopped = stopRef.current && attempted < toImport.length;
      const notAttempted = stopped ? toImport.length - attempted : 0;
      setReport({ created, updated, failed, skipped: invalidCount + skippedExisting + notAttempted, stopped });
      setRunning(false);
    }
  };

  const rowNumber = (record: ParsedRecord) => fileName.toLowerCase().endsWith('.csv')
    ? record.rowNumber
    : record.rowNumber - 1;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header>
        <p className="text-sm font-bold uppercase tracking-wide text-sari-blue">{t('eyebrow')}</p>
        <h1 className="mt-1 text-2xl font-black text-sari-dark dark:text-white">{t('title')}</h1>
        <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-gray-300">{t('intro')}</p>
      </header>

      <section className="grid gap-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717] lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
        <div className="space-y-4">
          <label className="block">
            <span className="mb-2 block text-sm font-bold text-sari-dark dark:text-white">{t('module')}</span>
            <select
              className="ad-input w-full"
              value={moduleKey}
              disabled={running}
              onChange={(event) => {
                const nextModule = event.target.value as ImportModule;
                const nextSchema = getImportSchema(nextModule);
                setModuleKey(nextModule);
                const nextMap = columnMapByModule[nextModule] || (rawRows?.[0]
                  ? createDefaultColumnMap(Object.keys(rawRows[0]), nextSchema.fields)
                  : {});
                setColumnMap(nextMap);
                if (rawRows?.[0] && !columnMapByModule[nextModule]) setColumnMapByModule((current) => ({ ...current, [nextModule]: nextMap }));
                setReport(null);
                setSkipInvalid(false);
              }}
            >
              {BULK_IMPORT_SCHEMAS.map((item) => (
                <option key={item.key} value={item.key}>{t(`modules.${item.key}`)}</option>
              ))}
            </select>
          </label>

          <details className="rounded-xl border border-gray-200 p-3 dark:border-gray-700" open>
            <summary className="cursor-pointer text-sm font-bold text-sari-dark dark:text-white">{t('configureColumns')} · {t('selectedColumnCount', { selected: selectedFields.length, total: schema.fields.length })}</summary>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('configureColumnsHint')}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {schema.fields.map((field) => {
                const checked = selectedFields.includes(field.key);
                return <label key={field.key} className="inline-flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200">
                  <input type="checkbox" checked={checked} disabled={running || field.required} onChange={(event) => {
                    const enabled = event.target.checked;
                    setSelectedFieldsByModule((current) => ({
                      ...current,
                      [moduleKey]: enabled
                        ? [...(current[moduleKey] || []), field.key]
                        : (current[moduleKey] || []).filter((key) => key !== field.key),
                    }));
                  }} className="mt-0.5" />
                  <span>{field.key}{field.required ? `* · ${t('requiredField')}` : ''}</span>
                </label>;
              })}
            </div>
          </details>

          <details className="rounded-xl border border-gray-200 p-3 dark:border-gray-700" open>
            <summary className="cursor-pointer text-sm font-bold text-sari-dark dark:text-white">{t('existingRecords')}</summary>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('comparisonFieldsHint')}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {schema.fields.map((field) => <label key={`match-${field.key}`} className="inline-flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200">
                <input type="checkbox" checked={matchFields.includes(field.key)} disabled={running} onChange={(event) => {
                  const enabled = event.target.checked;
                  setMatchFieldsByModule((current) => ({
                    ...current,
                    [moduleKey]: enabled
                      ? [...(current[moduleKey] || schema.matchFields), field.key]
                      : (current[moduleKey] || schema.matchFields).filter((key) => key !== field.key),
                  }));
                }} className="mt-0.5" />
                <span>{field.key}{!selectedFields.includes(field.key) ? ` · ${t('matchOnlyField')}` : ''}</span>
              </label>)}
            </div>
            {matchFields.length === 0 && <p role="alert" className="mt-2 text-xs font-semibold text-red-600">{t('matchFieldRequired')}</p>}
            <label className="mt-4 flex cursor-pointer items-start gap-2 border-t border-gray-200 pt-3 text-sm dark:border-gray-700">
              <input type="checkbox" checked={updateExisting} disabled={running} onChange={(event) => setUpdateExistingByModule((current) => ({ ...current, [moduleKey]: event.target.checked }))} className="mt-1" />
              <span><strong>{t('updateExisting')}</strong><span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{t('updateExistingHint')}</span></span>
            </label>
          </details>

          <div>
            <span className="mb-2 block text-sm font-bold text-sari-dark dark:text-white">{t('file')}</span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.json,text/csv,application/json"
                disabled={running}
                onChange={(event) => void onFile(event.target.files?.[0])}
                className="block w-full max-w-xl text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-sari-blue file:px-4 file:py-2 file:font-semibold file:text-white hover:file:opacity-90 dark:text-gray-300"
              />
              {rawRows && !running && (
                <button type="button" className="ad-btn ad-btn-ghost" onClick={reset}>
                  <RefreshCw className="mr-2 inline h-4 w-4" />{t('reset')}
                </button>
              )}
            </div>
            {fileName && <p className="mt-2 text-xs text-gray-500">{fileName}</p>}
            {parseError && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">{parseError}</p>}
          </div>

          {rawRows && sourceColumns.length > 0 && <div className="space-y-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <div><h2 className="text-sm font-bold text-sari-dark dark:text-white">{t('mapColumns')}</h2><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('mapColumnsHint')}</p></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {sourceColumns.map((header) => <label key={header} className="space-y-1 text-sm">
                <span className="block truncate font-semibold" title={header}>{header}</span>
                <select className="ad-input w-full" value={columnMap[header] || ''} disabled={running} onChange={(event) => {
                  const nextMap = { ...columnMap, [header]: event.target.value };
                  setColumnMap(nextMap);
                  setColumnMapByModule((current) => ({ ...current, [moduleKey]: nextMap }));
                }}>
                  <option value="">{t('ignoreColumn')}</option>
                  {schema.fields.map((field) => {
                    const usedByAnother = Object.entries(columnMap).some(([otherHeader, target]) => otherHeader !== header && target === field.key);
                    return <option key={field.key} value={field.key} disabled={usedByAnother}>{field.key}{field.required ? '*' : ''}</option>;
                  })}
                </select>
              </label>)}
            </div>
          </div>}

          <div className="flex flex-wrap gap-2">
            <button type="button" className="ad-btn ad-btn-ghost" onClick={() => downloadTemplate('csv')}>
              <FileSpreadsheet className="mr-2 inline h-4 w-4" />{t('downloadCsv')}
            </button>
            <button type="button" className="ad-btn ad-btn-ghost" onClick={() => downloadTemplate('json')}>
              <FileJson className="mr-2 inline h-4 w-4" />{t('downloadJson')}
            </button>
          </div>
        </div>

        <aside className="rounded-xl bg-slate-50 p-4 text-sm dark:bg-[#202020]">
          <h2 className="font-bold text-sari-dark dark:text-white">{t('schemaTitle')}</h2>
          <p className="mt-2 text-gray-600 dark:text-gray-300">
            <strong>{t('requiredFields')}:</strong> {schema.fields.filter((field) => field.required).map((field) => field.key).join(', ')}
          </p>
          <p className="mt-2 break-words text-gray-600 dark:text-gray-300">
            <strong>{t('availableFields')}:</strong> {schema.fields.filter((field) => selectedFields.includes(field.key)).map((field) => `${field.key}${field.required ? '*' : ''}`).join(', ')}
          </p>
          <p className="mt-3 text-xs leading-5 text-gray-500 dark:text-gray-400">{t(`hints.${moduleKey}`)}</p>
          <p className="mt-2 text-xs leading-5 text-gray-500 dark:text-gray-400">{t('formatHint')}</p>
          <p className="mt-2 text-xs leading-5 text-gray-500 dark:text-gray-400">{t('dateFormatHint')}</p>
        </aside>
      </section>

      {rawRows && (
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#171717]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-sari-dark dark:text-white">{t('preview')}</h2>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                {t('summary', { total: records.length, valid: validCount, invalid: invalidCount })}
              </p>
            </div>
            <div className="flex items-center gap-2 text-sm">
              {invalidCount === 0 && warningCount === 0
                ? <CircleCheck className="h-5 w-5 text-green-600" />
                : <CircleAlert className="h-5 w-5 text-amber-600" />}
              <span>{invalidCount > 0 ? t('reviewErrors') : warningCount > 0 ? t('reviewWarnings', { count: warningCount }) : t('allValid')}</span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-[#202020]">
                <tr><th className="px-3 py-2">{t('row')}</th><th className="px-3 py-2">{t('recordTitle')}</th><th className="px-3 py-2">{t('validation')}</th></tr>
              </thead>
              <tbody>
                {records.slice(0, 12).map((record, index) => {
                  const label = String(record.payload.title || record.payload.name || record.payload.slug || '—');
                  return (
                    <tr key={`${record.rowNumber}-${index}`} className="border-t border-gray-100 align-top dark:border-gray-800">
                      <td className="whitespace-nowrap px-3 py-2 font-mono">{rowNumber(record)}</td>
                      <td className="max-w-sm px-3 py-2">{label}</td>
                      <td className="px-3 py-2">
                        {record.errors.length ? (
                          <ul className="list-inside list-disc text-red-600">{record.errors.map((error, i) => <li key={i}>{error}</li>)}</ul>
                        ) : (
                          <div><span className="text-green-700 dark:text-green-400">{t('valid')}</span>
                            {record.warnings.map((field) => <p key={field} className="mt-1 text-xs text-amber-700 dark:text-amber-300">{t('dateFallbackWarning', { field })}</p>)}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {records.length > 12 && <p className="text-xs text-gray-500">{t('showingFirst', { shown: 12, total: records.length })}</p>}

          {invalidCount > 0 && (
            <label className="flex cursor-pointer items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
              <input type="checkbox" checked={skipInvalid} disabled={running} onChange={(event) => setSkipInvalid(event.target.checked)} className="mt-1" />
              <span>{t('skipInvalid')}</span>
            </label>
          )}

          {running && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span>{t('progress', { current: progress, total: validCount })}</span>
                <button type="button" className="ad-btn ad-btn-ghost" onClick={() => { stopRef.current = true; }}>
                  <Pause className="mr-2 inline h-4 w-4" />{t('stop')}
                </button>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                <div className="h-full bg-sari-blue transition-all" style={{ width: `${validCount ? Math.min(100, (progress / validCount) * 100) : 0}%` }} />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="ad-btn ad-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
              disabled={running || validCount === 0 || matchFields.length === 0 || (invalidCount > 0 && !skipInvalid)}
              onClick={() => void startImport()}
            >
              {running ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
              {running ? t('importing') : t('importButton', { count: validCount })}
            </button>
            {invalidCount > 0 && !skipInvalid && <span className="text-xs text-amber-700 dark:text-amber-300">{t('validationBlocked')}</span>}
          </div>
        </section>
      )}

      {report && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#171717]" aria-live="polite">
          <h2 className="text-lg font-bold text-sari-dark dark:text-white">{t('resultTitle')}</h2>
          <p className="mt-2 text-sm text-gray-700 dark:text-gray-200">
            {t('resultSummary', { created: report.created, updated: report.updated, failed: report.failed.length, skipped: report.skipped })}
            {report.stopped ? ` ${t('stoppedNotice')}` : ''}
          </p>
          {report.failed.length > 0 && (
            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm dark:bg-red-950/30">
              {report.failed.map((item, index) => (
                <p key={`${item.row ?? 'lookup'}-${index}`}>{item.row !== undefined && <><strong>{t('row')} {item.row}:</strong> </>}{item.message}</p>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

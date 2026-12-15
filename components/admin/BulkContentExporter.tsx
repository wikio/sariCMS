'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileJson, FileSpreadsheet, LoaderCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { cmsAdminList } from '@/lib/cms-admin';
import { BULK_IMPORT_SCHEMAS, type ImportModule } from '@/lib/bulk-content-import';

type ExportModule = ImportModule | 'products' | 'hero';
type ExportField = { key: string; type?: string };
type ExportSchema = { key: ExportModule; resource: string; fields: ExportField[] };
const EXPORT_SCHEMAS: ExportSchema[] = [
  ...BULK_IMPORT_SCHEMAS,
  { key: 'products', resource: 'products', fields: ['name', 'slug', 'locale', 'category', 'sku', 'price', 'shortDesc', 'fullDesc', 'image', 'gallery', 'inStock', 'stockQty', 'stockFinal', 'currency', 'deliveryTime', 'features', 'specs', 'options', 'catalogPdf', 'status', 'sortOrder'].map((key) => ({ key })) },
  { key: 'hero', resource: 'hero', fields: ['title', 'locale', 'eyebrow', 'subtitle', 'description', 'image', 'cta', 'ctaLink', 'sortOrder', 'status'].map((key) => ({ key })) },
];

type OutputFormat = 'csv' | 'json' | 'xls';
type ContentRow = Record<string, unknown>;
const EXTRA_FIELDS = ['id', 'createdAt', 'updatedAt'];
const MAX_EXPORT_ROWS = 100_000;

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function csvCell(value: unknown): string {
  const raw = cellText(value);
  const text = typeof value === 'string' && /^[\t\r ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function xmlEscape(value: unknown): string {
  return cellText(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function selectedRows(rows: ContentRow[], fields: string[]): ContentRow[] {
  return rows.map((row) => Object.fromEntries(fields.map((field) => [field, row[field] ?? null])));
}

function makeExcelXml(rows: ContentRow[], fields: string[]): string {
  const headers = `<Row>${fields.map((field) => `<Cell><Data ss:Type="String">${xmlEscape(field)}</Data></Cell>`).join('')}</Row>`;
  const body = rows.map((row) => `<Row>${fields.map((field) => {
    const value = row[field];
    const dateLike = /(?:date|At)$/i.test(field) && typeof value === 'string' && Number.isFinite(Date.parse(value));
    const type = dateLike ? 'DateTime' : typeof value === 'number' ? 'Number' : typeof value === 'boolean' ? 'Boolean' : 'String';
    return `<Cell><Data ss:Type="${type}">${xmlEscape(value)}</Data></Cell>`;
  }).join('')}</Row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Export"><Table>${headers}${body}</Table></Worksheet></Workbook>`;
}

export default function BulkContentExporter() {
  const locale = useLocale();
  const t = useTranslations('admin.bulkExport');
  const [moduleKey, setModuleKey] = useState<ExportModule>('news');
  const [format, setFormat] = useState<OutputFormat>('csv');
  const [selectedFieldsByModule, setSelectedFieldsByModule] = useState<Partial<Record<ExportModule, string[]>>>({});
  const [rows, setRows] = useState<ContentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [idFrom, setIdFrom] = useState('');
  const [idTo, setIdTo] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateFieldByModule, setDateFieldByModule] = useState<Partial<Record<ExportModule, string>>>({});
  const [categories, setCategories] = useState<string[]>([]);
  const loadToken = useRef(0);
  const schema = useMemo(() => EXPORT_SCHEMAS.find((item) => item.key === moduleKey)!, [moduleKey]);
  const fields = useMemo(() => [...EXTRA_FIELDS, ...schema.fields.map((field) => field.key)], [schema]);
  const selectedFields = selectedFieldsByModule[moduleKey] || fields;
  const dateFields = [...schema.fields.filter((field) => field.type === 'date'), { key: 'createdAt' }, { key: 'updatedAt' }];
  const dateField = dateFieldByModule[moduleKey] || dateFields[0]?.key || '';
  const hasCategory = schema.fields.some((field) => field.key === 'category');

  const loadRows = useCallback(async (target: ExportModule) => {
    const requestToken = ++loadToken.current;
    const targetSchema = EXPORT_SCHEMAS.find((item) => item.key === target)!;
    setLoading(true);
    setError('');
    try {
      const result: ContentRow[] = [];
      for (let page = 1; page <= MAX_EXPORT_ROWS / 100 + 1; page += 1) {
        const batch = await cmsAdminList<ContentRow>(targetSchema.resource, { page, limit: 100 });
        if (requestToken !== loadToken.current) return;
        result.push(...batch);
        if (result.length > MAX_EXPORT_ROWS) throw new Error(t('tooManyRows', { count: MAX_EXPORT_ROWS }));
        if (batch.length < 100) break;
      }
      setRows(result);
      setSelectedFieldsByModule((current) => current[target] ? current : ({ ...current, [target]: [...EXTRA_FIELDS, ...targetSchema.fields.map((field) => field.key)] }));
    } catch (e) {
      if (requestToken !== loadToken.current) return;
      setError(e instanceof Error ? e.message : t('loadError'));
      setRows([]);
    } finally {
      if (requestToken === loadToken.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => { void loadRows(moduleKey); }, [moduleKey, loadRows]);

  const categoryOptions = useMemo(() => [...new Set(rows
    .map((row) => typeof row.category === 'string' ? row.category.trim() : '')
    .filter(Boolean))].sort((a, b) => a.localeCompare(b, locale)), [rows, locale]);

  const filteredRows = useMemo(() => rows.filter((row) => {
    const id = Number(row.id);
    if (idFrom && (!Number.isFinite(id) || id < Number(idFrom))) return false;
    if (idTo && (!Number.isFinite(id) || id > Number(idTo))) return false;
    if (categories.length && (!hasCategory || !categories.includes(String(row.category ?? '').trim()))) return false;
    if (dateFrom || dateTo) {
      const value = Date.parse(String(row[dateField] ?? ''));
      if (!Number.isFinite(value)) return false;
      if (dateFrom && value < Date.parse(`${dateFrom}T00:00:00.000Z`)) return false;
      if (dateTo && value >= Date.parse(`${dateTo}T00:00:00.000Z`) + 86400000) return false;
    }
    return true;
  }), [rows, idFrom, idTo, categories, hasCategory, dateFrom, dateTo, dateField]);

  const toggleField = (field: string) => setSelectedFieldsByModule((current) => {
    const selected = current[moduleKey] || fields;
    return { ...current, [moduleKey]: selected.includes(field) ? selected.filter((item) => item !== field) : [...selected, field] };
  });

  const toggleCategory = (category: string) => setCategories((current) => current.includes(category)
    ? current.filter((item) => item !== category)
    : [...current, category]);

  const exportFile = () => {
    if (!selectedFields.length || !filteredRows.length) return;
    const data = selectedRows(filteredRows, selectedFields);
    let body: string;
    let mime: string;
    let extension: string;
    if (format === 'json') {
      body = JSON.stringify(data, null, 2);
      mime = 'application/json;charset=utf-8';
      extension = 'json';
    } else if (format === 'xls') {
      body = makeExcelXml(data, selectedFields);
      mime = 'application/vnd.ms-excel;charset=utf-8';
      extension = 'xls';
    } else {
      body = `\uFEFF${[selectedFields.map(csvCell).join(';'), ...data.map((row) => selectedFields.map((field) => csvCell(row[field])).join(';'))].join('\r\n')}`;
      mime = 'text/csv;charset=utf-8';
      extension = 'csv';
    }
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${schema.resource}-export.${extension}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header><p className="text-sm font-bold uppercase tracking-wide text-sari-blue">{t('eyebrow')}</p><h1 className="mt-1 text-2xl font-black text-sari-dark dark:text-white">{t('title')}</h1><p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-gray-300">{t('intro')}</p></header>

      <section className="grid gap-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717] lg:grid-cols-2">
        <label className="block"><span className="mb-2 block text-sm font-bold">{t('module')}</span><select className="ad-input w-full" value={moduleKey} onChange={(event) => { setModuleKey(event.target.value as ExportModule); setCategories([]); setIdFrom(''); setIdTo(''); setDateFrom(''); setDateTo(''); }}>
          {EXPORT_SCHEMAS.map((item) => <option key={item.key} value={item.key}>{t(`modules.${item.key}`)}</option>)}
        </select></label>
        <label className="block"><span className="mb-2 block text-sm font-bold">{t('format')}</span><select className="ad-input w-full" value={format} onChange={(event) => setFormat(event.target.value as OutputFormat)}><option value="csv">CSV</option><option value="json">JSON</option><option value="xls">Excel (.xls)</option></select></label>
      </section>

      <section className="grid gap-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717] lg:grid-cols-2">
        <div className="space-y-4"><h2 className="font-bold">{t('filters')}</h2>
          <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm"><span className="mb-1 block">{t('idFrom')}</span><input type="number" min="1" className="ad-input w-full" value={idFrom} onChange={(event) => setIdFrom(event.target.value)} /></label><label className="text-sm"><span className="mb-1 block">{t('idTo')}</span><input type="number" min="1" className="ad-input w-full" value={idTo} onChange={(event) => setIdTo(event.target.value)} /></label></div>
          {dateFields.length > 0 && <div className="space-y-2"><label className="block text-sm"><span className="mb-1 block">{t('dateField')}</span><select className="ad-input w-full" value={dateField} onChange={(event) => setDateFieldByModule((current) => ({ ...current, [moduleKey]: event.target.value }))}>{dateFields.map((field) => <option key={field.key} value={field.key}>{field.key}</option>)}</select></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm"><span className="mb-1 block">{t('dateFrom')}</span><input type="date" className="ad-input w-full" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label><label className="text-sm"><span className="mb-1 block">{t('dateTo')}</span><input type="date" className="ad-input w-full" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label></div></div>}
          {hasCategory && <div><h3 className="mb-2 text-sm font-semibold">{t('categories')}</h3>{categoryOptions.length ? <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">{categoryOptions.map((category) => <label key={category} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={categories.includes(category)} onChange={() => toggleCategory(category)} />{category}</label>)}</div> : <p className="text-xs text-gray-500">{t('noCategories')}</p>}</div>}
        </div>
        <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold">{t('fields')}</h2><div className="flex items-center gap-3"><span className="text-xs text-gray-500">{t('selectedFields', { count: selectedFields.length })}</span><button type="button" className="text-xs font-semibold text-sari-blue" onClick={() => setSelectedFieldsByModule((current) => ({ ...current, [moduleKey]: selectedFields.length === fields.length ? [] : [...fields] }))}>{selectedFields.length === fields.length ? t('clearFields') : t('selectAllFields')}</button></div></div><div className="max-h-[28rem] space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-3 dark:border-gray-700">{fields.map((field) => <label key={field} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedFields.includes(field)} onChange={() => toggleField(field)} />{field}</label>)}</div></div>
      </section>

      <div className="flex flex-wrap items-center gap-3"><button type="button" className="ad-btn ad-btn-primary" disabled={loading || !filteredRows.length || !selectedFields.length} onClick={exportFile}>{format === 'json' ? <FileJson className="mr-2 inline h-4 w-4" /> : format === 'xls' ? <FileSpreadsheet className="mr-2 inline h-4 w-4" /> : <Download className="mr-2 inline h-4 w-4" />}{t('exportButton')}</button>{loading && <span className="flex items-center gap-2 text-sm text-gray-500"><LoaderCircle className="h-4 w-4 animate-spin"/>{t('loadingData')}</span>}<span className="text-sm text-gray-600 dark:text-gray-300">{t('rowCount', { loaded: rows.length, filtered: filteredRows.length })}</span></div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}

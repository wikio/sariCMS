'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Database, LoaderCircle, Play, ScanSearch } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAdminAuth } from '@/components/admin/useAdminAuth';
import { cmsAdminFetch } from '@/lib/cms-admin';
import { BULK_IMPORT_SCHEMAS, type ImportModule } from '@/lib/bulk-content-import';

type Task = 'repair-parent-ids' | 'compact-ids';
type Job = {
  id: string;
  task: Task;
  mode: 'preview' | 'apply';
  modules: string[];
  state: 'running' | 'completed' | 'failed';
  output: string;
  startedAt: string;
  completedAt?: string;
  exitCode?: number | null;
};

const MODULE_KEYS = ['news', 'events', 'pages', 'careers', 'authors', 'testimonials', 'services', 'solutions', 'partners', 'products', 'hero'] as const;
type ContentModule = (typeof MODULE_KEYS)[number];
const RENUMBER_CONFIRMATION = 'RENUMEROTER LES IDS';

export default function ContentIdMaintenance() {
  const t = useTranslations('admin.contentMaintenance');
  const { user, loading } = useAdminAuth();
  const isSuperAdmin = user?.type === 'admin' && (user.role === 'super-admin' || user.permissions?.includes('*'));
  const [modules, setModules] = useState<ContentModule[]>([...MODULE_KEYS]);
  const [job, setJob] = useState<Job | null>(null);
  const [preview, setPreview] = useState<Job | null>(null);
  const [confirmedBackup, setConfirmedBackup] = useState(false);
  const [acknowledgedExternalIds, setAcknowledgedExternalIds] = useState(false);
  const [confirmationText, setConfirmationText] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const modulesKey = useMemo(() => [...modules].sort().join(','), [modules]);

  useEffect(() => {
    if (!job || job.state !== 'running') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const updated = await cmsAdminFetch<Job>(`/content-maintenance/jobs/${encodeURIComponent(job.id)}`);
        if (cancelled) return;
        setJob(updated);
        if (updated.mode === 'preview' && updated.state === 'completed') setPreview(updated);
        if (updated.state === 'running') timer = setTimeout(poll, 1500);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : t('requestFailed'));
          timer = setTimeout(poll, 3000);
        }
      }
    };
    timer = setTimeout(poll, 1200);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [job?.id, job?.state, t]);

  const toggleModule = (key: ContentModule) => setModules((current) => current.includes(key)
    ? current.filter((module) => module !== key)
    : [...current, key]);

  const canApply = (task: Task) => preview?.state === 'completed' && preview.task === task && [...preview.modules].sort().join(',') === modulesKey;

  const startJob = async (task: Task, mode: 'preview' | 'apply') => {
    if (!isSuperAdmin || starting || modules.length === 0) return;
    setStarting(true);
    setError('');
    if (mode === 'preview') setPreview(null);
    try {
      const created = await cmsAdminFetch<Job>('/content-maintenance/jobs', {
        method: 'POST',
        timeoutMs: 20_000,
        json: {
          task,
          mode,
          modules,
          ...(mode === 'apply' ? {
            previewJobId: preview?.id,
            confirmedDatabaseBackup: confirmedBackup,
            acknowledgedExternalIds,
            confirmationText,
          } : {}),
        },
      });
      setJob(created);
      if (mode === 'apply') {
        setPreview(null);
        setConfirmedBackup(false);
        setAcknowledgedExternalIds(false);
        setConfirmationText('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('requestFailed'));
    } finally {
      setStarting(false);
    }
  };

  if (loading) return <div className="mx-auto max-w-5xl p-6">{t('loading')}</div>;
  if (!isSuperAdmin) return <div className="mx-auto max-w-3xl rounded-2xl border border-red-200 bg-white p-6 text-red-700 shadow-sm">{t('forbidden')}</div>;

  const jobMatchesPreview = job?.mode === 'preview' && job.state === 'completed' && canApply(job.task);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <header>
        <p className="text-sm font-bold uppercase tracking-wide text-sari-blue">{t('eyebrow')}</p>
        <h1 className="mt-1 text-2xl font-black text-sari-dark dark:text-white">{t('title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t('intro')}</p>
      </header>

      <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-100">
        <div className="flex gap-3"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /><div><strong>{t('safetyTitle')}</strong><p className="mt-1">{t('safetyHint')}</p></div></div>
      </section>

      <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717]">
        <div className="flex items-center justify-between gap-3"><h2 className="font-bold">{t('selectModules')}</h2><button type="button" className="text-sm font-semibold text-sari-blue" onClick={() => setModules(modules.length === MODULE_KEYS.length ? [] : [...MODULE_KEYS])}>{modules.length === MODULE_KEYS.length ? t('clearSelection') : t('selectAll')}</button></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {MODULE_KEYS.map((key) => <label key={key} className="flex items-center gap-2 rounded-lg border border-gray-200 p-2 text-sm dark:border-gray-700"><input type="checkbox" checked={modules.includes(key)} onChange={() => toggleModule(key)} disabled={starting || job?.state === 'running'} /><span>{t(`modules.${key}`)}</span></label>)}
        </div>
        {modules.length === 0 && <p className="text-sm text-red-600">{t('selectAtLeastOne')}</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717]">
          <div className="flex items-center gap-2"><ScanSearch className="h-5 w-5 text-sari-blue"/><h2 className="font-bold">{t('repairTitle')}</h2></div>
          <p className="text-sm text-gray-600 dark:text-gray-300">{t('repairHint')}</p>
          <button type="button" className="ad-btn ad-btn-ghost" disabled={starting || job?.state === 'running' || !modules.length} onClick={() => void startJob('repair-parent-ids', 'preview')}><ScanSearch className="mr-2 inline h-4 w-4"/>{t('previewRepair')}</button>
          <button type="button" className="ad-btn ad-btn-primary disabled:opacity-50" disabled={starting || job?.state === 'running' || !canApply('repair-parent-ids') || !confirmedBackup} onClick={() => void startJob('repair-parent-ids', 'apply')}><Play className="mr-2 inline h-4 w-4"/>{t('applyRepair')}</button>
        </section>

        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717]">
          <div className="flex items-center gap-2"><Database className="h-5 w-5 text-sari-blue"/><h2 className="font-bold">{t('compactTitle')}</h2></div>
          <p className="text-sm text-gray-600 dark:text-gray-300">{t('compactHint')}</p>
          <button type="button" className="ad-btn ad-btn-ghost" disabled={starting || job?.state === 'running' || !modules.length} onClick={() => void startJob('compact-ids', 'preview')}><ScanSearch className="mr-2 inline h-4 w-4"/>{t('previewCompact')}</button>
          <button type="button" className="ad-btn ad-btn-primary disabled:opacity-50" disabled={starting || job?.state === 'running' || !canApply('compact-ids') || !confirmedBackup || !acknowledgedExternalIds || confirmationText !== RENUMBER_CONFIRMATION} onClick={() => void startJob('compact-ids', 'apply')}><Database className="mr-2 inline h-4 w-4"/>{t('applyCompact')}</button>
        </section>
      </div>

      <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717]">
        <h2 className="font-bold">{t('applyChecklist')}</h2>
        <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={confirmedBackup} disabled={starting || job?.state === 'running'} onChange={(event) => setConfirmedBackup(event.target.checked)} /><span>{t('backupConfirmation')}</span></label>
        <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={acknowledgedExternalIds} disabled={starting || job?.state === 'running'} onChange={(event) => setAcknowledgedExternalIds(event.target.checked)} /><span>{t('externalIdAcknowledgment')}</span></label>
        <label className="block max-w-md text-sm"><span className="mb-1 block">{t('typeConfirmation', { phrase: RENUMBER_CONFIRMATION })}</span><input className="ad-input w-full" value={confirmationText} disabled={starting || job?.state === 'running'} onChange={(event) => setConfirmationText(event.target.value)} autoComplete="off" /></label>
        <p className="text-xs text-gray-500 dark:text-gray-400">{t('applyOnlyAfterPreview')}</p>
      </section>

      {starting && <p className="flex items-center gap-2 text-sm"><LoaderCircle className="h-4 w-4 animate-spin"/>{t('starting')}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {job && <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-[#171717]">
        <div className="flex items-center gap-2"><h2 className="font-bold">{job.mode === 'preview' ? t('previewResult') : t('applyResult')}</h2>{job.state === 'running' && <LoaderCircle className="h-4 w-4 animate-spin"/>}<span className="text-xs text-gray-500">{t(`states.${job.state}`)}</span></div>
        {job.mode === 'preview' && job.state === 'completed' && jobMatchesPreview && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950/20 dark:text-green-200">{t('previewReady')}</p>}
        <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-4 font-mono text-xs text-green-200" dir="ltr">{job.output || t('noOutput')}</pre>
        {job.state === 'failed' && <p className="text-sm text-red-600">{t('jobFailed', { code: job.exitCode ?? 'n/a' })}</p>}
      </section>}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import GedPicker from '@/components/admin/GedPicker';

/** Reusable image URL / GED chooser with upload and live preview. */
export default function HomeImageValue({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('admin.home');
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          className="ad-input min-w-0 flex-1"
          value={value}
          disabled={disabled}
          placeholder="https://… ou /uploads/…"
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="ad-btn ad-btn-ghost whitespace-nowrap" disabled={disabled} onClick={() => setOpen(true)}>
          <ImagePlus className="h-4 w-4" /> {t('chooseImage')}
        </button>
        {value && <button type="button" className="ad-btn ad-btn-ghost" disabled={disabled} onClick={() => onChange('')} aria-label={t('removeImage')} title={t('removeImage')}>
          <X className="h-4 w-4" /> {t('removeImage')}
        </button>}
      </div>
      {value && <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value} alt="" className="h-20 w-28 rounded-lg border object-cover" style={{ borderColor: 'var(--ad-line)' }} />
        <span className="max-w-md break-all text-xs" style={{ color: 'var(--ad-muted)' }}>{value}</span>
      </div>}
      {open && <GedPicker accept="image/*" onClose={() => setOpen(false)} onPick={(url) => { onChange(url); setOpen(false); }} />}
    </div>
  );
}

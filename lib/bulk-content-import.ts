export type ImportModule =
  | 'news'
  | 'events'
  | 'pages'
  | 'careers'
  | 'authors'
  | 'testimonials'
  | 'services'
  | 'solutions'
  | 'partners';

type ValueType = 'string' | 'int' | 'boolean' | 'stringArray' | 'array' | 'media' | 'date' | 'email';
export interface ImportField {
  key: string;
  type?: ValueType;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  values?: string[];
  nestedRequired?: string[];
  allowStringEntries?: boolean;
}
export interface ImportModuleSchema {
  key: ImportModule;
  resource: string;
  label: string;
  matchFields: string[];
  requiredNote?: string;
  fields: ImportField[];
  sample: Record<string, unknown>;
}
export interface ParsedRecord {
  rowNumber: number;
  payload: Record<string, unknown>;
  errors: string[];
  warnings: string[];
}

const STATUS = ['draft', 'published', 'archived'];
const SLUG = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;

export const BULK_IMPORT_SCHEMAS: ImportModuleSchema[] = [
  {
    key: 'news', resource: 'news', matchFields: ['slug', 'locale'], label: 'Articles',
    fields: [
      { key: 'title', required: true, minLength: 4, maxLength: 220 }, { key: 'slug', maxLength: 180 },
      { key: 'locale', maxLength: 8 }, { key: 'category', maxLength: 80 }, { key: 'classification', maxLength: 80 },
      { key: 'sujet', maxLength: 120 }, { key: 'authorName', maxLength: 120 }, { key: 'authorId', type: 'int', min: 1 },
      { key: 'date', type: 'date' }, { key: 'publicationDate', type: 'date' }, { key: 'readTime', maxLength: 20 },
      { key: 'shortDesc', maxLength: 500 }, { key: 'fullContent' }, { key: 'image', maxLength: 500 },
      { key: 'tags', type: 'stringArray' }, { key: 'legacyId', maxLength: 120 }, { key: 'parentId', type: 'int', min: 1 }, { key: 'isDefault', type: 'boolean' }, { key: 'status', values: STATUS },
    ],
    sample: { title: 'Nouvelle technologie médicale', slug: 'nouvelle-technologie-medicale', locale: 'fr', category: 'Innovation', shortDesc: 'Présentation de la nouveauté', fullContent: 'Texte complet…', tags: ['innovation', 'santé'], status: 'draft' },
  },
  {
    key: 'events', resource: 'events', matchFields: ['slug', 'locale'], label: 'Événements',
    fields: [
      { key: 'title', required: true, minLength: 4, maxLength: 220 }, { key: 'slug', maxLength: 180 },
      { key: 'locale', maxLength: 8 }, { key: 'type', maxLength: 80 }, { key: 'category', maxLength: 80 },
      { key: 'targetAudience', maxLength: 200 }, { key: 'date', type: 'date' },
      { key: 'startDate', type: 'date' }, { key: 'endDate', type: 'date' }, { key: 'location', maxLength: 200 },
      { key: 'shortDesc', maxLength: 500 }, { key: 'fullContent' }, { key: 'image', maxLength: 500 },
      { key: 'isSariEvent', type: 'boolean' }, { key: 'registrationUrl', maxLength: 2048 },
      { key: 'agenda', type: 'array', nestedRequired: ['title'], allowStringEntries: true }, { key: 'legacyId', maxLength: 120 }, { key: 'parentId', type: 'int', min: 1 }, { key: 'isDefault', type: 'boolean' }, { key: 'status', values: STATUS },
    ],
    sample: { title: 'Journée portes ouvertes', slug: 'journee-portes-ouvertes', locale: 'fr', startDate: '2026-09-20T09:00:00Z', endDate: '2026-09-20T17:00:00Z', location: 'Montréal', isSariEvent: true, registrationUrl: '', agenda: [{ time: '09:00', title: 'Accueil', description: 'Inscription des participants' }], status: 'draft' },
  },
  {
    key: 'pages', resource: 'pages', matchFields: ['slug', 'locale'], label: 'Pages',
    fields: [
      { key: 'slug', required: true, maxLength: 160 }, { key: 'locale', maxLength: 8 },
      { key: 'kind', required: true, values: ['legal', 'about', 'generic'] },
      { key: 'subtype', values: ['simple', 'gallery', 'flyer', 'slide', 'scroll', 'full', 'constructor'] },
      { key: 'title', required: true, minLength: 2, maxLength: 200 }, { key: 'subtitle', maxLength: 300 },
      { key: 'category', maxLength: 80 }, { key: 'content' }, { key: 'media', type: 'media' },
      { key: 'slides', type: 'array' }, { key: 'sections', type: 'array' }, { key: 'features', type: 'stringArray' },
      { key: 'pdfUrl', maxLength: 500 }, { key: 'status', values: STATUS }, { key: 'publishedAt', type: 'date' },
      { key: 'sortOrder', type: 'int', min: 0 },
    ],
    sample: { slug: 'a-propos', locale: 'fr', kind: 'about', subtype: 'simple', title: 'À propos de SARI', subtitle: 'Notre entreprise', content: 'Présentation…', features: ['Expertise', 'Accompagnement'], status: 'draft' },
  },
  {
    key: 'careers', resource: 'careers', matchFields: ['slug', 'locale'], label: 'Offres d’emploi',
    fields: [
      { key: 'title', required: true, minLength: 4, maxLength: 220 }, { key: 'slug', maxLength: 180 },
      { key: 'locale', maxLength: 8 }, { key: 'type', maxLength: 40 }, { key: 'location', maxLength: 160 },
      { key: 'salary', maxLength: 80 }, { key: 'shortDesc', maxLength: 500 }, { key: 'fullDesc' },
      { key: 'image', maxLength: 500 }, { key: 'typeTravail', maxLength: 80 }, { key: 'mission', maxLength: 1000 },
      { key: 'objectifs', type: 'stringArray' }, { key: 'prerequis', type: 'stringArray' },
      { key: 'experience', maxLength: 120 }, { key: 'workflow', type: 'stringArray' },
      { key: 'benefits', type: 'stringArray' }, { key: 'contact', maxLength: 160 },
      { key: 'applyAuth', values: ['required', 'optional', 'inherit'] },
      { key: 'legacyId', maxLength: 120 }, { key: 'parentId', type: 'int', min: 1 },
      { key: 'isDefault', type: 'boolean' }, { key: 'status', values: [...STATUS, 'closed'] },
    ],
    sample: { title: 'Technicien biomédical', slug: 'technicien-biomedical', locale: 'fr', type: 'CDI', location: 'Québec', mission: 'Installer et entretenir les équipements médicaux.', objectifs: ['Installation', 'Maintenance'], prerequis: ['Diplôme pertinent'], status: 'draft' },
  },
  {
    key: 'authors', resource: 'authors', matchFields: ['slug', 'locale'], label: 'Auteurs',
    fields: [
      { key: 'name', required: true, minLength: 2, maxLength: 160 }, { key: 'role', maxLength: 180 },
      { key: 'bio', maxLength: 2000 }, { key: 'email', type: 'email', maxLength: 180 },
      { key: 'photo', maxLength: 500 }, { key: 'slug', maxLength: 180 }, { key: 'locale', maxLength: 8 },
      { key: 'isFallback', type: 'boolean' }, { key: 'sortOrder', type: 'int' },
      { key: 'status', values: ['draft', 'published'] }, { key: 'legacyId', maxLength: 120 },
      { key: 'parentId', type: 'int', min: 1 }, { key: 'isDefault', type: 'boolean' },
    ],
    sample: { name: 'Dr. Nadia Martin', role: 'Cardiologue', bio: 'Spécialiste en santé cardiovasculaire.', email: 'nadia@example.com', locale: 'fr', isFallback: false, status: 'published' },
  },
  {
    key: 'testimonials', resource: 'testimonials', matchFields: ['name', 'locale'], label: 'Témoignages',
    fields: [
      { key: 'name', required: true, minLength: 2, maxLength: 120 }, { key: 'text', required: true, minLength: 4, maxLength: 2000 },
      { key: 'role', maxLength: 120 }, { key: 'clinic', maxLength: 160 }, { key: 'image', maxLength: 500 },
      { key: 'rating', type: 'int', min: 1, max: 5 }, { key: 'locale', maxLength: 8 },
      { key: 'sortOrder', type: 'int', min: 0 }, { key: 'legacyId', maxLength: 120 },
      { key: 'parentId', type: 'int', min: 1 }, { key: 'isDefault', type: 'boolean' }, { key: 'status', values: STATUS },
    ],
    sample: { name: 'Marie L.', text: 'Service professionnel et accompagnement remarquable.', role: 'Directrice', clinic: 'Clinique du Centre', rating: 5, locale: 'fr', status: 'published' },
  },
  {
    key: 'services', resource: 'services', matchFields: ['slug', 'locale'], label: 'Services',
    fields: [
      { key: 'title', required: true, minLength: 2, maxLength: 200 }, { key: 'slug', maxLength: 180 },
      { key: 'locale', maxLength: 8 }, { key: 'icon', maxLength: 80 }, { key: 'color', maxLength: 80 },
      { key: 'image', maxLength: 500 }, { key: 'shortDesc', maxLength: 500 }, { key: 'fullDesc' },
      { key: 'features', type: 'stringArray' }, { key: 'faq', type: 'array', nestedRequired: ['q', 'a'] },
      { key: 'sortOrder', type: 'int', min: 0 }, { key: 'legacyId', maxLength: 120 },
      { key: 'parentId', type: 'int', min: 1 }, { key: 'isDefault', type: 'boolean' }, { key: 'status', values: STATUS },
    ],
    sample: { title: 'Installation et maintenance', slug: 'installation-maintenance', locale: 'fr', shortDesc: 'Installation et entretien des équipements.', features: ['Installation', 'Maintenance préventive'], faq: [{ q: 'Quels délais ?', a: 'Selon la région et le type d’équipement.' }], status: 'draft' },
  },
  {
    key: 'solutions', resource: 'solutions', matchFields: ['slug', 'locale'], label: 'Solutions',
    fields: [
      { key: 'title', required: true, minLength: 2, maxLength: 200 }, { key: 'slug', maxLength: 80 },
      { key: 'locale', maxLength: 8 }, { key: 'legacyId', maxLength: 64 }, { key: 'shortDesc', maxLength: 500 },
      { key: 'fullDesc' }, { key: 'icon', maxLength: 80 }, { key: 'image', maxLength: 500 },
      { key: 'color', maxLength: 40 }, { key: 'productIds', type: 'stringArray' },
      { key: 'features', type: 'stringArray' }, { key: 'faq', type: 'array', nestedRequired: ['q', 'a'] },
      { key: 'sortOrder', type: 'int', min: 0 }, { key: 'parentId', type: 'int', min: 1 },
      { key: 'isDefault', type: 'boolean' }, { key: 'status', values: STATUS },
    ],
    sample: { title: 'Diagnostic et imagerie', slug: 'diagnostic-imagerie', locale: 'fr', legacyId: 'solution-001', shortDesc: 'Solutions d’imagerie médicale.', productIds: [12, 18], features: ['Imagerie', 'Diagnostic'], status: 'draft' },
  },
  {
    key: 'partners', resource: 'partners', matchFields: ['slug', 'locale'], label: 'Partenaires',
    fields: [
      { key: 'name', required: true, minLength: 2, maxLength: 160 }, { key: 'locale', maxLength: 8 },
      { key: 'slug', required: true, minLength: 1, maxLength: 191 }, { key: 'logo', maxLength: 500 }, { key: 'category', maxLength: 80 },
      { key: 'website', maxLength: 300 }, { key: 'sortOrder', type: 'int', min: 0 }, { key: 'legacyId', maxLength: 120 },
      { key: 'parentId', type: 'int', min: 1 }, { key: 'isDefault', type: 'boolean' }, { key: 'status', values: STATUS },
    ],
    sample: { name: 'MediTech', slug: 'meditech', locale: 'fr', category: 'Équipement médical', website: 'https://example.com', logo: 'https://example.com/logo.png', status: 'published' },
  },
];

export function getImportSchema(key: string): ImportModuleSchema {
  const schema = BULK_IMPORT_SCHEMAS.find((item) => item.key === key);
  if (!schema) throw new Error(`Module d’import inconnu: ${key}`);
  return schema;
}

function normalizeColumnName(value: string): string {
  const normalized = value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const aliases: Record<string, string> = {
    titre: 'title', nom: 'name', descriptioncourte: 'shortdesc', descriptioncomplete: 'fullcontent',
    identifiantparent: 'parentid', idparent: 'parentid', parent: 'parentid', pardefaut: 'isdefault',
  };
  return aliases[normalized] || normalized;
}

export function createDefaultColumnMap(headers: string[], fields: ImportField[]): Record<string, string> {
  const byNormalizedName = new Map(fields.map((field) => [normalizeColumnName(field.key), field.key]));
  const assigned = new Set<string>();
  return Object.fromEntries(headers.map((header) => {
    const candidate = byNormalizedName.get(normalizeColumnName(header)) || '';
    const target = candidate && !assigned.has(candidate) ? candidate : '';
    if (target) assigned.add(target);
    return [header, target];
  }));
}

export function findImportMatch<T extends Record<string, unknown>>(
  candidate: Record<string, unknown>,
  existing: T[],
  matchFields: string[],
): { match?: T; ambiguous: boolean; missingFields: string[] } {
  if (matchFields.length === 0) return { ambiguous: false, missingFields: [] };
  const keyValues = matchFields.map((field) => normalizeMatchValue(matchFieldValue(candidate, field)));
  const missingFields = matchFields.filter((_, index) => keyValues[index] === null);
  if (missingFields.length) return { ambiguous: false, missingFields };
  const matches = existing.filter((item) => matchFields.every((field, index) => normalizeMatchValue(matchFieldValue(item, field)) === keyValues[index]));
  return matches.length === 1
    ? { match: matches[0], ambiguous: false, missingFields: [] }
    : { ambiguous: matches.length > 1, missingFields: [] };
}

function matchFieldValue(record: Record<string, unknown>, field: string): unknown {
  const value = record[field];
  if (field !== 'slug' || (typeof value === 'string' && value.trim())) return value;
  const label = record.title ?? record.name;
  if (typeof label !== 'string' || !label.trim()) return value;
  const hasLatin = /[a-zA-Z]/.test(label);
  const base = hasLatin ? label.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : label;
  return base.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

function normalizeMatchValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const normalized = value.trim().toLocaleLowerCase();
    return normalized || null;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export function applyImportColumnMap(
  rows: Record<string, unknown>[],
  columnMap: Record<string, string>,
  enabledFields?: string[],
): Record<string, unknown>[] {
  const enabled = enabledFields ? new Set(enabledFields) : null;
  return rows.map((row) => {
    const mapped: Record<string, unknown> = {};
    for (const [source, target] of Object.entries(columnMap)) {
      if (!target || (enabled && !enabled.has(target)) || !Object.hasOwn(row, source)) continue;
      mapped[target] = row[source];
    }
    return mapped;
  });
}

function detectDelimiter(firstLine: string): string {
  let best = ',';
  let max = -1;
  for (const delimiter of [',', ';', '\t']) {
    let count = 0;
    let quoted = false;
    for (let i = 0; i < firstLine.length; i += 1) {
      if (firstLine[i] === '"') {
        if (quoted && firstLine[i + 1] === '"') i += 1;
        else quoted = !quoted;
      } else if (!quoted && firstLine[i] === delimiter) count += 1;
    }
    if (count > max) { best = delimiter; max = count; }
  }
  return best;
}

export function parseCsv(text: string): Record<string, string>[] {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  const delimiter = detectDelimiter(firstLine);
  const grid: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else { cell += char; }
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n') {
      row.push(cell.replace(/\r$/, '')); grid.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (quoted) throw new Error('CSV invalide : guillemet non fermé.');
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, '')); grid.push(row); }
  while (grid.length && grid[grid.length - 1].every((value) => value.trim() === '')) grid.pop();
  if (!grid.length) throw new Error('Le fichier CSV est vide.');
  const headers = grid[0].map((value) => value.trim());
  if (headers.some((header) => !header)) throw new Error('Chaque colonne CSV doit avoir un nom.');
  const duplicate = headers.find((header, index) => headers.indexOf(header) !== index);
  if (duplicate) throw new Error(`Colonne CSV répétée : ${duplicate}.`);
  return grid.slice(1).map((values, index) => {
    if (values.length > headers.length) {
      throw new Error(`CSV invalide : la ligne ${index + 2} contient plus de cellules que l’en-tête.`);
    }
    return Object.fromEntries(headers.map((header, column) => [header, values[column] ?? '']));
  });
}

export function parseImportFile(text: string, filename: string): Record<string, unknown>[] {
  if (filename.toLowerCase().endsWith('.csv')) return parseCsv(text);
  let parsed: unknown;
  try { parsed = JSON.parse(text); }
  catch (error) { throw new Error(`JSON invalide : ${error instanceof Error ? error.message : 'erreur de syntaxe'}`); }
  if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown }).records)) {
    return (parsed as { records: Record<string, unknown>[] }).records;
  }
  throw new Error('Le JSON doit être un tableau de fiches ou un objet contenant un tableau « records ».');
}

function parseStructured(value: unknown, field: ImportField): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (field.type === 'stringArray') {
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) return JSON.parse(trimmed);
    return trimmed.split('|').map((item) => item.trim()).filter(Boolean);
  }
  if (field.type === 'array' || (field.type === 'media' && trimmed.startsWith('['))) {
    if (!trimmed) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      // L'agenda accepte aussi la notation de type dictionnaire souvent utilisée
      // dans les CSV : ["10h00": "Inauguration"]. Ce n'est pas du JSON valide
      // (une paire clé/valeur doit être dans un objet), on la lit donc comme tel.
      if (field.key !== 'agenda' || !trimmed.startsWith('[') || !trimmed.endsWith(']')) throw error;
      parsed = JSON.parse(`{${trimmed.slice(1, -1)}}`);
    }
    if (field.key === 'agenda' && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.entries(parsed as Record<string, unknown>).map(([time, description]) => {
        if (typeof description !== 'string' && typeof description !== 'number') {
          throw new Error(`agenda : la valeur associée à « ${time} » doit être du texte`);
        }
        return `${time}: ${String(description)}`;
      });
    }
    return parsed;
  }
  if (field.type === 'media') return trimmed;
  return value;
}

export function normalizeImportDate(value: unknown, locale = 'fr'): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value < 1 || value > 2958465) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000)).toISOString();
  }
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;

  const isoDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    const [, year, month, day] = isoDate;
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (parsed.getUTCFullYear() !== Number(year) || parsed.getUTCMonth() !== Number(month) - 1 || parsed.getUTCDate() !== Number(day)) return null;
    return parsed.toISOString();
  }

  const isoDateTime = raw.match(/^(\d{4})-(\d{2})-(\d{2})[Tt ]/);
  if (isoDateTime) {
    const [, year, month, day] = isoDateTime;
    const datePart = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (datePart.getUTCFullYear() !== Number(year) || datePart.getUTCMonth() !== Number(month) - 1 || datePart.getUTCDate() !== Number(day)) return null;
  }

  const localized = raw.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,3}))?)?)?$/);
  if (localized) {
    const [, first, second, yearRaw, hour = '0', minute = '0', secondOfMinute = '0', millisecond = '0'] = localized;
    const a = Number(first);
    const b = Number(second);
    const year = Number(yearRaw) < 100 ? (Number(yearRaw) < 50 ? 2000 + Number(yearRaw) : 1900 + Number(yearRaw)) : Number(yearRaw);
    const monthFirst = a > 12 ? false : b > 12 ? true : locale.toLowerCase().startsWith('en');
    const month = monthFirst ? a : b;
    const day = monthFirst ? b : a;
    const h = Number(hour);
    const min = Number(minute);
    const sec = Number(secondOfMinute);
    const ms = Number(millisecond.padEnd(3, '0'));
    const parsed = new Date(Date.UTC(year, month - 1, day, h, min, sec, ms));
    if (month < 1 || month > 12 || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day || h > 23 || min > 59 || sec > 59) return null;
    return parsed.toISOString();
  }

  // Excel often exports dates as day serials; a comma may be the decimal mark.
  if (/^\d+(?:[.,]\d+)?$/.test(raw)) {
    const serial = Number(raw.replace(',', '.'));
    if (Number.isFinite(serial) && serial >= 1 && serial <= 2958465) {
      return new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000)).toISOString();
    }
  }

  const timestamp = Date.parse(raw);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

function coerce(value: unknown, field: ImportField, locale = 'fr'): unknown {
  const raw = parseStructured(value, field);
  switch (field.type || 'string') {
    case 'int': {
      if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
      if (typeof raw !== 'string' || !/^-?\d+$/.test(raw.trim())) throw new Error('doit être un entier');
      const n = Number(raw);
      if (!Number.isSafeInteger(n)) throw new Error('dépasse la plage des entiers sûrs');
      return n;
    }
    case 'boolean':
      if (raw === true || raw === 1 || raw === '1' || (typeof raw === 'string' && raw.toLowerCase() === 'true')) return true;
      if (raw === false || raw === 0 || raw === '0' || (typeof raw === 'string' && raw.toLowerCase() === 'false')) return false;
      throw new Error('doit valoir true/false ou 1/0');
    case 'stringArray':
      if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string' && typeof entry !== 'number')) throw new Error('doit être une liste de valeurs texte');
      return raw.map(String);
    case 'array':
      if (!Array.isArray(raw)) throw new Error('doit être un tableau JSON');
      if (field.nestedRequired) {
        raw.forEach((entry, i) => {
          if (field.allowStringEntries && typeof entry === 'string') {
            if (!entry.trim()) throw new Error(`élément ${i + 1} ne peut pas être vide`);
            return;
          }
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`élément ${i + 1} doit être un objet JSON`);
          for (const key of field.nestedRequired!) {
            if (typeof (entry as Record<string, unknown>)[key] !== 'string' || !(entry as Record<string, string>)[key].trim()) {
              throw new Error(`élément ${i + 1} : champ « ${key} » requis`);
            }
          }
        });
      }
      return raw;
    case 'media':
      if (typeof raw === 'string' || (Array.isArray(raw) && raw.every((item) => typeof item === 'string'))) return raw;
      throw new Error('doit être une URL ou un tableau JSON d’URLs');
    case 'date': {
      const normalized = normalizeImportDate(raw, locale);
      if (!normalized) throw new Error('date invalide ou format non reconnu');
      return normalized;
    }
    case 'email':
      if (typeof raw !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) throw new Error('adresse e-mail invalide');
      return raw;
    default:
      if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') throw new Error('doit être une valeur texte');
      return String(raw);
  }
}

export function validateImportRecords(
  moduleKey: string,
  input: Record<string, unknown>[],
  defaultLocale: string,
): ParsedRecord[] {
  const schema = getImportSchema(moduleKey);
  const fieldMap = new Map(schema.fields.map((field) => [field.key, field]));
  return input.map((source, index) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const payload: Record<string, unknown> = {};
    const rowNumber = index + 2;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      return { rowNumber, payload, errors: ['La fiche doit être un objet.'], warnings };
    }
    for (const key of Object.keys(source)) {
      if (!fieldMap.has(key)) errors.push(`Champ inconnu « ${key} » (noms camelCase requis).`);
    }
    for (const field of schema.fields) {
      const value = (source as Record<string, unknown>)[field.key];
      if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
        if (field.required) errors.push(`Champ requis « ${field.key} » manquant.`);
        continue;
      }
      if (field.type === 'date') {
        const normalizedDate = normalizeImportDate(value, defaultLocale);
        if (normalizedDate) {
          payload[field.key] = normalizedDate;
        } else {
          const fallbacks: Record<string, string[]> = {
            date: ['publicationDate', 'startDate'],
            publicationDate: ['date', 'publishedAt'],
            startDate: ['date'],
            endDate: ['startDate', 'date'],
            publishedAt: ['publicationDate', 'date', 'startDate'],
          };
          const fallbackDate = (fallbacks[field.key] || []).map((key) => normalizeImportDate((source as Record<string, unknown>)[key], defaultLocale)).find(Boolean);
          payload[field.key] = fallbackDate || new Date().toISOString();
          warnings.push(field.key);
        }
        continue;
      }
      try {
        const converted = coerce(value, field, defaultLocale);
        if (typeof converted === 'string') {
          if (field.minLength && converted.length < field.minLength) errors.push(`« ${field.key} » doit contenir au moins ${field.minLength} caractères.`);
          if (field.maxLength && converted.length > field.maxLength) errors.push(`« ${field.key} » dépasse ${field.maxLength} caractères.`);
          if (field.key === 'slug' && !SLUG.test(converted)) errors.push(`« slug » doit contenir des lettres/chiffres séparés par des tirets simples.`);
          if (field.values && !field.values.includes(converted)) errors.push(`« ${field.key} » doit être l’une de ces valeurs : ${field.values.join(', ')}.`);
        }
        if (typeof converted === 'number') {
          if (field.min !== undefined && converted < field.min) errors.push(`« ${field.key} » doit être supérieur ou égal à ${field.min}.`);
          if (field.max !== undefined && converted > field.max) errors.push(`« ${field.key} » doit être inférieur ou égal à ${field.max}.`);
        }
        if (typeof converted === 'boolean' && field.values && !field.values.includes(String(converted))) errors.push(`Valeur interdite pour « ${field.key} ».`);
        payload[field.key] = converted;
      } catch (error) {
        errors.push(`« ${field.key} » ${error instanceof Error ? error.message : 'est invalide'}.`);
      }
    }
    if (!payload.locale) payload.locale = defaultLocale || 'fr';
    return { rowNumber, payload, errors, warnings };
  });
}

function csvCell(value: unknown): string {
  const raw = Array.isArray(value) || (value && typeof value === 'object') ? JSON.stringify(value) : String(value ?? '');
  return /[",\r\n;]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

export function makeImportTemplate(
  schema: ImportModuleSchema,
  format: 'csv' | 'json',
  selectedFields: string[] = schema.fields.map((field) => field.key),
): string {
  const keys = schema.fields.map((field) => field.key).filter((key) => selectedFields.includes(key));
  const sample = Object.fromEntries(keys.map((key) => [key, schema.sample[key] ?? '']));
  if (format === 'json') return JSON.stringify([sample], null, 2);
  return [keys.map(csvCell).join(';'), keys.map((key) => csvCell(sample[key])).join(';')].join('\r\n');
}

export const MAX_QR_PAYLOAD_LENGTH = 2048;

export const QR_PAYLOAD_TYPES = Object.freeze([
  { id: 'url', label: 'URL / site web' },
  { id: 'vcard', label: 'Contact · vCard' },
  { id: 'email', label: 'E-mail' },
  { id: 'phone', label: 'Téléphone' },
  { id: 'sms', label: 'SMS' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'text', label: 'Texte libre' },
]);

function text(value) {
  return String(value ?? '').trim();
}

function escapeVCard(value) {
  return text(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/([;,])/g, '\\$1');
}

function escapeWifi(value) {
  return text(value).replace(/([\\;,:"])/g, '\\$1');
}

function buildQrPayloadUnchecked(type, fields = {}) {
  switch (type) {
    case 'url': {
      const value = text(fields.url);
      if (!value) return '';
      return /^https?:\/\//i.test(value) ? value : `https://${value}`;
    }
    case 'vcard': {
      const name = escapeVCard(fields.name);
      const email = escapeVCard(fields.email);
      const phone = escapeVCard(fields.phone);
      const organization = escapeVCard(fields.organization);
      const title = escapeVCard(fields.title);
      const website = escapeVCard(fields.website);
      const address = escapeVCard(fields.address);
      const note = escapeVCard(fields.note);
      if (![name, email, phone, organization, title, website, address, note].some(Boolean)) return '';
      const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
      if (name) { lines.push(`FN:${name}`, `N:${name};;;;`); }
      if (organization) lines.push(`ORG:${organization}`);
      if (title) lines.push(`TITLE:${title}`);
      if (phone) lines.push(`TEL;TYPE=CELL:${phone}`);
      if (email) lines.push(`EMAIL;TYPE=INTERNET:${email}`);
      if (website) lines.push(`URL:${website}`);
      if (address) lines.push(`ADR;TYPE=WORK:;;${address};;;;`);
      if (note) lines.push(`NOTE:${note}`);
      lines.push('END:VCARD');
      return lines.join('\r\n');
    }
    case 'email': {
      const address = text(fields.email);
      if (!address) return '';
      const params = new URLSearchParams();
      if (text(fields.subject)) params.set('subject', text(fields.subject));
      if (text(fields.message)) params.set('body', text(fields.message));
      const query = params.toString();
      return `mailto:${address}${query ? `?${query}` : ''}`;
    }
    case 'phone': {
      const phone = text(fields.phone);
      return phone ? `tel:${phone}` : '';
    }
    case 'sms': {
      const phone = text(fields.phone);
      return phone ? `SMSTO:${phone}:${text(fields.message)}` : '';
    }
    case 'wifi': {
      const ssid = escapeWifi(fields.ssid);
      if (!ssid) return '';
      const security = ['WPA', 'WEP', 'nopass'].includes(fields.security) ? fields.security : 'WPA';
      const password = security === 'nopass' ? '' : escapeWifi(fields.password);
      const hidden = fields.hidden === true ? 'true' : 'false';
      return `WIFI:T:${security};S:${ssid};P:${password};H:${hidden};;`;
    }
    case 'text':
      return String(fields.text ?? '').trim();
    default:
      return '';
  }
}

/** Produce a QR payload that remains within the public generator's input limit. */
export function buildQrPayload(type, fields = {}) {
  const payload = buildQrPayloadUnchecked(type, fields);
  return payload.length <= MAX_QR_PAYLOAD_LENGTH ? payload : '';
}

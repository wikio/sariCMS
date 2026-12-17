import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { backendStoragePath } from '../../common/storage-paths';

export const SOCIAL_CREDENTIAL_FIELDS = {
  linkedin: ['accessToken', 'authorUrn'],
  facebook: ['accessToken', 'pageId'],
  instagram: ['accessToken', 'accountId'],
  pinterest: ['accessToken', 'boardId'],
  telegram: ['botToken', 'chatId'],
  youtube: ['clientId', 'clientSecret', 'refreshToken', 'channelId'],
  whatsapp: ['accessToken', 'phoneNumberId', 'recipientId'],
} as const;
export type SocialCredentialPlatform = keyof typeof SOCIAL_CREDENTIAL_FIELDS;
type CredentialMap = Partial<Record<SocialCredentialPlatform, Record<string, string>>>;
type CredentialStatus = { platform: SocialCredentialPlatform; source: 'env' | 'vault' | 'mixed' | 'missing'; configured: boolean; automatic: boolean; fields: Record<string, boolean> };

const ENV_NAMES: Record<SocialCredentialPlatform, Record<string, string>> = {
  linkedin: { accessToken: 'SOCIAL_LINKEDIN_ACCESS_TOKEN', authorUrn: 'SOCIAL_LINKEDIN_AUTHOR_URN' },
  facebook: { accessToken: 'SOCIAL_FACEBOOK_ACCESS_TOKEN', pageId: 'SOCIAL_FACEBOOK_PAGE_ID' },
  instagram: { accessToken: 'SOCIAL_INSTAGRAM_ACCESS_TOKEN', accountId: 'SOCIAL_INSTAGRAM_ACCOUNT_ID' },
  pinterest: { accessToken: 'SOCIAL_PINTEREST_ACCESS_TOKEN', boardId: 'SOCIAL_PINTEREST_BOARD_ID' },
  telegram: { botToken: 'SOCIAL_TELEGRAM_BOT_TOKEN', chatId: 'SOCIAL_TELEGRAM_CHAT_ID' },
  youtube: { clientId: 'SOCIAL_YOUTUBE_CLIENT_ID', clientSecret: 'SOCIAL_YOUTUBE_CLIENT_SECRET', refreshToken: 'SOCIAL_YOUTUBE_REFRESH_TOKEN', channelId: 'SOCIAL_YOUTUBE_CHANNEL_ID' },
  whatsapp: { accessToken: 'SOCIAL_WHATSAPP_ACCESS_TOKEN', phoneNumberId: 'SOCIAL_WHATSAPP_PHONE_NUMBER_ID', recipientId: 'SOCIAL_WHATSAPP_RECIPIENT_ID' },
};
const AUTOMATIC_PLATFORMS = new Set<SocialCredentialPlatform>(['telegram']);
@Injectable()
export class SocialPublishingCredentialsService {
  private readonly path: string;
  private sequence = 0;

  constructor(private readonly config: ConfigService) {
    const store = backendStoragePath('json', (key) => this.config.get<string>(key)) || './storage/json';
    this.path = path.resolve(path.dirname(store), 'social-publishing', 'credentials.enc.json');
  }

  private encryptionKey(): Buffer {
    const raw = String(this.config.get('SOCIAL_PUBLISHING_ENCRYPTION_KEY') || '').trim();
    if (/^[\da-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
    const decoded = Buffer.from(raw, 'base64');
    if (decoded.length === 32) return decoded;
    throw new ServiceUnavailableException('Configurez SOCIAL_PUBLISHING_ENCRYPTION_KEY (32 octets en hexadécimal ou base64) pour utiliser le coffre chiffré.');
  }

  private async readVault(): Promise<CredentialMap> {
    try {
      const envelope = JSON.parse(await readFile(this.path, 'utf8')) as { v: number; iv: string; tag: string; data: string };
      if (envelope.v !== 1) throw new Error('version de coffre inconnue');
      const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(envelope.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
      const clear = Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString('utf8');
      const parsed = JSON.parse(clear) as CredentialMap;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(`Le coffre des identifiants sociaux est illisible : ${(error as Error).message}`);
    }
  }

  private async writeVault(value: CredentialMap): Promise<void> {
    const key = this.encryptionKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    const envelope = JSON.stringify({ v: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') });
    await mkdir(path.dirname(this.path), { recursive: true, mode: 0o700 });
    await chmod(path.dirname(this.path), 0o700);
    const temporary = `${this.path}.${process.pid}.${++this.sequence}.tmp`;
    await writeFile(temporary, envelope, { encoding: 'utf8', mode: 0o600 });
    await chmod(temporary, 0o600);
    await rename(temporary, this.path);
    await chmod(this.path, 0o600);
  }

  private async envValues(platform: SocialCredentialPlatform): Promise<Record<string, string>> {
    const values: Record<string, string> = {};
    for (const [field, name] of Object.entries(ENV_NAMES[platform])) {
      const value = this.config.get<string>(name);
      if (value) values[field] = String(value).trim();
    }
    return values;
  }

  async credentials(platform: SocialCredentialPlatform): Promise<Record<string, string>> {
    const env = await this.envValues(platform);
    let vault: CredentialMap = {};
    try { this.encryptionKey(); vault = await this.readVault(); } catch (error) {
      if (error instanceof ServiceUnavailableException && Object.keys(env).length === 0) return {};
      if (!(error instanceof ServiceUnavailableException)) throw error;
    }
    return { ...(vault[platform] || {}), ...env };
  }

  async status(): Promise<{ encryptionReady: boolean; platforms: CredentialStatus[] }> {
    let encryptionReady = false;
    try { this.encryptionKey(); encryptionReady = true; } catch { /* Environment credentials can still be used without the vault. */ }
    let vault: CredentialMap = {};
    if (encryptionReady) vault = await this.readVault();
    const platforms = await Promise.all((Object.keys(SOCIAL_CREDENTIAL_FIELDS) as SocialCredentialPlatform[]).map(async (platform) => {
      const env = await this.envValues(platform);
      const stored = vault[platform] || {};
      const effective = { ...stored, ...env };
      const fields = Object.fromEntries(SOCIAL_CREDENTIAL_FIELDS[platform].map((field) => [field, Boolean(effective[field])]));
      const configured = Object.values(fields).every(Boolean);
      const hasEnv = Object.keys(env).length > 0;
      const hasVault = Object.keys(stored).length > 0;
      return { platform, source: hasEnv && hasVault ? 'mixed' : hasEnv ? 'env' : hasVault ? 'vault' : 'missing', configured, automatic: AUTOMATIC_PLATFORMS.has(platform), fields } as CredentialStatus;
    }));
    return { encryptionReady, platforms };
  }

  async save(platformValue: string, input: unknown): Promise<{ platform: SocialCredentialPlatform; source: 'vault' | 'mixed'; fields: string[] }> {
    if (!Object.prototype.hasOwnProperty.call(SOCIAL_CREDENTIAL_FIELDS, platformValue)) throw new BadRequestException('Plateforme sociale inconnue.');
    const platform = platformValue as SocialCredentialPlatform;
    const allowed = SOCIAL_CREDENTIAL_FIELDS[platform] as readonly string[];
    const body = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const patch: Record<string, string> = {};
    for (const [field, value] of Object.entries(body)) {
      if (!allowed.includes(field)) throw new BadRequestException(`Champ d’identifiant non autorisé : ${field}`);
      if (typeof value !== 'string' || value.length > 4096) throw new BadRequestException(`Valeur invalide pour ${field}.`);
      if (value.trim()) patch[field] = value.trim();
    }
    if (!Object.keys(patch).length) throw new BadRequestException('Saisissez au moins un identifiant; les champs enregistrés ne sont jamais renvoyés au navigateur.');
    const vault = await this.readVault();
    vault[platform] = { ...(vault[platform] || {}), ...patch };
    await this.writeVault(vault);
    const env = await this.envValues(platform);
    return { platform, source: Object.keys(env).length ? 'mixed' : 'vault', fields: Object.keys({ ...(vault[platform] || {}), ...env }) };
  }

  async clear(platformValue: string): Promise<void> {
    if (!Object.prototype.hasOwnProperty.call(SOCIAL_CREDENTIAL_FIELDS, platformValue)) throw new BadRequestException('Plateforme sociale inconnue.');
    const vault = await this.readVault();
    delete vault[platformValue as SocialCredentialPlatform];
    await this.writeVault(vault);
  }
}

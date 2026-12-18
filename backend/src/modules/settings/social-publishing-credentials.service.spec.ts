import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { ConfigService } from '@nestjs/config';
import { SocialPublishingCredentialsService } from './social-publishing-credentials.service';

describe('SocialPublishingCredentialsService', () => {
  let directory: string;
  let values: Record<string, string>;
  let service: SocialPublishingCredentialsService;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'social-credentials-'));
    values = {
      JSON_STORE_PATH: path.join(directory, 'json'),
      SOCIAL_PUBLISHING_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('hex'),
    };
    const config = { get: (key: string) => values[key] } as unknown as ConfigService;
    service = new SocialPublishingCredentialsService(config);
  });

  afterEach(async () => rm(directory, { recursive: true, force: true }));

  it('chiffre les identifiants au repos, ne les renvoie pas dans le statut et permet leur suppression', async () => {
    await service.save('telegram', { botToken: 'test-secret-token', chatId: '@sari_news' });
    const status = await service.status();
    const telegram = status.platforms.find((item) => item.platform === 'telegram');
    expect(status.encryptionReady).toBe(true);
    expect(telegram).toMatchObject({ source: 'vault', configured: true, automatic: true });
    expect(JSON.stringify(status)).not.toContain('test-secret-token');

    const encryptedFile = path.join(directory, 'social-publishing', 'credentials.enc.json');
    const stored = await readFile(encryptedFile, 'utf8');
    expect(stored).not.toContain('test-secret-token');
    // `chmod` n'a aucun effet sur NTFS : la permission du fichier n'est vérifiable que sur POSIX.
    if (process.platform !== 'win32') expect((await stat(encryptedFile)).mode & 0o777).toBe(0o600);
    expect(await service.credentials('telegram')).toEqual({ botToken: 'test-secret-token', chatId: '@sari_news' });

    await service.clear('telegram');
    expect(await service.credentials('telegram')).toEqual({});
  });

  it('donne la priorité aux variables d’environnement sans révéler les valeurs', async () => {
    await service.save('telegram', { botToken: 'vault-token', chatId: '@vault' });
    values.SOCIAL_TELEGRAM_BOT_TOKEN = 'environment-token';
    values.SOCIAL_TELEGRAM_CHAT_ID = '@environment';
    expect(await service.credentials('telegram')).toEqual({ botToken: 'environment-token', chatId: '@environment' });
    expect(JSON.stringify(await service.status())).not.toContain('environment-token');
  });
});

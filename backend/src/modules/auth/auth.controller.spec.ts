/**
 * `POST /auth/register` — le seul point d'entrée public d'inscription.
 *
 * Ce qui compte ici n'est pas que ça crée un compte, c'est **quel** compte :
 * le type doit être forcé à `client`, quoi que le visiteur envoie. Sans cette
 * garantie, n'importe qui pourrait s'inscrire en `admin` ou en `partner`.
 */
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import type { AuthService } from './auth.service';
import type { UsersService } from '../users/users.service';
import type { ConfigService } from '@nestjs/config';
import type { RegisterDto } from './dto/auth.dto';

function makeController(
  users: Partial<UsersService>,
  env: Record<string, string> = {},
  overrides: Record<string, boolean> = {},
  security?: Record<string, unknown>,
  verification?: { issueForPendingEmail: jest.Mock },
) {
  const auth = {} as AuthService;
  const config = { get: (key: string) => env[key] ?? (key === 'MAIL_INTERNAL_KEY' ? 'test-secret' : undefined) } as unknown as ConfigService;
  const visibility = { find: jest.fn().mockResolvedValue(overrides) } as never;
  const docs = security ? { read: jest.fn().mockResolvedValue({ security }) } as never : undefined;
  return new AuthController(auth, users as UsersService, config, visibility, undefined, docs,
    verification as never);
}

const req = { ip: '203.0.113.7', headers: { 'user-agent': 'jest' } } as never;

const dto: RegisterDto = {
  email: 'Client@Example.com',
  password: 'Mot2passe!Solide',
  firstName: 'Sofiane',
  lastName: 'Arkam',
  locale: 'fr',
};

describe('AuthController — POST /auth/register', () => {
  it('refuse un appel direct sans la clé interne Next.js', async () => {
    const create = jest.fn();
    await expect(makeController({ create }).register('', dto, req)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuse l’inscription lorsque l’accès visiteurs est désactivé', async () => {
    const create = jest.fn();
    await expect(makeController({ create }, {}, { 'auth.visitorAccess': false }).register('test-secret', dto, req))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });

  it('crée le compte et transmet l’origine de la requête', async () => {
    const create = jest.fn().mockResolvedValue({ id: 1 });
    await makeController({ create }).register('test-secret', dto, req);

    expect(create).toHaveBeenCalledTimes(1);
    const [payload, actor] = create.mock.calls[0];
    expect(payload).toMatchObject({
      email: 'Client@Example.com',
      firstName: 'Sofiane',
      lastName: 'Arkam',
      locale: 'fr',
    });
    expect(actor).toEqual({ ip: '203.0.113.7', userAgent: 'jest' });
  });

  it('laisse le compte en attente et émet un jeton si la confirmation est configurée', async () => {
    const create = jest.fn().mockResolvedValue({ id: 11 });
    const issueForPendingEmail = jest.fn().mockResolvedValue({
      found: true, token: 'secret-token', email: dto.email, name: 'Sofiane Arkam', locale: 'fr',
    });
    const result = await makeController(
      { create }, {}, {},
      { registrationEmailVerification: true, registrationVerificationHours: 12 },
      { issueForPendingEmail },
    ).register('test-secret', dto, req);

    expect(create.mock.calls[0][0].status).toBe('pending');
    expect(issueForPendingEmail).toHaveBeenCalledWith(dto.email, 12, '203.0.113.7');
    expect(result).toMatchObject({ user: { id: 11 }, verification: { token: 'secret-token' } });
  });

  it('force le type à client — même si la requête demande admin', async () => {
    const create = jest.fn().mockResolvedValue({ id: 2 });
    const hostile = { ...dto, type: 'admin' } as unknown as RegisterDto;
    await makeController({ create }).register('test-secret', hostile, req);

    const [payload] = create.mock.calls[0];
    expect(payload.type).toBe('client');
  });

  it('complète le nom manquant sans rejeter la demande', async () => {
    const create = jest.fn().mockResolvedValue({ id: 3 });
    await makeController({ create }).register('test-secret', { ...dto, lastName: undefined }, req);

    const [payload] = create.mock.calls[0];
    expect(payload.lastName).toBe('');
  });

  it('laisse remonter l’échec du service — adresse déjà prise, mot de passe faible', async () => {
    const create = jest.fn().mockRejectedValue(new UnauthorizedException('email déjà utilisé'));
    await expect(makeController({ create }).register('test-secret', dto, req)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});

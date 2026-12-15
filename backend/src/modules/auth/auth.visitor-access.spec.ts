import { ForbiddenException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

function makeService(user: Record<string, unknown>, overrides: Record<string, boolean>) {
  const users = { findOne: jest.fn().mockResolvedValue(user) };
  const visibility = { find: jest.fn().mockResolvedValue(overrides) };
  const service = new AuthService(
    users as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    visibility as never,
  );
  return { service, visibility };
}

describe('AuthService — visitor sign-in setting', () => {
  it('blocks a visitor login at the API when access is disabled', async () => {
    const passwordHash = await bcrypt.hash('secret', 4);
    const { service, visibility } = makeService({
      id: 7, email: 'client@example.com', passwordHash, status: 'active', type: 'client',
    }, { 'auth.visitorAccess': false });

    await expect(service.login({ email: 'client@example.com', password: 'secret', locale: 'en' }, {}))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(visibility.find).toHaveBeenCalledWith('en');
  });
});

import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import { RegistrationVerificationService } from './registration-verification.service';

function fixture(overrides: { user?: Record<string, unknown> | null; tokenRows?: Record<string, unknown>[] } = {}) {
  const user = Object.prototype.hasOwnProperty.call(overrides, 'user') ? overrides.user : {
    id: 15, email: 'client@example.com', firstName: 'Amina', lastName: 'Sari',
    locale: 'fr', type: 'client', status: 'pending', createdAt: new Date(), updatedAt: new Date(),
  };
  const tokenRows = overrides.tokenRows ?? [];
  const users = {
    findOne: jest.fn().mockResolvedValue(user),
    findById: jest.fn().mockResolvedValue(user),
    update: jest.fn().mockImplementation(async (_id, patch) => ({ ...user, ...patch })),
  };
  const tokens = {
    findMany: jest.fn().mockResolvedValue({ data: tokenRows }),
    findOne: jest.fn().mockImplementation(async ({ tokenHash }) => tokenRows.find((row) => row.tokenHash === tokenHash) ?? null),
    create: jest.fn().mockImplementation(async (row) => {
      const created = { id: tokenRows.length + 1, createdAt: new Date(), updatedAt: new Date(), ...row };
      tokenRows.push(created);
      return created;
    }),
    update: jest.fn().mockImplementation(async (id, patch) => {
      const row = tokenRows.find((entry) => entry.id === id);
      if (row) Object.assign(row, patch);
      return row;
    }),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  return {
    service: new RegistrationVerificationService(users as never, tokens as never, audit as never),
    users, tokens, audit, tokenRows,
  };
}

describe('RegistrationVerificationService', () => {
  it('stores only a hash and activates the pending account once', async () => {
    const f = fixture();
    const issued = await f.service.issueForPendingEmail('CLIENT@example.com', 24, '203.0.113.8');
    expect(issued.found).toBe(true);
    if (!issued.found) throw new Error('expected a verification token');
    expect(issued.token).toHaveLength(43);
    expect(f.tokens.create).toHaveBeenCalledWith(expect.objectContaining({
      userId: 15,
      expiresAt: expect.any(String),
      ip: '203.0.113.8',
    }));
    expect(f.tokenRows[0].tokenHash).not.toBe(issued.token);

    const result = await f.service.verify(issued.token, '203.0.113.9');
    expect(result).toMatchObject({ verified: true, email: 'client@example.com', locale: 'fr' });
    expect(f.users.update).toHaveBeenCalledWith(15, { status: 'active' });
    expect(f.tokenRows[0].usedAt).toEqual(expect.any(String));
    expect(f.audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'email_verified', ip: '203.0.113.9' }));
    await expect(f.service.verify(issued.token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('does not issue links for unknown, active, or non-client accounts', async () => {
    const unknown = fixture({ user: null });
    expect(await unknown.service.issueForPendingEmail('missing@example.com', 24)).toEqual({ found: false });

    const active = fixture({ user: { id: 1, email: 'a@example.com', type: 'client', status: 'active' } });
    expect(await active.service.issueForPendingEmail('a@example.com', 24)).toEqual({ found: false });

    const admin = fixture({ user: { id: 2, email: 'a@example.com', type: 'admin', status: 'pending' } });
    expect(await admin.service.issueForPendingEmail('a@example.com', 24)).toEqual({ found: false });
  });

  it('rejects expired tokens without activating the account', async () => {
    const raw = 'a'.repeat(43);
    const tokenHash = createHash('sha256').update(raw).digest('hex');
    const f = fixture({ tokenRows: [{
      id: 1, userId: 15, tokenHash,
      expiresAt: new Date(Date.now() - 1000).toISOString(), usedAt: null,
    }] });
    await expect(f.service.verify(raw)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(f.users.update).not.toHaveBeenCalled();
    expect(f.tokens.update).not.toHaveBeenCalled();
  });
});

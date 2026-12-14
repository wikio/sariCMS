import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { AuditService } from '../../common/audit/audit.service';
import { EMAIL_VERIFICATION_TOKEN_REPOSITORY, USER_REPOSITORY } from '../../common/constants/tokens';
import { BaseEntity, ICrudRepository } from '../../common/crud/interfaces/repository.interface';
import { UserEntity } from '../users/entities/user.entity';

interface EmailVerificationTokenEntity extends BaseEntity {
  userId: number;
  tokenHash: string;
  expiresAt: Date | string;
  usedAt?: Date | string | null;
  ip?: string | null;
}

export interface VerificationIssue {
  token: string;
  expiresAt: string;
  email: string;
  name: string;
  locale: string;
}

@Injectable()
export class RegistrationVerificationService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: ICrudRepository<UserEntity>,
    @Inject(EMAIL_VERIFICATION_TOKEN_REPOSITORY)
    private readonly tokens: ICrudRepository<EmailVerificationTokenEntity>,
    private readonly audit: AuditService,
  ) {}

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async invalidateOpenTokens(userId: number): Promise<void> {
    try {
      const { data = [] } = await this.tokens.findMany({
        limit: 100,
        filters: [{ field: 'userId', op: 'eq', value: userId }],
      });
      await Promise.all(data.filter((row) => !row.usedAt).map((row) =>
        this.tokens.update(row.id, { usedAt: new Date().toISOString() } as Partial<EmailVerificationTokenEntity>),
      ));
    } catch {
      // Issuance still fails when token storage is unavailable below; this
      // cleanup is best-effort and never revives an older token.
    }
  }

  private async issue(user: UserEntity, ttlHours: number, ip?: string): Promise<VerificationIssue> {
    await this.invalidateOpenTokens(user.id);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + Math.max(1, Math.min(168, ttlHours)) * 3_600_000).toISOString();
    await this.tokens.create({
      userId: user.id,
      tokenHash: this.hash(token),
      expiresAt,
      usedAt: null,
      ip: ip || null,
    } as Partial<EmailVerificationTokenEntity>);
    return {
      token,
      expiresAt,
      email: user.email,
      name: [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email,
      locale: user.locale || 'fr',
    };
  }

  async issueForPendingEmail(email: string, ttlHours: number, ip?: string) {
    const normalized = String(email || '').trim().toLowerCase();
    const user = await this.users.findOne({ email: normalized });
    if (!user || user.status !== 'pending' || user.type !== 'client') return { found: false as const };
    const issue = await this.issue(user, ttlHours, ip);
    return { found: true as const, ...issue };
  }

  async verify(token: string, ip?: string) {
    const raw = String(token || '').trim();
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(raw)) {
      throw new UnauthorizedException('Lien de confirmation invalide ou expiré');
    }
    const stored = await this.tokens.findOne({ tokenHash: this.hash(raw) });
    if (!stored || stored.usedAt || new Date(stored.expiresAt).getTime() <= Date.now()) {
      throw new UnauthorizedException('Lien de confirmation invalide ou expiré');
    }
    const user = await this.users.findById(stored.userId);
    if (!user || user.type !== 'client' || user.status !== 'pending') {
      throw new UnauthorizedException('Lien de confirmation invalide ou expiré');
    }

    // Consommer le secret avant l'activation : la même URL ne peut pas servir
    // une seconde fois, et le jeton n'est jamais stocké en clair.
    await this.tokens.update(stored.id, { usedAt: new Date().toISOString() } as Partial<EmailVerificationTokenEntity>);
    const active = await this.users.update(user.id, { status: 'active' } as Partial<UserEntity>);
    await this.audit.record({ action: 'email_verified', resource: 'public_registration', ip });
    const verified = (active || user) as UserEntity;
    return {
      verified: true as const,
      email: verified.email,
      name: [verified.firstName, verified.lastName].filter(Boolean).join(' ').trim() || verified.email,
      locale: verified.locale || 'fr',
    };
  }
}

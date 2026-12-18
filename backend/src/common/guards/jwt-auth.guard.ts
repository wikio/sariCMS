import { ExecutionContext, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthUser } from '../decorators/current-user.decorator';
import { ApiKeysService } from '../../modules/api-keys/api-keys.service';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    /**
     * Optionnel : un module de test qui fournit cette garde sans importer
     * ApiKeysModule continue de compiler — seule la branche `x-api-key` s'en
     * passe alors, et les requêtes sans en-tête suivent le chemin JWT usuel.
     */
    @Optional() private readonly apiKeys?: ApiKeysService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Clé d'API d'application tierce : elle remplace le JWT sur cette requête.
    // Présence de l'en-tête ⇒ engagement : une clé invalide est un 401, même
    // sur une route publique — échouer explicitement vaut mieux qu'un
    // anonymat silencieux qui masque une clé mal copiée.
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      user?: AuthUser;
    }>();
    const given = request.headers['x-api-key'];
    if (given !== undefined) {
      if (!this.apiKeys) throw new UnauthorizedException('API key authentication unavailable');
      const user = await this.apiKeys.authenticate(Array.isArray(given) ? given[0] : given);
      if (!user) throw new UnauthorizedException('Invalid API key');
      request.user = user;
      return true;
    }

    if (isPublic) {
      // Public route: tente d'authentifier si un token est présent mais ne bloque pas si absent/invalide.
      // handleRequest() renverra null au lieu de lever, donc la requête passe même sans JWT.
      // Actor sera vide dans ce cas, mais peuplé si le token est valide.
      return super.canActivate(context) as any;
    }
    return super.canActivate(context);
  }

  handleRequest(err: any, user: any, info: any, context: ExecutionContext) {
    const isPublic = (() => {
      try {
        return this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
          context.getHandler(),
          context.getClass(),
        ]);
      } catch {
        return false;
      }
    })();
    if (isPublic) {
      // Public: ne lève pas si pas de user, renvoie null -> requête autorisée mais anonyme.
      if (err || !user) return null;
      return user;
    }
    if (err || !user) throw err || new UnauthorizedException('Unauthorized');
    return user;
  }
}

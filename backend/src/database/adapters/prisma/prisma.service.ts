import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PRISMA_MODEL_FIELDS } from './model-fields';

/**
 * Thin wrapper around PrismaClient loaded lazily so the JSON driver
 * can boot without a generated client or a running SQL server.
 */

/**
 * Modèles déclarés au schéma que le client généré ne sait pas encore servir.
 *
 * Fonction séparée parce que c'est là qu'est le jugement — comparaison insensible
 * à la casse, délégations ignorées (`$connect`, `_internal`) — et non dans le
 * branchement de `onModuleInit`.
 *
 * Rien ne génère le client à l'installation (`npm ci` l'efface même) : une
 * release peut donc embarquer un client périmé — verrou de fichier, moteur
 * absent, étape oubliée. Signaler les modèles manquants au démarrage, plutôt
 * qu'au premier accès à un écran.
 *
 * Hypothèse assumée : tout modèle du schéma devient une délégation du client —
 * c'est faux si `@@ignore` apparaît un jour, et il n'y en a aucun (contrôlé par
 * le test).
 */
export function stalePrismaModels(client: unknown, declared: readonly string[]): string[] {
  if (!client || typeof client !== 'object') return [];
  const known = new Set(
    Object.keys(client)
      .filter((key) => !key.startsWith('$') && !key.startsWith('_'))
      .map((key) => key.toLowerCase()),
  );
  // Le map généré écrit les noms tout en minuscules (`paymentrecord`), la
  // délégation Prisma est en camelCase (`paymentRecord`) : comparer les deux
  // bruts donnerait une alerte pour chaque modèle du schéma.
  return declared.filter((model) => !known.has(model.toLowerCase()));
}

/**
 * Traduit l'échec de `new PrismaClient()` quand le client n'a pas été généré.
 *
 * `@prisma/client` pose un placeholder dans `node_modules/.prisma/client` après
 * `npm install` / `npm ci` : sans `prisma generate`, chaque instanciation lève
 * « did not initialize yet ». Le message brut ne dit pas quoi lancer, et un
 * `npm ci` (ou une réinstallation) efface le client généré — le remède est une
 * commande, pas un débogage.
 */
export function prismaInitFailure(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  if (/did not initialize yet/i.test(message)) {
    return new Error(
      'Client Prisma non généré. Lancez « npm run prisma:generate » dans backend/ ' +
        '(ou « npx prisma generate »), puis redémarrez l’API. ' +
        'Le client n’est pas produit par npm install et un npm ci l’efface : ' +
        'DB_DRIVER=mysql|postgres l’exige, DB_DRIVER=json non.',
    );
  }
  return err instanceof Error ? err : new Error(message);
}

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private client: any;

  get raw(): any {
    if (!this.client) {
      throw new Error('Prisma client is not initialized. Set DB_DRIVER=mysql|postgres and generate the client.');
    }
    return this.client;
  }

  async onModuleInit(): Promise<void> {
    const driver = (process.env.DB_DRIVER || 'json').toLowerCase();
    if (driver !== 'mysql' && driver !== 'postgres' && driver !== 'postgresql') {
      this.logger.log('Prisma skipped (DB_DRIVER is not mysql/postgres)');
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { PrismaClient } = require('@prisma/client');
      this.client = new PrismaClient();
      // Le contrôle passe AVANT la connexion : les délégations existent sur
      // l'instance sans qu'aucun serveur ne réponde, et un client périmé mérite
      // d'être nommé même quand la base est injoignable par ailleurs — sinon
      // l'installateur ne voit que l'échec de connexion, et le 500 de l'écran
      // arrivera plus tard, sans rapport avec ce qu'il vient de réparer.
      const stale = stalePrismaModels(this.client, Object.keys(PRISMA_MODEL_FIELDS));
      if (stale.length) {
        this.logger.warn(
          `${stale.length} modèle(s) du schéma absents du client Prisma généré : ${stale.join(', ')}. ` +
            `Lancez « npx prisma generate » dans backend/ puis redémarrez — sans cela, chaque écran qui lit ` +
            `l'un d'eux répond 500. Et si la table n'a pas été créée non plus, la migration du même nom est à jouer.`,
        );
      }
      await this.client.$connect();
      this.logger.log(`Prisma connected (${driver})`);
    } catch (err) {
      const failure = prismaInitFailure(err);
      this.logger.error(`Prisma init failed: ${failure.message}`);
      throw failure;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) await this.client.$disconnect();
  }

  delegate(model: string): any {
    const d = this.raw[model];
    if (!d) {
      // Cas courant : le modèle existe bien dans `schema.prisma`, mais le
      // client généré dans node_modules date d'avant son ajout. Le message
      // brut « Unknown Prisma model » n'orientait pas vers la commande à
      // lancer, alors que c'est presque toujours la cause.
      const known = Object.keys(this.raw)
        .filter((k) => !k.startsWith('$') && !k.startsWith('_'))
        .sort();
      throw new Error(
        `Modèle Prisma « ${model} » introuvable dans le client généré. ` +
          `Si le modèle figure bien dans prisma/schema.prisma, le client est périmé : ` +
          `lancez « npx prisma generate » dans backend/ puis redémarrez l'API. ` +
          `Modèles connus : ${known.join(', ') || '(aucun)'}.`,
      );
    }
    return d;
  }
}

import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { perm } from '../../common/constants/permissions';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CatalogImportService } from './catalog-import.service';
import { ImportCatalogDto } from './dto/import-catalog.dto';
import { TrashPurgeTask } from './trash-purge.task';
import { LogRetentionTask } from './log-retention.task';
import { MaintenanceSettingsService, MaintenanceSettings } from './maintenance-settings.service';
import { BrandSettingsService, BrandSettings } from './brand-settings.service';
import { UpdateBrandDto } from './dto/brand.dto';
import { SettingsDocsService } from './settings-docs.service';
import { SocialPublishingTask } from './social-publishing.task';

@ApiTags('settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly purge: TrashPurgeTask,
    private readonly retention: LogRetentionTask,
    private readonly maintenance: MaintenanceSettingsService,
    private readonly brand: BrandSettingsService,
    private readonly docs: SettingsDocsService,
    private readonly catalog: CatalogImportService,
    private readonly config: ConfigService,
    private readonly socialPublishing: SocialPublishingTask,
  ) {}

  private safeVerificationPath(value: unknown): string {
    const path = typeof value === 'string' ? value.trim() : '';
    if (!path.startsWith('/') || path.startsWith('//') || /[?#\\\\]/.test(path) || path.length > 200) {
      return '/{locale}/confirm-email';
    }
    return path;
  }

  /** Réglages anti-robot non sensibles utilisés par le serveur de la vitrine. */
  @Public()
  @Get('public-security')
  @ApiOperation({ summary: 'Options publiques de sécurité des formulaires' })
  async publicSecurity() {
    const { document } = await this.docs.status('admin');
    const security = (document?.security && typeof document.security === 'object'
      ? document.security : {}) as Record<string, unknown>;
    const numberInRange = (value: unknown, fallback: number, min: number, max: number) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.floor(parsed))) : fallback;
    };
    return {
      siteCaptcha: security.siteCaptcha !== false,
      registrationMaxAttempts: numberInRange(security.registrationMaxAttempts, 5, 1, 5),
      registrationWindowMinutes: numberInRange(security.registrationWindowMinutes, 5, 1, 1440),
      registrationHoneypot: security.registrationHoneypot !== false,
      registrationEmailVerification: security.registrationEmailVerification === true,
      registrationVerificationHours: numberInRange(security.registrationVerificationHours, 24, 1, 168),
      registrationVerificationPath: this.safeVerificationPath(security.registrationVerificationPath),
    };
  }

  @Get('status')
  @RequirePermissions(perm('settings', 'read'))
  @ApiOperation({ summary: 'État CMS + compteurs par collection' })
  async status() {
    const { counts, unavailable } = await this.catalog.inventory();
    return {
      driver: this.config.get('DB_DRIVER') || 'json',
      connected: true,
      counts,
      // Les compteurs que la base n'a pas pu fournir (table absente, droit
      // manquant). L'écran les affiche : un chiffre absent doit être expliqué,
      // pas deviné.
      unavailable,
    };
  }

  @Post('import-catalog')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Importer le catalogue JSON de la vitrine dans le CMS' })
  importCatalog(@Body() dto: ImportCatalogDto) {
    return this.catalog.importFromDisk({
      replace: dto.replace,
      locales: dto.locales,
    });
  }

  @Post('trash/purge-expired')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Purger manuellement la corbeille expirée (toutes collections)' })
  run() {
    return this.purge.purgeAll();
  }

  @Get('maintenance')
  @RequirePermissions(perm('settings', 'read'))
  @ApiOperation({ summary: 'Rétention des journaux et planification des purges' })
  getMaintenance() {
    return this.maintenance.status();
  }

  @Put('maintenance')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({
    summary:
      "Enregistrer la rétention et la planification, puis replanifier les deux tâches",
  })
  async putMaintenance(@Body() body: Partial<MaintenanceSettings>) {
    const status = await this.maintenance.save(body);
    // Le décorateur @Cron a figé une expression au démarrage : sans ce
    // réenregistrement, un réglage saisi ici n'aurait d'effet qu'au redéploiage.
    await Promise.all([this.retention.applySchedule(), this.purge.applySchedule()]);
    return status;
  }

  @Delete('maintenance')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: "Revenir aux variables d'environnement" })
  async resetMaintenance() {
    const status = await this.maintenance.reset();
    await Promise.all([this.retention.applySchedule(), this.purge.applySchedule()]);
    return status;
  }

  @Get('doc/:kind')
  @RequirePermissions(perm('settings', 'read'))
  @ApiOperation({ summary: 'Règlages d’écran enregistrés (admin, boutique, devises…)' })
  getDoc(@Param('kind') kind: string) {
    return this.docs.status(kind);
  }

  @Put('doc/:kind')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Enregistrer un bloc de réglages d’écran' })
  async putDoc(@Param('kind') kind: string, @Body() body: unknown) {
    const result = await this.docs.save(kind, body);
    if (kind === 'social-publishing') await this.socialPublishing.applySchedule();
    return result;
  }

  @Delete('doc/:kind')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Supprimer un bloc de réglages : retour aux défauts' })
  async resetDoc(@Param('kind') kind: string) {
    const result = await this.docs.reset(kind);
    if (kind === 'social-publishing') await this.socialPublishing.applySchedule();
    return result;
  }

  @Get('brand')
  @RequirePermissions(perm('settings', 'read'))
  @ApiOperation({ summary: 'Marque enregistrée, environnement et défauts compris' })
  getBrand() {
    // `status()` et non `current()` : l'écran doit dire d'où vient ce qu'il affiche.
    return this.brand.status();
  }

  @Put('brand')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Enregistrer le nom, l’accroche et le logo du back-office' })
  async putBrand(@Body() body: UpdateBrandDto) {
    return this.brand.save(body as Partial<BrandSettings>);
  }

  @Delete('brand')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Revenir aux variables d’environnement ou aux défauts' })
  async resetBrand() {
    return this.brand.reset();
  }

  @Post('logs/apply-retention')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({
    summary:
      "Appliquer la rétention : piste d'audit au-delà de la fenêtre, jetons expirés",
  })
  runRetention() {
    return this.retention.purgeAll();
  }
}

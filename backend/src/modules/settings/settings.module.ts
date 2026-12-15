import { Module } from '@nestjs/common';
import { CatalogImportService } from './catalog-import.service';
import { SettingsController } from './settings.controller';
import { TrashPurgeTask } from './trash-purge.task';
import { LogRetentionTask } from './log-retention.task';
import { MaintenanceSettingsService } from './maintenance-settings.service';
import { BrandSettingsService } from './brand-settings.service';
import { PublicLoginPolicyController } from './public-login-policy.controller';
import { PublicPaymentMethodsController } from './public-payment-methods.controller';
import { PublicBrandController } from './public-brand.controller';
import { SettingsDocsService } from './settings-docs.service';
import { SkuSeqService } from './sku-seq.service';
import { ContentMaintenanceController } from './content-maintenance.controller';
import { ContentMaintenanceService } from './content-maintenance.service';
import { SocialPublishingCredentialsController } from './social-publishing-credentials.controller';
import { SocialPublishingCredentialsService } from './social-publishing-credentials.service';
import { SocialPublishingTask } from './social-publishing.task';

@Module({
  controllers: [SettingsController, PublicBrandController, PublicPaymentMethodsController, PublicLoginPolicyController, ContentMaintenanceController, SocialPublishingCredentialsController],
  providers: [TrashPurgeTask, LogRetentionTask, MaintenanceSettingsService, BrandSettingsService, ContentMaintenanceService,
    CatalogImportService, SettingsDocsService, SkuSeqService, SocialPublishingCredentialsService, SocialPublishingTask],
  // `SettingsDocsService` et `SkuSeqService` sont exportés parce que le service
  // produits lit le format de référence dans `doc_admin` et réserve ses numéros
  // ici : la règle de la référence ne vit pas dans deux endroits.
  exports: [MaintenanceSettingsService, BrandSettingsService, CatalogImportService,
    SettingsDocsService, SkuSeqService, SocialPublishingCredentialsService, SocialPublishingTask],
})
export class SettingsModule {}

import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { perm } from '../../common/constants/permissions';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { SocialPublishingCredentialsService } from './social-publishing-credentials.service';

@ApiTags('social-publishing')
@ApiBearerAuth()
@Controller('settings/social-publishing/credentials')
export class SocialPublishingCredentialsController {
  constructor(private readonly credentials: SocialPublishingCredentialsService) {}

  @Get()
  @RequirePermissions(perm('settings', 'read'))
  @ApiOperation({ summary: 'État des connexions sociales sans révéler les secrets' })
  status() {
    return this.credentials.status();
  }

  @Put()
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Enregistrer des identifiants chiffrés d’une plateforme sociale' })
  save(@Body() body: { platform?: string; credentials?: Record<string, unknown> }) {
    return this.credentials.save(String(body?.platform || ''), body?.credentials);
  }

  @Delete(':platform')
  @RequirePermissions(perm('settings', 'admin'))
  @ApiOperation({ summary: 'Supprimer les identifiants sociaux chiffrés côté serveur' })
  async clear(@Param('platform') platform: string) {
    await this.credentials.clear(platform);
    return { cleared: true, platform };
  }
}

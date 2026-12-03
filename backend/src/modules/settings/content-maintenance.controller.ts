import { Body, Controller, ForbiddenException, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { SUPER_ADMIN_SLUG } from '../../common/constants/permissions';
import {
  ContentMaintenanceService,
  StartContentMaintenanceRequest,
} from './content-maintenance.service';

@ApiTags('content-maintenance')
@ApiBearerAuth()
@Controller('content-maintenance')
export class ContentMaintenanceController {
  constructor(private readonly maintenance: ContentMaintenanceService) {}

  @Post('jobs')
  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @ApiOperation({ summary: 'Démarrer un aperçu ou une opération de maintenance des contenus (super-admin)' })
  start(@CurrentUser() user: AuthUser, @Body() request: StartContentMaintenanceRequest) {
    this.assertSuperAdmin(user);
    return this.maintenance.start(request);
  }

  @Get('jobs/:id')
  @ApiOperation({ summary: 'Consulter le résultat d’une opération de maintenance (super-admin)' })
  status(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.assertSuperAdmin(user);
    return this.maintenance.get(id);
  }

  private assertSuperAdmin(user: AuthUser): void {
    if (user.type !== 'admin' || (user.role !== SUPER_ADMIN_SLUG && !user.permissions.includes('*'))) {
      throw new ForbiddenException('Cette opération est réservée au super-administrateur.');
    }
  }
}

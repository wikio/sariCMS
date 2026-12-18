import { Body, Controller, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Actor } from '../../common/decorators/actor.decorator';
import { CrudResource } from '../../common/decorators/crud-resource.decorator';
import { ActorContext } from '../../common/crud/base-crud.service';
import { BaseCrudController } from '../../common/crud/base-crud.controller';
import { CreateApiKeyDto, UpdateApiKeyDto } from './dto/api-key.dto';
import { ApiKeyEntity } from './entities/api-key.entity';
import { ApiKeysService } from './api-keys.service';

/**
 * Administration des clés d'API.
 *
 * Le chemin est `api-keys` (kebab-case, comme `payment-records`) tandis que la
 * ressource de permissions reste `apiKeys` : gérer ces clés exige
 * `apiKeys:create|read|update|delete`, accordées par les rôles.
 */
@ApiTags('api-keys')
@ApiBearerAuth()
@Controller('api-keys')
@CrudResource('apiKeys')
export class ApiKeysController extends BaseCrudController<ApiKeyEntity> {
  constructor(protected readonly service: ApiKeysService) {
    super();
  }

  @Post()
  @ApiOperation({
    summary: 'Créer une clé — la valeur en clair est renvoyée une seule fois',
    description:
      "Réponse : champ `apiKey`. Copiez-le à ce moment-là : il n'est plus stocké en clair et ne sera jamais renvoyé.",
  })
  @ApiResponse({ status: 201, description: 'La clé créée, avec `apiKey` en clair' })
  override create(@Body() dto: CreateApiKeyDto, @Actor() actor: ActorContext) {
    return this.service.create(dto as unknown as Partial<ApiKeyEntity>, actor);
  }

  @Patch(':id')
  override update(
    @Param('id', new ParseIntPipe()) id: number,
    @Body() dto: UpdateApiKeyDto,
    @Actor() actor: ActorContext,
  ) {
    return this.service.update(id, dto as unknown as Partial<ApiKeyEntity>, actor);
  }

  @Post(':id/regenerate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Régénérer la clé — l’ancienne valeur devient invalide',
    description: 'La nouvelle valeur en clair est renvoyée une seule fois, dans le champ `apiKey`.',
  })
  @ApiResponse({ status: 200, description: 'La nouvelle clé, avec `apiKey` en clair' })
  regenerate(@Param('id', new ParseIntPipe()) id: number, @Actor() actor: ActorContext) {
    return this.service.regenerate(id, actor);
  }
}

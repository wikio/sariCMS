import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

function parseOptionalBoolean({ value }: { value: unknown }) {
  if (value === true || value === false) return value;
  if (value === 1 || value === '1' || (typeof value === 'string' && value.toLowerCase() === 'true')) return true;
  if (value === 0 || value === '0' || (typeof value === 'string' && value.toLowerCase() === 'false')) return false;
  return value;
}

/** Translation columns shared by content tables that actually store these fields. */
export class TranslationMetadataDto {
  @ApiPropertyOptional({ description: 'ID de la fiche source à laquelle rattacher cette traduction' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parentId?: number;

  @ApiPropertyOptional({ description: 'Indique que cette fiche est la version de référence', default: false })
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  isDefault?: boolean;
}

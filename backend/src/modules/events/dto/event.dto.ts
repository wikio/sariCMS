import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SLUG_REGEX, SLUG_MESSAGE } from '../../../common/validation/slug';
import { TranslationMetadataDto } from '../../../common/crud/dto/translation-metadata.dto';

export class CreateEventDto extends TranslationMetadataDto {
  @ApiProperty()
  @IsString()
  @MinLength(4)
  @MaxLength(220)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(SLUG_REGEX, { message: SLUG_MESSAGE })
  @MaxLength(180)
  slug?: string;

  @ApiPropertyOptional({ default: 'fr' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  locale?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  targetAudience?: string;

  @ApiPropertyOptional({ 
    description: 'DEPRECATED: Utilisez startDate à la place. Gardé pour rétrocompatibilité.',
    deprecated: true 
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  date?: string;

  @ApiPropertyOptional({ description: 'Date et heure de début (ISO-8601)' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'Date et heure de fin (ISO-8601)' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDesc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fullContent?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  image?: string;

  @ApiPropertyOptional({
    description: 'Agenda JSON réordonnable (drag & drop côté admin)',
    type: 'array',
    items: { type: 'object' },
  })
  @IsOptional()
  @IsArray()
  agenda?: unknown[];

  @ApiPropertyOptional({ description: 'Événement organisé par SARI Système', default: true })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value === 'true' : value))
  @IsBoolean()
  isSariEvent?: boolean;

  @ApiPropertyOptional({ description: 'URL d’inscription externe (si renseignée, le bouton redirige vers cette URL)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && !value.trim() ? null : typeof value === 'string' ? value.trim() : value))
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  registrationUrl?: string | null;

  @ApiPropertyOptional({ description: 'Identifiant commun aux versions linguistiques' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  legacyId?: string;

  @ApiPropertyOptional({ enum: ['draft', 'published', 'archived'] })
  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: string;
}

export class UpdateEventDto extends PartialType(CreateEventDto) {}

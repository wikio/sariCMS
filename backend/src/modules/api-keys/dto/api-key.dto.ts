import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateApiKeyDto {
  @ApiProperty({
    description: "Nom de l'application destinataire de la clé",
    example: 'Site vitrine — synchronisation du catalogue',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({
    description:
      "Permissions accordées : liste de `ressource:action` (même vocabulaire que les rôles) ou `*` pour tout autoriser.",
    example: ['products:read', 'news:create'],
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  scopes!: string[];

  @ApiPropertyOptional({
    description: "Durée de vie en jours. Absent = la clé n'expire jamais.",
    minimum: 1,
    maximum: 3650,
    example: 365,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  expiresInDays?: number;
}

export class UpdateApiKeyDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    description: 'Remplace entièrement la liste des scopes.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  scopes?: string[];

  @ApiPropertyOptional({
    description: "Révoque la clé (false) ou la réactive (true) sans la régénérer.",
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

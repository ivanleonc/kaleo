import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class ExportRequestDto {
  @ApiProperty({ enum: ['csv', 'xlsx'], example: 'xlsx' })
  @IsIn(['csv', 'xlsx'])
  format!: 'csv' | 'xlsx';

  @ApiPropertyOptional({
    enum: ['report', 'data'],
    description: 'report: columnas de la tabla. data: formato de plantilla para editar y reimportar.',
  })
  @IsOptional()
  @IsIn(['report', 'data'])
  layout?: 'report' | 'data';

  @ApiPropertyOptional({
    type: [String],
    description: 'Columnas del reporte. En la copia completa (workbook): recursos a incluir.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  columns?: string[];

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  filters?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir?: 'asc' | 'desc';
}

export class ReportRequestDto {
  @ApiProperty({ enum: ['csv', 'xlsx'], example: 'xlsx' })
  @IsIn(['csv', 'xlsx'])
  format!: 'csv' | 'xlsx';
}

export class ImportRequestDto {
  @ApiPropertyOptional({
    enum: ['create', 'upsert', 'update'],
    description: 'create: solo nuevos. upsert: crea y actualiza. update: solo actualiza existentes.',
  })
  @IsOptional()
  @IsIn(['create', 'upsert', 'update'])
  mode?: 'create' | 'upsert' | 'update';
}

export class TemplateQueryDto {
  @ApiPropertyOptional({ enum: ['csv', 'xlsx'] })
  @IsOptional()
  @IsIn(['csv', 'xlsx'])
  format?: 'csv' | 'xlsx';
}

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Ok } from '../../common/dto/api-response.dto.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Audit } from '../../common/decorators/audit-context.decorator.js';
import { exportFileToStreamable } from '../../common/export/tabular-export.service.js';
import type { PermissionSubject } from '../../common/guards/permissions.guard.js';
import { OperationsService } from './operations.service.js';
import { ExportRequestDto, ImportRequestDto, ReportRequestDto, TemplateQueryDto } from './dto/export-request.dto.js';
import { TransferService, type UploadedFile as TransferFile } from './transfer/transfer.service.js';
import type { OperationRow } from './operations.types.js';

type AuthUser = PermissionSubject & { id: string };

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const FILE_BODY = {
  schema: {
    type: 'object',
    properties: {
      file: { type: 'string', format: 'binary' },
      mode: { type: 'string', enum: ['create', 'upsert', 'update'] },
    },
    required: ['file'],
  },
};

/**
 * Centro de importación y exportación. Los permisos dependen del recurso,
 * así que se validan en `TransferService` (misma regla que PermissionsGuard).
 */
@ApiTags('Operations')
@ApiBearerAuth()
@Controller('api/operations')
export class OperationsController {
  constructor(
    private readonly operations: OperationsService,
    private readonly transfer: TransferService,
  ) {}

  @Get('catalog')
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Recursos que el usuario puede importar o exportar, con sus columnas' })
  async catalog(@CurrentUser() user: AuthUser, @Headers('x-company-id') companyId: string | undefined) {
    return Ok(await this.transfer.catalog(user, requireCompany(companyId)));
  }

  @Get('imports/:resource/template')
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Plantilla de importación (XLSX con instrucciones y valores válidos, o CSV)' })
  async template(
    @CurrentUser() user: AuthUser,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('resource') resource: string,
    @Query() query: TemplateQueryDto,
  ): Promise<StreamableFile> {
    const scope = { companyId: requireCompany(companyId), actorId: user.id };
    return exportFileToStreamable(await this.transfer.template(user, scope, resource, query.format ?? 'xlsx'));
  }

  @Post('imports/:resource/preview')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @Audit({ entityType: 'Settings', skip: true })
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Valida un archivo sin escribir: qué se crearía, actualizaría u omitiría' })
  async preview(
    @CurrentUser() user: AuthUser,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('resource') resource: string,
    @UploadedFile() file: TransferFile | undefined,
    @Body() dto: ImportRequestDto,
  ) {
    const scope = { companyId: requireCompany(companyId), actorId: user.id };
    return Ok(await this.transfer.preview(user, scope, resource, requireFile(file), dto.mode ?? 'create'));
  }

  @Post('imports/:resource')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY)
  @Audit({ entityType: 'Settings', skip: true })
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Encolar una importación (se audita al terminar con DATA_IMPORTED)' })
  async import(
    @CurrentUser() user: AuthUser,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('resource') resource: string,
    @UploadedFile() file: TransferFile | undefined,
    @Body() dto: ImportRequestDto,
  ) {
    const scope = { companyId: requireCompany(companyId), actorId: user.id };
    const operation = await this.transfer.requestImport(user, scope, resource, requireFile(file), dto.mode ?? 'create');
    return Ok(stripData(operation), 'Importación encolada');
  }

  /** Ruta anterior (solo sedes, solo crear). */
  @Post('imports/branches/file')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @Audit({ entityType: 'Settings', skip: true })
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Obsoleto: usa POST imports/branches', deprecated: true })
  async importBranchesFile(
    @CurrentUser() user: AuthUser,
    @Headers('x-company-id') companyId: string | undefined,
    @UploadedFile() file: TransferFile | undefined,
  ) {
    const scope = { companyId: requireCompany(companyId), actorId: user.id };
    const operation = await this.transfer.requestImport(user, scope, 'branches', requireFile(file), 'create');
    return Ok(stripData(operation), 'Importación encolada');
  }

  @Post('exports/:resource')
  @Audit({ entityType: 'Settings', skip: true })
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({
    summary: 'Encolar una exportación',
    description:
      'layout=report: columnas de la tabla, con filtros. layout=data: formato de plantilla para editar y reimportar. resource=workbook: copia completa (una hoja por recurso).',
  })
  async export(
    @CurrentUser() user: AuthUser,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('resource') resource: string,
    @Body() dto: ExportRequestDto,
  ) {
    const scope = { companyId: requireCompany(companyId), actorId: user.id };
    const operation = await this.transfer.requestExport(user, scope, resource, {
      layout: dto.layout ?? 'report',
      format: dto.format,
      filters: dto.filters,
      columns: dto.columns,
      sortBy: dto.sortBy,
      sortDir: dto.sortDir,
    });
    return Ok(stripData(operation), 'Exportación encolada');
  }

  /** Ruta anterior del reporte de análisis. */
  @Post('reports/analyses')
  @Audit({ entityType: 'Settings', skip: true })
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Obsoleto: usa POST exports/analyses', deprecated: true })
  async reportAnalyses(
    @CurrentUser() user: AuthUser,
    @Headers('x-company-id') companyId: string | undefined,
    @Body() dto: ReportRequestDto,
  ) {
    const scope = { companyId: requireCompany(companyId), actorId: user.id };
    const operation = await this.transfer.requestExport(user, scope, 'analyses', {
      layout: 'report',
      format: dto.format,
      sortBy: 'created_at',
      sortDir: 'desc',
    });
    return Ok(stripData(operation), 'Reporte encolado');
  }

  @Get()
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Operaciones del usuario (sin el archivo)' })
  async list(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string | undefined,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number(limit) : 50;
    const operations = await this.operations.list(
      requireCompany(companyId),
      userId,
      Number.isFinite(parsed) ? parsed : 50,
    );
    return Ok(operations.map((operation) => this.present(operation)));
  }

  @Get(':id')
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Estado de una operación' })
  async get(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return Ok(this.present(await this.operations.get(requireCompany(companyId), userId, id)));
  }

  @Post(':id/retry')
  @Audit({ entityType: 'Settings', skip: true })
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Repetir una exportación con los mismos parámetros' })
  async retry(
    @CurrentUser() user: AuthUser,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const scope = { companyId: requireCompany(companyId), actorId: user.id };
    return Ok(stripData(await this.transfer.retry(user, scope, id)), 'Exportación encolada');
  }

  @Delete(':id')
  @Audit({ entityType: 'Settings', skip: true })
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Eliminar una operación terminada y su archivo' })
  async remove(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.operations.remove(requireCompany(companyId), userId, id);
    return Ok(undefined, 'Operación eliminada');
  }

  @Get(':id/download')
  @ApiHeader({ name: 'x-company-id', required: true })
  @ApiOperation({ summary: 'Descargar el archivo de una operación lista' })
  async download(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const operation = await this.operations.get(requireCompany(companyId), userId, id);
    if (operation.status !== 'ready' || !operation.data) {
      throw new BadRequestException('La operación no tiene un archivo disponible');
    }
    return exportFileToStreamable({
      buffer: operation.data,
      contentType: operation.content_type ?? 'application/octet-stream',
      filename: operation.filename ?? 'archivo',
    });
  }

  private present(operation: OperationRow) {
    return { ...stripData(operation), resource_label: this.transfer.labelFor(operation.resource) };
  }
}

function requireCompany(companyId: string | undefined): string {
  if (!companyId) throw new BadRequestException('Falta el header x-company-id');
  return companyId;
}

function requireFile(file: TransferFile | undefined): TransferFile {
  if (!file?.buffer?.length) throw new BadRequestException('Falta el archivo');
  return { buffer: file.buffer, originalname: file.originalname ?? '' };
}

function stripData(operation: OperationRow) {
  const { data: _data, ...rest } = operation;
  return rest;
}

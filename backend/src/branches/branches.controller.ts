import { Controller, Get, Post, Put, Patch, Delete, Body, Param, Headers, Query, ParseUUIDPipe, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam, ApiHeader } from '@nestjs/swagger';
import { BranchService } from './branches.service.js';
import { CreateBranchDto } from './dto/create-branch.dto.js';
import { UpdateBranchDto } from './dto/update-branch.dto.js';
import { SetBranchMembersDto } from './dto/set-branch-members.dto.js';
import { PermissionsGuard } from '../common/guards/permissions.guard.js';
import { RequirePermissions } from '../common/decorators/permissions.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { BranchQueryDto, normalizePagination, normalizeSort } from '../common/dto/pagination-query.dto.js';
import { Ok, OkPaged } from '../common/dto/api-response.dto.js';
import { exportFileToStreamable } from '../common/export/tabular-export.service.js';
import { BranchExportQueryDto } from './dto/branch-export-query.dto.js';
import { Audit } from '../common/decorators/audit-context.decorator.js';

@ApiTags('Branches - Sedes')
@ApiBearerAuth()
@Controller('api/companies/branches')
export class BranchController {
  constructor(private readonly branchService: BranchService) {}

  @Get()
  @UseGuards(PermissionsGuard)
  @RequirePermissions('core.branches.read')
  @ApiOperation({ summary: 'Obtener sedes de la empresa', description: 'Lista paginada con búsqueda, filtro de estado y orden. Requiere permiso core.branches.read.' })
  @ApiHeader({ name: 'x-company-id', description: 'UUID de la empresa activa', required: true })
  @ApiResponse({ status: 200, description: 'Lista paginada de sedes' })
  @ApiResponse({ status: 403, description: 'Permiso denegado' })
  async getBranches(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string,
    @Query() query: BranchQueryDto,
  ) {
    const { page, limit } = normalizePagination(query);
    const { sortBy, sortDir } = normalizeSort(query);
    const result = await this.branchService.getBranches(companyId, page, limit, {
      search: query.search,
      status: query.status,
    }, { sortBy, sortDir });
    return OkPaged(result.data, result.total, result.page, result.limit);
  }

  @Get('export')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('core.branches.read')
  @ApiOperation({
    summary: 'Exportar sedes de la empresa',
    description: 'Exporta todas las sedes que cumplen los filtros en CSV o Excel. Requiere permiso core.branches.read.',
  })
  @ApiHeader({ name: 'x-company-id', description: 'UUID de la empresa activa', required: true })
  @ApiResponse({ status: 200, description: 'Archivo CSV o XLSX' })
  @ApiResponse({ status: 403, description: 'Permiso denegado' })
  @ApiResponse({ status: 413, description: 'El resultado supera el límite de filas' })
  async exportBranches(
    @Headers('x-company-id') companyId: string,
    @Query() query: BranchExportQueryDto,
  ) {
    const { sortBy, sortDir } = normalizeSort(query);
    const file = await this.branchService.exportBranches(
      companyId,
      { search: query.search, status: query.status },
      { sortBy, sortDir },
      query.format ?? 'csv',
      query.columns,
    );

    return exportFileToStreamable(file);
  }

  @Post()
  @UseGuards(PermissionsGuard)
  @RequirePermissions('core.branches.create')
  @Audit({ entityType: 'Branch', resolveCreatedId: (r) => r?.data?.id })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crear una sede', description: 'Crea una nueva sede para la empresa. Requiere permiso core.branches.create.' })
  @ApiHeader({ name: 'x-company-id', description: 'UUID de la empresa activa', required: true })
  @ApiResponse({ status: 201, description: 'Sede creada' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 403, description: 'Permiso denegado' })
  async createBranch(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string,
    @Body() dto: CreateBranchDto,
  ) {
    const branch = await this.branchService.createBranch(companyId, dto);
    return Ok(branch, 'Sede creada exitosamente');
  }

  @Patch(':branchId')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('core.branches.update')
  @Audit({ entityType: 'Branch', idParam: 'branchId' })
  @ApiOperation({ summary: 'Actualizar una sede', description: 'Actualiza información de la sede. Requiere permiso core.branches.update.' })
  @ApiHeader({ name: 'x-company-id', description: 'UUID de la empresa activa', required: true })
  @ApiParam({ name: 'branchId', description: 'UUID de la sede', example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })
  @ApiResponse({ status: 200, description: 'Sede actualizada' })
  @ApiResponse({ status: 400, description: 'branchId no es un UUID válido' })
  @ApiResponse({ status: 403, description: 'Permiso denegado' })
  @ApiResponse({ status: 404, description: 'Sede no encontrada' })
  async updateBranch(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: UpdateBranchDto,
  ) {
    const branch = await this.branchService.updateBranch(companyId, branchId, dto);
    return Ok(branch, 'Sede actualizada exitosamente');
  }

  @Get(':branchId/members')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('core.branches.read', 'core.users.read')
  @ApiOperation({ summary: 'Equipo de la sede', description: 'Miembros activos asignados a la sede, con sus roles.' })
  @ApiHeader({ name: 'x-company-id', description: 'UUID de la empresa activa', required: true })
  @ApiParam({ name: 'branchId', description: 'UUID de la sede' })
  async getBranchMembers(
    @Headers('x-company-id') companyId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    return Ok(await this.branchService.getBranchMembers(companyId, branchId));
  }

  @Put(':branchId/members')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('core.branches.update', 'core.users.update')
  @Audit({ entityType: 'Branch', idParam: 'branchId', skipDiff: true })
  @ApiOperation({
    summary: 'Definir el equipo de la sede',
    description: 'Reemplaza los miembros asignados a la sede. Sin Owner/Admin, un miembro con sedes asignadas solo ve datos de esas sedes.',
  })
  @ApiHeader({ name: 'x-company-id', description: 'UUID de la empresa activa', required: true })
  @ApiParam({ name: 'branchId', description: 'UUID de la sede' })
  @ApiResponse({ status: 409, description: 'Algún usuario no es miembro activo' })
  async setBranchMembers(
    @Headers('x-company-id') companyId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: SetBranchMembersDto,
  ) {
    const result = await this.branchService.setBranchMembers(companyId, branchId, dto.userIds);
    return Ok(result, 'Equipo de la sede actualizado');
  }

  @Delete(':branchId')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('core.branches.delete')
  @Audit({ entityType: 'Branch', idParam: 'branchId' })
  @ApiOperation({ summary: 'Eliminar una sede', description: 'Soft delete de la sede. No se puede si tiene miembros asignados. Requiere permiso core.branches.delete.' })
  @ApiHeader({ name: 'x-company-id', description: 'UUID de la empresa activa', required: true })
  @ApiParam({ name: 'branchId', description: 'UUID de la sede' })
  @ApiResponse({ status: 200, description: 'Sede eliminada' })
  @ApiResponse({ status: 403, description: 'Permiso denegado' })
  @ApiResponse({ status: 404, description: 'Sede no encontrada' })
  @ApiResponse({ status: 409, description: 'La sede tiene miembros asignados' })
  async deleteBranch(
    @CurrentUser('id') userId: string,
    @Headers('x-company-id') companyId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    const result = await this.branchService.deleteBranch(companyId, branchId);
    return Ok(undefined, result.message);
  }
}

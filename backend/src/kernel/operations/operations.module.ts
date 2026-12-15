import { Module } from '@nestjs/common';
import { OperationsController } from './operations.controller.js';
import { OperationsRepository } from './operations.repository.js';
import { OperationsService } from './operations.service.js';
import { OperationsJobHandler } from './operations-job.handler.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { EntitlementModule } from '../billing/entitlement.module.js';
import { MemberModule } from '../../members/member.module.js';
import { BranchesModule } from '../../branches/branches.module.js';
import { AnalysesModule } from '../../analyses/analyses.module.js';
import { AuditLogModule } from '../../audit/audit-log.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { InvitationsModule } from '../../invitations/invitations.module.js';
import { RbacModule } from '../../rbac/rbac.module.js';
import { PartiesModule } from '../../parties/parties.module.js';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { CompanyModule } from '../../company/company.module.js';
import { TRANSFER_DEFINITIONS, TransferService } from './transfer/transfer.service.js';
import { BranchesTransfer } from './transfer/resources/branches.transfer.js';
import { MembersTransfer } from './transfer/resources/members.transfer.js';
import { PartiesTransfer } from './transfer/resources/parties.transfer.js';
import { CatalogItemsTransfer } from './transfer/resources/catalog-items.transfer.js';
import { AnalysesTransfer, AuditTransfer } from './transfer/resources/activity.transfer.js';

/**
 * Recursos del centro de importación/exportación, en el orden en que se
 * muestran. Para agregar uno (ej: proveedores, inventario): crea su
 * definición en transfer/resources/, agrégala aquí e importa su módulo.
 */
const TRANSFER_RESOURCES = [
  MembersTransfer,
  BranchesTransfer,
  PartiesTransfer,
  CatalogItemsTransfer,
  AnalysesTransfer,
  AuditTransfer,
];

@Module({
  imports: [
    JobsModule,
    EntitlementModule,
    MemberModule,
    BranchesModule,
    AnalysesModule,
    AuditLogModule,
    NotificationsModule,
    InvitationsModule,
    RbacModule,
    PartiesModule,
    CatalogModule,
    CompanyModule,
  ],
  controllers: [OperationsController],
  providers: [
    OperationsRepository,
    OperationsService,
    OperationsJobHandler,
    TransferService,
    ...TRANSFER_RESOURCES,
    {
      provide: TRANSFER_DEFINITIONS,
      useFactory: (...definitions: unknown[]) => definitions,
      inject: TRANSFER_RESOURCES,
    },
  ],
  exports: [OperationsService],
})
export class OperationsModule {}

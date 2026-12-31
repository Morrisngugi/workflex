import { EntityManager, getConnection, IsNull } from 'typeorm';
import { Company } from '../entity/Company';
import { CompanyPayrollAuthorityBootstrap } from '../entity/CompanyPayrollAuthorityBootstrap';
import {
  PayrollAuthorizationAuditEvent,
  PayrollAuthorizationAuditEventType,
} from '../entity/PayrollAuthorizationAuditEvent';
import { PayrollPermission, PayrollPermissionGrant } from '../entity/PayrollPermissionGrant';
import { User } from '../entity/User';

const BOOTSTRAP_PERMISSIONS = [
  PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION,
  PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
  PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
] as const;

export class PayrollAuthorizationError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'PayrollAuthorizationError';
  }
}

export interface PayrollPermissionGrantResult {
  grant: PayrollPermissionGrant;
  created: boolean;
}

export interface PayrollAuthorityBootstrapResult {
  bootstrap: CompanyPayrollAuthorityBootstrap;
  grants: PayrollPermissionGrant[];
  created: boolean;
}

export function isPayrollPermission(value: unknown): value is PayrollPermission {
  return typeof value === 'string' &&
    Object.values(PayrollPermission).includes(value as PayrollPermission);
}

function assertTransaction(manager: EntityManager): void {
  if (!manager.queryRunner?.isTransactionActive) {
    throw new Error('Payroll authorization checks and changes require an active transaction');
  }
}

function validatePositiveId(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new PayrollAuthorizationError(`Invalid ${label}`, 400, 'INVALID_INPUT');
  }
}

function validateIdempotencyKey(value: string): void {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 120) {
    throw new PayrollAuthorizationError('A valid Idempotency-Key header is required', 400, 'INVALID_INPUT');
  }
}

async function lockActiveCompany(
  manager: EntityManager,
  companyId: number,
  mode: 'pessimistic_read' | 'pessimistic_write',
): Promise<Company> {
  const company = await manager.getRepository(Company).findOne({
    where: { id: companyId },
    lock: { mode },
  });
  if (!company) {
    throw new PayrollAuthorizationError('Company not found', 404, 'COMPANY_NOT_FOUND');
  }
  if (!company.isActive || company.isDeleted) {
    throw new PayrollAuthorizationError('Company is inactive', 403, 'COMPANY_INACTIVE');
  }
  return company;
}

async function lockActiveCompanyMember(
  manager: EntityManager,
  userId: number,
  companyId: number,
): Promise<User> {
  const user = await manager.getRepository(User).findOne({
    where: { id: userId, companyId, isActive: true },
    lock: { mode: 'pessimistic_read' },
    loadEagerRelations: false,
  });
  if (!user) {
    throw new PayrollAuthorizationError(
      'User is not an active member of this company',
      403,
      'COMPANY_MEMBERSHIP_REQUIRED',
    );
  }
  return user;
}

export async function requirePayrollPermission(
  manager: EntityManager,
  userId: number,
  companyId: number,
  permission: PayrollPermission,
): Promise<PayrollPermissionGrant> {
  assertTransaction(manager);
  validatePositiveId(userId, 'user ID');
  validatePositiveId(companyId, 'company ID');
  if (!isPayrollPermission(permission)) {
    throw new PayrollAuthorizationError('Unknown payroll permission', 400, 'INVALID_PERMISSION');
  }

  await lockActiveCompany(manager, companyId, 'pessimistic_read');
  await lockActiveCompanyMember(manager, userId, companyId);

  const grant = await manager.getRepository(PayrollPermissionGrant).findOne({
    where: { companyId, userId, permission, revokedAt: IsNull() },
  });
  if (!grant) {
    throw new PayrollAuthorizationError(
      'Explicit company payroll permission is required',
      403,
      'PAYROLL_PERMISSION_REQUIRED',
    );
  }
  return grant;
}

export async function grantPayrollPermission(
  actorUserId: number,
  companyId: number,
  targetUserId: number,
  permission: PayrollPermission,
  reason: string,
  idempotencyKey: string,
): Promise<PayrollPermissionGrantResult> {
  validatePositiveId(actorUserId, 'actor user ID');
  validatePositiveId(companyId, 'company ID');
  validatePositiveId(targetUserId, 'target user ID');
  if (!isPayrollPermission(permission)) {
    throw new PayrollAuthorizationError('Unknown payroll permission', 400, 'INVALID_PERMISSION');
  }
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 200) {
    throw new PayrollAuthorizationError('A grant reason of 1-200 characters is required', 400, 'INVALID_INPUT');
  }
  validateIdempotencyKey(idempotencyKey);

  return getConnection().transaction(async manager => {
    await lockActiveCompany(manager, companyId, 'pessimistic_write');
    await requirePayrollPermission(
      manager,
      actorUserId,
      companyId,
      PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION,
    );

    const grantRepo = manager.getRepository(PayrollPermissionGrant);
    const existingKeyedGrant = await grantRepo.findOne({ where: { companyId, idempotencyKey } });
    if (existingKeyedGrant) {
      if (existingKeyedGrant.userId !== targetUserId ||
          existingKeyedGrant.permission !== permission ||
          existingKeyedGrant.grantedByUserId !== actorUserId ||
          existingKeyedGrant.grantReason !== reason.trim()) {
        throw new PayrollAuthorizationError(
          'Idempotency key was already used for a different permission grant',
          409,
          'IDEMPOTENCY_CONFLICT',
        );
      }
      return { grant: existingKeyedGrant, created: false };
    }

    if (actorUserId === targetUserId) {
      throw new PayrollAuthorizationError('Users cannot grant payroll permissions to themselves', 403, 'SELF_GRANT_DENIED');
    }
    await lockActiveCompanyMember(manager, targetUserId, companyId);

    const existingActiveGrant = await grantRepo.findOne({
      where: { companyId, userId: targetUserId, permission, revokedAt: IsNull() },
    });
    if (existingActiveGrant) {
      throw new PayrollAuthorizationError('An active grant already exists', 409, 'GRANT_ALREADY_ACTIVE');
    }

    const grant = await grantRepo.save(grantRepo.create({
      companyId,
      userId: targetUserId,
      permission,
      grantedByUserId: actorUserId,
      idempotencyKey,
      grantReason: reason.trim(),
      version: 1,
    }));
    await manager.getRepository(PayrollAuthorizationAuditEvent).save({
      companyId,
      actorUserId,
      subjectUserId: targetUserId,
      eventType: PayrollAuthorizationAuditEventType.PERMISSION_GRANTED,
      grantId: grant.id,
      permission,
      reason: reason.trim(),
    });
    return { grant, created: true };
  });
}

export async function revokePayrollPermission(
  actorUserId: number,
  companyId: number,
  grantId: number,
  expectedVersion: number,
  reason: string,
  idempotencyKey: string,
): Promise<PayrollPermissionGrantResult> {
  validatePositiveId(actorUserId, 'actor user ID');
  validatePositiveId(companyId, 'company ID');
  validatePositiveId(grantId, 'grant ID');
  if (!Number.isInteger(expectedVersion) || expectedVersion <= 0) {
    throw new PayrollAuthorizationError('A valid expected grant version is required', 400, 'INVALID_INPUT');
  }
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 200) {
    throw new PayrollAuthorizationError('A revocation reason of 1-200 characters is required', 400, 'INVALID_INPUT');
  }
  validateIdempotencyKey(idempotencyKey);

  return getConnection().transaction(async manager => {
    await lockActiveCompany(manager, companyId, 'pessimistic_write');
    await requirePayrollPermission(
      manager,
      actorUserId,
      companyId,
      PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION,
    );
    const grantRepo = manager.getRepository(PayrollPermissionGrant);
    const grant = await grantRepo.findOne({
      where: { id: grantId, companyId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!grant) {
      throw new PayrollAuthorizationError('Permission grant not found', 404, 'GRANT_NOT_FOUND');
    }
    if (grant.revokedAt) {
      if (grant.revocationIdempotencyKey === idempotencyKey &&
          grant.revocationReason === reason.trim()) {
        return { grant, created: false };
      }
      throw new PayrollAuthorizationError('Permission grant is already revoked', 409, 'GRANT_ALREADY_REVOKED');
    }
    if (grant.version !== expectedVersion) {
      throw new PayrollAuthorizationError('Permission grant version is stale', 409, 'STALE_GRANT_VERSION');
    }

    grant.revokedAt = new Date();
    grant.revokedByUserId = actorUserId;
    grant.revocationIdempotencyKey = idempotencyKey;
    grant.revocationReason = reason.trim();
    grant.version += 1;
    await grantRepo.save(grant);
    await manager.getRepository(PayrollAuthorizationAuditEvent).save({
      companyId,
      actorUserId,
      subjectUserId: grant.userId,
      eventType: PayrollAuthorizationAuditEventType.PERMISSION_REVOKED,
      grantId: grant.id,
      permission: grant.permission,
      reason: reason.trim(),
    });
    return { grant, created: true };
  });
}

export async function bootstrapCompanyPayrollAuthority(
  initiatorUserId: number,
  companyId: number,
  nominatedUserId: number,
  provisioningReference: string,
  idempotencyKey: string,
): Promise<PayrollAuthorityBootstrapResult> {
  validatePositiveId(initiatorUserId, 'initiator user ID');
  validatePositiveId(companyId, 'company ID');
  validatePositiveId(nominatedUserId, 'nominated user ID');
  if (typeof provisioningReference !== 'string' ||
      !provisioningReference.trim() ||
      provisioningReference.length > 200) {
    throw new PayrollAuthorizationError(
      'A provisioning reference of 1-200 characters is required',
      400,
      'INVALID_INPUT',
    );
  }
  validateIdempotencyKey(idempotencyKey);

  return getConnection().transaction(async manager => {
    await lockActiveCompany(manager, companyId, 'pessimistic_write');

    const initiator = await manager.getRepository(User).findOne({
      where: { id: initiatorUserId, role: 'system_admin', isActive: true },
      lock: { mode: 'pessimistic_read' },
      loadEagerRelations: false,
    });
    if (!initiator || initiator.companyId != null) {
      throw new PayrollAuthorizationError(
        'An active platform system administrator is required',
        403,
        'PLATFORM_BOOTSTRAP_PERMISSION_REQUIRED',
      );
    }

    const bootstrapRepo = manager.getRepository(CompanyPayrollAuthorityBootstrap);
    const existingBootstrap = await bootstrapRepo.findOne({ where: { companyId } });
    if (existingBootstrap) {
      if (existingBootstrap.initiatedByUserId === initiatorUserId &&
          existingBootstrap.nominatedUserId === nominatedUserId &&
          existingBootstrap.provisioningReference === provisioningReference.trim() &&
          existingBootstrap.idempotencyKey === idempotencyKey) {
        const grants = await manager.getRepository(PayrollPermissionGrant).find({
          where: { bootstrapId: existingBootstrap.id },
          order: { id: 'ASC' },
        });
        return { bootstrap: existingBootstrap, grants, created: false };
      }
      throw new PayrollAuthorizationError(
        'Company payroll authority has already been bootstrapped',
        409,
        'BOOTSTRAP_ALREADY_COMPLETED',
      );
    }

    const nominee = await manager.getRepository(User).findOne({
      where: { id: nominatedUserId, companyId, isActive: true },
      lock: { mode: 'pessimistic_read' },
      loadEagerRelations: false,
    });
    if (!nominee) {
      throw new PayrollAuthorizationError(
        'Nominated user must be an active member of the target company',
        403,
        'NOMINEE_COMPANY_MEMBERSHIP_REQUIRED',
      );
    }

    const existingGrant = await manager.getRepository(PayrollPermissionGrant).findOne({
      where: { companyId, revokedAt: IsNull() },
    });
    if (existingGrant) {
      throw new PayrollAuthorizationError(
        'Company already has explicit payroll permission grants',
        409,
        'EXISTING_PAYROLL_GRANTS',
      );
    }

    const bootstrap = await bootstrapRepo.save(bootstrapRepo.create({
      companyId,
      initiatedByUserId: initiatorUserId,
      nominatedUserId,
      provisioningReference: provisioningReference.trim(),
      idempotencyKey,
    }));
    const grantRepo = manager.getRepository(PayrollPermissionGrant);
    const auditRepo = manager.getRepository(PayrollAuthorizationAuditEvent);
    const grants: PayrollPermissionGrant[] = [];
    for (const permission of BOOTSTRAP_PERMISSIONS) {
      const grant = await grantRepo.save(grantRepo.create({
        companyId,
        userId: nominatedUserId,
        permission,
        grantedByUserId: initiatorUserId,
        idempotencyKey: `${idempotencyKey}:${permission}`,
        grantReason: `Initial payroll authority bootstrap ${bootstrap.id}`,
        bootstrapId: bootstrap.id,
        version: 1,
      }));
      grants.push(grant);
      await auditRepo.save({
        companyId,
        actorUserId: initiatorUserId,
        subjectUserId: nominatedUserId,
        eventType: PayrollAuthorizationAuditEventType.PERMISSION_GRANTED,
        grantId: grant.id,
        permission,
        reason: `Initial payroll authority bootstrap ${bootstrap.id}`,
      });
    }
    await auditRepo.save({
      companyId,
      actorUserId: initiatorUserId,
      subjectUserId: nominatedUserId,
      eventType: PayrollAuthorizationAuditEventType.AUTHORITY_BOOTSTRAPPED,
      bootstrapId: bootstrap.id,
      reason: provisioningReference.trim(),
    });
    return { bootstrap, grants, created: true };
  });
}

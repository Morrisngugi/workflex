import { EntityManager } from 'typeorm';
import { User } from '../entity/User';
import { Permission, hasPermission } from '../middleware/permissions';

export interface PayrollActorContext {
  id: number;
  role: string;
  companyId: number;
  permissions: Permission[];
}

export async function resolvePayrollActor(
  manager: EntityManager,
  actorId: number,
  companyId: number,
  requiredPermission: Permission
): Promise<PayrollActorContext> {
  if (!Number.isInteger(actorId) || actorId <= 0) {
    throw new Error('Authenticated payroll actor is required');
  }
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw new Error('Valid payroll company scope is required');
  }

  const actor = await manager.getRepository(User).findOne({
    where: { id: actorId, companyId, isActive: true }
  });
  if (!actor) {
    throw new Error('Payroll actor is not authorized for this company');
  }
  if (!hasPermission(actor.role as any, requiredPermission)) {
    throw new Error(`Payroll actor role ${actor.role} lacks required permission`);
  }
  return {
    id: actor.id,
    role: actor.role,
    companyId: Number(actor.companyId),
    permissions: [requiredPermission]
  };
}

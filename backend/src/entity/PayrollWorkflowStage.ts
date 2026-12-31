import { Check, Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { PayrollPermission } from './PayrollPermissionGrant';

export enum PayrollWorkflowDecisionRule {
  ANY = 'ANY',
  ALL = 'ALL',
  QUORUM = 'QUORUM',
}

export type PayrollWorkflowApprovalPermission =
  | PayrollPermission.PAYROLL_REVIEW
  | PayrollPermission.PAYROLL_APPROVE
  | PayrollPermission.PAYROLL_FINANCIAL_APPROVAL;

@Entity({ name: 'payroll_workflow_stage', synchronize: false })
@Unique('uq_payroll_workflow_stage_scope', ['companyId', 'definitionId', 'id'])
@Unique('uq_payroll_workflow_stage_order', ['companyId', 'definitionId', 'stageOrder'])
@Check(
  'ck_payroll_workflow_stage_decision',
  `("decisionRule" IN ('ANY', 'ALL') AND "quorumThreshold" IS NULL) OR ("decisionRule" = 'QUORUM' AND "quorumThreshold" > 0)`,
)
export class PayrollWorkflowStage {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  definitionId!: number;

  @Column({ type: 'int' })
  stageOrder!: number;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 12 })
  decisionRule!: PayrollWorkflowDecisionRule;

  @Column({ type: 'int', nullable: true })
  quorumThreshold?: number | null;

  @Column({ type: 'varchar', length: 60 })
  requiredPermission!: PayrollWorkflowApprovalPermission;
}

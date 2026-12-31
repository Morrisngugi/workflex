import { Check, Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { PayrollWorkflowApprovalPermission, PayrollWorkflowDecisionRule } from './PayrollWorkflowStage';

@Entity({ name: 'payroll_run_workflow_snapshot_stage', synchronize: false })
@Unique('uq_payroll_run_workflow_snapshot_stage_scope', [
  'companyId',
  'payrollRunId',
  'stageOrder',
])
@Check(
  'ck_payroll_run_workflow_snapshot_stage_decision',
  `("decisionRule" IN ('ANY', 'ALL') AND "quorumThreshold" IS NULL) OR ("decisionRule" = 'QUORUM' AND "quorumThreshold" > 0)`,
)
export class PayrollRunWorkflowSnapshotStage {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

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

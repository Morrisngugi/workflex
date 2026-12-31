import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export enum PayrollEligibilityState {
  UNSET = 'UNSET',
  ELIGIBLE = 'ELIGIBLE',
  INELIGIBLE = 'INELIGIBLE',
}

@Entity({ name: 'employee_payroll_eligibility_history', synchronize: false })
@Unique('uq_payroll_eligibility_history_version', ['companyId', 'employeeId', 'version'])
@Unique('uq_payroll_eligibility_history_idempotency', ['companyId', 'employeeId', 'idempotencyKey'])
@Unique('uq_payroll_eligibility_history_snapshot', ['id', 'companyId', 'employeeId', 'version'])
@Index('idx_payroll_eligibility_history_employee_version', ['companyId', 'employeeId', 'version'])
@Check('ck_payroll_eligibility_history_states', `"previousState" IN ('UNSET', 'ELIGIBLE', 'INELIGIBLE') AND "newState" IN ('UNSET', 'ELIGIBLE', 'INELIGIBLE')`)
@Check('ck_payroll_eligibility_history_version', '"version" > 0')
export class PayrollEmployeeEligibilityHistory {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  employeeId!: number;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'varchar', length: 12 })
  previousState!: PayrollEligibilityState;

  @Column({ type: 'varchar', length: 12 })
  newState!: PayrollEligibilityState;

  @Column({ type: 'timestamp' })
  effectiveAt!: Date;

  @Column({ type: 'int' })
  changedByUserId!: number;

  @Column({ type: 'text' })
  reason!: string;

  @Column({ type: 'varchar', length: 120 })
  idempotencyKey!: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

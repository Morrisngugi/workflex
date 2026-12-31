import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity({ name: 'payroll_workflow', synchronize: false })
@Unique('uq_payroll_workflow_id_company', ['id', 'companyId'])
export class PayrollWorkflow {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  createdByUserId!: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

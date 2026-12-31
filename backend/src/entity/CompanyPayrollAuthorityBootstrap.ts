import { CreateDateColumn, Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'company_payroll_authority_bootstrap', synchronize: false })
export class CompanyPayrollAuthorityBootstrap {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  initiatedByUserId!: number;

  @Column({ type: 'int' })
  nominatedUserId!: number;

  @Column({ type: 'varchar', length: 200 })
  provisioningReference!: string;

  @Column({ type: 'varchar', length: 120 })
  idempotencyKey!: string;

  @CreateDateColumn({ type: 'timestamp' })
  initiatedAt!: Date;
}

import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Company } from './Company';

@Entity()
export class CompanyBackup {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Company, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId', foreignKeyConstraintName: 'FK_company_backup_companyId' })
  company!: Company;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ nullable: true })
  companyName?: string; // Snapshot of company name at time of backup

  @Column('text', { nullable: true })
  sqlDump?: string; // The actual SQL dump (compressed if needed)

  @Column({ nullable: true })
  size?: number; // Size in bytes

  @Column({ default: 'manual' })
  backupType!: 'manual' | 'automatic' | 'pre-deletion'; // Type of backup

  @Column({ nullable: true })
  description?: string; // Custom description

  @Column({ default: false })
  isCompressed!: boolean; // Whether the dump is compressed

  @Column({ nullable: true })
  createdByUserId?: number; // System admin who created backup

  @Column({ default: false })
  isRestored!: boolean; // Whether this backup has been restored

  @Column({ nullable: true })
  restoredAt?: Date; // When the backup was restored

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

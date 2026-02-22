import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne } from 'typeorm';
import { Company } from './Company';

@Entity()
export class Holiday {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  name!: string;

  @Column({ type: 'varchar' })
  date!: string;

  @Column({ default: false })
  isRecurring!: boolean;

  @Column({ default: false })
  isDefault!: boolean;

  @Column({ nullable: true })
  companyId?: number;

  @ManyToOne(() => Company)
  company?: Company;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

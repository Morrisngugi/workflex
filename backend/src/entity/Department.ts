import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity()
export class Department {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  name!: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ nullable: true })
  manager?: string; // Name of department manager

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  budget?: number; // Annual budget for department

  @Column({ type: 'int' })
  companyId!: number; // Reference to company (independent, no FK constraint)

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

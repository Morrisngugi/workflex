import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { Company } from './Company';
import { User } from './User';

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

  @Column({ nullable: true })
  budget?: number; // Annual budget for department

  @ManyToOne(() => Company, company => company.departments, { nullable: false })
  @JoinColumn({ name: 'companyId' })
  company!: Company;

  @Column()
  companyId!: number;

  @OneToMany(() => User, user => user.departmentEntity, { lazy: true })
  employees?: User[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

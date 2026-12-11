import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Company } from './Company';
import { User } from './User';
import { ShiftCategory } from './ShiftCategory';

@Entity({ name: 'employee_shift_assignment_history' })
export class ShiftAssignmentHistory {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'company_id' })
  companyId!: number;

  @ManyToOne(() => Company, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'company_id' })
  company!: Company;

  @Column({ name: 'employee_id' })
  employeeId!: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'employee_id' })
  employee!: User;

  @Column({ name: 'previous_category_id', nullable: true })
  previousCategoryId?: number;

  @ManyToOne(() => ShiftCategory, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'previous_category_id' })
  previousCategory?: ShiftCategory;

  @Column({ name: 'previous_category_name', length: 100, nullable: true })
  previousCategoryName?: string;

  @Column({ name: 'new_category_id' })
  newCategoryId!: number;

  @ManyToOne(() => ShiftCategory, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'new_category_id' })
  newCategory!: ShiftCategory;

  @Column({ name: 'new_category_name', length: 100 })
  newCategoryName!: string;

  @Column({ name: 'actor_user_id' })
  actorUserId!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}

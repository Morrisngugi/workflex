import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { ShiftCategory } from './ShiftCategory';

@Entity({ name: 'work_shifts' })
@Unique('uq_work_shifts_category_name', ['categoryId', 'name'])
export class WorkShift {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'category_id' })
  categoryId!: number;

  @ManyToOne(() => ShiftCategory, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category!: ShiftCategory;

  @Column({ length: 100 })
  name!: string;

  @Column({ name: 'start_time', length: 5, nullable: true })
  startTime?: string;

  @Column({ name: 'end_time', length: 5, nullable: true })
  endTime?: string;

  @Column({ name: 'is_flexible', default: false })
  isFlexible!: boolean;

  @Column({ name: 'grace_period_minutes', type: 'integer', default: 10 })
  gracePeriodMinutes!: number;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ name: 'created_by', nullable: true })
  createdBy?: number;

  @Column({ name: 'updated_by', nullable: true })
  updatedBy?: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}

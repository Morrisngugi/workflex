import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn } from 'typeorm';
import { User } from './User';

@Entity()
export class AttendanceRecord {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User)
  user!: User;

  @Column({ type: 'timestamp' })
  timestamp_in!: Date;

  @Column({ type: 'timestamp', nullable: true })
  timestamp_out!: Date;

  @Column('float', { nullable: true })
  lat_in!: number;

  @Column('float', { nullable: true })
  long_in!: number;

  @Column({ nullable: true })
  shiftStart?: string;

  @Column({ nullable: true })
  shiftEnd?: string;

  @Column({ default: 'present' })
  status!: string;

  @Column('float', { nullable: true, name: 'hourslateorearly' })
  hoursLateOrEarly?: number; // Positive = late, Negative = early

  @Column('float', { nullable: true, name: 'hoursworked' })
  hoursWorked?: number; // Total hours worked after checkout

  @Column({ name: 'shift_category_id', nullable: true })
  shiftCategoryId?: number;

  @Column({ name: 'work_shift_id', nullable: true })
  workShiftId?: number;

  @Column({ name: 'shift_category_name', length: 100, nullable: true })
  shiftCategoryName?: string;

  @Column({ name: 'work_shift_name', length: 100, nullable: true })
  workShiftName?: string;

  @Column({ name: 'shift_is_flexible', nullable: true })
  shiftIsFlexible?: boolean;

  @Column({ name: 'shift_grace_period_minutes', type: 'integer', nullable: true })
  shiftGracePeriodMinutes?: number;

  @Column({ name: 'attendance_business_date', type: 'date', nullable: true })
  attendanceBusinessDate?: string | Date;

  @Column({ name: 'late_minutes', type: 'integer', nullable: true })
  lateMinutes?: number | null;

  @Column({ name: 'early_departure_minutes', type: 'integer', nullable: true })
  earlyDepartureMinutes?: number | null;

  @CreateDateColumn()
  createdAt!: Date;
}

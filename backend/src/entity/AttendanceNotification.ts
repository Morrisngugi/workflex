import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn
} from 'typeorm';
import { User } from './User';

@Entity('attendance_notifications')
export class AttendanceNotification {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'int', nullable: true })
  attendanceRecordId!: number;

  // Type of notification: clock reminders or leave reminders
  @Column()
  notificationType!: 'clock_in_reminder' | 'clock_out_reminder' | 'leave_reminder' | 'return_reminder' | 'leave_pending_reminder';

  @Column({ nullable: true })
  emailSent!: boolean;

  @CreateDateColumn()
  sentAt!: Date;

  @Column({ nullable: true })
  minutesLate!: number;
}

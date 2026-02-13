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

  @Column()
  userId!: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column()
  attendanceRecordId!: number;

  // Type of notification: 'clock_in_reminder' or 'clock_out_reminder'
  @Column()
  notificationType!: 'clock_in_reminder' | 'clock_out_reminder';

  @Column({ nullable: true })
  emailSent!: boolean;

  @CreateDateColumn()
  sentAt!: Date;

  @Column({ nullable: true })
  minutesLate!: number;
}

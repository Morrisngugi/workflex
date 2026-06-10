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

  @CreateDateColumn()
  createdAt!: Date;
}

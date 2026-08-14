import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn } from 'typeorm';
import { User } from './User';

@Entity()
export class LeaveRequest {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User)
  employee!: User;

  @Column()
  type!: string;

  @Column()
  start_date!: Date;

  @Column()
  end_date!: Date;

  @Column({ default: 'Pending' })
  status!: 'Pending' | 'Approved' | 'Rejected' | 'Recalled';

  @Column({ nullable: true })
  reason!: string;

  @Column({ nullable: true, type: 'int' })
  approvedDays?: number; // Number of days approved by HR (may differ from requested)

  @Column({ nullable: true })
  approvalReason?: string; // Reason for reducing days during approval

  @CreateDateColumn()
  createdAt!: Date;
}

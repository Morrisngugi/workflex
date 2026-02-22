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
  status!: 'Pending' | 'Approved' | 'Rejected';

  @Column({ nullable: true })
  reason!: string;

  @CreateDateColumn()
  createdAt!: Date;
}

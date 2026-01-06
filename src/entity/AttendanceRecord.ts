import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn } from 'typeorm';
import { User } from './User';

@Entity()
export class AttendanceRecord {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User)
  user!: User;

  @Column()
  timestamp_in!: Date;

  @Column({ nullable: true })
  timestamp_out!: Date;

  @Column('float', { nullable: true })
  lat_in!: number;

  @Column('float', { nullable: true })
  long_in!: number;

  @Column({ default: 'present' })
  status!: string;

  @CreateDateColumn()
  createdAt!: Date;
}

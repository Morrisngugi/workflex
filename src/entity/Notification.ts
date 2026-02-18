import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './User';

@Entity()
export class Notification {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  title!: string;

  @Column()
  message!: string;

  @Column({ default: 'info' })
  type!: 'info' | 'success' | 'warning' | 'error';

  @Column({ default: false })
  isRead!: boolean;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column()
  userId!: number;

  @Column({ nullable: true })
  relatedId?: number;

  @Column({ nullable: true })
  relatedType?: string;

  @CreateDateColumn()
  createdAt!: Date;
}

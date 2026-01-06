import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn } from 'typeorm';
import { User } from './User';

@Entity()
export class Document {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User)
  uploadedBy!: User;

  @Column()
  filename!: string;

  @Column()
  url!: string;

  @CreateDateColumn()
  uploadedAt!: Date;
}

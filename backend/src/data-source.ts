import 'reflect-metadata';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { getTypeOrmPostgresOptions } from './config/postgres';

const dataSource = new DataSource(getTypeOrmPostgresOptions({
  synchronize: false,
  logging: false,
  entities: [join(__dirname, 'entity/**/*.{ts,js}')],
  migrations: [],
  subscribers: []
}));

export default dataSource;

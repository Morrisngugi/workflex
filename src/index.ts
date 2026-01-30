import 'reflect-metadata';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createConnection } from 'typeorm';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import hrRoutes from './routes/hr';
import employeeRoutes from './routes/employee';
import payrollRoutes from './routes/payroll';
import { authenticateJWT } from './middleware/auth';
import { seedDefaultAdmin } from './services/seedAdmin';
import { seedDefaultHolidays } from './services/seedHolidays';
import { seedDefaultPayrollDeductions } from './services/seedDeductions';

dotenv.config();

const app = express();
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:3001',
    'https://workpay-frontend.onrender.com'
  ],
  credentials: true
}));
app.use(express.json());

// Serve uploaded files
app.use('/uploads', express.static('uploads'));

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 4000;

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/employee', employeeRoutes);
app.use('/api/payroll', payrollRoutes);

// Use environment variables for database connection in production
const connectionOptions: any = process.env.NODE_ENV === 'production' ? {
  type: 'postgres' as const,
  host: process.env.DB_HOST || 'db',
  port: parseInt(process.env.DB_PORT || '5432'),
  username: process.env.DB_USERNAME || 'workpay',
  password: process.env.DB_PASSWORD || 'workpaypass',
  database: process.env.DB_NAME || 'workpay',
  synchronize: true,
  logging: true,
  entities: ['dist/entity/**/*.js'],
  migrations: ['dist/migration/**/*.js'],
  subscribers: ['dist/subscriber/**/*.js']
} : {
  type: 'postgres' as const,
  host: 'db',
  port: 5432,
  username: 'workpay',
  password: 'workpaypass',
  database: 'workpay',
  synchronize: true,
  logging: true,
  entities: ['src/entity/**/*.ts'],
  migrations: ['src/migration/**/*.ts'],
  subscribers: ['src/subscriber/**/*.ts']
};

createConnection(connectionOptions).then(async () => {
  // Seed default admin on startup
  await seedDefaultAdmin();
  await seedDefaultHolidays();
  await seedDefaultPayrollDeductions();
  
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}).catch((error) => {
  console.error('Database connection error:', error);
});

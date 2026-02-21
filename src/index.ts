import 'reflect-metadata';
import express from 'express';
import dotenv from 'dotenv';
import { createConnection } from 'typeorm';
// Force rebuild timestamp: 2026-02-21T02:59:00Z
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import hrRoutes from './routes/hr';
import employeeRoutes from './routes/employee';
import payrollRoutes from './routes/payroll';
import imagingRoutes from './routes/imaging';
import { authenticateJWT } from './middleware/auth';
import { seedDefaultAdmin } from './services/seedAdmin';
import { seedDefaultHolidays } from './services/seedHolidays';
import { seedDefaultPayrollDeductions } from './services/seedDeductions';
import { seedMissingPayrollDeductions } from './services/seedMissingPayrollDeductions';
import { seedMissingDepartments } from './services/seedDepartments';
import { seedMissingLeavePolicies } from './services/seedLeavePolicies';
import { initializeEmailService } from './services/emailService';
import { startAttendanceScheduler } from './services/attendanceNotificationService';

// Load environment variables based on NODE_ENV
import fs from 'fs';

// Ensure uploads directory exists
const uploadsDir = 'uploads';
const profilesDir = 'uploads/profiles';
const payslipsDir = 'uploads/payslips';
const logosDir = 'uploads/logos';

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  console.log('Created uploads directory');
}
if (!fs.existsSync(profilesDir)) {
  fs.mkdirSync(profilesDir, { recursive: true });
  console.log('Created uploads/profiles directory');
}
if (!fs.existsSync(payslipsDir)) {
  fs.mkdirSync(payslipsDir, { recursive: true });
  console.log('Created uploads/payslips directory');
}
if (!fs.existsSync(logosDir)) {
  fs.mkdirSync(logosDir, { recursive: true });
  console.log('Created uploads/logos directory');
}

const envFile = process.env.NODE_ENV === 'production'
  ? '.env'
  : (fs.existsSync('.env.development') ? '.env.development' : '.env');
dotenv.config({ path: envFile });

const app = express();

const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://frontend:3000',
  'https://workflex.vercel.app',
  'https://frontend-mngugi.vercel.app',
  'https://frontend-hadsm83q2-mngugi.vercel.app',
  'https://frontend-production-1b84a.up.railway.app'
];

// ALL requests logging
app.use((req, res, next) => {
  console.log(`[INCOMING] ${req.method} ${req.path} from ${req.headers.origin || 'no-origin'}`);
  next();
});

// CORS middleware
app.use((req, res, next) => {
  const origin = req.headers.origin;
  console.log(`[CORS-MIDDLEWARE] Origin: ${origin}`);
  
  // Test header to verify middleware is running
  res.setHeader('X-Middleware-Running', 'yes');
  res.setHeader('X-Origin-Received', origin || 'none');
  
  // ALWAYS set CORS headers  
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  
  console.log(`[CORS] Set Allow-Origin to: ${origin || '*'}`);
  
  // Handle preflight
  if (req.method === 'OPTIONS') {
    console.log(`[CORS] Responding to preflight OPTIONS`);
    res.status(200);
    return res.end();
  }
  
  next();
});

app.use(express.json());
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Serve uploaded files
app.use('/uploads', express.static('uploads'));

// Serve frontend static files (Next.js build output)
app.use('/frontend/.next', express.static('frontend/.next'));
app.use('/public', express.static('frontend/public'));

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 4000;

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/employee', employeeRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/images', imagingRoutes);

// Serve frontend for all non-API routes (SPA routing)
app.get('*', (req, res) => {
  // If it's an API route, skip (shouldn't happen with above middleware)
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  
  // For all other routes, serve a simple response or redirect to frontend
  // In production with built frontend, this would serve index.html
  res.sendFile('frontend/public/index.html', { root: __dirname + '/..' }, (err) => {
    if (err) {
      // If index.html doesn't exist, send a simple welcome message
      res.status(200).json({ 
        message: 'WorkFlex API Server',
        status: 'running',
        version: '1.0.0'
      });
    }
  });
});

// Use environment variables for database connection in production
const isProd = process.env.NODE_ENV === 'production';
const connectionOptions: any = {
  type: 'postgres' as const,
  host: process.env.DB_HOST || 'db',
  port: parseInt(process.env.DB_PORT || '5432'),
  username: process.env.DB_USERNAME || 'workflex',
  password: process.env.DB_PASSWORD || 'workflexpass',
  database: process.env.DB_NAME || (isProd ? 'workflex' : 'workflex_dev'),
  synchronize: true,
  logging: true,
  entities: [
    'src/entity/**/*.{ts,js}',
    'dist/entity/**/*.js'
  ],
  migrations: [
    'src/migration/**/*.{ts,js}',
    'dist/migration/**/*.js'
  ],
  subscribers: [
    'src/subscriber/**/*.{ts,js}',
    'dist/subscriber/**/*.js'
  ]
};

createConnection(connectionOptions).then(async () => {
  // Seed default admin on startup
  console.log('[INIT] Running seeders...');
  await seedDefaultAdmin();
  await seedDefaultHolidays();
  await seedDefaultPayrollDeductions();
  console.log('[INIT] About to run seedMissingPayrollDeductions...');
  await seedMissingPayrollDeductions().catch((error) => {
    console.error('[INIT] Error in seedMissingPayrollDeductions:', error);
  });
  console.log('[INIT] About to run seedMissingDepartments...');
  await seedMissingDepartments().catch((error) => {
    console.error('[INIT] Error in seedMissingDepartments:', error);
  });
  console.log('[INIT] About to run seedMissingLeavePolicies...');
  await seedMissingLeavePolicies().catch((error) => {
    console.error('[INIT] Error in seedMissingLeavePolicies:', error);
  });
  console.log('[INIT] Seeders complete');
  
  // Initialize email service (non-blocking - won't delay startup)
  console.log('[INIT] Initializing email service...');
  initializeEmailService().catch((error) => {
    console.warn('[INIT] Email service initialization error (non-blocking):', error);
  });
  
  // Start attendance notification scheduler
  console.log('[INIT] Starting attendance notification scheduler...');
  startAttendanceScheduler();
  
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[INIT] ✅ Server running on port ${PORT}`);
  });
}).catch((error) => {
  console.error('Database connection error:', error);
});

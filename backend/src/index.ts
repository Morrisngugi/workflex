import 'reflect-metadata';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { ConnectionOptions, createConnection, getConnectionManager } from 'typeorm';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import appRoutes from './routes/app';
import hrRoutes from './routes/hr';
import reportsRoutes from './routes/reports';
import employeeRoutes from './routes/employee';
import shiftManagementRoutes from './routes/shiftManagement';
import payrollRoutes from './routes/payroll';
import imagingRoutes from './routes/imaging';
import { authenticateJWT } from './middleware/auth';
import { validateJwtSecret } from './middleware/jwtConfig';
import { seedDefaultAdmin } from './services/seedAdmin';
import { seedDefaultHolidays } from './services/seedHolidays';
import { seedDefaultPayrollDeductions } from './services/seedDeductions';
import { seedMissingPayrollDeductions } from './services/seedMissingPayrollDeductions';
import { seedMissingDepartments } from './services/seedDepartments';
import { seedMissingLeavePolicies } from './services/seedLeavePolicies';
import { seedMissingShiftCategories } from './services/seedShiftCategories';
import { initializeEmailService } from './services/emailService';
import { startAttendanceScheduler } from './services/attendanceNotificationService';
import { logStartupError } from './startupErrors';

// Load environment variables based on NODE_ENV
import fs from 'fs';

// Ensure uploads directory exists
const uploadsDir = 'uploads';
const profilesDir = 'uploads/profiles';
const payslipsDir = 'uploads/payslips';
const logosDir = 'uploads/logos';

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
if (!fs.existsSync(profilesDir)) {
  fs.mkdirSync(profilesDir, { recursive: true });
}
if (!fs.existsSync(payslipsDir)) {
  fs.mkdirSync(payslipsDir, { recursive: true });
}
if (!fs.existsSync(logosDir)) {
  fs.mkdirSync(logosDir, { recursive: true });
}

const envFile = process.env.NODE_ENV === 'production'
  ? '.env'
  : (fs.existsSync('.env.development') ? '.env.development' : '.env');
dotenv.config({ path: envFile });

// Validate JWT_SECRET on startup
validateJwtSecret();

const app = express();

// CORS configuration - environment specific
const isProduction = process.env.NODE_ENV === 'production';
const isDevelopment = process.env.NODE_ENV === 'development';

// Allowed origins based on environment
const allowedOrigins = {
  production: [
    'https://workflex.up.railway.app',
    'https://workflex-backend-production.up.railway.app',
    'https://workflexfrontend-production.up.railway.app',
    'https://workflexfrontend-development.up.railway.app', // Allow dev frontend to test production backend
    'https://workflexbackend-development.up.railway.app', // Allow dev backend
  ],
  development: [
    'https://workflexfrontend-development.up.railway.app',
    'http://localhost:3001',
    'http://localhost:3000',
  ],
  local: [
    'http://localhost:3001',
    'http://localhost:3000',
    'http://127.0.0.1:3001',
    'http://127.0.0.1:3000',
  ]
};


// Always allow the deployed frontend domain, regardless of NODE_ENV
const alwaysAllowed = [
  'https://workflexfrontend-development.up.railway.app',
  'https://workflexfrontend-production.up.railway.app',
  'https://workflexbackend-development.up.railway.app',
];

import { CorsOptions } from 'cors';

const corsOptions: CorsOptions = {
  origin: (origin: string | undefined, callback) => {
    if (!origin || alwaysAllowed.includes(origin) ||
      allowedOrigins.production.includes(origin) ||
      allowedOrigins.development.includes(origin) ||
      allowedOrigins.local.includes(origin)) {
      callback(null, true);
    } else {
      console.warn('[CORS] Blocked origin:', origin);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
};

app.use(cors(corsOptions));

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
app.use('/api/app', appRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/employee', employeeRoutes);
app.use('/api/shifts', shiftManagementRoutes);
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

// Use environment variables for database connection
// Parse DATABASE_URL if provided (Railway format)
// When running compiled code (dist/), only load from dist/ folder
// When running with ts-node (src/), load from src/
const isCompiledMode = __filename.includes('dist');

export function createDatabaseConnectionOptions(
  environment: NodeJS.ProcessEnv = process.env
): ConnectionOptions {
  const isProd = environment.NODE_ENV === 'production';
  const options: any = {
    type: 'postgres',
    synchronize: !isProd,
    logging: !isProd,
    entities: isCompiledMode ? [
      'dist/entity/**/*.js'
    ] : [
      'src/entity/**/*.ts',
      'dist/entity/**/*.js'
    ],
    migrations: isCompiledMode ? [
      'dist/migration/**/*.js'
    ] : [
      'src/migration/**/*.ts',
      'dist/migration/**/*.js'
    ],
    subscribers: isCompiledMode ? [
      'dist/subscriber/**/*.js'
    ] : [
      'src/subscriber/**/*.ts',
      'dist/subscriber/**/*.js'
    ]
  };

  if (environment.DATABASE_URL) {
    const url = new URL(environment.DATABASE_URL);
    Object.assign(options, {
      host: url.hostname,
      port: parseInt(url.port),
      username: url.username,
      password: url.password,
      database: url.pathname.slice(1),
      ssl: isProd ? { rejectUnauthorized: false } : false
    });
  } else {
    Object.assign(options, {
      host: environment.DB_HOST || 'localhost',
      port: parseInt(environment.DB_PORT || '5432'),
      username: environment.DB_USERNAME || 'workflex',
      password: environment.DB_PASSWORD || 'workflexpass',
      database: environment.DB_NAME || (isProd ? 'workflex' : 'workflex_dev')
    });
  }

  return options;
}

export async function initializeDatabase(environment: NodeJS.ProcessEnv = process.env) {
  return createConnection(createDatabaseConnectionOptions(environment));
}

export async function initializeApplication(): Promise<void> {
  try {
    await initializeDatabase();

    await seedDefaultAdmin();
    await seedDefaultHolidays();
    await seedDefaultPayrollDeductions();
    await seedMissingPayrollDeductions().catch((error) => {
      console.error('[INIT] Error in seedMissingPayrollDeductions:', error);
    });
    await seedMissingDepartments().catch((error) => {
      console.error('[INIT] Error in seedMissingDepartments:', error);
    });
    await seedMissingLeavePolicies().catch((error) => {
      console.error('[INIT] Error in seedMissingLeavePolicies:', error);
    });
    await seedMissingShiftCategories().catch((error) => {
      console.error('[INIT] Error in seedMissingShiftCategories:', error);
    });

    initializeEmailService().catch((error) => {
      console.warn('[INIT] Email service initialization error (non-blocking):', error);
    });

    startAttendanceScheduler();
    app.listen(PORT, '0.0.0.0', () => {
      console.log('[INIT] HTTP server listening.');
    });
  } catch (error) {
    const connection = getConnectionManager().connections.find(item => item.name === 'default');
    if (connection?.isConnected) {
      try {
        await connection.close();
      } catch (cleanupError) {
        logStartupError('[INIT] Database cleanup after initialization failure also failed:', cleanupError);
      }
    }
    throw error;
  }
}

if (require.main === module) {
  initializeApplication().catch((error) => {
    logStartupError('[INIT] Application initialization failed:', error);
    process.exit(1);
  });
}

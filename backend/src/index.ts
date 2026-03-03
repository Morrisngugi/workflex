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
import { execFile } from 'child_process';
import { promisify } from 'util';
const execFileAsync = promisify(execFile);

// Verify QPDF binary exists and works
async function verifyQPDF() {
  try {
    console.log('[QPDF] Verifying QPDF binary...');
    const { stdout, stderr } = await execFileAsync('/usr/bin/qpdf', ['--version']);
    console.log(`[QPDF] ✓ QPDF is available: ${stdout.trim()}`);
    
    // Test encryption with a dummy PDF
    console.log('[QPDF] Testing encryption capability...');
    const testDir = 'uploads/test';
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    }
    
    // Create a minimal PDF file for testing
    const testPdf = `${testDir}/test.pdf`;
    const minimalPDF = `%PDF-1.4
1 0 obj
<<
/Type /Catalog
/Pages 2 0 R
>>
endobj
2 0 obj
<<
/Type /Pages
/Kids [3 0 R]
/Count 1
>>
endobj
3 0 obj
<<
/Type /Page
/Parent 2 0 R
/MediaBox [0 0 612 792]
/Contents 4 0 R
/Resources <<
/Font <<
/F1 <<
/Type /Font
/Subtype /Type1
/BaseFont /Helvetica
>>
>>
>>
>>
endobj
4 0 obj
<<
/Length 44
>>
stream
BT
/F1 12 Tf
100 700 Td
(Test PDF) Tj
ET
endstream
endobj
xref
0 5
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000317 00000 n 
trailer
<<
/Size 5
/Root 1 0 R
>>
startxref
410
%%EOF`;
    
    fs.writeFileSync(testPdf, minimalPDF);
    
    // Try to encrypt it
    const tempPdf = `${testDir}/test-encrypted.pdf`;
    const testPassword = 'test123';
    
    try {
      await execFileAsync('/usr/bin/qpdf', [
        '--encrypt', testPassword, testPassword + '-OWNER', '256',
        '--print=full', '--modify=none', '--extract=n',
        '--', testPdf, tempPdf
      ]);
      
      if (fs.existsSync(tempPdf)) {
        const originalSize = fs.statSync(testPdf).size;
        const encryptedSize = fs.statSync(tempPdf).size;
        console.log(`[QPDF] ✓ Encryption test passed! Original: ${originalSize} bytes, Encrypted: ${encryptedSize} bytes`);
        
        // Clean up test files
        fs.unlinkSync(testPdf);
        fs.unlinkSync(tempPdf);
        fs.rmdirSync(testDir);
      } else {
        console.error('[QPDF] ✗ Encryption test failed: encrypted file not created');
        return false;
      }
    } catch (encError: any) {
      console.error('[QPDF] ✗ Encryption test failed:', encError.message);
      if (encError.stderr) console.error('[QPDF] Error:', encError.stderr);
      return false;
    }
    
    return true;
  } catch (error: any) {
    console.error('[QPDF] ✗ QPDF binary not found or not working:', error.message);
    if (error.code === 'ENOENT') {
      console.error('[QPDF] Binary does not exist at /usr/bin/qpdf');
    }
    return false;
  }
}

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

const corsOptions = isProduction ? {
  origin: allowedOrigins.production,
  credentials: true
} : isDevelopment ? {
  origin: [...allowedOrigins.development, ...allowedOrigins.local],
  credentials: true
} : {
  origin: allowedOrigins.local,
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

// Use environment variables for database connection
const isProd = process.env.NODE_ENV === 'production';

// Parse DATABASE_URL if provided (Railway format)
let connectionOptions: any = {
  type: 'postgres' as const,
  synchronize: true,
  logging: !isProd, // Enable logging in development, disable in production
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

// Priority 1: Use DATABASE_URL if provided (Railway deployment)
if (process.env.DATABASE_URL) {
  const url = new URL(process.env.DATABASE_URL);
  connectionOptions = {
    ...connectionOptions,
    host: url.hostname,
    port: parseInt(url.port),
    username: url.username,
    password: url.password,
    database: url.pathname.slice(1), // Remove leading '/'
    ssl: isProd ? { rejectUnauthorized: false } : false, // Enable SSL for production Railway
  };
} 
// Priority 2: Use individual environment variables (local development)
else {
  connectionOptions = {
    ...connectionOptions,
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    username: process.env.DB_USERNAME || 'workflex',
    password: process.env.DB_PASSWORD || 'workflexpass',
    database: process.env.DB_NAME || (isProd ? 'workflex' : 'workflex_dev'),
  };
}

createConnection(connectionOptions).then(async () => {
  // Seed default admin on startup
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
  
  // Verify QPDF binary for PDF encryption
  await verifyQPDF();
  
  // Initialize email service (non-blocking - won't delay startup)
  initializeEmailService().catch((error) => {
    console.warn('[INIT] Email service initialization error (non-blocking):', error);
  });
  
  // Start attendance notification scheduler
  startAttendanceScheduler();
  
  app.listen(PORT, '0.0.0.0', () => {
    // Server started successfully
  });
}).catch((error) => {
  console.error('Database connection error:', error);
});

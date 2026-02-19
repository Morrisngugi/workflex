# WorkFlex - Complete Payroll Management System

A comprehensive payroll management system with web dashboard (Next.js), backend API (Node.js/TypeORM), and Android mobile app.

## 🚀 Quick Start - Run All Services

### Prerequisites
- Docker Desktop installed and running
- Node.js 20+ (for local development)
- Android Studio (for Android app)

### 1. Start Backend, Frontend & Database (Development Mode)

```powershell
# Start all services with hot-reload
docker compose -f docker-compose.yml -f docker-compose.dev.yml up

# Or run in background
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d

# View logs
docker compose logs -f

# Stop all services
docker compose down
```

**Services will be available at:**
- 🌐 Frontend (Web Dashboard): http://localhost:3001
- 🔌 Backend API: http://localhost:4000
- 🗄️ Database (PostgreSQL): localhost:5432

**Default Login:**
- HR Manager: `Ngugimorry@gmail.com` / `Test@123`

### 2. Run Android App

#### Option A: Using Android Studio (Recommended)
1. Open Android Studio
2. Open project folder: `E:\Source Code\workpay\android`
3. Wait for Gradle sync to complete
4. Update API URL in the app to point to your backend:
   - For emulator: `http://10.0.2.2:4000/api`
   - For physical device: `http://YOUR_PC_IP:4000/api`
5. Click **Run** ▶️ button or press `Shift+F10`

#### Option B: Using Command Line
```powershell
cd android

# Build and install debug APK
.\gradlew.bat installDebug

# Or build and run directly on connected device
.\gradlew.bat assembleDebug
adb install app/build/outputs/apk/debug/app-debug.apk
```

## 📦 Project Structure

```
workpay/
├── src/                    # Backend API (Node.js + TypeORM)
│   ├── entity/            # Database entities
│   ├── routes/            # API routes
│   └── services/          # Business logic
├── frontend/              # Web Dashboard (Next.js)
│   ├── app/              # Pages and layouts
│   └── lib/              # API client and types
├── android/               # Android Mobile App (Kotlin)
│   └── app/src/main/
│       └── java/com/workpay/app/
└── uploads/              # File storage (logos, payslips)
```

## 🛠️ Development Commands

### Backend Only
```powershell
# Run backend in dev mode (with hot-reload)
npm run dev

# Build backend
npm run build

# Run production build
npm start
```

### Frontend Only
```powershell
cd frontend
npm run dev      # Start dev server
npm run build    # Build for production
npm start        # Run production build
```

### Database Management
```powershell
# Access PostgreSQL database
docker exec -it workflex-db-1 psql -U workflex -d workflex

# Backup database
docker exec workflex-db-1 pg_dump -U workflex workflex > backup.sql

# Restore database
docker exec -i workflex-db-1 psql -U workflex workflex < backup.sql
```

## 🔧 Configuration

### Environment Variables
- Backend uses default configuration in `src/index.ts`
- Frontend API URL: Set via `NEXT_PUBLIC_API_URL` in docker-compose
- Database: `workflex` user/database on port 5432

### Hot-Reload Configuration (Windows)
The dev setup includes polling-based file watching for Windows Docker compatibility:
- `WATCHPACK_POLLING=true`
- `CHOKIDAR_USEPOLLING=true`
- `CHOKIDAR_INTERVAL=1000`

## 🎯 Features

- ✅ Employee Management (CRUD operations)
- ✅ Time & Attendance Tracking
- ✅ Leave Request Management
- ✅ Payroll Processing with KRA/NSSF/NHIF/PAYE deductions
- ✅ PDF Payslip Generation
- ✅ Holiday Management
- ✅ Multi-tenant Company Support
- ✅ Role-based Access Control (HR Manager, Employee)
- ✅ Web Dashboard & Android Mobile App

## 📱 Mobile App Configuration

Update the API base URL in Android app:
- File: `android/app/src/main/java/com/workpay/app/data/remote/ApiService.kt`
- For emulator: `http://10.0.2.2:4000/api`
- For physical device on same network: `http://YOUR_PC_IP:4000/api`

## 🐛 Troubleshooting

### Services won't start
```powershell
# Remove old containers and volumes
docker compose down -v
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

### Hot-reload not working
- Ensure polling is enabled in docker-compose.dev.yml
- Check Docker Desktop has file sharing enabled for your drive

### Android app can't connect to API
- Emulator: Use `10.0.2.2` instead of `localhost`
- Physical device: Ensure device and PC are on same network
- Check Windows Firewall allows port 4000

## 📄 API Documentation

- Base URL: `http://localhost:4000/api`
- Authentication: JWT Bearer tokens
- Key endpoints:
  - `POST /auth/login` - User login
  - `GET /hr/employees` - List employees
  - `POST /hr/leave-requests` - Create leave request
  - `POST /payroll/process-company` - Process payroll

## 🔐 Security Notes

- Default credentials should be changed in production
- JWT secret should be set via environment variable
- Database credentials should be secured
- CORS is configured for development (localhost)

---

Built with Node.js, TypeORM, PostgreSQL, Next.js, and Kotlin

# WorkFlex Android App

Modern Android application for the WorkFlex employee management system.

## Features

- **System Admin**: Create companies and HR managers
- **HR Manager**: Manage employees within their company
- **Employee**: View personal information and company details

## Tech Stack

- Kotlin
- Jetpack Compose for UI
- Hilt for Dependency Injection
- Retrofit for API calls
- DataStore for local storage
- Material Design 3
- MVVM Architecture

## Backend Configuration

The app supports three environment configurations:

### 1. **Production** (Railway Production)
- **URL**: `https://workflex-backend-production.up.railway.app/api/`
- **Use Case**: Production deployment with live data
- **Build**: Select "productionDebug" or "productionRelease" variant

### 2. **Development** (Railway Development)
- **URL**: `https://workflex-backend-development.up.railway.app/api/`
- **Use Case**: Testing with development server
- **Build**: Select "developmentDebug" or "developmentRelease" variant

### 3. **Local** (Docker/localhost)
- **Emulator**: `http://10.0.2.2:4000/api/`
- **Physical Device**: Update to `http://YOUR_COMPUTER_IP:4000/api/`
- **Use Case**: Local development and testing
- **Build**: Select "localDebug" or "localRelease" variant

**To change environment in Android Studio**:
1. Go to `Build > Select Build Variant`
2. Choose your desired variant (e.g., `productionDebug`, `developmentDebug`, `localDebug`)

## Build & Run

### Prerequisites
- Android Studio Hedgehog or later
- JDK 17
- Android SDK 34

### Steps

1. **Open in Android Studio**:
   ```bash
   cd E:\Source Code\workflex\android
   # Open this folder in Android Studio
   ```

2. **Sync Gradle**: Wait for Gradle sync to complete

3. **Select Build Variant**: 
   - Open `Build > Select Build Variant`
   - Choose environment: `localDebug`, `developmentDebug`, or `productionDebug`

4. **Run on Emulator**:
   - Use `localDebug` variant (connects to http://10.0.2.2:4000)
   - Or use `developmentDebug`/`productionDebug` for Railway
   - Click Run button

5. **Run on Physical Device**:
   - For local testing: Update `BASE_URL` in `app/build.gradle.kts` to your computer's IP
   - For Railway: Use `developmentDebug` or `productionDebug` variant
   - Enable USB debugging on device
   - Click Run button

## Default Credentials

### System Admin
```
Email: admin@workflex.com
Password: Admin@123
```

## Project Structure

```
app/src/main/java/com/workflex/app/
├── data/
│   ├── local/          # DataStore preferences
│   ├── model/          # Data models
│   ├── remote/         # API service
│   └── repository/     # Repository pattern
├── di/                 # Dependency injection
├── ui/
│   ├── admin/          # Admin dashboard
│   ├── auth/           # Login screen
│   ├── hr/             # HR dashboard
│   └── theme/          # Material theme
├── MainActivity.kt
├── WorkFlexApp.kt       # Navigation
└── WorkFlexApplication.kt
```

## API Endpoints Used

- `POST /api/auth/login` - Authentication
- `POST /api/admin/companies` - Create company (Admin)
- `GET /api/admin/companies` - List companies (Admin)
- `POST /api/hr/employees` - Create employee (HR)
- `GET /api/hr/employees` - List employees (HR)

## Troubleshooting

### Finding your computer's IP address for local testing on physical device
**Windows**:
```powershell
ipconfig
# Look for "IPv4 Address" under your WiFi adapter
```
**Mac/Linux**:
```bash
ifconfig
# Look for "inet" address under your WiFi interface
```

Then update `local` flavor in `app/build.gradle.kts`:
```kotlin
create("local") {
    dimension = "environment"
    buildConfigField("String", "BASE_URL", "\"http://YOUR_IP_HERE:4000/api/\"")
}
```

### Cannot connect to backend
1. Ensure backend is running: `docker-compose ps`
2. Check firewall allows port 4000
3. For physical device, verify IP address matches
4. Check device is on same WiFi network
5. For Railway: Ensure you selected the correct build variant (developmentDebug or productionDebug)

### Gradle sync failed
1. Check JDK version (should be 17)
2. Invalidate caches: `File > Invalidate Caches / Restart`
3. Clean build: `Build > Clean Project`

### Build error
1. Check Android SDK is installed (API 34)
2. Ensure internet connection for dependencies
3. Try `./gradlew clean build` from terminal

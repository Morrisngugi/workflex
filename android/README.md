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

The app connects to the backend API at:
- **Emulator**: `http://10.0.2.2:4000/api/`
- **Physical Device**: Update `BASE_URL` in `app/build.gradle.kts`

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

3. **Run on Emulator**:
   - No configuration needed (uses 10.0.2.2)
   - Click Run button

4. **Run on Physical Device**:
   - Update BASE_URL in `app/build.gradle.kts`:
     ```kotlin
     buildConfigField("String", "BASE_URL", "\"http://192.168.100.15:4000/api/\"")
     ```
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

### Cannot connect to backend
1. Ensure backend is running: `docker-compose ps`
2. Check firewall allows port 4000
3. For physical device, verify IP address matches
4. Check device is on same WiFi network

### Gradle sync failed
1. Check JDK version (should be 17)
2. Invalidate caches: `File > Invalidate Caches / Restart`
3. Clean build: `Build > Clean Project`

### Build error
1. Check Android SDK is installed (API 34)
2. Ensure internet connection for dependencies
3. Try `./gradlew clean build` from terminal

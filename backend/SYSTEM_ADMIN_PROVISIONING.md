# Initial system administrator provisioning

The backend no longer creates a system administrator during application startup.
Provision the first administrator explicitly after building the backend.

From the `backend` directory, provide these values using a trusted secret manager
or a protected process environment, then run:

```text
npm run build
npm run provision:system-admin
```

Required account variables:

- `SYSTEM_ADMIN_EMAIL`
- `SYSTEM_ADMIN_NAME`
- `SYSTEM_ADMIN_PASSWORD`

Supply database connection settings through `DATABASE_URL`, or through
`DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, and `DB_NAME`. The command
does not provide development database or account-password defaults.

The password must be 14-72 UTF-8 bytes. The command hashes it with bcrypt using
the application's existing cost factor and does not print credentials.
Provisioning refuses when any system administrator exists, including an
inactive one, or when the supplied email is already in use. It never resets an
existing account.

The operation runs in a database transaction and takes a PostgreSQL
transaction-scoped advisory lock before checking for existing accounts. This
serializes concurrent invocations. Remove the provisioning credentials from the
process environment after use.

The regular backend test command runs the unit tests and skips the PostgreSQL
integration test unless `PROVISIONING_TEST_DATABASE_URL` is set. To run that
integration test, use a disposable PostgreSQL database whose name ends in
`_test`, reachable only on `localhost`, `127.0.0.1`, or `::1`. It recreates the
database schema, so never point it at development, staging, or production data.

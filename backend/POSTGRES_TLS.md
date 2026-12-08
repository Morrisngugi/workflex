# PostgreSQL connection and TLS configuration

The API, migration runner, system-administrator provisioning command,
maintenance scripts, and TypeORM `DataSource` use
[`src/config/postgres.ts`](./src/config/postgres.ts) for connection settings.
They share the same URL parsing and TLS policy.

## Production settings

Set `NODE_ENV=production` and use exactly one database-address format:

- `DATABASE_URL`, including the PostgreSQL scheme, host, port (optional;
  defaults to 5432), database, username, and password; or
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, and `DB_PASSWORD`.

Also set:

- `DATABASE_SSL_MODE=verify-full`
- Exactly one of `DATABASE_SSL_CA_PATH` or `DATABASE_SSL_CA_PEM`

`DATABASE_SSL_CA_PATH` is the path to a mounted PEM CA bundle. Mount it
read-only into each application/administrative process, for example at
`/run/secrets/postgres-ca.pem`. `DATABASE_SSL_CA_PEM` can instead contain a
PEM CA bundle supplied through a protected environment/secret mechanism. The
bundle may contain multiple CA certificates to support rotation. Do not supply
the database server private key to the client.

The client uses TLS 1.2 or newer, validates the chain against the configured
CA, and checks the requested database hostname against the certificate. Invalid
or missing CA material, invalid certificates, and hostname mismatches fail
connection establishment. The CA and connection credentials are never logged.

`DATABASE_URL` query parameters are rejected rather than ignored. Put TLS
settings in the documented variables; do not put `sslmode`, `sslrootcert`, or
other connection options in the URL.

## Certificate rotation

1. Deploy a CA bundle containing both the current and replacement trusted CA
   certificates to all API and administrative processes.
2. Restart those processes so they load the updated bundle.
3. Rotate the PostgreSQL server certificate to a chain trusted by the new CA.
4. Confirm API, migration, and provisioning connectivity.
5. Remove the old CA from the bundle and restart the processes again.

The server certificate must include the exact host used in `DATABASE_URL` or
`DB_HOST` in its Subject Alternative Name. The server must present any
intermediate certificates needed to build the configured trust chain.

If PostgreSQL is container-managed, configure the server to enable TLS and
mount its certificate and private key read-only. Mount the trusted CA bundle
read-only into each WorkFlex process and set `DATABASE_SSL_CA_PATH` to its
container path. Ensure the server key is readable only by the PostgreSQL
process and is not world-readable.

## Local disposable databases

For local development or an explicitly disposable, loopback-only test database,
`DATABASE_SSL_MODE=disable` is allowed. It is the non-production default when
no CA is configured. TLS integration tests use `verify-full` and a temporary,
test-only CA. Never point those tests at development, staging, or production
data.

## Prohibited production settings

Production refuses `DATABASE_SSL_MODE=disable`, missing CA configuration,
conflicting connection sources, `NODE_TLS_REJECT_UNAUTHORIZED=0`, and
conflicting libpq TLS variables (`PGSSLMODE`, `PGSSLROOTCERT`, `PGSSLCERT`,
`PGSSLKEY`, or `PGSSLCRL`). Never set `rejectUnauthorized: false`, use
`sslmode=require` without certificate verification, or bypass hostname
verification.

The previous static `ormconfig.json` has been removed. TypeORM CLI consumers
should use the compiled shared-config `DataSource` at `dist/data-source.js`.

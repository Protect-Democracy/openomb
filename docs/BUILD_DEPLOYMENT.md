# Build and deployment

## Overall architecture and infrastructure

This section provides a high-level overview of the architecuture and cloud infrastructure for this project.

The web application is written primarily in Typescript to be run on Node.js. This includes three parts: the web application, a data collection script, and a database migration procedure. Each of those elements in detailed below individually and in their own sections of the code, respectively. The database is meant to be deployed to a PostgreSQL instance.

Infrastructure management is handled with OpenTofu and all AWS infrastructure is maintained through IaC files. The application and its related services is designed to be deployed to Amazon Web Services, though may be able to be adapted to another cloud provider. See the `tofu` directory for details on how the infrastructure is configured.

Testing, building, and deploying is handled through CI/CD managed with GitHub Actions workflows. See the [workflows files](https://github.com/Protect-Democracy/apportionments/tree/main/.github/workflows) for more details on how they work.

Pull requests must pass formatting, linting, and type checks, so run these locally before pushing:

```bash
npm run lint
npm run check
```

Additional configuration is stored in GitHub secrets and AWS Secrets Manager secrets, including the following:

- AWS Account ID (GitHub Secrets)
- Sentry configuration variables (GitHub Secrets and AWS Secrets Manager)
- Amazon RDS user credentials (AWS Secrets Manager)

Secrets Manager secrets are used to configure sensitive values in the OpenTofu files. GitHub Secrets are used in the CI/CD Actions scripts.

## Web application

### Build

To create a build for the web application.

```bash
npm run build:web

# Or run the full build
npm run build

# To read .env files (locally send source code to sentry if auth token is set)
npx dotenvx run -- npm run build:web
```

### Preview application

To preview the build locally. Note that this will automatically run `dotenvx` to use any variables in a `.env*` file.

```bash
npm run preview:web
```

### Production application

The build process puts the application in the `build/` folder. This means the following will run the application directly and this is the preferred way to do this in production.

```bash
node build/
```

### Configuration

The following are environment variables that can be set:

- `APPORTIONMENTS_DB_URI` - Needed for connection to database
  - Optionally, instead of using the URI, you can use the variables: `APPORTIONMENTS_DB_HOST`, `APPORTIONMENTS_DB_PORT`, `APPORTIONMENTS_DB_USER`, `APPORTIONMENTS_DB_PASSWORD`, `APPORTIONMENTS_DB_NAME`.
  - If using the non-URI method, you can put the username and password in JSON format as `APPORTIONMENTS_DB_AUTH`. This looks like this if in a `.env` file: `APPORTIONMENTS_DB_AUTH='{"username":"name","password":"pass"}'`
- `APPORTIONMENTS_SENTRY_SVELTE_REPORT_URI` - The CSP header value from Sentry.
- `PUBLIC_SENTRY_SVELTE_DSN` - Sentry DSN for Sveltekit application
- `PUBLIC_NODE_ENV` - Set to `production` for production environment, otherwise defaults to `development`
- `SENTRY_AUTH_TOKEN` - Sentry auth token for uploading source maps during the build
  - Only needed at build time; passed as a Docker BuildKit secret (not a build arg) to avoid leaking in image layers
- `MAILGUN_DOMAIN` - Domain for our mailgun service to send emails from
- `MAILGUN_SEND_KEY` - Api key value to authenticate our email send
  - If you wish to test emails without this, see [docs/EMAILS.md](./EMAILS.md)
- `APPORTIONMENTS_ADMIN_EMAILS` - Comma-separated list of email addresses granted access to `/admin`
- `APPORTIONMENTS_MCP_ENABLED` - Set to `true` to enable the beta MCP server at `/mcp` (off by default). See [docs/MCP.md](./MCP.md)
- `APPORTIONMENTS_MCP_TOKEN` - Optional. When set, `/mcp` requires this token and the server is not listed publicly; for internal testing. See [docs/MCP.md](./MCP.md#access-token)

This project uses [@dotenvx/dotenvx](https://dotenvx.com/docs) to parse our `.env` files.

This means that any additional commands to run the project code must be prefixed with `dotenvx run -- `

### Docker build

The Dockerfile uses a multi-stage build. The build stage:

1. Installs `ca-certificates` so that `sentry-cli` (a standalone binary) can verify SSL certificates when uploading source maps.
2. Copies `.npmrc` before `npm install` so that `ignore-scripts=true` takes effect. Packages that need postinstall scripts (`esbuild`, `@sentry/cli`) are explicitly rebuilt with `npm rebuild`.
3. Uses a BuildKit secret mount for `SENTRY_AUTH_TOKEN` rather than a build arg, keeping the token out of image layer history.

To build locally with source map uploads:

```bash
SENTRY_AUTH_TOKEN=<token> docker build \
  --secret id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN \
  --build-arg SENTRY_RELEASE=test .
```

### Deploy

Deployment is handled by GitHub Actions automatically on `release`. See the [GitHub Actions deployment workflow](https://github.com/Protect-Democracy/apportionments/blob/main/.github/workflows/deploy-to-aws.yaml) for more details.

## Collection

The collection/scraping command is handled through a Typescript script. It can be run with the following:

```bash
npm run collect

# Or to read .env files
npx dotenvx run -- npm run collect
```

### Configuration

The following are environment variables that can be set:

- `APPORTIONMENTS_DB_URI` - Needed for connection to database.
  - Optionally, instead of using the URI, you can use the variables: `APPORTIONMENTS_DB_HOST`, `APPORTIONMENTS_DB_PORT`, `APPORTIONMENTS_DB_USER`, `APPORTIONMENTS_DB_PASSWORD`, `APPORTIONMENTS_DB_NAME`.
  - If using the non-URI method, you can put the username and password in JSON format as `APPORTIONMENTS_DB_AUTH`. This looks like this if in a `.env` file: `APPORTIONMENTS_DB_AUTH='{"username":"name","password":"pass"}'`
- `APPORTIONMENTS_ARCHIVE_S3_REGION` - S3 bucket region for uploading the collection archive.
- `APPORTIONMENTS_ARCHIVE_S3_BUCKET` - S3 bucket name for uploading the collection archive.
- `APPORTIONMENTS_ARCHIVE_S3_ACL` - S3 bucket ACL for uploading the collection archive.
- `APPORTIONMENTS_AWS_SSO` - (optional) Whether to use SSO for AWS auth; set to anything besides "false" to enable.
  - For customizing how AWS SSO works, optionally use any of the following variables that align with the [JS SDK fromSSO parameters](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/Package/-aws-sdk-credential-providers/Variable/fromSSO/).
    - `APPORTIONMENTS_AWS_SSO_PROFILE`
    - `APPORTIONMENTS_AWS_SSO_FILEPATH`
    - `APPORTIONMENTS_AWS_SSO_CONFIG_FILEPATH`
    - `APPORTIONMENTS_AWS_SSO_START_URL`
    - `APPORTIONMENTS_AWS_SSO_ACCOUNT_ID`
    - `APPORTIONMENTS_AWS_SSO_REGION`
    - `APPORTIONMENTS_AWS_SSO_ROLE_NAME`
- `APPORTIONMENTS_AWS_CONTAINER_METADATA` - (optional) Whether to use container metadata method for AWS credentials.
- `APPORTIONMENTS_SENTRY_NODE_DSN` - Sentry DSN for node process.
- `NODE_ENV` - Set to `production` for production environment, otherwise defaults to `development`
- `SENTRY_AUTH_TOKEN` - Sentry auth token for uploading source maps during the build
  - Only needed at build time; passed as a Docker BuildKit secret (not a build arg) to avoid leaking in image layers

### Build

To build a `node`-friendly version of the collect command, utilize the following:

```bash
npm run build:collect

# Or run the full build
npm run build

# To read .env files (locally send source code to sentry if auth token is set)
npx dotenvx run -- npm run build:collect
```

### Deploy

Deployment is handled by GitHub Actions automatically on a timed schedule. See the [GitHub Actions collect data workflow](https://github.com/Protect-Democracy/apportionments/blob/main/.github/workflows/collect-data.yaml) for more details.

## Migrate

The database migration command is handled through a Typescript script. It can be run with the following:

```bash
npm run db:migrate

# Or to read .env files
npx dotenvx run -- npm run db:migrate
```

### Configuration

The following are environment variables that can be set:

- `APPORTIONMENTS_DB_URI` - Needed for connection to database.
  - Optionally, instead of using the URI, you can use the variables: `APPORTIONMENTS_DB_HOST`, `APPORTIONMENTS_DB_PORT`, `APPORTIONMENTS_DB_USER`, `APPORTIONMENTS_DB_PASSWORD`, `APPORTIONMENTS_DB_NAME`.
  - If using the non-URI method, you can put the username and password in JSON format as `APPORTIONMENTS_DB_AUTH`. This looks like this if in a `.env` file: `APPORTIONMENTS_DB_AUTH='{"username":"name","password":"pass"}'`
- `APPORTIONMENTS_SENTRY_NODE_DSN` - Sentry DSN for node process.
- `NODE_ENV` - Set to `production` for production environment, otherwise defaults to `development`
- `SENTRY_AUTH_TOKEN` - Sentry auth token for uploading source maps during the build
  - Only needed at build time; passed as a Docker BuildKit secret (not a build arg) to avoid leaking in image layers

### Build

To build a `node`-friendly version of the collect command, utilize the following:

```bash
npm run build:migrate

# Or run the full build
npm run build

# To read .env files (locally send source code to sentry if auth token is set)
npx dotenvx run -- npm run build:migrate
```

### Deploy

Migrations run automatically on every release as part of the [Deploy to AWS workflow](../.github/workflows/deploy-to-aws.yaml):

1. Build and push the Docker image (tagged `latest`).
1. Run the `apportionments-migrate` ECS task and wait for it to finish ([`_migrate-db.yaml`](../.github/workflows/_migrate-db.yaml)).
   - The deploy fails here if the task exits non-zero. Logs are in the CloudWatch log group `/ecs/apportionments-migrate`.
   - Drizzle skips migrations that were already applied, so this is a no-op when nothing changed.
1. Update the ECS web service and wait for it to stabilize.
1. Invalidate CloudFront.

To run migrations manually, trigger the [Migrate database workflow](../.github/workflows/migrate-db.yaml) from the GitHub Actions UI. See [Database management](./DATABASE_MANAGEMENT.md#in-production) for writing backwards-compatible migrations.

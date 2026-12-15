# Code contributions

To contribute code to this project, the general process is the following:

- (optional) Fork this project if you don't have access to push to this repo directly.
- Make a branch that starts with `feature/`, `bugfix/`, or `maintenance/`.
- Do your development.
- Push your branch and make a Pull Request.

## Developing

### Setup and install

The following is how you setup your development environment to work on this project:

- Install Postgres
  - If on a Mac, a suggestion is [Postgres.app](https://postgresapp.com/).
- Install [NodeJS](https://nodejs.org/en/download).
  - If on a Mac, using Homebrew: `brew install node`
- Install [OpenTofu](https://opentofu.org/docs/intro/install/)
  - If on a Mac, using Homebrew: `brew install opentofu`
- (suggested) Install [nvm](https://github.com/nvm-sh/nvm)
- Utilize the correct Node version
  - (suggested) Utilize nvm: `nvm use`
- Install dependencies: `npm install`
  - Install scripts are by default, also run: `npm rebuild esbuild @sentry/cli`
- Configure (see below)
- Run database setup: `npm run db:migrate`

### Updates

When pulling new code, you should do the following:

- Update dependencies: `npm install`
  - Install scripts are by default, also run: `npm rebuild esbuild @sentry/cli`
- Run any database migrations: `npm run db:migrate`

### Configuration

Utilize the following environment variables, optionally using a `.env` file:

- `APPORTIONMENTS_DB_URI`: Database connection URI. This should be a Postgres URI, such as `postgres://user:pass@localhost:5444/database`.
- (TODO) These options will change based on other things, see the README.md or BUILD_DEPLOYMENT.md

### Code styles and linting

See [docs/CODING_STYLES_LINTING.md](./CODING_STYLES_LINTING.md).

### Writing and running tests

See [docs/TESTING.md](./TESTING.md).

### MCP server (beta)

See [docs/MCP.md](./MCP.md) for the AI assistant (MCP) endpoint and how to try it locally.

## Local development server

To start a development server and open web browser:

```bash
npm run dev -- --open
```

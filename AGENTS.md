# Fastify YDB ORM Agent Guide

This file is the canonical engineering guide for this repository. Keep it
current whenever the public plugin API, supported runtimes, test commands,
Docker layout, CI, or release automation changes.

## Project Goal

`fastify-ydb-orm` integrates Fastify with `ydb-orm`. The plugin owns the
database connection lifecycle, exposes the initialized ORM as `fastify.db`,
binds registered model classes, optionally synchronizes schemas, and closes
the driver during Fastify shutdown.

Priorities:

1. Preserve correct Fastify startup and shutdown semantics.
2. Follow the current typed `ydb-orm` public API.
3. Publish a native ESM package that works on every supported Node.js release.
4. Keep unit tests independent of YDB and integration tests deterministic
   against local YDB.
5. Keep the package small and avoid duplicate abstractions already provided by
   Fastify or `ydb-orm`.

## Non-Negotiable Rules

### Runtime and tooling

- Use Node.js and npm only. Do not add Bun.
- Use the native `node:test` runner. Do not add Tap, Jest, Vitest, or another
  test framework.
- Use Biome for formatting, import organization, and linting. Do not restore
  ESLint or Prettier.
- The minimum runtime is Node.js 20.19 because `ydb-orm` requires it.
- Keep CI coverage for Node.js 20, 22, and 24 while those versions remain
  in the declared support policy.

### Module and package format

- The package is native ESM (`"type": "module"`).
- TypeScript relative runtime imports must use emitted `.js` specifiers with
  `moduleResolution: nodenext`.
- Build only `index.ts` and `lib/**/*.ts` into `dist`.
- Never edit generated `dist` or `.test-dist` files manually.
- Keep `exports`, `main`, `types`, `files`, and `engines` aligned with the
  emitted package.
- Package smoke tests must install the result of `npm pack` into a fresh
  project and validate both ESM `import` and CommonJS `require`.

### ydb-orm v3 API

- Initialize the ORM with one options object:

```ts
Ydb.init({
  connectionString,
  models: { User, Game },
})
```

- Register models as a named object. Do not accept or document the old
  `model: [User]` array API.
- Do not manually call `db.load()` from the plugin; pass `models` to
  `Ydb.init()`.
- Define typed models as `YdbModel<Fields>` and merge the instance interface:

```ts
class User extends YdbModel<UserFields> {
  // schema and constructor
}

interface User extends UserFields {}
```

- Pass `fastify.log` as the ORM logger. Plugin users must not override it.
- Call `db.wait(timeout)` and optionally synchronize before completing Fastify
  registration. Then register the `onClose` hook and decorate `fastify.db` at
  the end of successful plugin initialization. Close the ORM directly if
  readiness or synchronization fails before the hook is registered.
- `db.wait()` is required because driver discovery can succeed before local
  YDB has storage groups available for schema operations.
- Keep schema synchronization opt-in through `sync: true`. It defaults to
  false and should not be recommended for production.

### Scope and quality

- Preserve existing public names unless a breaking API migration explicitly
  requires a change.
- Re-export the public `ydb-orm` API from the package root.
- Add a unit regression test for every plugin lifecycle or option-mapping
  change.
- Add or update an integration test for behavior involving a real YDB driver,
  model registration, or schema synchronization.
- Keep examples and README snippets aligned with the public API. Do not add
  example-only application packages such as `argon2` to this library.
- Preserve user changes in a dirty worktree and avoid unrelated refactors.
- Never expose repository or npm credentials in source, logs, or generated
  shell scripts.

## Required Checks

Run all database-independent checks for every change:

```sh
npm run lint
npm run typecheck
npm run typecheck:test
npm run test:unit
```

Run integration and coverage checks when YDB is available:

```sh
npm run docker:db-up
npm test
npm run test:coverage
npm run test:smoke
npm run docker:db-down
```

Containerized checks:

```sh
npm run test:docker
npm run test:docker:smoke
npm run test:docker:clean
```

`npm run test:coverage` enforces 100 percent line, function, and branch
coverage for the plugin implementation under `lib`. Keep the threshold intact
unless the project owner explicitly changes the policy.

## Test Boundaries

- `test/unit.spec.ts` mocks `Ydb.init()` and verifies option forwarding,
  Fastify decoration, wait/sync behavior, and shutdown without a live
  database.
- `test/integration.spec.ts` runs against local YDB and verifies registration,
  synchronization, CRUD behavior, and Fastify lifecycle integration.
- `test/typecheck.test.ts` contains compile-only checks for the typed v3 model
  registry and rejects the old array registration shape.
- `scripts/smoke/*` installs the actual packed package in fresh ESM and
  CommonJS consumers. Each consumer registers the plugin, checks the global
  `app.db` decorator, writes a YDB record, calls a Fastify route with
  `app.inject()`, reads that record from YDB inside the route, and validates
  the successful HTTP response.
- Unit tests must never start Docker, open a YDB connection, or depend on test
  execution order.
- Integration tests must use stable table names, clean up tables in `finally`,
  and run serially.

## Repository Map

- `index.ts`: package exports.
- `lib/fastify.ts`: plugin lifecycle and Fastify module augmentation.
- `lib/type.ts`: public plugin option types derived from `ydb-orm`.
- `example/*`: v3 model and Fastify registration examples; they may reference
  application-owned dependencies that are not installed by this library.
- `test/*`: native Node.js unit, integration, and compile-only tests.
- `scripts/smoke.mjs`: isolated pack/install test orchestrator.
- `biome.json`: formatter and linter configuration.
- `tsconfig.json`: package build.
- `tsconfig.test.json`: no-emit checks for package and tests.
- `tsconfig.test-build.json`: disposable test compilation into `.test-dist`.
- `docker-compose.yaml`: containerized integration, package smoke, and YDB
  services.
- `docker-compose.db.yaml`: host-accessible local YDB on ports 2136 and 8765.
- `docker/test.dockerfile`: Node.js test image.

## CI

Pull request CI is split into independent workflows following `ydb-orm`:

- `pr-lint.yaml`;
- `pr-typecheck.yaml`;
- `pr-unit.yaml`;
- `pr-test.yaml`;
- `pr-coverage.yaml`;
- `pr-test-smoke.yaml`;
- `pr-test-docker.yaml`;
- `pr-test-docker-smoke.yaml`.

All workflows:

- use `actions/checkout@v6` and `actions/setup-node@v6`;
- install host dependencies with `npm ci` where required;
- use the committed `package-lock.json`;
- clean up YDB or Compose resources in an `always()` step;
- grant read-only permissions unless a release operation needs more.

## Release Automation

`release-make.yaml` is manually dispatched with a semantic version increment.
It updates `package.json` and `package-lock.json` on a
`release-vX.Y.Z` branch and opens a PR against `master`.

After that PR is merged, `release-publish.yaml`:

1. validates the release branch against the package version;
2. creates and pushes the tag and GitHub Release;
3. checks out that tag in a separate publish job;
4. starts local YDB, runs the packed-package smoke test and build;
5. publishes the tagged package to npm with provenance through trusted
   publishing and always cleans up YDB.

The npm package must have the GitHub repository and
`release-publish.yaml` configured as a trusted publisher. Do not add a
long-lived npm token when OIDC trusted publishing is available.

## Dependency and Compose Maintenance

- Confirm volatile versions against npm or the primary upstream registry; do
  not guess them.
- Keep direct dependencies minimal. Fastify remains a peer and development
  dependency; `fastify-plugin` and `ydb-orm` are runtime dependencies.
- Update `package-lock.json` in the same change as `package.json`.
- Pin local YDB to a stable numbered image tag, not `latest`, `nightly`, or
  `trunk`.
- Host startup must use Compose `--wait`, and the containerized integration
  service must depend on YDB's built-in healthy state before starting tests.
- Keep the Node.js Docker image aligned with the primary CI/runtime line and
  ensure no Bun images or commands enter either Compose file.

# tScope System Architecture

## 1. Architectural goals

tScope uses MongoDB, Express.js, React.js, and Node.js as its mandatory stack. The architecture separates the web experience, HTTP API, evaluation orchestration, mutation engine, test execution, and persistence. Mutation generation is a parser-backed transformation stage; test execution is an isolated worker stage; classification and scoring are deterministic result-processing stages.

Primary qualities are safety, reproducibility, explainability, bounded resource use, and ease of extension.

## 2. MERN architecture

```text
React browser client
        |
        | HTTPS REST + polling/SSE progress
        v
Express API on Node.js
  auth, validation, project/evaluation services
        |
        +--> MongoDB (projects, evaluations, mutants, logs metadata)
        |
        +--> Job queue / durable evaluation jobs
                    |
                    v
             Node.js worker
       baseline -> parse -> generate
       -> isolate -> execute -> classify
       -> persist progress/results
```

The API process remains responsive while a worker executes test commands. MongoDB is the system of record for evaluation state and results. A queue can begin as a MongoDB-backed job collection or a small in-process adapter and later be replaced by a dedicated queue without changing the API contract.

The MVP execution boundary is a separate Node.js worker running under a dedicated low-privilege OS identity. The preferred deployment runs each evaluation in a rootless container or equivalent OS-restricted environment with a unique temporary workspace, no host-secret mounts, bounded resources, and outbound network disabled during test execution. `node:vm` is not used as the security boundary, and arbitrary submitted code is never executed in the Express process.

## 3. Component responsibilities

### React frontend

Owns navigation, forms, client-side validation feedback, evaluation progress, result visualization, filtering, source rendering, history, and comparison. It does not generate mutants, execute commands, or calculate authoritative scores.

### Express API

Owns authentication/authorization middleware, request validation, REST resources, idempotency, pagination, state-transition commands, and response/error conventions. It delegates evaluation work to an orchestration service.

### Evaluation orchestration service

Owns the evaluation state machine, baseline gating, job creation, cancellation requests, retry rules, progress aggregation, and finalization. It coordinates services but does not contain AST transformation details.

### Mutation engine

Owns parsing, AST traversal, operator registration, transform validation, source mapping, mutant identity, and patch/materialization generation. It receives source text and configuration and returns mutant definitions plus diagnostics. It does not run tests.

### Execution worker

Owns isolated workspace creation, dependency/runtime policy, mutant application, child-process lifecycle, timeout/resource enforcement, stdout/stderr capture, cleanup, and execution metadata. It does not decide the mutation score.

### Classification and scoring service

Maps execution observations to explicit statuses and calculates score/breakdowns. It is pure or near-pure and independently testable.

### MongoDB repository layer

Owns schemas, indexes, serialization, atomic updates, pagination, and optimistic state transitions. Business services use repositories rather than importing Mongoose models throughout the codebase.

## 4. Frontend design

React should use a routed application with server state managed by a query/cache library such as TanStack Query and local form state managed by React Hook Form with Zod schemas shared or mirrored from API contracts. Components should request paginated data and render loading/error states explicitly.

Suggested frontend areas:

- `app`: router, providers, query client, error boundary.
- `features/projects`: project list, project form, configuration validation.
- `features/evaluations`: create flow, progress, summary, mutant list, detail, compare.
- `components`: buttons, forms, badges, tables, code viewer, modal, empty/error states.
- `lib`: API client, formatting, status labels, feature flags.

## 5. Backend design and separation of concerns

Express routes should remain thin. A route validates input and calls an application service. The service enforces business rules and uses repositories or adapters. Adapters encapsulate MongoDB, queue, process execution, and filesystem details.

Recommended layers:

1. HTTP layer: routes, controllers, request schemas, authentication, response mapping.
2. Application layer: project and evaluation use cases, state transitions, orchestration.
3. Domain layer: evaluation states, mutant statuses, score calculation, operator contracts.
4. Infrastructure layer: Mongoose repositories, workspace manager, child-process runner, queue, logging.

## 6. Proposed directory structure

```text
MutantScope/
  client/
    src/
      app/
      components/
      features/
        projects/
        evaluations/
        history/
      lib/
      styles/
  server/
    src/
      app.js
      server.js
      config/
      http/
        routes/
        controllers/
        middleware/
        schemas/
      application/
        projects/
        evaluations/
      domain/
        evaluation/
        mutation/
        scoring/
      infrastructure/
        db/
        queue/
        execution/
        workspaces/
        logging/
      workers/
        evaluationWorker.js
  packages/
    contracts/
    mutation-engine/
    scoring/
  tests/
    unit/
    integration/
    fixtures/
  docs/
```

The shared packages are optional in a single-repository MVP but help keep API contracts, mutation models, and scoring rules consistent.

## 7. REST API

Base path: `/api/v1`. JSON is the default media type. IDs are opaque strings. List endpoints use `page`, `limit`, and optional cursor support later.

### Projects

`POST /projects` creates a project.

Request:

```json
{
  "name": "payments",
  "description": "Payment service tests",
  "workspacePath": "./examples/payments"
}
```

Response `201`:

```json
{
  "data": {
    "id": "project_123",
    "name": "payments",
    "description": "Payment service tests",
    "workspacePath": "./examples/payments",
    "createdAt": "2026-12-25T00:00:00.000Z"
  }
}
```

`GET /projects` lists projects. `GET /projects/:projectId` returns one project. `PATCH /projects/:projectId` updates editable metadata. `DELETE /projects/:projectId` soft-deletes or archives a project according to retention policy.

### Evaluation configuration and lifecycle

`POST /projects/:projectId/evaluations` validates configuration, creates an evaluation, and queues it.

Request:

```json
{
  "sourcePaths": ["src/**/*.js"],
  "testCommand": "npm test -- --runInBand",
  "operators": ["relational", "boolean", "arithmetic"],
  "perMutantTimeoutMs": 30000,
  "maxConcurrency": 2
}
```

Response `202`:

```json
{
  "data": {
    "id": "evaluation_123",
    "projectId": "project_123",
    "status": "queued",
    "progress": { "phase": "queued", "total": 0, "completed": 0 }
  }
}
```

`GET /evaluations/:evaluationId` returns configuration, status, progress, baseline, summary, timestamps, and score when complete. `POST /evaluations/:evaluationId/cancel` requests cancellation and returns the updated state. `POST /evaluations/:evaluationId/retry` creates a new evaluation from the saved configuration; it does not mutate the old record.

`GET /evaluations/:evaluationId/progress` returns a progress snapshot. Server-sent events may later be added at `/evaluations/:evaluationId/events`; polling is the MVP fallback.

### Mutants and evidence

`GET /evaluations/:evaluationId/mutants?status=survived&file=...&operator=...&page=1&limit=50` returns a paginated list.

`GET /evaluations/:evaluationId/mutants/:mutantId` returns source location, operator, original/mutated representation, classification, execution metadata, and bounded logs.

### History and comparison

`GET /projects/:projectId/evaluations?status=completed&page=1&limit=20` lists history.

`GET /evaluations/compare?left=:evaluationId&right=:evaluationId` returns compatible configuration metadata, score/count deltas, operator/file breakdown deltas, and changed mutant references.

### Error convention

All errors use:

```json
{
  "error": {
    "code": "EVALUATION_BASELINE_FAILED",
    "message": "The baseline test command failed; mutants were not scored.",
    "details": { "exitCode": 1 },
    "requestId": "req_123"
  }
}
```

Use `400` for malformed input, `401` for unauthenticated requests, `403` for unauthorized access, `404` for missing resources, `409` for invalid state transitions or duplicate idempotency keys, `422` for semantically invalid configuration, and `500`/`503` for unexpected or unavailable services. Do not expose stack traces or secrets to clients.

## 8. MongoDB data model

Mongoose is recommended for schema validation and indexes, with strict schemas and explicit serialization.

### `projects`

Fields: `_id`, `name`, `description`, `workspacePath`, `ownerId`, `archivedAt`, `createdAt`, `updatedAt`. Validate name length and workspace path policy. Index `ownerId, updatedAt`.

### `evaluations`

Fields: `_id`, `projectId`, `status`, `configuration`, `sourceSnapshot`, `baseline`, `progress`, `summary`, `score`, `failure`, `startedAt`, `completedAt`, `createdAt`, `updatedAt`.

`configuration` includes source paths, test command, operators, timeouts, concurrency, package/runtime metadata, and redacted environment metadata. `sourceSnapshot` includes file hashes and repository/workspace identity. `summary` includes counts by status, file, and operator. Validate status transitions and numeric bounds. Index `projectId, createdAt` and `status`.

### `mutants`

Fields: `_id`, `evaluationId`, `projectId`, `stableKey`, `filePath`, `sourceHash`, `operator`, `location`, `originalCode`, `mutatedCode`, `status`, `reason`, `execution`, `createdAt`, `updatedAt`.

`location` contains start/end line and column. `execution` contains attempt number, exit code, signal, duration, timedOut, stdout reference/preview, stderr reference/preview, and runtime metadata. Store bounded output inline or in a separately managed artifact store. Unique index on `evaluationId, stableKey`; index `evaluationId, status`, `evaluationId, filePath`, and `evaluationId, operator`.

### Optional `evaluationJobs`

Fields: `_id`, `evaluationId`, `state`, `leaseOwner`, `leaseUntil`, `attempts`, `availableAt`, `lastError`, `createdAt`, `updatedAt`. Atomic leasing prevents two workers from processing the same job.

### Relationships

One project has many evaluations. One evaluation has many mutants. Mutants belong to exactly one evaluation snapshot. Evaluation comparison reads two evaluations and does not create a mutable relationship. Use references rather than embedding an unbounded mutant array in an evaluation document.

## 9. Complete evaluation data flow

1. The client submits configuration to the API.
2. The API authenticates, validates, normalizes, and stores a queued evaluation.
3. A worker leases the evaluation and changes it to `running`.
4. The worker resolves workspace policy and records source/package/runtime hashes.
5. The baseline runner executes the test command. A failed or timed-out baseline marks the evaluation `failed`/`invalid` and stops default mutation scoring.
6. The parser reads selected files and builds an AST with source locations.
7. The mutation engine invokes registered operators and validates each transformed AST by printing/parsing the candidate output.
8. Mutant definitions are persisted in batches, and progress changes to `executing`.
9. For each mutant, the workspace manager creates an isolated copy or overlay, materializes the transformed source, and hands it to the test runner.
10. The test runner captures exit status, signal, timeout, bounded output, duration, and resource metadata.
11. The classifier maps the observation to `killed`, `survived`, `invalid`, `timeout`, or `error`.
12. The result is persisted atomically and progress counters are updated.
13. The scoring service aggregates valid results and stores score, denominator, exclusions, and breakdowns.
14. The worker marks the evaluation `completed`, `failed`, or `cancelled`, and the API exposes the final record.

## 10. Mutation architecture

### Parsing and transformation

Use a standards-based parser such as Babel parser with the needed JavaScript/TypeScript plugins, or Espree plus a compatible recast-style printer if the supported syntax is narrower. Use an AST traversal library and a generator/printer that preserves readable formatting where possible. The engine should define an operator interface:

```text
operator.id
operator.supports(node, context) -> boolean
operator.mutate(node, context) -> Candidate[]
operator.describe(original, mutated) -> string
```

Each candidate is validated by generating source, parsing it again, and checking that the intended source range and operator metadata remain coherent. Stable keys should include source hash, file path, location, operator, and mutation ordinal.

Global string replacement is prohibited because it can change comments, strings, unrelated tokens, shadowed identifiers, or multiple occurrences at once. Any source edit must be derived from a selected syntax node and a verified source range.

### Execution architecture

The mutation engine outputs definitions; it never invokes a test command. The execution worker receives one definition at a time and applies it in a workspace tied to the evaluation snapshot. The test runner is an adapter around `child_process.spawn` or an equivalent controlled process API, with argument arrays where possible, sanitized environment construction, output limits, process-group termination, and timeout enforcement.

The worker must apply process and workspace policy before starting a test: per-mutant and total deadlines, process-group termination, bounded stdout/stderr, concurrency and process-count caps, disk/source-size caps, and deny-by-default network policy. A child-process-only deployment is an explicitly weaker fallback and is suitable only for trusted/internal demonstrations; the recommended profile requires a container runtime or equivalent OS sandbox.

### Classification architecture

Classification consumes only a mutant definition and an execution observation. A non-zero test exit after a valid mutation is `killed`; zero is `survived`; application, parse, install, setup, timeout, and infrastructure states receive their explicit non-score status. If the baseline was not valid, the evaluation does not produce an authoritative score.

## 11. Error handling and logging

Use structured JSON logs with timestamp, level, request ID, evaluation ID, mutant ID, component, event name, duration, and safe metadata. Never log raw secrets, full environment variables, or unbounded source/output. Keep user-facing messages concise and attach a stable diagnostic code.

Errors should be handled at the boundary where they can be classified: validation errors at HTTP boundaries, parser errors in generation diagnostics, process errors in execution observations, and aggregation errors in finalization. Unexpected errors should fail the affected evaluation safely, preserve partial evidence, release leases, and trigger an alert/metric.

Important metrics include queue wait, baseline duration, generation count, execution duration, timeout rate, invalid rate, worker failures, evaluations completed, and score distribution. Health endpoints should report API, MongoDB, and worker/queue readiness separately.

## 12. Technology and library recommendations

| Area | Recommendation | Reason |
|---|---|---|
| Runtime | Node.js LTS | Required stack, process control, and broad JavaScript tooling. |
| API | Express.js | Required stack, mature middleware model, and simple REST routing. |
| UI | React.js with React Router | Required stack and suitable component model for progressive result views. |
| Database | MongoDB with Mongoose | Required stack; flexible evaluation documents plus schema validation/indexes. |
| Validation | Zod or Joi | Explicit request/configuration validation and readable errors. |
| Parsing | `@babel/parser` or Espree | Syntax-aware JavaScript parsing; choose based on supported TypeScript/proposal needs. |
| AST traversal | `@babel/traverse` or `estraverse` | Node-aware operator discovery without string replacement. |
| Printing | `@babel/generator` or Recast | Reconstructs source from transformed syntax with source mapping options. |
| Test execution | Node `child_process` with a controlled runner | Direct timeout, signal, output, and process-group control. |
| Queue | MongoDB lease-based jobs for MVP; BullMQ later if Redis is approved | Durable bounded work without coupling the first release to another mandatory service. |
| Client data | TanStack Query | Cache, polling, retries, and stale state handling for long evaluations. |
| Forms | React Hook Form plus Zod | Efficient forms and shared validation concepts. |
| Styling | CSS Modules or a restrained component system | Predictable professional developer-tool styling. |
| Testing | Vitest/Jest, Supertest, React Testing Library, Playwright | Unit through browser-level coverage of the full workflow. |
| Logging | Pino with request correlation | Fast structured logs suitable for API and worker processes. |

Library choices must be pinned and reviewed for security. The architecture should hide parser, queue, and execution dependencies behind interfaces so they can change without changing product behavior.

## 13. Assumptions and unresolved decisions

- The supported syntax, parser plugins, and test-runner command grammar must be fixed for the MVP and tested as a compatibility matrix.
- The deployment owner must select rootless Docker/Podman or an equivalent restricted runtime before implementation; the runtime supplies controls that application code cannot guarantee.
- MVP package installation is disabled by default. A future setup phase may install from a lockfile in a separate network-enabled environment.
- General equivalent-mutant detection is not feasible for the MVP; candidates are reported transparently as survived unless explicitly annotated by a deterministic rule.

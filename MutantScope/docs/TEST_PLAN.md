# tScope Test Plan

## 1. Test objectives and terminology

This plan verifies that tScope performs actual mutation testing: it validates the original tests, generates syntax-aware mutants, executes those tests against each mutant in the restricted worker, classifies observations, calculates a score, displays evidence, and persists history in MongoDB.

Terminology is consistent across the project:

- `killed`: a valid mutant caused the configured test command to fail.
- `survived`: a valid mutant left the configured test command successful.
- `invalid`: a mutant could not be generated, applied, or evaluated as a valid mutation.
- `equivalent`: a mutant that changes no observable behavior for the tested program; it is a semantic subtype of a surviving candidate unless proven otherwise.
- `timeout`: execution exceeded a configured limit and is excluded from the default score.
- `error`: infrastructure/configuration prevented a trustworthy result and is excluded from the default score.

The MVP does not claim automatic, general equivalent-mutant detection. Equivalent mutants are documented as `survived` unless a deterministic rule or explicit manual annotation identifies them. The UI must show any equivalent annotation and exclude it only through an explicit documented scoring policy; the default score remains `killed / (killed + survived)` and reports equivalent annotations separately. Future work may add heuristics or language-specific analysis.

## 2. Representative fixture project

The test suite should include a small real JavaScript fixture with source and tests, for example:

```js
// calculator.js
export function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function isAllowed(role) {
  return role === "admin" || role === "reviewer";
}
```

Tests should cover lower and upper boundaries, equality, and both allowed roles. The fixture must also include intentionally weak tests in a second variant so the same operators produce known survived mutants. A third fixture may contain a syntactically valid but behaviorally equivalent change, such as replacing `x + 0` with `x`, to document MVP handling.

The fixture must be executed by the real configured test command. Tests that merely mock an API response or insert simulated mutant records do not satisfy the acceptance criteria.

## 3. Unit testing strategy

Use fast unit tests for pure domain logic and adapters with deterministic inputs. Unit tests must cover:

- Configuration normalization and default limits.
- Evaluation and mutant state transitions.
- Stable mutant-key generation.
- Source-range and location calculations.
- Operator support predicates, candidate transforms, and descriptions.
- Classification from execution observations.
- Mutation score and breakdown aggregation.
- Redaction, truncation, and error-code mapping.

Each unit test should name the input, expected state/result, and excluded categories. Parser and printer fixtures should assert generated source can be parsed again.

## 4. Mutation operator testing

For each MVP operator, use a table-driven suite with at least:

1. A positive source example where exactly the intended AST node is transformed.
2. A negative example where the operator must not apply.
3. A multiple-site example proving one candidate changes one site only.
4. A formatting/comment/string example proving text that is not the selected syntax node is unchanged.
5. A parse round-trip assertion for the generated source.
6. A stable location and stable-key assertion.

Minimum operator cases:

| Operator | Required cases |
|---|---|
| Relational | `<`, `<=`, `>`, `>=`, boundary conditions, nested expressions. |
| Equality | `===`, `!==`, `==`, `!=`, strictness and unsupported mixed forms. |
| Boolean | `&&` to `||`, `||` to `&&`, short-circuit operands. |
| Arithmetic | `+`/`-`, `*`/`/`, numeric expressions, division edge cases. |
| Negation | Boolean condition and double-negation guard. |
| Literal | Numeric/boolean literals with an explicit supported replacement set. |

The tests must fail if an implementation uses global string replacement to modify comments, strings, multiple occurrences, or an unrelated token.

## 5. Mutation generation tests

Generation tests use the fixture files and assert:

- Supported files parse successfully.
- Unsupported syntax or parser failure yields a diagnostic and no silently altered source.
- The number of generated candidates matches a known fixture count.
- Each mutant stores file, source hash, operator, start/end line and column, original form, and mutated form.
- Generated source parses and can be materialized into an isolated workspace.
- The canonical source file is unchanged after generation.
- Duplicate stable keys are rejected or deduplicated with a visible reason.
- The configured mutant-count cap stops generation safely and records truncation.

## 6. Test execution and classification tests

Use real child-process execution against the fixture test command inside the same worker profile intended for the MVP. Include controlled test programs that:

- Fail only when a boundary mutation is present: expected `killed`.
- Continue to pass after a weakly asserted mutation: expected `survived`.
- Cannot parse or apply the candidate: expected `invalid`.
- Sleep past the configured timeout: expected `timeout`, excluded from score.
- Exit due to worker/setup failure: expected `error`, excluded from score.
- Exit non-zero in the baseline: baseline invalid and no authoritative mutation score.

Classification tests must assert that a valid mutant with non-zero test exit is killed, a valid mutant with zero exit is survived, and timeout/error are not converted to killed merely because the process did not complete successfully. Test process-group termination and cleanup after timeout.

## 7. Equivalent mutant tests and MVP handling

Include at least one fixture where a mutation is observationally equivalent for the supplied tests, such as an algebraic identity. The MVP should record it as `survived` unless a deterministic annotation marks it `equivalent` with evidence. The result detail must state that mutation testing cannot generally prove equivalence and that the score policy does not automatically remove it.

Acceptance outcome: the product documents the limitation, presents the mutant transparently, and never silently drops an equivalent candidate. Future equivalent-mutant heuristics must be separately tested and must not be retroactively assumed by MVP results.

## 8. Mutation score calculation tests

Test the pure scoring service with known counts:

| Killed | Survived | Invalid | Timeout | Error | Expected score |
|---:|---:|---:|---:|---:|---:|
| 8 | 2 | 1 | 1 | 0 | 80% |
| 0 | 3 | 0 | 0 | 0 | 0% |
| 3 | 0 | 4 | 2 | 1 | 100% |
| 0 | 0 | 4 | 0 | 0 | Not available |

Also test floating-point rounding, denominator display, file/operator breakdowns, cancellation/partial results, and score comparison deltas. The service must not include invalid, timeout, or error in the default denominator.

## 9. Backend API integration tests

Run the Express API against a test MongoDB database and a test worker adapter. Cover:

- Create, read, update, archive, and authorize projects.
- Create an evaluation and receive `202` with queued state.
- Retrieve progress, summary, mutants, mutant detail, history, and comparison.
- Cancel a queued/running evaluation and reject invalid transitions.
- Retry by creating a new evaluation without mutating history.
- Enforce pagination and filters.
- Return the documented error envelope, status code, stable error code, and request ID.
- Reject unauthenticated or unauthorized project/evaluation access.
- Enforce idempotency for duplicate evaluation creation.

At least one API integration test must trigger the real fixture evaluation through the worker and assert persisted killed, survived, and invalid records rather than stubs.

## 10. MongoDB persistence tests

Use an isolated test database or disposable MongoDB container. Verify:

- Required fields and enum validation reject malformed documents.
- Project-to-evaluation and evaluation-to-mutant references are correct.
- Unique `evaluationId + stableKey` prevents duplicate mutants.
- Status updates are atomic and invalid transitions are rejected.
- Progress updates are consistent with completed mutant counts.
- Index-backed history, status, file, and operator queries return expected records.
- Bounded output and secret redaction are persisted as designed.
- Retention/deletion removes evaluation artifacts and does not delete another evaluation’s workspace.
- Reopening an evaluation returns the stored result without rerunning tests.

## 11. React component and workflow tests

Use React Testing Library for accessible behavior, not implementation details. Cover:

- Project and evaluation setup validation, preserved values, and field errors.
- Operator selection and execution-limit bounds.
- Progress phase, polling refresh, cancellation confirmation, and stalled-worker message.
- Summary score, denominator, exclusions, and no-valid-mutants state.
- Mutant explorer filters, sorting, pagination, and status labels.
- Detail view source context, original/mutated code, logs, and error explanation.
- History reopening and comparison selection/incompatibility notice.
- Empty, loading, success, baseline-failure, network-error, and evaluation-failure states.
- Keyboard navigation, focus, semantic labels, and non-color status meaning.

## 12. End-to-end testing

Use Playwright against a running React client, Express API, MongoDB test database, and real worker execution profile. The primary E2E scenario is:

```mermaid
sequenceDiagram
  actor User
  participant UI as React UI
  participant API as Express API
  participant DB as MongoDB
  participant Worker as Restricted worker
  participant Tests as Fixture test command

  User->>UI: Select fixture and configure evaluation
  UI->>API: POST evaluation configuration
  API->>DB: Persist queued evaluation
  API-->>UI: 202 queued
  Worker->>DB: Lease evaluation
  Worker->>Tests: Validate baseline
  Tests-->>Worker: Baseline passes
  Worker->>Worker: Parse and generate AST mutants
  loop Each mutant
    Worker->>Tests: Execute isolated mutated workspace
    Tests-->>Worker: Exit status and output
    Worker->>DB: Persist classification
  end
  Worker->>DB: Persist score and completed state
  UI->>API: Poll progress and results
  API-->>UI: Detailed persisted evaluation
  User->>UI: Open survived mutant detail
```

The E2E test must assert the actual fixture outcome, including at least one killed and one survived mutant, a visible score, detailed evidence, and a history record that remains after page reload. A separate E2E test covers baseline failure and ensures no score is shown as authoritative.

## 13. Input validation and error scenarios

Test rejection of:

- Missing project, source paths, test command, or operators.
- Absolute paths, traversal, symlink escape, unsupported extensions, and oversized files.
- Unknown operator IDs, negative/zero/over-limit timeouts, concurrency, and mutant counts.
- Shell metacharacters or unsupported command grammar.
- Oversized request bodies, log requests, and pagination limits.
- Duplicate idempotency keys with conflicting payloads.
- Nonexistent projects/evaluations/mutants and cross-project IDs.
- Malformed JSON, unsupported content types, and invalid auth tokens.
- Parser failure, printer failure, baseline failure, setup failure, child-process spawn failure, timeout, cancellation, and MongoDB outage.

Every case must return the documented error convention and must not expose stack traces, secrets, host paths, or raw environment variables.

## 14. Security-related tests

Security tests must run in the restricted worker profile and include:

- A test attempting to read a file outside the workspace.
- A test attempting to read process environment values and configured secrets.
- A test attempting outbound HTTP/DNS access; expected blocked or recorded as policy failure.
- A test that creates a child process or many child processes; expected limited/terminated.
- An infinite loop and memory allocation test; expected timeout/resource termination.
- Output flooding; expected bounded capture and safe UI rendering.
- Path traversal and symlink escape attempts.
- Shell-injection strings in source paths, test command fields, and environment names.
- Cross-evaluation workspace access attempts.
- Unauthorized API access and rate/size limit enforcement.
- MongoDB injection-shaped filters and unknown request fields.
- Dependency audit and lockfile verification in CI.

These tests must document the runtime and OS/container assumptions. A `node:vm` test alone is not accepted as an isolation test.

## 15. Test data and environments

Maintain committed small fixtures for each operator and classification. Use deterministic test commands, fixed timeouts, and controlled environment variables. Use a disposable MongoDB database and unique workspace root per test run. Never use production credentials, repositories, or user source in automated tests.

CI should run unit/operator/scoring tests on every change; API, persistence, worker, and security tests on every merge; and the full Playwright E2E suite on release candidates. Container-based security tests require the same rootless/runtime profile documented for demonstration.

## 16. Acceptance criteria and expected outcomes

- A real fixture evaluation validates the original tests before mutation execution.
- The mutation engine produces source-located mutants through AST transformations.
- At least one real mutant is killed and at least one real mutant survives in the weak-test fixture.
- Invalid, timeout, and error cases are distinct and excluded from the default score.
- Equivalent-mutant handling is transparent and not silently omitted.
- The score matches the pure calculation and displays numerator, denominator, and exclusions.
- The UI displays detailed mutant evidence and all required loading/error/success states.
- The API and MongoDB persist a completed evaluation that can be reopened without rerunning.
- Security tests show that execution is outside Express, bounded, isolated to the workspace, denied network by default, and unable to access configured secrets under the documented deployment profile.
- No test passes merely by inserting simulated result records; the acceptance suite includes actual mutation generation and actual test execution.

## 17. Assumptions and unresolved decisions

- MVP evaluation targets JavaScript/TypeScript syntax supported by the selected parser and a Node.js test command.
- The recommended execution profile is a separate rootless container or equivalent sandboxed worker; the local-process fallback is for trusted/internal demonstrations only.
- The exact container runtime and supported OS limits must be selected before implementation and captured in deployment documentation.
- Automatic equivalent-mutant detection is not an MVP requirement; transparent documentation and optional annotation are required.
- Repository checkout, package installation, distributed workers, and coverage-guided selection remain future enhancements unless the assessment environment explicitly requires them.

# tScope Product Requirements Document

## 1. Product summary

tScope is a mutation testing platform for JavaScript projects. It parses selected source files, creates controlled mutants at supported syntax locations, runs the project test command against each mutant in an isolated workspace, and reports whether the test suite killed, survived, or could not validly evaluate each mutant.

The product is an engineering tool, not a code-coverage dashboard or a visual-only prototype. Its first release must produce reproducible evaluations, preserve the original source, expose enough evidence to investigate each result, and give developers a trustworthy mutation score.

## 2. Problem statement and motivation

Line and branch coverage indicate which code was executed, but they do not show whether assertions would fail when behavior changes. A test suite can execute a line while asserting nothing meaningful about its output. Mutation testing addresses this gap by making small, plausible changes to code and checking whether the tests detect them.

Without a focused workflow, mutation testing is difficult to adopt. Developers must choose files, configure commands, wait for many test runs, inspect failures, distinguish equivalent or invalid mutations from weak tests, and compare results over time. tScope makes that workflow observable and repeatable.

The central product question is: “Which behavior changes does this test suite fail to detect, and where should the team strengthen its tests?”

## 3. Target users and use cases

### Target users

- JavaScript and Node.js developers validating unit and integration tests.
- QA and test engineers evaluating the strength of automated tests.
- Tech leads and engineering managers tracking quality improvements across evaluations.
- Students and reviewers demonstrating mutation testing concepts on small repositories.

### Primary use cases

1. A developer selects a source file and test command, runs an evaluation, and investigates survived mutants.
2. A test engineer evaluates a module before and after adding tests and compares mutation scores.
3. A team reviews invalid mutants and configuration failures to improve project setup.
4. A reviewer opens a historical evaluation to verify a quality gate or explain a score change.
5. A demonstrator runs a small JavaScript project locally and shows the full mutation lifecycle.

## 4. Objectives and success measures

### Objectives

- Make mutation testing approachable without hiding how results are produced.
- Generate syntax-aware, deterministic mutants using a JavaScript parser and AST transformations.
- Keep source, test execution, mutation generation, and scoring responsibilities separate.
- Provide actionable evidence for every killed, survived, and invalid mutant.
- Make evaluation runs reproducible, cancellable, and safe to execute.
- Provide a maintainable MERN implementation with clear API and persistence boundaries.

### Success measures

- A configured project can complete an evaluation with a visible final status and score.
- Every generated mutant has a stable identifier, operator, source location, and execution result.
- A user can reach the source location and test output for any non-passed mutant in one or two actions.
- Re-running the same commit, configuration, and operator set produces equivalent results unless the test environment changes.
- Invalid setup or execution errors are explained without being counted as killed or survived mutants.

## 5. Product principles

- Evidence over unexplained numbers: a score always links to its underlying mutants.
- Safe by default: original source is never modified and execution is isolated.
- Explicit uncertainty: invalid, timed-out, and infrastructure failures are not silently classified as test effectiveness.
- Progressive disclosure: summary first, diagnostic detail on demand.
- Determinism where practical: record configuration, versions, hashes, and timings.

## 6. Functional requirements

### 6.1 Project and evaluation setup

The system shall allow a user to create or select a project and provide:

- Project name and optional description.
- Source path or file selection, restricted to the configured workspace.
- Test path or test command, such as `npm test -- --runInBand`.
- Package manager and install/runtime assumptions.
- Optional environment variables, with secrets masked and never persisted in plain text.
- Mutation operators to enable.
- Per-mutant timeout, total evaluation timeout, and concurrency limit within safe bounds.

The system shall validate paths, commands, required fields, and supported file types before starting an evaluation.

### 6.2 Source parsing and mutation generation

The system shall parse supported JavaScript and TypeScript syntax with a standards-based parser and create mutants through AST node transformations. It shall not use global string replacement. Each mutant shall record the original snippet, mutated snippet or operator description, file, line and column range, operator, and a source hash.

The MVP shall support a documented operator set such as:

- Relational operator replacement: `<`/`<=`/`>`/`>=`.
- Equality operator replacement: `===`/`!==` and `==`/`!=`, subject to parser and language rules.
- Boolean operator replacement: `&&`/`||`.
- Arithmetic operator replacement: `+`/`-`, `*`/`/` where valid.
- Conditional and logical negation for supported expressions.
- Numeric and boolean literal replacement where the transform is unambiguous.

Unsupported syntax shall be reported as a generation warning or invalid mutant condition, not silently altered.

### 6.3 Evaluation execution

For every generated mutant, the system shall create an isolated working copy or patch overlay, apply only that mutant, execute the configured test command, capture exit status, stdout, stderr, duration, timeout state, and tool metadata, then remove or expire the workspace according to retention policy. The baseline test command shall run before mutants unless the user explicitly chooses a trusted baseline.

The evaluation shall support queued, running, completed, failed, cancelled, and expired states. Users shall be able to cancel queued or running evaluations.

### 6.4 Classification and scoring

The system shall classify results using explicit rules:

- `killed`: the mutant was applied and the test command failed in the expected evaluation window.
- `survived`: the mutant was applied and the test command completed successfully.
- `invalid`: the mutant could not be generated, applied, installed, or executed as a valid test of the source.
- `timeout`: execution exceeded the configured timeout; displayed separately and excluded from the default score.
- `error`: infrastructure or configuration failure prevented a trustworthy classification; displayed separately and excluded from the default score.

The default mutation score is `killed / (killed + survived) * 100`. The interface shall show the denominator and exclusions. If there are no valid evaluated mutants, the score shall be “Not available,” not 0%.

### 6.5 Results and history

The system shall provide an evaluation summary, operator breakdown, file breakdown, duration, baseline status, and counts for every classification. It shall provide a sortable/filterable mutant list and a detail view with source context and execution evidence. Users shall be able to browse prior evaluations and compare two completed evaluations using score, counts, operator distribution, and newly killed or survived locations.

## 7. Non-functional requirements

### Security

- Never execute user-supplied commands on the API process directly; use a controlled worker boundary.
- Restrict file access to the selected workspace and reject traversal outside it.
- Apply resource limits for CPU, memory, process count, output size, disk use, and duration.
- Sanitize and validate all API input; do not interpolate untrusted values into shell strings.
- Redact environment variables and sensitive command output where configured.
- Use authentication and project-level authorization before exposing shared or persisted evaluations.
- Store only the minimum source and output data needed for investigation, with configurable retention.

### Reliability and correctness

- Preserve the baseline source and baseline test result.
- Use idempotent state transitions and recoverable queued/running jobs.
- Record parser, Node.js, package manager, test runner, and application version metadata.
- Surface partial completion and per-mutant failures rather than losing the entire run.

### Performance

- Start showing evaluation progress as soon as a run is accepted.
- Support bounded concurrency; never launch unbounded test processes.
- Use pagination for mutant details and history.
- Keep the API responsive while workers execute tests.

### Maintainability and observability

- Keep frontend, API, worker/orchestration, mutation engine, and persistence concerns separate.
- Use structured logs with correlation IDs and stable error codes.
- Cover parser transforms, classification, API validation, and end-to-end evaluation flows with automated tests.
- Make operator registration extensible without changing the execution contract.

## 8. Core features and priorities

| Priority | Feature | Definition of done |
|---|---|---|
| P0 | Project and run configuration | Valid configuration can be saved and validated before execution. |
| P0 | Baseline test run | Baseline success/failure is captured and blocks unsafe mutation runs when invalid. |
| P0 | AST-based mutation generation | Supported operators create source-located mutants without global replacement. |
| P0 | Isolated test execution | Each mutant runs with timeout, output capture, and original-source protection. |
| P0 | Classification and score | Killed, survived, invalid, timeout, and error are distinct and scored transparently. |
| P0 | Results investigation | Summary, filters, source context, and test output are available. |
| P1 | Evaluation history | Completed evaluations can be searched and reopened. |
| P1 | Evaluation comparison | Two completed runs can be compared by score and mutant changes. |
| P1 | Cancellation and recovery | Users can cancel runs and the system resumes or marks interrupted jobs safely. |
| P1 | Export | Results can be exported as JSON or a human-readable report. |
| P2 | Repository integration | Git provider connection, commit selection, and pull-request reporting. |
| P2 | Team controls | Shared projects, roles, quality gates, and notifications. |
| P2 | Incremental evaluation | Re-run only changed or previously survived areas. |

## 9. Complete user workflows

### First evaluation

1. The user opens the dashboard and selects “New evaluation.”
2. The user creates or selects a project.
3. The user selects source files and enters the test command.
4. The user selects operators, timeout, concurrency, and retention settings.
5. The system validates paths, parser support, command safety, and required fields.
6. The user starts the evaluation.
7. The system records the request, runs the baseline tests, and shows progress.
8. The system parses source and generates a preview/count of mutants.
9. The worker executes mutants with bounded concurrency.
10. The user watches counts and can cancel the run.
11. The system finalizes classifications and calculates the score.
12. The user reviews survived mutants, opens a detail view, and returns to the summary.

### Investigating a survived mutant

1. The user filters the results to `survived`.
2. The user sorts by file, operator, or source location.
3. The user opens a mutant.
4. The system shows original and mutated source context, operator description, command metadata, and test output.
5. The user uses the location and explanation to add or improve a test.
6. The user returns to the evaluation or starts a new run for comparison.

### Handling an invalid or failed run

1. The system identifies whether the problem occurred during validation, baseline, generation, application, or execution.
2. The interface shows a plain-language message and technical details suitable for diagnosis.
3. The user corrects the command, path, dependency, or unsupported syntax.
4. The user retries from the saved configuration, with the previous failed evaluation retained in history.

### Comparing evaluations

1. The user opens evaluation history and selects two completed runs for the same project.
2. The system verifies that comparison fields are compatible and labels differences in configuration.
3. The comparison view shows score delta, count delta, changed files/operators, newly killed mutants, and newly survived mutants.
4. The user opens any changed mutant for evidence.

## 10. Application scope

### In scope for the MVP

- Local or server-accessible JavaScript/TypeScript project workspaces.
- AST-based mutation of a documented operator set.
- Configurable Node.js test command.
- Baseline execution, isolated mutant execution, classification, scoring, progress, results, and history.
- MongoDB persistence for projects, evaluations, mutants, and execution evidence.
- React web UI and Express/Node.js API with a worker/orchestration boundary.

### Explicitly out of scope for the MVP

- Automatic generation of tests.
- Full language support for every JavaScript proposal, transpiler, or framework.
- Distributed multi-host execution and autoscaling.
- Cloud repository cloning and pull-request automation.
- Coverage-guided mutation selection.
- Automatic equivalent-mutant detection using symbolic execution.
- Editing source code inside tScope.
- Production deployment or runtime monitoring.
- Organization billing, marketplace, and enterprise SSO.

## 11. Inputs, outputs, and system behavior

### Inputs

- Project/workspace reference.
- Source and test paths or globs within the workspace.
- Test command and optional setup/install command subject to policy.
- Operator selection and execution limits.
- Optional baseline metadata, environment variables, and comparison target.

### Outputs

- Evaluation status and timestamps.
- Baseline status and logs.
- Generated mutant records with source locations and operator metadata.
- Per-mutant classification, duration, exit code, and bounded output.
- Mutation score, numerator/denominator, exclusions, and breakdowns.
- Persisted history and comparison data.

### Required behavior

The system validates before execution, runs the baseline before scoring mutants, isolates mutations, reports progress from persisted state, does not count infrastructure errors as test effectiveness, and retains enough evidence to reproduce or diagnose the result.

## 12. Acceptance criteria by major feature

### Project configuration

- A user can save a project with valid source/test paths and a test command.
- Invalid paths, missing commands, unsafe values, and unsupported extensions receive field-level errors.
- Reopening a project shows the saved non-secret configuration.

### Baseline and execution

- A baseline run is recorded before mutation execution.
- A failed baseline prevents default scoring and explains the failure.
- Every mutant execution has a timeout and cannot modify the canonical source.
- Cancellation stops new work and marks in-flight work according to its final observed state.

### Mutation generation

- The parser identifies supported mutation sites using syntax nodes.
- A generated mutant contains stable source coordinates, operator, original form, mutated form, and source hash.
- Unsupported syntax produces a visible warning or invalid result with a reason.

### Classification and scoring

- Results follow the classification rules in this document.
- Score excludes invalid, timeout, and error results by default and exposes those counts.
- No-valid-mutants evaluations display “Not available.”

### Results

- Summary shows score, counts, baseline status, duration, and breakdowns.
- The mutant list supports status and file/operator filtering.
- Detail view shows original/mutated context and captured execution evidence.

### History and comparison

- Completed evaluations can be reopened without rerunning.
- A comparison shows score and count deltas and links to changed mutant details.
- Incompatible configurations are labeled rather than presented as a misleading direct comparison.

## 13. MVP and future enhancements

The MVP is one complete, trustworthy local evaluation loop: configure a Node.js project, validate and run a baseline, parse supported source with an AST, generate and execute isolated mutants, classify results, calculate an honest score, inspect evidence, and reopen history. It should support a small operator set and a single deployment with a bounded worker process.

Future enhancements include Git provider integration, pull-request quality gates, repository snapshots, distributed workers, incremental and coverage-guided mutation selection, richer framework adapters, equivalent-mutant heuristics, team permissions, notifications, reports, and trend dashboards.

## 14. Assumptions and unresolved decisions

- The MVP evaluates JavaScript/TypeScript projects whose source syntax is supported by the selected parser and whose tests run through a configured Node.js command.
- The recommended demonstration profile uses a separate restricted worker/container. A local-process fallback is only for trusted/internal use and is a weaker security profile.
- The deployment must choose and document its worker isolation profile before implementation; it must not rely on `node:vm` alone.
- Package installation, repository cloning, distributed workers, and automatic equivalent-mutant detection are future enhancements unless the deployment explicitly adds the required controls.

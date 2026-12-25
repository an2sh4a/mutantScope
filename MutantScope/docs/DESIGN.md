# tScope Product Interface Design

## 1. Design direction

tScope should feel like a professional developer tool: information-dense but calm, fast to scan, explicit about system state, and optimized for investigation. Clarity, evidence, and hierarchy take priority over decorative elements. The interface should make the score visible without making the score the only thing visible.

Use a restrained neutral palette, one semantic accent color, monospace typography for source and command output, and consistent status colors: green for killed/success, amber for warnings and timeouts, red for errors, and blue for active progress. Do not rely on color alone; pair every status with a label or icon and accessible text.

## 2. Navigation and information architecture

Primary navigation:

- Dashboard: recent projects and evaluations, quick start, recent score changes.
- Projects: project list and project detail.
- Evaluations: evaluation history within the selected project.
- Settings: profile, execution policy, retention, and supported operator information.

Project-level navigation:

- Overview: project metadata and latest evaluation.
- New evaluation: configuration flow.
- History: completed, failed, cancelled, and running evaluations.
- Evaluation detail: summary, mutants, comparison entry point.

Use breadcrumbs such as `Projects / payments / Evaluation 2026-12-25 14:05`. Keep the project and evaluation identity visible in the header. On smaller screens, collapse secondary navigation into a menu but preserve the current project and evaluation context.

## 3. Required screens and purposes

### Dashboard

Shows the user’s projects, latest evaluation state, latest mutation score, and a “New evaluation” action. The empty state explains the product in one sentence and provides a first-project action.

### Projects list

Shows project name, last evaluation, latest score, status, and updated time. Provides search, create, archive, and open actions.

### Project overview

Shows project description, workspace identity, latest score trend, recent runs, and configuration summary. It should make the next action obvious: start an evaluation or inspect the latest run.

### Evaluation setup

A staged form for project/source selection, test command, mutation operators, execution limits, and review. It should validate before submission and show a concise configuration summary before the user starts.

### Evaluation progress

Shows current phase, elapsed time, baseline status, generated count, completed count, killed/survived/invalid counts, and cancellation. The user should understand whether the system is validating, generating, executing, finalizing, or blocked.

### Evaluation summary

Shows mutation score with numerator/denominator, baseline status, classification counts, duration, operator/file breakdowns, and primary links to investigate survived and invalid mutants.

### Mutant explorer

A filterable, sortable, paginated table of mutants. Columns: status, file/location, operator, short mutation description, duration, and reason. Sticky filters should include status, file, operator, and search.

### Mutant detail

Shows mutant status and explanation, source context, original versus mutated code, location, command/runtime metadata, exit code, duration, stdout/stderr, and links back to the evaluation. Source context should highlight the changed range.

### Evaluation history

Shows evaluations in reverse chronological order with status, score, valid mutant count, duration, and configuration/source identity. Includes search, status filter, and date sorting.

### Evaluation comparison

Shows left/right evaluation identity, configuration compatibility, score delta, count deltas, changed files/operators, and changed mutant links. Clear labels must distinguish “newly killed,” “newly survived,” “newly invalid,” and “unchanged.”

### Settings and help

Shows execution policy and retention choices, operator documentation, supported syntax, and version information. Sensitive values should be masked.

The settings/help area must state the active execution profile, network policy, resource limits, package-install policy, and the fact that `node:vm` is not the security boundary. It should distinguish the recommended restricted-worker profile from any weaker local-process fallback.

## 4. Main evaluation workflow

```text
New evaluation
  -> Configure source and tests
  -> Select operators and limits
  -> Review configuration
  -> Validate and run baseline
  -> Generate mutants
  -> Execute mutants
  -> Finalize score
  -> Summary
  -> Investigate survived/invalid details
```

The setup flow should preserve entered values when validation fails. After submission, the user lands on progress and can navigate away; the evaluation continues and its status remains available from history. Returning to a running evaluation restores the current progress view.

## 5. Code sample selection and presentation

Source selection should support a workspace-relative file picker and path/glob input with a preview of matched files. Display the number of files and approximate source size before submission. Reject paths outside the allowed workspace and show unsupported extensions before the run.

Use a code viewer with line numbers, syntax highlighting, horizontal scrolling, and a highlighted mutation range. The mutant detail should present:

- Original source context on the left and mutated context on the right on wide screens.
- A stacked original/mutated view on narrow screens.
- A short operator explanation above the code.
- File path, line/column, and source hash in a compact metadata row.

Do not show entire large files by default. Center the view on the changed range with a small configurable context window and provide “open full file” only if safe and useful.

## 6. Test configuration interface

Use a clear vertical form with sections:

1. Source: file picker, path/glob chips, matched-file preview, parser/language hint.
2. Tests: command field, test path if separate, package manager/runtime selection, baseline explanation.
3. Operators: grouped checkboxes with concise descriptions and a “select recommended” action.
4. Execution: per-mutant timeout, total timeout, concurrency, output retention.
5. Review: normalized configuration summary, warnings, estimated mutant count when available, and primary “Start evaluation” action.

Command inputs should show safety guidance and reject unsupported shell patterns according to the execution policy. Environment-variable fields should allow names and masked values, with an explanation that secrets are not displayed after save.

## 7. Progress and loading states

Progress is a first-class screen, not a spinner. Show a phase stepper:

- Queued
- Baseline
- Parsing and generating
- Executing mutants
- Finalizing
- Completed

For execution, show `completed / total`, an indeterminate indicator only when total is not known, current counts, elapsed time, and an approximate remaining time only when statistically meaningful. Use skeletons for first-load panels, inline spinners for individual refreshes, and “last updated” text for polling. The cancel action must require confirmation and explain that already-finished mutant results are retained.

If a worker stalls, show the last update time and a recoverable message rather than an endlessly animated loader.

## 8. Mutation score presentation

The summary header should show:

```text
Mutation score 72.7%
8 killed / 11 valid mutants
3 survived · 2 invalid · 1 timeout
```

Use a prominent score value with a secondary numerator/denominator and an explanatory tooltip or inline definition. Include a breakdown by operator and file, each with counts and score where the denominator is valid. Avoid a single green/red “grade” that hides exclusions. If there are no valid mutants, show “Not available” with the reason.

The score card should link to the filtered mutant explorer. Survived mutants should be the default investigation CTA because they identify unobserved behavior changes; invalid and timeout categories should remain highly visible as evaluation-quality issues.

## 9. Killed, survived, and invalid mutant details

### Killed

Show a concise success label, the changed code, test command, failing exit code, duration, and relevant stderr/stdout preview. Explain that the test suite detected the mutation. Do not imply that every assertion or test file was responsible unless the runner provides that evidence.

### Survived

Show a warning label, the changed code, successful exit code, duration, and output. Explain that the configured test command completed successfully with this mutation applied and suggest strengthening tests. Provide copyable file/location information.

### Invalid

Show an error or neutral diagnostic label with a specific reason: parse failure, unsupported syntax, application conflict, setup failure, or infrastructure issue. Explain whether the record is excluded from the score. Include the stage, logs, and a retry/configuration link when applicable.

Timeout and error should have separate labels from invalid even if they share a diagnostic view, because they indicate different remediation paths.

## 10. History and comparison views

History rows should provide evaluation date, source identity/hash, status, score, valid count, total count, duration, and configuration shorthand. Failed and cancelled runs remain visible with a clear status and reason.

Comparison should begin with two explicit selectors and a compatibility note. The result should use a two-column or delta layout for score, counts, duration, operator breakdown, and file breakdown. A changed-mutants table should link directly to mutant detail and support filters for newly killed, newly survived, status changed, and only present on one side.

## 11. Empty, error, and success states

### Empty

Explain what is missing and provide one primary action. Examples: “No projects yet” with “Create project”; “No evaluations yet” with “Start evaluation”; “No survived mutants” with a positive explanation that the current valid mutants were killed.

### Validation error

Show field-level messages beside the field and a concise summary at the top. Preserve user input and focus the first invalid field.

### Baseline failure

Show that mutation scoring did not start, display the baseline command and bounded output, and provide “Edit configuration” and “Retry” actions.

### Evaluation failure

Show the failed phase, stable diagnostic code, last known progress, and whether partial results are available. Provide a link to partial results when safe.

### Network or service error

Keep existing page content where possible, show a retry action, and identify whether the issue is a temporary refresh failure or a persisted evaluation failure.

### Success

Show completion, score, valid denominator, exclusions, and direct actions to investigate survivors or compare with another run. Success should not hide warnings such as timeouts or invalid mutants.

## 12. Reusable React components

- `AppShell`, `Sidebar`, `Breadcrumbs`, `PageHeader`.
- `Button`, `IconButton`, `StatusBadge`, `ScoreBadge`, `Tooltip`.
- `FormField`, `CommandField`, `FilePicker`, `PathChips`, `OperatorSelector`.
- `DataTable`, `Pagination`, `FilterBar`, `SortControl`, `EmptyState`.
- `PhaseStepper`, `ProgressMeter`, `MetricTile`, `BreakdownTable`.
- `CodeViewer`, `DiffViewer`, `SourceLocation`, `LogViewer`.
- `MutantStatusBadge`, `MutantRow`, `MutantDetailPanel`.
- `ConfirmDialog`, `ErrorState`, `InlineNotice`, `Skeleton`, `Toast`.

Components should accept semantic data and status values rather than embedding API-specific strings. All tables need keyboard navigation, visible focus, accessible headers, and responsive behavior.

## 13. Layout and visual principles

- Use a 12-column desktop grid with a readable max-width; let code/log panels use the available width.
- Keep primary actions at the top right or end of the relevant form section, with one clear primary action per screen.
- Use consistent spacing tokens and align numbers vertically in metric tables.
- Keep filters near the data they control and preserve filter state when navigating to detail and back.
- Use borders and subtle surface changes for grouping; avoid decorative gradients and oversized illustrations.
- Use typography to establish hierarchy: page title, section heading, metric, label, body, and monospace diagnostic text.
- Maintain visible focus states, sufficient contrast, keyboard access, and non-color status labels.
- Prefer sticky table headers and a persistent evaluation context bar for long investigation sessions.
- Treat mobile as a supported investigation layout, not merely a shrunken desktop: stack columns, keep actions reachable, and allow horizontal scroll only for code and dense tables.

The visual system should make the next question obvious: Is the evaluation valid, what is the score, which mutants survived, and what evidence explains each result?

## 14. Security and trust communication

Because tScope executes source and tests, the setup and progress screens must make the execution boundary visible without overwhelming the user. Show a concise “Restricted execution” summary with workspace isolation, timeout, concurrency, output limit, and network policy. If the deployment uses the weaker local-process fallback, show a persistent warning that it is intended for trusted/internal projects only.

Never render source, test output, or error details as HTML. Use escaped text/code viewers, truncate large logs with an explicit expansion action, and show stable diagnostic codes instead of stack traces or host paths. The UI should identify invalid, timeout, and infrastructure error results separately from killed and survived mutants.

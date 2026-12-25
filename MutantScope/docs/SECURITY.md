# tScope Security Specification

## 1. Security posture and scope

tScope evaluates source code and therefore must treat every selected workspace, test command, dependency, source file, and test output as untrusted. The MVP is intended for a controlled local or internal deployment, not a public multi-tenant service exposed directly to the internet.

The security boundary is the evaluation worker process and its operating-system environment. `node:vm` is not considered a security sandbox: it does not reliably prevent native-module access, denial of service, filesystem access, process access, or escape through host-provided objects. tScope must never execute arbitrary submitted code inside the Express server process, and must not claim that a JavaScript VM alone provides isolation.

## 2. Risks of executing user-provided JavaScript

| Risk | Example | MVP treatment |
|---|---|---|
| Host compromise | A test or dependency invokes a native binary, reads credentials, or exploits a runtime vulnerability. | Run the worker under a dedicated low-privilege OS account/container with a separate workspace, restricted mounts, no host secrets, and outbound network disabled where supported. |
| Resource exhaustion | Infinite loop, fork bomb, huge allocation, excessive output, or millions of mutants. | Per-process timeout, evaluation deadline, concurrency cap, CPU/memory/process/disk/output limits, and hard mutant-count cap. |
| Filesystem disclosure or tampering | Test reads `.env`, SSH keys, or application files outside its workspace. | Dedicated temporary workspace, minimal read/write mounts, no repository-parent access, no home directory, and cleanup after evaluation. |
| Network abuse | Dependency or test scans internal services or exfiltrates source. | Network namespace/firewall policy with deny-by-default outbound access; dependency installation is a separate explicitly permitted step. |
| Command injection | A malicious path or command field changes the shell command. | Validate command policy, use an executable plus argument array where possible, never concatenate untrusted values into a shell command, and reject shell metacharacters for MVP command fields. |
| Supply-chain compromise | `npm install` runs a malicious lifecycle script or resolves a compromised package. | Do not install packages automatically in the MVP by default; require a pre-provisioned compatible workspace or an explicit trusted install mode with lockfile and network policy. |
| Cross-evaluation contamination | A mutant writes into another evaluation’s workspace or cache. | Per-evaluation unique directory, ownership checks, no shared writable directories, and cleanup verification. |
| Sensitive output leakage | Tests print tokens or source contents. | Bound and redact output, mask configured secret values, restrict result access, and apply retention limits. |
| Parser/printer abuse | Crafted source causes pathological parser or generator behavior. | Parser timeout/process boundary, file-size and syntax limits, dependency pinning, and invalid classification on parser failure. |

## 3. Secure MVP execution strategy

The MVP uses a separate Node.js worker launched by the orchestrator, not the Express process. The worker receives a validated evaluation ID and reads configuration from MongoDB; it does not accept an arbitrary executable path from the browser.

```mermaid
flowchart LR
  UI[React client] --> API[Express API]
  API --> DB[(MongoDB)]
  API --> Q[Durable evaluation job]
  Q --> W[Dedicated low-privilege worker]
  W --> S[Restricted subprocess or container]
  S --> FS[Per-evaluation temporary workspace]
  S -. denied by default .-> N[Network]
  S -. no mount .-> H[Host secrets and home directory]
  W --> DB
```

The practical baseline is:

1. Run the worker under a dedicated OS user with no administrator/root privileges.
2. Create a unique temporary workspace outside the API source tree. Copy only the selected project snapshot and required test files.
3. Execute one mutant test command in a child process or, preferably, a rootless container with a read-only base image and a writable temporary workspace.
4. Apply OS limits before starting the child process: timeout, process-group termination, memory/CPU limits where available, output cap, file-size/disk quota, and process count.
5. Disable outbound network access for test execution by default. If package installation is enabled, perform it in a separate setup phase with a narrowly scoped policy, then run tests with network disabled.
6. Remove the workspace and any artifacts after retention processing, even when execution fails.

For a local demonstration without container support, the dedicated OS user, temporary workspace, process-group termination, and resource limits are the minimum acceptable fallback. This is weaker than a container or sandboxed VM and must be documented as a deployment limitation.

### Infrastructure requirements and trade-offs

- Required for the recommended deployment: Linux host or equivalent OS isolation, Node.js LTS, MongoDB, and a container runtime such as rootless Docker/Podman or an equivalent process sandbox.
- The MVP can run without Redis by using MongoDB job leasing, but it still requires a separate worker process.
- Network isolation and memory/process limits are OS or container-runtime responsibilities; application code alone cannot guarantee them.
- Containers improve repeatability and isolation but add image maintenance, runtime configuration, and operational overhead.
- A local-process fallback is easier to demonstrate but must be limited to trusted/internal users and must not be described as a strong sandbox.
- Full hostile multi-tenant execution requires a stronger boundary such as a hardened sandbox service, microVM, or dedicated runner pool and is out of scope for MVP.

## 4. Resource and execution limits

The API accepts only bounded values. Recommended MVP defaults and maximums:

| Limit | Default | Maximum |
|---|---:|---:|
| Per-mutant wall time | 30 seconds | 5 minutes |
| Total evaluation wall time | 15 minutes | 2 hours |
| Concurrent mutant processes | 2 | 8 |
| Source file size | 1 MB | 5 MB |
| Total selected source | 5 MB | 25 MB |
| Generated mutants | 500 | 5,000 |
| Captured stdout plus stderr per process | 1 MB | 5 MB |
| Evaluation artifact retention | 7 days | 30 days |

The worker must kill the entire child process group on timeout, wait for termination, and mark the mutant `timeout`. A limit breach during setup or mutation application is `invalid` or `error` with a diagnostic reason; it is never silently treated as killed.

## 5. Filesystem and network restrictions

- Accept only workspace-relative source/test paths after canonicalization; reject traversal, symlink escape, device files, sockets, and paths outside the allowed root.
- Keep the canonical project and API source read-only to the worker. Mutations are applied only to a disposable evaluation copy or overlay.
- Do not mount the host home directory, `.ssh`, cloud credential directories, Docker socket, application secrets, or MongoDB credentials into the execution environment.
- Use a unique directory with restrictive permissions per evaluation and per mutant when isolation requires it.
- Do not allow the test process to write outside its workspace and bounded temporary directory.
- Deny outbound network during baseline and mutant execution. DNS must not be an unintended escape route.
- If installation is supported later, use a lockfile, allowlisted registry, isolated cache, and a separate network-enabled setup container; never share a writable package cache across untrusted evaluations.

## 6. Input validation and sanitisation

Validate request bodies with strict schemas before persistence. Enforce maximum lengths, allowed enum values, numeric ranges, supported extensions, canonical paths, and operator IDs from a server-side registry. Reject unknown fields where practical.

The MVP should store a test command as an executable plus arguments, or accept only a restricted command grammar for known package-manager runners. Do not pass a browser-provided string to `sh -c`, `cmd.exe /c`, or PowerShell. If shell syntax is required for a future adapter, it must be generated from validated tokens and run only inside the restricted worker boundary.

Sanitise display output for HTML rendering and use text-safe code/log components. Encode or truncate source and logs; never interpret test output as markup. Mask configured secret values before persistence and before returning diagnostics.

## 7. API security and request limits

The API must use HTTPS in deployed environments, secure authentication, project-level authorization, and CSRF protection if cookie authentication is used. Use secure, HttpOnly, SameSite cookies or short-lived bearer tokens; do not put credentials in URLs.

Apply request IDs, structured audit events for evaluation creation/cancellation, authentication rate limits, body-size limits, pagination limits, and per-user/project evaluation quotas. A single user must not create unbounded jobs or request unbounded logs. Use idempotency keys for evaluation creation to prevent accidental duplicate runs.

Configure CORS to an explicit frontend origin, disable verbose framework headers, validate content types, and return generic production errors. Do not expose stack traces, local paths, environment values, command secrets, or worker internals in API responses.

## 8. MongoDB security and environment variables

Run MongoDB with authentication enabled, TLS where traffic crosses hosts, a dedicated least-privilege application user, and a separate migration/admin identity. Bind the database to private interfaces and restrict network access with firewall rules. Create indexes and schema validation deliberately; do not allow arbitrary client-controlled MongoDB operators or query objects.

Connection strings, JWT keys, session secrets, registry credentials, and redaction keys must come from deployment secret management or protected environment variables. Validate required configuration at startup, fail closed when a secret is missing, and never log the resolved connection string or secret values. Keep `.env` files out of source control and provide a redacted example file only.

Persist only necessary source metadata and bounded diagnostic output. Encrypt storage and backups according to the deployment environment. Apply retention and deletion to workspaces, logs, and stored outputs as well as MongoDB documents.

## 9. Dependency and package security

Pin direct dependencies and commit lockfiles. Review transitive vulnerabilities with automated scanning and update Node.js, parser, test-runner, and container base images on a regular cadence. Use `npm ci` for reproducible installs and disable lifecycle scripts in environments where packages are not trusted.

The MVP should evaluate a pre-installed compatible workspace rather than automatically running `npm install` on arbitrary user input. If install support is added, it requires a separate network-enabled setup phase, lockfile enforcement, package-size/time limits, an allowlisted registry policy, and a fresh test execution environment with no network.

## 10. Error handling without sensitive internals

Use stable public error codes such as `INVALID_WORKSPACE_PATH`, `BASELINE_FAILED`, `MUTANT_TIMEOUT`, `UNSUPPORTED_SYNTAX`, and `EXECUTION_POLICY_BLOCKED`. Return a plain-language message, request ID, and safe details. Store full diagnostics only in restricted logs/artifacts with bounded size and redaction.

Unexpected errors should terminate the affected worker task safely, clean up the workspace, mark the evaluation as failed or the mutant as `error`, and expose a generic message. The UI may show a diagnostic code and request ID for support but not stack traces or host paths.

## 11. Security testing requirements

Security tests must demonstrate that traversal, shell metacharacters, oversized inputs, secret leakage, cross-workspace access, network access, and resource exhaustion are rejected or contained. Tests must run against the same worker/container profile intended for demonstration. A passing unit test around `node:vm` is not evidence of sandbox security.

## 12. Limitations and mitigations

No application-level design can guarantee safety against a fully hostile program on an inadequately configured host. The MVP does not provide a hardened multi-tenant sandbox, kernel exploit protection, perfect equivalent-mutant detection, or protection from vulnerabilities in the host/container runtime. Mitigations are a restricted deployment audience, dedicated worker identity, no secrets, deny-by-default network, OS/container limits, pinned dependencies, monitoring, and explicit documentation of the local-process fallback.

Unresolved deployment decision: the assessment demonstration should choose and document either rootless container execution as the recommended profile or a trusted-host process profile with the weaker limitations. The product must not silently switch between these profiles.

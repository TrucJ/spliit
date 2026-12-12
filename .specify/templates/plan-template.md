# Implementation Plan: [FEATURE]

**Branch**: `[###-feature-name]` | **Date**: [DATE] | **Spec**: [link]

**Input**: Feature specification from `/specs/[###-feature-name]/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

[Extract from feature spec: primary requirement + technical approach from research]

## Technical Context

<!--
  ACTION REQUIRED: Replace the content in this section with the technical details
  for the project. The structure here is presented in advisory capacity to guide
  the iteration process.
-->

**Language/Version**: [e.g., Python 3.11, Swift 5.9, Rust 1.75 or NEEDS CLARIFICATION]

**Primary Dependencies**: [e.g., FastAPI, UIKit, LLVM or NEEDS CLARIFICATION]

**Storage**: [if applicable, e.g., PostgreSQL, CoreData, files or N/A]

**Testing**: [e.g., pytest, XCTest, cargo test or NEEDS CLARIFICATION]

**Target Platform**: [e.g., Linux server, iOS 15+, WASM or NEEDS CLARIFICATION]

**Project Type**: [e.g., library/cli/web-service/mobile-app/compiler/desktop-app or NEEDS CLARIFICATION]

**Performance Goals**: [domain-specific, e.g., 1000 req/s, 10k lines/sec, 60 fps or NEEDS CLARIFICATION]

**Constraints**: [domain-specific, e.g., <200ms p95, <100MB memory, offline-capable or NEEDS CLARIFICATION]

**Scale/Scope**: [domain-specific, e.g., 10k users, 1M LOC, 50 screens or NEEDS CLARIFICATION]

## Substrate Pass

*GATE: Read the codebase, not just the requirement. Complete before Phase 0 research.*

<!--
  ACTION REQUIRED: Every row is answered by reading the repo — schema, existing code,
  wiring, Dockerfile. "N/A" is acceptable; blank is not.
-->

| Question | Finding |
|---|---|
| DDL, indexes and partitioning of every table touched | |
| Existing writers of every column this feature writes — what convention do they follow? | |
| Shared constants/helpers that already exist for this concern (timezone, ids, formatting) | |
| Transport each endpoint is actually registered on (HTTP / gRPC), and where limits belong | |
| Infrastructure shared with other features (same DB, cache client, pool) | |
| Runtime environment assumptions that differ from other services (TZ, locale, DSN flags) | |

## Key Flows

*GATE: Required for async, batch, or multi-step features. Skip for simple CRUD.*

Document the happy path and main failure branches so reviewers can trace the
feature without reading every file first. Use mermaid (preferred) or a numbered
sequence. Cover at minimum: entry point → async/worker trigger (if any) →
persistence side effects → terminal states / error paths.

<!--
  ACTION REQUIRED for batch/async features. Delete this block and fill the
  diagram below. Simple synchronous endpoints may write "N/A — single request/response".
-->

```mermaid
sequenceDiagram
    participant Client
    participant Delivery
    participant Usecase
    participant Worker
    participant Store

    Client->>Delivery: [RPC name]
    Delivery->>Usecase: [accept / validate]
    Usecase->>Store: [init progress / write]
    Usecase-->>Delivery: [accepted + request_id]
    Delivery-->>Client: [response]
    Usecase->>Worker: [async goroutine / job]
    Worker->>Store: [per-chunk / per-partition updates]
    Worker->>Store: [final progress]
```

**Failure branches to call out**: [e.g. partial partition commit, duplicate trans_id, auth missing]

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

[Gates determined based on constitution file]

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)
<!--
  ACTION REQUIRED: Replace the placeholder tree below with the concrete layout
  for this feature. Delete unused options and expand the chosen structure with
  real paths (e.g., apps/admin, packages/something). The delivered plan must
  not include Option labels.
-->

```text
# [REMOVE IF UNUSED] Option 1: Single project (DEFAULT)
src/
├── models/
├── services/
├── cli/
└── lib/

tests/
├── contract/
├── integration/
└── unit/

# [REMOVE IF UNUSED] Option 2: Web application (when "frontend" + "backend" detected)
backend/
├── src/
│   ├── models/
│   ├── services/
│   └── api/
└── tests/

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   └── services/
└── tests/

# [REMOVE IF UNUSED] Option 3: Mobile + API (when "iOS/Android" detected)
api/
└── [same as backend above]

ios/ or android/
└── [platform-specific structure: feature modules, UI flows, platform tests]
```

**Structure Decision**: [Document the selected structure and reference the real
directories captured above]

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| [e.g., 4th project] | [current need] | [why 3 projects insufficient] |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient] |

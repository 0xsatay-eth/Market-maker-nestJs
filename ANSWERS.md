# Ionixx assessment answers

## 1. What was your approach and thought process?

The service turns a partner's USD amount and weighted portfolio into an instruction
with a target allocation, fractional quantity, estimated executable notional and
residual per stock. It also records when the instruction becomes eligible under the
configured market session and exposes a history of generated instructions.

Development followed five increments. First, the project established validated
configuration, strict TypeScript, an HTTP error envelope and a health endpoint.
Second, it implemented the allocation engine and reconciliation tests. Third, it
added a clock-driven scheduler and an in-memory repository. Fourth, it exposed
the application service through versioned HTTP routes, request timing and
OpenAPI. Fifth, it audited the prior changes, fixed verified HTTP defects and
ran the assessment verification.

A modular monolith keeps the calculation and scheduling code independent of NestJS
and HTTP. The application service owns orchestration and depends on an injected
clock and repository contract. The HTTP layer maps partner fields to domain
inputs and maps typed domain failures to HTTP responses. This keeps the
infrastructure appropriate for one service while leaving boundaries for
future changes.

Exact reconciliation drove the financial design. The engine apportions whole
cents by largest remainder, then uses an integer quotient of scaled Decimal.js
values to floor share quantities. It preserves exact sub-cent notionals and
keeps residuals explicit. Tests assert both equality of totals and maximality of
the share quantity at the selected increment. Fixed-clock tests exercise market
boundaries and daylight saving. Supertest verifies behavior through the public
API, including rejection before persistence.

## 2. What assumptions did you make?

- The currency is USD. Amounts are positive decimal strings with up to 18
  integer digits and two fractional digits. Positive prices support up to 18
  integer and 24 fractional digits. Positive weights support up to eight
  fractional digits and must total exactly 100. The API rejects numeric JSON
  financial inputs.
- Each request supplies the portfolio. The service trims and uppercases symbols,
  validates syntax, and rejects duplicates after normalization. It does not
  verify listings through an exchange.
- Money targets use whole cents, with ties in remainder ranking resolved by
  normalized symbol. Shares round down at the configured 0–18 decimal scale,
  defaulting to three. Exact sub-cent notionals and residuals remain visible.
  Mixed orders can include zero-share lines. All-zero orders are rejected.
- A supplied market price takes precedence over the default USD 100 price.
  History preserves submitted and effective prices, precision and quantities
  as snapshots. There is no quote freshness check or live price lookup.
- The default market model is Monday–Friday, 09:30 inclusive to 16:00 exclusive,
  in America/New_York. Holidays, early closures, exchange-specific schedules,
  trading halts, and extended trading sessions are outside scope. UTC timestamps
  record eligibility. For configured times in repeated local hours, the earlier
  instant is used. Nonexistent times shift forward and collapsed sessions are
  skipped.
- SELL uses the same positive-notional calculation as BUY. The service has no
  account cash, holdings, reservation or short-sale data.
- History contains generated instructions with status `GENERATED`. It lives in
  one application process and clears on restart. A repeated POST creates a new
  instruction. Offset pagination can shift when new orders arrive between reads.

## 3. What challenges did you face?

The two rounding steps have different objectives. Flooring each independently
computed monetary target can lose cents, so the engine ranks fractional
remainders and assigns the leftover cents deterministically. Rounding fractional
shares to nearest could overspend. Using a scaled integer quotient avoids
overshooting at a share boundary. Preserving sub-cent results prevents the JSON
representation itself from breaking the reconciliation even when the exact math
is correct. Tests include recurring division, one-cent submissions, a near-share
boundary at 18 decimals, and the largest supported USD amount and smallest price.

Time-based tests needed stable UTC instants while modeling local market time.
An injected clock kept the tests independent of the wall clock. Friday-to-Monday
tests across both daylight-saving transitions verified that opening moves with
Eastern Time. Strict compilation also caught a nullable return type in Luxon's
boundary selection that was corrected during implementation.

The final audit reproduced three behavior gaps on the running API. The HTTP
filter treated an oversized client request as a server error, parser errors
reflected snippets of malformed JSON, and DTO transformation could strip some
unknown keys before validation. Targeted regression tests now cover status
preservation, generic parser messages, and rejection of those keys without
writing order history. Supertest needed local loopback permission in the agent
environment, and the initial host Node 22.0.0 was below the final lint toolchain's
minimum, so verification used Node 24.

## 4. What changes and controls would be required in production?

| Area                         | Existing assessment behavior                                             | Production changes and controls                                                                                                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and tenancy         | Open API with process-wide history                                       | Authenticate partners, authorize creates and reads, require tenant-scoped queries and identifiers, and verify isolation in CI.                                                                                                                                                                       |
| Abuse controls               | DTO validation and body parser size limit                                | Apply tenant rate limits, payload and portfolio bounds, request deadlines, quotas and restricted API documentation. Use TLS, dependency scanning, hardened deployment defaults and scoped secrets from a managed store.                                                                              |
| Idempotency and concurrency  | Each accepted POST creates a UUID and writes to one in-memory repository | Persist tenant-scoped idempotency keys with request hashes and original responses. Use transactional uniqueness and atomic cash or position reservations. Use shared persistence across replicas and stable cursor pagination for changing history.                                                  |
| Durable history and audits   | In-memory snapshots with lookups and pagination                          | Store immutable instruction, quote and schedule snapshots with indexed queries, backups, tested recovery and retention controls. Record actor, tenant, request ID, timestamps and state changes in an append-only audit trail.                                                                       |
| Quotes and exchange calendar | Submitted or default sizing price and weekday schedule                   | Integrate reliable symbol and quote data, validate source and timestamp, define quote expiration and refresh before submission. Use venue calendars, early closes, holidays and market status. Recheck eligibility at execution time.                                                                |
| Cash, holdings and execution | Positive notional sizing and `GENERATED` status                          | Validate buying power, settled holdings, short-sale eligibility, lot sizes and account permissions. Add a durable execution lifecycle for accepted, submitted, partially filled, filled, canceled and rejected states. Integrate a broker behind clear boundaries and correlate orders and fills.    |
| Retries and reconciliation   | Synchronous creation within one process                                  | Submit through an outbox and a bounded worker with backoff, idempotent broker requests and dead-letter handling. Resolve ambiguous timeouts using broker references before retrying. Reconcile fills, balances and positions, and surface discrepancies for review.                                  |
| Operations and delivery      | Local timing logs, request IDs and health                                | Add structured metrics and tracing, alerts for latency, error rates and order state lag, and privacy-aware log retention. Use CI/CD with reproducible builds, security scans, integration tests, staged rollout and rollback. Define capacity tests and recovery objectives before scaling replicas. |

## 5. How and where were LLMs used?

The candidate supplied the assessment context and scoped each development phase.
OpenAI Codex provided substantial assistance across planning, implementation,
testing, review and documentation. It inspected the repository, wrote and edited
the implementation and tests, ran verification commands and created the phase
commits on request. This submission does not attribute manual code authorship,
review or verification to the candidate.

- In planning and Phase 1, Codex proposed the modular layout and REST contract,
  initialized NestJS and tooling, implemented configuration and global HTTP
  handling, and verified startup and health.
- In Phase 2, Codex designed and implemented largest-remainder cent allocation,
  Decimal.js share sizing, exact residual serialization, and tests for edge
  cases including a quotient near a share boundary.
- In Phase 3, Codex implemented the Luxon scheduler, injected clock,
  snapshotting repository and order service. It wrote and ran tests for
  weekend and daylight-saving boundaries, pagination, and mutation protection.
- In Phase 4, Codex implemented the versioned REST endpoints, Swagger
  schemas, request correlation and Supertest cases. It exercised the compiled
  API locally and captured example timing logs.
- In Phase 5, Codex reviewed the source and Git history, reproduced and fixed
  the HTTP boundary defects, ran the clean install, tests and live smoke checks,
  and drafted this document and the final README. The recorded measurements
  come from command output and local requests.

# Portfolio Orders API

A NestJS backend that turns a partner's model portfolio and USD amount into a
BUY or SELL instruction. Each submission supplies its own portfolio. The API
allocates the amount across stocks, sizes fractional shares using submitted or
default prices, calculates the next eligible US equity session, and serves
paginated history for the current process.

## Architecture and dependencies

```mermaid
flowchart LR
    Client --> HTTP["NestJS / Express<br/>validation, errors, timing, OpenAPI"]
    HTTP --> Orders["OrdersService"]
    Orders --> Split["splitOrder<br/>Decimal.js"]
    Orders --> Schedule["MarketScheduler<br/>Luxon"]
    Orders --> Repo["OrderRepository"]
    Repo --> Memory["InMemoryOrderRepository"]
    Config["Validated environment settings"] --> Orders
    Config --> Schedule
    Clock["Injected clock"] --> Orders
```

| Dependency                                     | Purpose                                                                    |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| Node.js, strict TypeScript, NestJS and Express | HTTP routing, module wiring and type safety                                |
| Decimal.js                                     | Decimal arithmetic, whole-cent allocation and share increment sizing       |
| Luxon                                          | Market-local session dates, daylight saving transitions and UTC conversion |
| class-validator and class-transformer          | Nested DTO validation and explicit query parameter parsing                 |
| dotenv                                         | Optional local environment settings                                        |
| NestJS Swagger                                 | OpenAPI schemas and interactive examples                                   |
| Jest, ts-jest and Supertest                    | TypeScript unit tests and HTTP integration tests                           |
| ESLint and Prettier                            | Type-aware linting and consistent formatting                               |

```text
src/
  common/http/           Validation, error responses, timing and OpenAPI
  config/                Startup settings and validation
  health/                Liveness endpoint
  orders/
    application/         Use cases and repository contract
    domain/              Allocation, scheduling and order models
    http/                Public routes and DTOs
    infrastructure/      In-memory repository
test/                    Supertest integration suites
```

## Run locally

Use Node.js 22.13+ on the 22.x line or Node.js 24, with npm.

```sh
npm ci
cp .env.example .env
npm run build
npm start
```

For development with automatic rebuilds, run these commands in two terminals
after the initial build. A Node restart clears order history.

```sh
# Terminal 1
npm exec -- tsc --watch -p tsconfig.build.json

# Terminal 2
node --watch dist/main.js
```

To run the production build, compile with the full install, then start the
compiled entry point with production settings. A runtime-only deployment can
install with `npm ci --omit=dev` alongside the compiled `dist/` from the build
stage.

```sh
npm run build
NODE_ENV=production npm start
```

### Settings

Explicit environment variables override the optional `.env` file. Invalid
settings stop startup. Opening and closing times are for a same-day session.

| Variable                   | Default            | Accepted values                                                        |
| -------------------------- | ------------------ | ---------------------------------------------------------------------- |
| `PORT`                     | `3000`             | Integer 1–65535                                                        |
| `DEFAULT_STOCK_PRICE`      | `100`              | Positive USD decimal string, up to 18 integer and 24 fractional digits |
| `SHARE_QUANTITY_PRECISION` | `3`                | Integer 0–18                                                           |
| `MARKET_TIMEZONE`          | `America/New_York` | IANA timezone                                                          |
| `MARKET_OPEN_TIME`         | `09:30`            | Local time in 24-hour HH:mm format                                     |
| `MARKET_CLOSE_TIME`        | `16:00`            | Local HH:mm time later than opening                                    |

Stop the running app, then start it with `SHARE_QUANTITY_PRECISION=7 npm start`
to generate seven-place quantities. A USD 1.00 target at USD 3.00 per share
produces quantity `"0.333"`, notional `"0.999"`, and residual `"0.001"` at scale
three. At scale seven those values are `"0.3333333"`, `"0.9999999"`, and
`"0.0000001"`.

## API

| Method and path                | Success                                            |
| ------------------------------ | -------------------------------------------------- |
| `GET /health`                  | `200` with `{"status":"ok"}`                       |
| `POST /api/v1/orders`          | `201` with the instruction and a `Location` header |
| `GET /api/v1/orders`           | `200` with `items`, `total`, `limit`, and `offset` |
| `GET /api/v1/orders/:id`       | `200` with the stored instruction                  |
| `GET /docs` · `GET /docs-json` | Swagger UI and OpenAPI JSON                        |

```sh
base=http://localhost:3000
curl -fsS "$base/health"

# BUY with a partner quote for AAPL and the configured default for TSLA.
curl -i "$base/api/v1/orders" \
  -H 'Content-Type: application/json' \
  -d '{"side":"BUY","amount":"100.00","portfolio":[{"symbol":"AAPL","weight":"60","marketPrice":"185.00"},{"symbol":"TSLA","weight":"40"}]}'

# SELL by notional at a partner quote.
curl -i "$base/api/v1/orders" \
  -H 'Content-Type: application/json' \
  -d '{"side":"SELL","amount":"1.00","portfolio":[{"symbol":"AAPL","weight":"100","marketPrice":"3.00"}]}'

curl -fsS "$base/api/v1/orders?limit=10&offset=0"
# Replace <id> with the value from the create response.
curl -fsS "$base/api/v1/orders/<id>"

# Invalid allocation. Returns HTTP 422.
curl -i "$base/api/v1/orders" \
  -H 'Content-Type: application/json' \
  -d '{"side":"BUY","amount":"100.00","portfolio":[{"symbol":"AAPL","weight":"99"}]}'

curl -fsS "$base/docs-json"
```

Example BUY response with illustrative ID and timestamps, assuming a submission
at Friday close before the spring daylight saving transition.

```json
{
  "id": "9ef5d212-aa02-4ab7-8c5d-2ed7e2288aca",
  "side": "BUY",
  "currency": "USD",
  "status": "GENERATED",
  "originalPositions": [
    { "symbol": "AAPL", "allocationPercent": "60", "marketPrice": "185.00" },
    { "symbol": "TSLA", "allocationPercent": "40" }
  ],
  "requestedAmount": "100.00",
  "quantityPrecision": 3,
  "estimatedNotional": "99.94",
  "residualAmount": "0.06",
  "createdAt": "2026-03-06T21:00:00.000Z",
  "scheduledFor": "2026-03-09T13:30:00.000Z",
  "schedule": {
    "marketTimezone": "America/New_York",
    "marketOpenTime": "09:30",
    "marketCloseTime": "16:00",
    "eligibility": "NEXT_OPEN"
  },
  "lines": [
    {
      "symbol": "AAPL",
      "allocationPercent": "60",
      "targetAmount": "60.00",
      "unitPrice": "185.00",
      "priceSource": "PARTNER",
      "quantity": "0.324",
      "estimatedNotional": "59.94",
      "residualAmount": "0.06"
    },
    {
      "symbol": "TSLA",
      "allocationPercent": "40",
      "targetAmount": "40.00",
      "unitPrice": "100.00",
      "priceSource": "DEFAULT",
      "quantity": "0.400",
      "estimatedNotional": "40.00",
      "residualAmount": "0.00"
    }
  ]
}
```

An empty history returns `{"items":[],"total":0,"limit":20,"offset":0}`.
The preceding invalid allocation returns
`{"code":"ALLOCATION_SUM_INVALID","message":"Allocation percentages must sum to 100."}`.

Malformed input, unknown fields, invalid pagination, and malformed IDs return
`400`. An unknown order UUID returns `404`. Oversized request bodies return
`413`. Invalid allocation totals, duplicate symbols, and all-zero quantities
return `422`. Errors include `code`, `message`, and optional field `details`.
Completed requests log method, path, status, elapsed milliseconds, and a generated
request ID. The response includes the same ID in `X-Request-Id`.

## Calculation policy

- Use positive decimal strings for USD amounts, quoted prices, and weights.
  Amounts allow 18 integer digits and two fractional digits. Prices allow 18
  integer and 24 fractional digits. Weights allow eight fractional digits and
  must sum exactly to 100. A provided quote overrides the configured default.
- Trim and uppercase symbols before checking uniqueness. Symbol validation is
  syntactic. The API accepts an ASCII letter and up to nine alphanumeric
  characters, optionally followed by a dot or hyphen and one to five
  alphanumeric characters.
- Floor ideal targets to cents, then assign leftover cents by largest fractional
  remainder. Break ties by normalized symbol and return lines in input order.
  The targets sum to the requested amount.
- Floor quantities using integer division at the configured share scale. Compute
  notional as quantity times price and residual as target minus notional.
  Requested and target amounts display cents. Prices, notionals and residuals
  retain every significant fractional digit and display at least two places.
- Keep zero-share lines in mixed portfolios. Reject an order if every line has
  zero shares. BUY and SELL use the same positive-quantity calculation. SELL
  assumes the requested notional and carries no holdings or short-sale check.

## Scheduling and history

The default local session is Monday–Friday, 09:30 inclusive to 16:00 exclusive
in `America/New_York`. A weekday submission before open is eligible at that
day's open. An in-session submission is immediately eligible. At close, after
close, or on a weekend, eligibility moves to the next weekday open. The scheduler
advances by local calendar day and serializes UTC ISO 8601 instants. For custom
hours in a repeated local hour, the earlier instant is used. Luxon shifts
nonexistent times forward by the time change. Collapsed sessions are skipped.

The weekday model excludes holidays, early closures, exchange-specific calendars,
and trading halts. Status `GENERATED` represents a snapshot of the instruction
and its price and schedule assumptions. There is no live quote feed, execution
worker, or brokerage integration.

History lives in one process and clears on restart. The repository copies
records on writes and reads, sorts by newest timestamp with ascending ID as a
tie-breaker, and paginates with a default limit of 20 and maximum of 100.
Concurrent inserts can shift offset pages. The service has no authentication,
tenant isolation, durable audit trail, or idempotency controls. See [ANSWERS.md](ANSWERS.md)
for production requirements.

## Verification

```sh
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test -- --testPathPatterns=src/
npm test -- --testPathPatterns=test/
npm run test:cov
```

Final verification on Node.js 24.24.0 and npm 9.6.6 passed a clean `npm ci`,
build, type-check, lint, format check, 98 unit tests and 47 HTTP integration tests.
The live smoke test exercised health, BUY, SELL, lookup, history, invalid
allocation rejection, timing correlation, and restart clearing. It also
verified seven-place share precision after restart.

| Coverage scope   | Statements | Branches | Functions |  Lines |
| ---------------- | ---------: | -------: | --------: | -----: |
| All source       |     90.47% |   87.05% |    94.23% | 91.03% |
| Order domain     |     97.02% |   94.66% |      100% | 97.91% |
| Order splitting  |       100% |   97.95% |      100% |   100% |
| Market scheduler |     89.28% |   85.00% |      100% | 91.66% |

The npm production-only audit reported zero findings. The full audit reported
18 moderate development-tree findings rooted in glob and minimatch.

A small localhost measurement on macOS 15.6.1 (arm64) and Node.js 24.24.0
used one persistent HTTP connection, 20 warm-up requests and 200 sequential
two-position order creations. Client round-trip latency was **0.902 ms p50**,
**3.959 ms p95**, and **29.248 ms maximum**. The app used in-memory storage
and wrote its normal logs to a local file. These measurements describe that
single local run.

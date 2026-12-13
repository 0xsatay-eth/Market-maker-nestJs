# Portfolio Orders API

NestJS foundation for generating and storing model-portfolio order instructions.

## Setup

Use Node.js 22.13+ on the 22.x line or Node.js 24, and npm.

```sh
npm ci
cp .env.example .env
npm run build
npm start
curl -i http://localhost:3000/health
```

The health endpoint returns HTTP 200 and `{"status":"ok"}`.

## Configuration

Environment variables take precedence over the optional `.env` file. Invalid
settings stop startup with a message identifying the setting.

| Variable                   | Default            | Accepted values                                                        |
| -------------------------- | ------------------ | ---------------------------------------------------------------------- |
| `PORT`                     | `3000`             | Integer from 1 to 65535                                                |
| `DEFAULT_STOCK_PRICE`      | `100`              | Positive USD decimal string, up to 18 integer and 24 fractional digits |
| `SHARE_QUANTITY_PRECISION` | `3`                | Integer from 0 to 18                                                   |
| `MARKET_TIMEZONE`          | `America/New_York` | IANA timezone                                                          |
| `MARKET_OPEN_TIME`         | `09:30`            | Local time in 24-hour HH:mm format                                     |
| `MARKET_CLOSE_TIME`        | `16:00`            | Local HH:mm time later than opening                                    |

## Commands

| Command                | Purpose                                |
| ---------------------- | -------------------------------------- |
| `npm run build`        | Compile the app to `dist/`             |
| `npm start`            | Start the compiled app                 |
| `npm run typecheck`    | Check application and test types       |
| `npm run lint`         | Lint TypeScript                        |
| `npm run format`       | Apply Prettier formatting              |
| `npm run format:check` | Verify formatting                      |
| `npm test`             | Run Jest unit and Supertest HTTP tests |
| `npm run test:cov`     | Generate test coverage                 |

## Architecture

The modular monolith currently contains configuration in `src/config/`, shared HTTP
infrastructure in `src/common/http/`, and the health endpoint in `src/health/`.
The `src/orders/domain/` layer calculates allocations and market schedules.
The `src/orders/application/` service coordinates instruction generation and
history through a repository contract. The orders module wires the service to
validated settings, a system clock, and one in-memory repository per application.

NestJS uses the Express adapter. dotenv loads settings, class-validator and
class-transformer validate DTOs, and the exception filter returns consistent
JSON errors. Decimal.js handles financial math and Luxon handles market-local
time. Jest and Supertest cover the application. Swagger serves the HTTP contract and examples.

## HTTP API

| Method | Path                 | Success                                                      |
| ------ | -------------------- | ------------------------------------------------------------ |
| GET    | `/health`            | `200` with the application status                            |
| POST   | `/api/v1/orders`     | `201` with the generated instruction and a `Location` header |
| GET    | `/api/v1/orders`     | `200` with `items`, `total`, `limit`, and `offset`           |
| GET    | `/api/v1/orders/:id` | `200` with a stored instruction                              |
| GET    | `/docs`              | Swagger UI                                                   |
| GET    | `/docs-json`         | OpenAPI JSON document                                        |

```sh
curl -i http://localhost:3000/api/v1/orders \
  -H 'Content-Type: application/json' \
  -d '{"side":"BUY","amount":"100.00","portfolio":[{"symbol":"AAPL","weight":"60","marketPrice":"185.00"},{"symbol":"TSLA","weight":"40"}]}'

curl -sS 'http://localhost:3000/api/v1/orders?limit=10&offset=0'
curl -sS 'http://localhost:3000/api/v1/orders/<id>'
```

Use the ID from the create response for the individual lookup. For a SELL,
send `"side":"SELL"` with the same positive amount and weight rules. Omit
a position's `marketPrice` to use the configured default.

Financial request and response values are decimal strings. Invalid fields,
unknown properties, invalid pagination, and malformed UUIDs return `400`.
Portfolio rule violations such as duplicate symbols, incorrect weight totals,
and all-zero quantities return `422`. A valid UUID with no stored instruction
returns `404`. Errors have a `code`, a `message`, and optional validation
`details`. Completed requests log method, path, status, elapsed milliseconds,
and the generated ID returned in the `X-Request-Id` response header.

## Financial calculation policy

`splitOrder` accepts decimal strings for amounts, prices, and percentages. The
USD order amount must be positive with at most 18 integer and two fractional
digits. Prices must be positive with at most 18 integer and 24 fractional digits.
A supplied market price takes precedence over the configured price. Positive
allocation percentages allow up to eight fractional digits and must sum exactly
to 100. Symbols are trimmed and uppercased, then checked for duplicates. The
accepted syntax is an ASCII letter followed by up to nine letters or digits,
optionally followed by a dot or hyphen and one to five letters or digits.
Symbol validation is syntactic.

1. Floor each ideal target to whole cents. Award leftover cents by decreasing
   fractional-cent remainder, breaking ties by ascending normalized symbol.
   Return lines in the submitted order.
2. Use integer division to find the largest whole number of share increments
   whose cost fits the target. Quantity strings have exactly the configured
   number of decimal places, from zero to 18.
3. Multiply quantity by unit price to calculate the exact estimated executable
   notional. Subtract it from target to obtain the residual. Target and requested
   amounts display two decimals. Prices, notionals, and residuals display at least
   two decimals and preserve every significant fractional digit, including
   fractions of a cent. Totals reconcile from the values returned in each line.

A mixed result retains zero-share lines with their target and residual. An
all-zero result raises `NO_EXECUTABLE_QUANTITY`. BUY and SELL use the same
positive-quantity sizing rules and carry the submitted side.

For USD 100.00 at 60/40 and USD 100.00 per share, AAPL receives USD 60.00
for 0.600 shares and TSLA receives USD 40.00 for 0.400 shares. At three
decimals, a USD 1.00 target and USD 3.00 per share produces 0.333 shares,
USD 0.999 estimated notional, and USD 0.001 residual.

## Market scheduling and order history

The default market session runs Monday through Friday in `America/New_York`,
from 09:30 inclusive to 16:00 exclusive. During the session an instruction is
eligible immediately. Before opening, it is eligible at that day's open.
At or after closing or on a weekend, it is eligible at the next weekday's
open. The scheduler uses the configured timezone and session hours, advances by
local calendar days across daylight saving transitions, and returns UTC ISO 8601
timestamps. For custom hours in a repeated local hour it uses the earlier
instant. Luxon shifts nonexistent local times forward by the time change. A
session whose adjusted opening is at or after its closing is skipped.

Public holidays, exchange-specific calendars, early closures, and trading halts
are outside the weekday model. Stored status is always `GENERATED`; eligibility
is a schedule captured at creation. Brokerage execution and fills are outside
the assessment.

Each instruction snapshots the submitted portfolio, effective prices, quantities,
precision, and schedule. History is process-local and starts empty on restart.
The repository copies records on writes and reads. Pages sort newest first by
creation time and break timestamp ties by ascending ID. The default page is
20 records at offset zero, with a maximum limit of 100. Pages report the total
at each read; new orders between requests can shift offset-based pages.

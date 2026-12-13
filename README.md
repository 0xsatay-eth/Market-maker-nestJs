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
The `src/orders/domain/` layer contains the standalone allocation and share sizing
engine. Future phases will add market scheduling, order use cases, and in-memory
persistence within the orders feature.

NestJS uses the Express adapter. dotenv loads local settings, class-validator
and class-transformer validate request DTOs, and the global exception filter
returns a consistent JSON error envelope. Decimal.js handles allocation, share sizing, and price validation. Luxon validates
the market timezone and will support scheduling. NestJS Swagger is
installed for the later API documentation phase. Jest and Supertest cover the
foundation.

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

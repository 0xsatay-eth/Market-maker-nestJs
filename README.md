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

| Variable                   | Default            | Accepted values                     |
| -------------------------- | ------------------ | ----------------------------------- |
| `PORT`                     | `3000`             | Integer from 1 to 65535             |
| `DEFAULT_STOCK_PRICE`      | `100`              | Positive USD decimal string         |
| `SHARE_QUANTITY_PRECISION` | `3`                | Integer from 0 to 18                |
| `MARKET_TIMEZONE`          | `America/New_York` | IANA timezone                       |
| `MARKET_OPEN_TIME`         | `09:30`            | Local time in 24-hour HH:mm format  |
| `MARKET_CLOSE_TIME`        | `16:00`            | Local HH:mm time later than opening |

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
The planned `src/orders/` feature will contain the order use cases, with allocation
and market scheduling in its domain layer and in-memory persistence in its
infrastructure layer.

NestJS uses the Express adapter. dotenv loads local settings, class-validator
and class-transformer validate request DTOs, and the global exception filter
returns a consistent JSON error envelope. Decimal.js and Luxon validate price and
timezone settings and will support allocation and scheduling. NestJS Swagger is
installed for the later API documentation phase. Jest and Supertest cover the
foundation.

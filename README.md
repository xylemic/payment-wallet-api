# Payment Wallet API

A backend REST API simulating a digital payment wallet. Built with Node.js, Express, and PostgreSQL. Covers real fintech engineering patterns including atomic database transactions, row-level locking, deadlock prevention, idempotency, and rate limiting.

---

## Tech Stack

Node.js, Express, PostgreSQL (Neon), JSON Web Tokens, bcryptjs, express-rate-limit

---

## Architecture

The project follows a strict layered architecture carried across all modules.

Controllers handle only the request and response cycle. They contain no business logic, no try/catch blocks, and no direct database access. They call a service, then call the success helper.

Services contain all business logic and database queries. They throw errors with a statusCode property, which the central error handler picks up and formats into a response.

Middleware handles cross-cutting concerns: JWT verification, input validation, rate limiting, and idempotency checks.

Utils provide shared helpers: asyncHandler wraps every controller function so errors propagate to the central handler without try/catch boilerplate, the success helper ensures a consistent response shape, and generateReference produces cryptographically random transaction references.

Error flow: throw error → asyncHandler → errorHandler → response

---

## Project Structure

```
payment-wallet-api/
├── src/
│   ├── config/
│   │   └── db.js
│   ├── controllers/
│   │   ├── auth.controller.js
│   │   └── wallet.controller.js
│   ├── services/
│   │   ├── auth.service.js
│   │   └── wallet.service.js
│   ├── middleware/
│   │   ├── auth.middleware.js
│   │   ├── error.middleware.js
│   │   ├── validate.middleware.js
│   │   ├── rateLimiter.middleware.js
│   │   └── idempotency.middleware.js
│   ├── routes/
│   │   ├── auth.routes.js
│   │   └── wallet.routes.js
│   ├── utils/
│   │   ├── asyncHandler.js
│   │   ├── response.js
│   │   └── generateReference.js
│   └── app.js
├── .env
└── server.js
```

---

## Database Schema

Four tables underpin the system.

The users table stores registered accounts with hashed passwords.

The wallets table holds one wallet per user, enforced by a UNIQUE constraint on user_id. The balance column uses NUMERIC(15,2) rather than FLOAT to avoid floating-point precision errors with money. A CHECK constraint prevents the balance from ever going negative at the database level, acting as a last line of defense regardless of application logic.

The transactions table is an append-only ledger. Every balance change, whether a deposit or either side of a transfer, is recorded as a row before the operation is considered complete. The balance_after column records the wallet balance immediately after the transaction, making it possible to reconstruct the full balance history at any point in time. A reference column links the two sides of a transfer: the debit row and the credit row share the same reference value.

The idempotency_keys table stores the reference and full response of every completed transfer. On retry, the server returns the stored response rather than processing the transfer again.

```sql
CREATE TABLE users (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(100)        NOT NULL,
  email      VARCHAR(150) UNIQUE NOT NULL,
  password   TEXT                NOT NULL,
  created_at TIMESTAMPTZ         DEFAULT NOW()
);

CREATE TABLE wallets (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  balance    NUMERIC(15,2)  NOT NULL DEFAULT 0.00,
  currency   VARCHAR(10)    NOT NULL DEFAULT 'NGN',
  created_at TIMESTAMPTZ    DEFAULT NOW(),
  CONSTRAINT positive_balance CHECK (balance >= 0)
);

CREATE TYPE transaction_type AS ENUM (
  'deposit',
  'transfer_debit',
  'transfer_credit'
);

CREATE TABLE transactions (
  id            SERIAL PRIMARY KEY,
  wallet_id     INTEGER           NOT NULL REFERENCES wallets(id),
  type          transaction_type  NOT NULL,
  amount        NUMERIC(15,2)     NOT NULL CHECK (amount > 0),
  balance_after NUMERIC(15,2)     NOT NULL,
  reference     VARCHAR(100)      NOT NULL,
  description   TEXT,
  created_at    TIMESTAMPTZ       DEFAULT NOW()
);

CREATE TABLE idempotency_keys (
  id         SERIAL PRIMARY KEY,
  key        VARCHAR(100) UNIQUE NOT NULL,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  response   JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## API Reference

### Auth

```
POST /api/auth/register
POST /api/auth/login
```

Both routes are rate-limited to 10 requests per 15 minutes per IP.

Register accepts name, email, and password. On success it returns the user object and a JWT. A wallet is created automatically in the same database transaction as the user, so a user without a wallet can never exist.

Login accepts email and password. On success it returns the user object and a JWT. Both wrong email and wrong password return the same error message to prevent information leakage.

### Wallet

All wallet routes require a Bearer token in the Authorization header.

```
GET  /api/wallet
POST /api/wallet/deposit
POST /api/wallet/transfer
GET  /api/wallet/transactions
```

GET /api/wallet returns the wallet details joined with the user's name and email.

POST /api/wallet/deposit accepts amount and an optional description. The wallet row is locked with SELECT FOR UPDATE before the balance is read, preventing race conditions when concurrent deposits arrive for the same wallet.

POST /api/wallet/transfer accepts recipient_email, amount, and an optional description. It is rate-limited to 5 requests per minute. It requires an Idempotency-Key header. Both wallet rows are locked in ascending user_id order before any balance is read, which prevents deadlocks when two transfers between the same pair of wallets arrive simultaneously. The debit and credit rows are inserted under the same reference value. The idempotency key and full response are saved inside the same database transaction, so they are atomically committed or rolled back together.

GET /api/wallet/transactions returns paginated transaction history. Accepts page, limit, and type as query parameters. type filters by deposit, transfer_debit, or transfer_credit.

---

## Key Engineering Concepts

### Atomic database transactions

Every operation that touches more than one row uses an explicit transaction: BEGIN, all queries on the same client connection, then COMMIT on success or ROLLBACK on failure. The connection is always released in a finally block. This guarantees that a deposit never updates the balance without logging the transaction row, and a transfer never debits one wallet without crediting the other.

### Row-level locking

SELECT FOR UPDATE locks the selected rows for the duration of the transaction. Any other transaction that tries to read those rows with FOR UPDATE must wait. This prevents two concurrent deposits from both reading the same balance, computing independent new balances, and overwriting each other.

### Deadlock prevention

A transfer locks two wallet rows. If two concurrent transfers involve the same pair of wallets in opposite directions, and each locks its sender's wallet first, they will wait for each other forever. This is a deadlock. The solution is to always acquire locks in the same order: both transfers sort wallet IDs ascending and lock them in that order, so they can never form a cycle.

### Idempotency

A client that does not receive a response (due to a timeout or network failure) cannot know whether the server processed the request or not. Without idempotency, retrying would cause a second transfer. With idempotency, the client sends a unique key with every transfer request. The server checks whether it has seen the key before processing. If the key exists, it returns the stored response. If not, it processes the transfer and saves the key and response together in the same transaction. The client can safely retry any number of times.

---

## Environment Variables

```
PORT=5000
DATABASE_URL=your_neon_connection_string
JWT_SECRET=your_jwt_secret
NODE_ENV=development
```

In production, set NODE_ENV to production. Internal error messages are hidden from API responses and logged server-side only.

---

## Getting Started

```bash
npm install
npm run dev
```

---

## Example Transfer Request

```http
POST /api/wallet/transfer
Authorization: Bearer <token>
Idempotency-Key: <unique-key>
Content-Type: application/json

{
  "recipient_email": "bob@example.com",
  "amount": 5000,
  "description": "Payment for services"
}
```

# PayTrack

A full-stack microservices digital wallet, UPI payment, and personal finance platform built with **Spring Boot 3.5**, **Spring Cloud 2025**, and **React 19 / TanStack Start**.

## Features

- **Authentication, KYC & Security**
  - JWT access & refresh tokens with role-based access control (`ROLE_CUSTOMER`, `ROLE_ADMIN`) enforced at the API Gateway and downstream services.
  - Identity KYC submission and admin approval workflow unlocking wallet top-ups and UPI payments.
  - Configurable 4- or 6-digit Wallet MPIN with Redis-backed attempt tracking and temporary lockout.
  - Password reset flow sending reset links via SMTP (configurable frontend reset URL).
- **Digital Wallet & UPI Payments**
  - Event-driven wallet provisioning on registration and double-entry wallet ledger statements.
  - Wallet top-up flow, instant P2P `@paytrack` transfers, mobile recharge, and utility bill payments with `Idempotency-Key` support.
  - **My PayTrack QR** generator (open or fixed-amount `upi://pay?...` codes with SVG download) and **Pay QR** with live browser camera scanning (`jsQR`), QR image upload decoding, and manual link fallback.
- **Expense Tracking, Splits & Smart Budgets**
  - Automatic expense recording from RabbitMQ `payment.completed` events plus manual expense management.
  - Custom keyword auto-categorization rules, bill splitting across `@paytrack` users, and interactive category/monthly trend charts.
  - Monthly category spending limits with configurable warning thresholds (default **85%**) and **100%** exceeded alerts.
- **Notifications & Email Reminders**
  - Dedicated `notification-service` consuming RabbitMQ events to populate the in-app notification feed and send budget threshold reminder emails when enabled in user preferences.
- **Admin Governance**
  - Dedicated admin workspace for KYC review queues, user status governance, transaction auditing/filtering, and service health monitoring.

---

## Architecture

All external client traffic enters through the Spring Cloud API Gateway (`8089`), which validates JWTs, propagates user identity headers and an internal gateway secret, and deduplicates CORS headers. Internal microservices are isolated on the Docker network and discover each other via Eureka (`8761`), communicate synchronously where required over REST/OpenFeign, and exchange domain events asynchronously via RabbitMQ.

```mermaid
flowchart LR
    UI["Frontend (React + TanStack Start)"] --> GW["API Gateway (:8089)"]
    GW --> AUTH["auth-service (:8081)"]
    GW --> WALLET["wallet-service (:8082)"]
    GW --> TXN["transaction-service (:8083)"]
    GW --> EXP["expense-service (:8084)"]
    GW --> NOTIF["notification-service (:8085)"]

    EUREKA["eureka-service (:8761)"] -. Service Discovery .-> GW
    AUTH --- DB1[(MySQL :3307)]
    WALLET --- DB2[(MySQL :3308)]
    TXN --- DB3[(MySQL :3309)]
    EXP --- DB4[(MySQL :3310)]
    NOTIF --- DB5[(MySQL :3311)]

    AUTH <--> REDIS[(Redis :6379)]
    TXN <--> REDIS
    AUTH --> MQ[[RabbitMQ :5672]]
    TXN --> MQ
    EXP --> MQ
    MQ --> WALLET
    MQ --> EXP
    MQ --> NOTIF
```

---

## Tech Stack

- **Backend:** Java 17, Spring Boot 3.5.5, Spring Cloud 2025.0.0 (Gateway, Netflix Eureka, OpenFeign, Resilience4j), Spring Security, Spring Data JPA, Flyway, MapStruct, SpringDoc OpenAPI, Spring Mail
- **Frontend:** React 19, TypeScript, TanStack Start, TanStack Router, TanStack Query, Tailwind CSS v4, Radix UI, Recharts, jsQR, Vite 8, Vitest
- **Data & Messaging:** MySQL 8.0 (database-per-service), Redis 7, RabbitMQ 3
- **Containers:** Docker & Docker Compose, Nginx

---

## Services & Ports

| Component | Port (Host) | Purpose |
|---|---|---|
| `frontend` | `3000` | Web UI (Nginx / TanStack Start) |
| `api-gateway-service` | `8089` | Central API entry point, JWT auth & routing |
| `eureka-service` | `8761` | Service registry dashboard |
| `auth-service` | Internal (`8081`) | Auth, JWTs, profiles, KYC, MPIN, password resets |
| `wallet-service` | Internal (`8082`) | Wallets, top-ups, ledger balances |
| `transaction-service` | Internal (`8083`) | P2P transfers, QR pay/generate, recharge, bills |
| `expense-service` | Internal (`8084`) | Expenses, rules, analytics, splits, category budgets |
| `notification-service` | Internal (`8085`) | In-app notifications, preferences, budget alert emails |
| `mysql-auth` .. `mysql-notification` | `3307`–`3311` | Isolated MySQL 8 schemas per service |
| `redis` | `6379` | Token/OTP/MPIN attempt & cache store |
| `rabbitmq` | `5672`, `15672` | Event broker & Management UI (`15672`) |

---

## Project Structure

```text
PayTrack/
├── backend/
│   ├── eureka-service/          # Service discovery server
│   ├── api-gateway-service/     # Spring Cloud Gateway + JWT & CORS filters
│   ├── auth-service/            # Authentication, KYC, MPIN & reset emails
│   ├── wallet-service/          # Wallet balances & ledger statements
│   ├── transaction-service/     # P2P, QR, recharge & bill payments
│   ├── expense-service/         # Expenses, rules, splits & monthly budgets
│   ├── notification-service/    # In-app notifications & budget email alerts
│   └── pom.xml                  # Backend Maven aggregator
├── frontend/
│   ├── src/
│   │   ├── components/          # UI dialogs, charts, budgets, QR scanner
│   │   ├── lib/                 # API client, QR codec, validation & queries
│   │   └── routes/              # TanStack Router pages & layouts
│   ├── package.json
│   └── vite.config.ts
├── docker/
│   └── .env.example             # Sample environment template
├── docker-compose.yml           # Full multi-container orchestration
├── pom.xml                      # Root Maven parent
└── README.md
```

---

## Quick Start (Docker Compose)

### Prerequisites

- Docker & Docker Compose
- *(Optional for local non-Docker dev)* Java 17, Maven 3.9+, Node.js 20+

### 1. Run the Full Stack

From the repository root:

```bash
docker compose up -d --build
```

Once containers are healthy:

- **Web App:** `http://localhost:3000`
- **API Gateway:** `http://localhost:8089`
- **Eureka Dashboard:** `http://localhost:8761`
- **RabbitMQ Management:** `http://localhost:15672`

---

## Local Development & Testing

### Frontend (`frontend/`)

```bash
cd frontend
npm install
npm run dev       # Starts Vite dev server with /api proxy to http://localhost:8089
```

Useful frontend checks:

```bash
npx tsc --noEmit
npm test
npm run build
```

### Backend (`backend/`)

Run tests across backend services:

```bash
mvn -f backend/pom.xml test
```

Or run an individual service's tests (for example, `auth-service`):

```bash
cd backend/auth-service
./mvnw test
```

---

## Optional Environment Variables

Create a gitignored `.env` file in the repository root (see [docker/.env.example](docker/.env.example) and [frontend/.env.example](frontend/.env.example)) when configuring SMTP emails, custom frontend origins, or separate frontend hosting:

| Variable | Scope | Description |
|---|---|---|
| `SPRING_MAIL_HOST` | `auth`, `notification` | SMTP host (e.g., `smtp.gmail.com`) |
| `SPRING_MAIL_PORT` | `auth`, `notification` | SMTP port (e.g., `587`) |
| `SPRING_MAIL_USERNAME` | `auth`, `notification` | Sender email address for password resets & budget alerts |
| `SPRING_MAIL_PASSWORD` | `auth`, `notification` | SMTP app password |
| `PAYTRACK_FRONTEND_URL` | `auth`, `notification` | Public frontend base URL used in reset/budget email links |
| `PAYTRACK_ADMIN_PASSWORD` | `auth` | Password override for the seeded admin account |
| `VITE_API_GATEWAY_URL` | `frontend` (dev) | Gateway target for Vite dev server `/api` proxy (`http://localhost:8089`) |
| `VITE_API_BASE_URL` | `frontend` (build) | Optional public Gateway origin when frontend and backend are hosted separately |
| `NITRO_PRESET` | `frontend` (build) | Set to `vercel` when deploying the frontend to Vercel |

---

## License

MIT

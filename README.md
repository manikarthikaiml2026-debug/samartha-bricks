# SmartBrick ERP

Full-stack cement brick manufacturing ERP built with **React (Vite)**, **Node.js (Express)**, and **MongoDB (Mongoose)**, implementing the SmartBrick ERP v10–v15 business rules and designed mobile-first for future Android/iOS conversion via Capacitor or PWA.

## Project Structure

- `server/` — Node.js + Express REST API, Mongoose models, Decimal (`ROUND_HALF_UP`) accounting services, ACID transaction wrapper, and integration tests.
- `client/` — Responsive React frontend (`vite`) with PWA manifest and configurable `VITE_API_URL`.

## Setup & Running Locally

### 1. Configure MongoDB Atlas (or Local MongoDB)

Edit `server/.env` and set `MONGODB_URI` to your MongoDB Atlas connection string:

```env
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/smartbrick_erp_prod?retryWrites=true&w=majority
JWT_SECRET=change-this-to-a-long-random-secret-in-production
ADMIN_NAME=Admin
ADMIN_EMAIL=admin@smartbrick.com
ADMIN_PASSWORD=Admin@12345
CLIENT_ORIGIN=http://localhost:5173
```

### 2. Start Backend API

```powershell
cd server
npm.cmd run dev
```

### 3. Start React Frontend

```powershell
cd client
npm.cmd run dev
```

Open `http://localhost:5173` and sign in with the seeded Admin account (`admin@smartbrick.com` / `Admin@12345`, then update your password in **Settings & Opening**).

## Verification

- Backend unit & integration tests (using `MongoMemoryReplSet` with multi-document transactions):
  ```powershell
  cd server
  npm.cmd test
  ```
- Frontend production build:
  ```powershell
  cd client
  npm.cmd run build
  ```

## Converting to Mobile App Later (Capacitor)

1. Point `client/.env` (`VITE_API_URL`) to your deployed HTTPS backend URL.
2. Build `client` (`npm.cmd run build`).
3. Install `@capacitor/core` and `@capacitor/cli`, run `npx cap init` with `webDir: "dist"`, and `npx cap add android` / `ios`.

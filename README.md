# Samartha Bricks ERP

Full-stack cement brick manufacturing ERP built with **React (Vite)** in `client/` and **Node.js (Express) + MongoDB (Mongoose)** in `server/`. All configuration, `package.json`, `vercel.json`, and `.env` files live strictly inside `client/` and `server/` so they deploy as **two separate Vercel projects**.

## Folder Structure

- `server/` — Backend API (`package.json`, `vercel.json`, `api/index.js`, `.env`, `.env.example`, `src/`, `tests/`)
- `client/` — React Frontend (`package.json`, `vercel.json`, `.env`, `.env.example`, `src/`, `public/`)

## Deploying Separately on Vercel

### 1. Deploy Backend (`server/`)
1. Import this repo in Vercel and set **Root Directory** to `server`.
2. Add Environment Variables in Vercel (matching `server/.env.example`):
   - `MONGODB_URI` — your MongoDB Atlas connection string
   - `JWT_SECRET` — strong random secret
   - `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
   - `CLIENT_ORIGIN` — your deployed frontend URL (e.g. `https://samartha-bricks.vercel.app`)
3. Deploy — note your backend URL (e.g. `https://samartha-bricks-api.vercel.app`).

### 2. Deploy Frontend (`client/`)
1. Import this repo as a second Vercel project and set **Root Directory** to `client`.
2. Add Environment Variable in Vercel (or edit `client/.env` before deploying):
   - `VITE_API_URL=https://samartha-bricks-api.vercel.app/api`
3. Deploy — then add the resulting frontend URL to `CLIENT_ORIGIN` in the backend Vercel project (and redeploy backend if changed).

## Running Locally

- **Backend:** `cd server; npm.cmd run dev:local` (or `npm.cmd run dev` with MongoDB Atlas in `server/.env`)
- **Frontend:** `cd client; npm.cmd run dev` (uses `VITE_API_URL=/api` in `client/.env`)
- **Tests:** `cd server; npm.cmd test`
- **Build:** `cd client; npm.cmd run build`

# Smart Food Waste Management System

A minimal full-stack web application built with **Node.js**, **Express**, **MongoDB (Mongoose)**, and **React 18** for tracking daily canteen food preparation, student party pre-orders, NGO leftover claims, and food waste reporting across desktop and mobile screens.

## Folder Structure

```text
R:\Full_Stack\smart-food-waste\
├── package.json
├── server.js
├── REPORT.md
├── README.md
└── public\
    ├── index.html
    ├── styles.css
    └── app.js
```

## Prerequisites

- **Node.js** (LTS recommended; Express 4, Mongoose 8, CORS 2)
- **MongoDB Server** running locally on `127.0.0.1:27017` **or** a MongoDB Atlas connection URI
- **MongoDB Compass** (optional GUI for inspecting `smart_food_waste`)

## Pin-to-Pin Setup

1. Open PowerShell and navigate to the project directory:
   ```powershell
   cd R:\Full_Stack\smart-food-waste
   ```
2. Install dependencies:
   ```powershell
   npm install
   ```
   *(If `package.json` is missing, run `npm init -y` followed by `npm install express mongoose cors`.)*
3. Configure environment variables (optional for local development, required for production):
   ```powershell
   $env:MONGO_URI="mongodb://127.0.0.1:27017/smart_food_waste"
   $env:AUTH_SECRET="replace-with-a-strong-random-secret"
   $env:PORT="3000"
   ```
4. Verify backend syntax:
   ```powershell
   node -c server.js
   ```
5. Start the server:
   ```powershell
   npm start
   ```
6. Open `http://localhost:3000` in your browser (use `Ctrl + F5` after CSS changes).

## Role Access Summary

| Role | Allowed Tabs | Core Capabilities |
| :--- | :--- | :--- |
| **Canteen Manager** (`canteen` / `admin`) | `canteen`, `student`, `ngo`, `report` | Add/edit/delete food logs, mark waste, approve/reject/fulfill pre-orders, filter & export CSV |
| **Student** (`student`) | `student`, `report` | Submit party pre-orders, cancel own `Pending` pre-orders, view reports |
| **NGO Partner** (`ngo`) | `ngo`, `report` | Atomically claim available leftovers, mark `Picked Up`, release claims, view reports |

## API Endpoints

| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/signup` | Public | Register a `student`, `canteen`, or `ngo` user; returns `user` and `token` |
| `POST` | `/api/auth/login` | Public | Authenticate user (supports legacy SHA-256 auto-migration to `scrypt`) |
| `GET` | `/api/food` | Auth | List food entries (optional `?date=YYYY-MM-DD`) |
| `POST` | `/api/food` | `canteen`, `admin` | Add a daily food entry |
| `PATCH` | `/api/food/:id` | `canteen`, `admin` | Edit item, meal, remaining/wasted quantity, or mark `Wasted` |
| `DELETE` | `/api/food/:id` | `canteen`, `admin` | Delete a food entry |
| `POST` | `/api/food/:id/claim` | `ngo`, `admin` | Atomically claim available leftover food |
| `POST` | `/api/food/:id/pickup` | `ngo`, `admin` | Mark claimed food as `Picked Up` |
| `POST` | `/api/food/:id/release` | `ngo`, `admin` | Release a claim back to `Available` |
| `GET` | `/api/preorders` | Auth | List student party pre-orders |
| `POST` | `/api/preorders` | `student`, `admin` | Create a party pre-order |
| `PATCH` | `/api/preorders/:id` | Auth (owner/manager) | Set `Cancelled` (owner/manager) or `Approved` / `Rejected` / `Fulfilled` (manager) |
| `GET` | `/api/report` | Auth | Aggregated summary and daily breakdown (optional `?from=&to=`) |

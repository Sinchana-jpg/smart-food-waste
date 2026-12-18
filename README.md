### 1. `REPORT.md`

```markdown
# Project Report: Smart Food Waste Management System

- **Project Path:** `R:\Full_Stack\smart-food-waste`
- **Stack:** Node.js, Express, MongoDB (Mongoose), React 18 (via CDN + Babel Standalone), Vanilla CSS (Google Material palette)
- **Date:** December 18, 2026

## 1. Executive Summary
The Smart Food Waste Management System tracks daily food prepared in a campus/institutional canteen, enables students to pre-order food for events/parties, allows NGOs to claim and confirm pickup of leftover food, and computes daily reports separating **Consumed**, **Saved by NGO**, and **Wasted** quantities with CSV export.

## 2. System Architecture
- **Frontend (`public/`):**
  - `index.html`: Loads `styles.css`, React 18 UMD, ReactDOM 18 UMD, Babel Standalone, and `app.js`.
  - `styles.css`: Responsive Google-inspired minimal design system (`#f8f9fa` surface, `#dadce0` borders, `#1a73e8` primary actions, `#1e8e3e` availability badges).
  - `app.js`: Single-page React app implementing role-aware navigation, authentication screen, Canteen Manager console, Student Pre-Order portal, NGO Claim/Pickup console, and Date-Filtered Report view.
- **Backend (`server.js`):**
  - Express HTTP server serving static assets from `public/` and JSON REST APIs under `/api/*`.
  - Database readiness middleware returns `503` when Mongoose `readyState !== 1` to avoid 10-second buffering timeouts.
  - Authentication uses salted `crypto.scryptSync` + `timingSafeEqual` (with one-time legacy SHA-256 auto-migration on login) and HMAC-SHA256 signed Bearer tokens (`AUTH_SECRET`).
- **Database (MongoDB):**
  - Collections: `users`, `foods`, `preorders`.

## 3. Role & Workflow Matrix
| Role | Allowed Tabs | Key Actions | API Enforcement |
| :--- | :--- | :--- | :--- |
| **Canteen Manager (`canteen` / `admin`)** | `canteen`, `student`, `ngo`, `report` | Add food logs, edit remaining/wasted qty, mark wasted, delete entries, approve/reject/fulfill pre-orders, filter & export CSV | `requireAuth`, `requireRole('canteen', 'admin')` |
| **Student (`student`)** | `student`, `report` | Submit party pre-orders, cancel own `Pending` pre-orders, view reports | `requireAuth`, `requireRole('student', 'admin')` |
| **NGO Partner (`ngo`)** | `ngo`, `report` | Atomic claim of available leftovers, mark `Picked Up`, release claim (`Release`), view reports | `requireAuth`, `requireRole('ngo', 'admin')` |

## 4. Reporting Logic
For each `Food` record:
- `saved`: `remainingQty` when `status` is `Claimed` or `Picked Up`, else `0`.
- `wasted`: `Math.max(wastedQty, remainingQty)` when `status === 'Wasted'`, else `wastedQty`.
- `consumed`: `Math.max(0, preparedQty - remainingQty - wasted)`.
- `wastePercent`: `(totalWasted / totalPrepared) * 100` (formatted to 1 decimal place).
- CSV export prefixes formula-trigger characters (`=`, `+`, `-`, `@`, `\t`, `\r`) with `'` and quotes fields.

## 5. Issues Encountered & Resolutions
1. **`ReferenceError: mongoose is not defined` / `app is not defined` / duplicate `crypto`:** Caused by partial copy-pastes; resolved by consolidating a clean `server.js` and verifying syntax with `node -c server.js`.
2. **JSX in `server.js` (`SyntaxError: Unexpected token '<'`):** Frontend JSX was placed in `server.js`; separated backend JS (`server.js`) and React JSX (`public/app.js`).
3. **`Operation users.findOne() buffering timed out`:** MongoDB server was not running/reachable; added `/api` `503` guard and verified MongoDB service / `MONGO_URI`.
4. **`npm error ENOENT` from `R:\Full_Stack`:** Ran `npm start` one directory above `package.json`; fixed by `cd R:\Full_Stack\smart-food-waste`.
5. **Login failure after `scrypt` upgrade:** Old SHA-256 accounts lacked `salt:hash`; added `verifyLegacySha256` with automatic migration to `scrypt` on successful login.

## 6. Known Limitations & Next Steps
- Current `AUTH_SECRET` defaults to a dev fallback; set a strong secret in production.
- Add token revocation/logout endpoint, server-side rate limiting, and automated integration tests.

```

---

### 2. `README.md`

```markdown
# Smart Food Waste Management System

A minimal full-stack web application (Node.js, Express, MongoDB, React) for managing daily canteen food preparation, student party pre-orders, NGO leftover claims, and waste reporting on both desktop and mobile screens.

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

* **Node.js** (LTS recommended; tested with Express 4, Mongoose 8, CORS 2)
* **MongoDB Server** running locally on `127.0.0.1:27017` **or** a MongoDB Atlas connection URI
* **MongoDB Compass** (optional GUI to inspect `smart_food_waste`)

## Pin-to-Pin Setup

1. Open PowerShell and navigate to the project folder:
```powershell
cd R:\Full_Stack\smart-food-waste

```


2. Install dependencies:
```powershell
npm install

```


*(If `package.json` is missing: `npm init -y` then `npm install express mongoose cors`.)*
3. Configure environment variables (optional for local dev, required for production):
```powershell
$env:MONGO_URI="mongodb://127.0.0.1:27017/smart_food_waste"
$env:AUTH_SECRET="replace-with-a-strong-random-secret"
$env:PORT="3000"

```


4. Check backend syntax:
```powershell
node -c server.js

```


5. Start the server:
```powershell
npm start

```


6. Open `http://localhost:3000` in your browser (use `Ctrl + F5` after CSS updates).

## API Endpoints

| Method | Endpoint | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | Public | Register `student`, `canteen`, or `ngo` user; returns `user` + `token` |
| `POST` | `/api/auth/login` | Public | Authenticate (supports legacy SHA-256 auto-migration to `scrypt`) |
| `GET` | `/api/food` | Auth | List food entries (optional `?date=YYYY-MM-DD`) |
| `POST` | `/api/food` | `canteen`, `admin` | Add daily food entry |
| `PATCH` | `/api/food/:id` | `canteen`, `admin` | Edit item, meal, remaining/wasted qty, or mark `Wasted` |
| `DELETE` | `/api/food/:id` | `canteen`, `admin` | Delete food entry |
| `POST` | `/api/food/:id/claim` | `ngo`, `admin` | Atomically claim available leftover food |
| `POST` | `/api/food/:id/pickup` | `ngo`, `admin` | Mark claimed food as `Picked Up` |
| `POST` | `/api/food/:id/release` | `ngo`, `admin` | Release a claim back to `Available` |
| `GET` | `/api/preorders` | Auth | List student party pre-orders |
| `POST` | `/api/preorders` | `student`, `admin` | Create a party pre-order |
| `PATCH` | `/api/preorders/:id` | Auth (owner/manager) | `Cancelled` (owner/manager) or `Approved` / `Rejected` / `Fulfilled` (manager) |
| `GET` | `/api/report` | Auth | Aggregated summary + daily breakdown (optional `?from=&to=`) |

```

```
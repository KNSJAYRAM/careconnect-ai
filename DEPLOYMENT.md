# CareConnect AI – Deployment & Architecture Notes

## 1. Docker Containerized Deployment (Full Stack)

Run the frontend (Nginx), backend (Express), and MongoDB together:

```bash
# Optional: set JWT_SECRET and AI_API_KEY in shell or root .env
docker compose up --build -d
```

- Frontend SPA: `http://localhost:3000` (Nginx proxies `/api` and `/uploads` to `server:5000`)
- Backend API Health: `http://localhost:5000/api/health`
- MongoDB: `mongodb://localhost:27017/careconnect_ai`

---

## 2. Cloud PaaS Deployment (Render / Railway + Vercel / Netlify)

### Backend (`server/`)
- **Build Command:** `npm install`
- **Start Command:** `npm start` (`node server.js`)
- **Required Environment Variables:**
  - `NODE_ENV=production`
  - `PORT=5000` (or platform-injected `PORT`)
  - `MONGODB_URI=<MongoDB Atlas Connection String>`
  - `USE_IN_MEMORY_DB=false`
  - `JWT_SECRET=<min-32-char cryptographic secret>`
  - `JWT_PREVIOUS_SECRET=<optional previous secret for zero-downtime key rotation>`
  - `CORS_ORIGIN=https://<your-frontend-domain>`
  - `AI_API_KEY=<optional Gemini API key>`
- `server/server.js` configures `app.set('trust proxy', 1)` for reverse proxies, exposes `GET /api/health`, and handles `SIGTERM`/`SIGINT` graceful shutdown.

### Frontend (`client/`)
- **Build Command:** `npm run build` (`vite build` -> `client/dist/`)
- **Environment Variable:** `VITE_API_BASE_URL=https://<your-backend-domain>/api`
- **SPA Routing:** `client/vercel.json` rewrites client-side routes to `/index.html` (and `client/nginx.conf` handles Docker/Nginx hosting).

---

## 3. Architectural Decisions (For Viva Reference)

- **Database & ODM vs SQL ORM:** CareConnect AI uses **MongoDB + Mongoose ODM** (`User`, `HealthConcern`, `MedicalDocument`, `Appointment`, `FollowUp`, `TimelineEvent`). Introducing Prisma/Sequelize is unnecessary without a relational SQL database.
- **Embedding vs Referencing:**
  - **Embedded (`1:1` bounded data):** `User.profile`, `MedicalDocument.summary`, `Appointment.aiPreparation` are embedded for single-query reads.
  - **Referenced (`1:N` unbounded data):** `HealthConcern`, `MedicalDocument`, `Appointment`, `FollowUp`, and `TimelineEvent` store `userId` (`ObjectId` ref `User`) and `FollowUp` stores `appointmentId` (`ObjectId` ref `Appointment`) with compound indexes for multi-tenant isolation.
- **Why SSR (Next.js) is not used:** CareConnect AI is a private, JWT-authenticated personal health workspace. Protected patient records should not be indexed by search engines, making a React + Vite SPA optimal.
- **Why Redis is deferred:** Patient records are strictly user-scoped, relatively small per user, and frequently mutated via CRUD operations; indexed Mongoose queries and aggregation pipelines serve dashboard summaries rapidly without cache-invalidation complexity or an external Redis dependency.
- **Notifications Transport:** Notifications are generated dynamically via `GET /api/notifications` when the header/notifications view loads. WebSockets are not currently required because CareConnect AI does not involve live multi-user chat or streaming telemetry.
- **Payment Gateway:** Not applicable—CareConnect AI is an informational patient navigation tool with no billing or checkout flows.

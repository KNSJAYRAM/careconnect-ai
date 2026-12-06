import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import concernsRoutes from './routes/concernsRoutes.js';
import documentsRoutes from './routes/documentsRoutes.js';
import appointmentsRoutes from './routes/appointmentsRoutes.js';
import followupsRoutes from './routes/followupsRoutes.js';
import timelineRoutes from './routes/timelineRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import notificationsRoutes from './routes/notificationsRoutes.js';

import { errorHandler } from './middleware/errorHandler.js';
import { sanitizeRequest } from './middleware/sanitizeMiddleware.js';
import inMemoryDb from './services/inMemoryDb.js';
import { startScheduledJobs, stopScheduledJobs } from './services/schedulerService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 5000;

// Respect reverse-proxy headers (X-Forwarded-For / X-Forwarded-Proto) in production
app.set('trust proxy', 1);

// Security & Middleware
app.use(helmet({ contentSecurityPolicy: false }));
// CORS: allow configured origins or localhost defaults
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(o => o.trim())
  : ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173', 'http://127.0.0.1:3000'];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Postman, same-origin)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('CORS: origin not allowed'));
    }
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(sanitizeRequest);
app.use(morgan('dev'));

// Static folder for uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Strict MongoDB mode when USE_IN_MEMORY_DB=false: never silently fall back to memory
const strictMongoMode = process.env.USE_IN_MEMORY_DB === 'false';
app.locals.useMemoryDb = !strictMongoMode;
app.locals.dbReady = !strictMongoMode;
app.locals.dbError = null;
app.locals.inMemoryDb = inMemoryDb;

// Database Connection
const connectDB = async () => {
  if (process.env.USE_IN_MEMORY_DB === 'true') {
    console.log('⚡ Using In-Memory Database Mode for out-of-the-box execution.');
    app.locals.useMemoryDb = true;
    app.locals.dbReady = true;
    app.locals.inMemoryDb = inMemoryDb;
    return;
  }

  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/careconnect_ai', {
      serverSelectionTimeoutMS: 10000
    });
    console.log(`MongoDB Connected: ${conn.connection.host}`);
    app.locals.useMemoryDb = false;
    app.locals.dbReady = true;
    app.locals.dbError = null;
  } catch (error) {
    if (strictMongoMode) {
      console.error(`❌ MongoDB Connection Failed (USE_IN_MEMORY_DB=false): ${error.message}`);
      app.locals.useMemoryDb = false;
      app.locals.dbReady = false;
      app.locals.dbError = error.message;
      process.exit(1);
    }
    console.warn(`MongoDB Connection Warning (${error.message}). Falling back to In-Memory Database.`);
    app.locals.useMemoryDb = true;
    app.locals.dbReady = true;
    app.locals.inMemoryDb = inMemoryDb;
  }
};

// API Health Check
app.get('/api/health', (req, res) => {
  const ready = app.locals.dbReady;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'online' : 'unavailable',
    app: 'CareConnect AI Backend',
    databaseMode: app.locals.useMemoryDb ? 'in-memory-fallback' : (ready ? 'mongodb' : 'disconnected'),
    timestamp: new Date()
  });
});

// Reject API traffic with 503 if strict MongoDB mode is still connecting or unavailable
app.use('/api', (req, res, next) => {
  if (strictMongoMode && !app.locals.dbReady) {
    return res.status(503).json({ message: 'Database connection is not ready. Please try again shortly.' });
  }
  next();
});

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/concerns', concernsRoutes);
app.use('/api/documents', documentsRoutes);
app.use('/api/appointments', appointmentsRoutes);
app.use('/api/followups', followupsRoutes);
app.use('/api/timeline', timelineRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/notifications', notificationsRoutes);

// Error Handling
app.use((req, res, next) => {
  res.status(404).json({ message: `API Route Not Found - ${req.originalUrl}` });
});
app.use(errorHandler);

// Start listening immediately so Vite proxy never hits ECONNREFUSED during startup
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 CareConnect AI Server running on port ${PORT}`);
  console.log(`🔗 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`📡 Local Network/IPv4: http://127.0.0.1:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use by another process. Please close it or change PORT in server/.env.`);
    process.exit(1);
  } else {
    console.error(`❌ Server error:`, err.message);
  }
});

// Connect to MongoDB and start periodic background maintenance scheduler once ready
connectDB().then(() => {
  startScheduledJobs(app);
});

// Graceful shutdown
const gracefulShutdown = (signal) => {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  stopScheduledJobs();
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });
  setTimeout(() => { process.exit(1); }, 5000);
};
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

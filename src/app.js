import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import env from './config/env.js';
import { dbStatus } from './config/db.js';

const app = express();

// Security headers, CORS for the two frontends, JSON body parsing, request logs.
app.use(helmet());
app.use(cors({ origin: env.corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

// Health check: confirms the API is up and whether MongoDB is reachable.
app.get('/api/v1/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', db: dbStatus() } });
});

// Unknown routes.
app.use((req, res) => {
  res.status(404).json({ success: false, error: { message: `Route not found: ${req.method} ${req.originalUrl}` } });
});

// Central error handler (Express recognises it by the 4 arguments).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    success: false,
    error: { message: status >= 500 ? 'Internal server error' : err.message },
  });
});

export default app;

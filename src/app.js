import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import env from './config/env.js';
import apiRoutes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { UPLOAD_ROOT } from './services/storage.service.js';

// app.js builds the Express app but does not start listening. server.js starts
// it; tests import this file directly and send requests without a real port.
const app = express();

app.use(helmet()); // security-related HTTP headers
// Only our own frontends may call the API from a browser; credentials: true lets the auth cookie through.
app.use(cors({ origin: env.corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' })); // parse JSON bodies into req.body
app.use(cookieParser()); // parse cookies into req.cookies
if (!env.isTest) app.use(morgan(env.isProduction ? 'combined' : 'dev')); // request logs

app.use('/api/v1', apiRoutes);

// Uploaded images, e.g. /uploads/properties/<id>/<uuid>.webp
// helmet sets Cross-Origin-Resource-Policy: same-origin, which would stop the
// frontends (other ports, other domains) from showing these images, so it is
// relaxed for this folder only. File names are random UUIDs that never change
// content, so browsers may cache them for a long time ("immutable").
app.use(
  '/uploads',
  (req, res, next) => {
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  },
  express.static(UPLOAD_ROOT, { maxAge: '30d', immutable: true, index: false, dotfiles: 'deny', fallthrough: true }),
);

// These two must come last: nothing matched → 404; anything threw → errorHandler.
app.use(notFound);
app.use(errorHandler);

export default app;

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import env from './config/env.js';
import apiRoutes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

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

// These two must come last: nothing matched → 404; anything threw → errorHandler.
app.use(notFound);
app.use(errorHandler);

export default app;

const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');

const authRoutes = require('./routes/auth');
const examRoutes = require('./routes/exams');
const questionRoutes = require('./routes/questions');
const resultRoutes = require('./routes/results');
const testRoutes = require('./routes/test');
const userRoutes = require('./routes/users');
const adminRoutes = require('./routes/admin');
const requestSanitizer = require('./middleware/requestSanitizer');
const securityHeaders = require('./middleware/securityHeaders');

const isPrivateIpv4 = (hostname = '') => {
  if (/^127\./.test(hostname)) {
    return true;
  }

  if (/^10\./.test(hostname)) {
    return true;
  }

  if (/^192\.168\./.test(hostname)) {
    return true;
  }

  const match = hostname.match(/^172\.(\d{1,3})\./);
  if (!match) {
    return false;
  }

  const secondOctet = Number(match[1]);
  return secondOctet >= 16 && secondOctet <= 31;
};

const parseAllowedOrigins = () => {
  const configuredOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configuredOrigins.length > 0) {
    return configuredOrigins;
  }

  return [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5000',
    'http://127.0.0.1:5000'
  ];
};

const buildCorsOptions = () => {
  const allowedOrigins = parseAllowedOrigins();

  return {
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      // Allow local development frontends opened via LAN IPs or localhost.
      try {
        const { hostname, protocol } = new URL(origin);
        const isHttpOrigin = protocol === 'http:' || protocol === 'https:';
        const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';

        if (isHttpOrigin && (isLocalHost || isPrivateIpv4(hostname))) {
          return callback(null, true);
        }
      } catch (error) {
        return callback(new Error('Origin not allowed by CORS'));
      }

      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: false,
    optionsSuccessStatus: 204
  };
};

const createApp = () => {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(requestSanitizer);
  app.use('/uploads', express.static(path.resolve(__dirname, 'uploads'), {
    fallthrough: false,
    index: false,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
  }));

  app.get('/api/health', async (req, res) => {
    try {
      if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({ status: 'error', database: 'disconnected' });
      }
      await mongoose.connection.db.admin().ping();
      return res.json({ status: 'ok', database: 'connected' });
    } catch (error) {
      return res.status(503).json({ status: 'error', database: 'unavailable' });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/exams', examRoutes);
  app.use('/api/questions', questionRoutes);
  app.use('/api/results', resultRoutes);
  app.use('/api/test', testRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/admin', adminRoutes);

  app.use((err, req, res, next) => {
    if (err && err.message === 'Origin not allowed by CORS') {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }

    return next(err);
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }

    return res.status(500).json({ message: 'Internal server error' });
  });

  return app;
};

module.exports = createApp;

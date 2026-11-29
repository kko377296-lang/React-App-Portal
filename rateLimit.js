const WINDOW_MS = 60 * 1000;
const buckets = new Map();

const getClientKey = (req) => {
  const forwardedFor = req.headers['x-forwarded-for'];
  const baseIp = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : String(forwardedFor || req.ip || req.socket?.remoteAddress || 'unknown');

  return `${baseIp}:${req.baseUrl}${req.path}`;
};

const createRateLimit = ({ windowMs = WINDOW_MS, max = 10, message = 'Too many requests. Please try again later.' } = {}) => {
  return (req, res, next) => {
    const now = Date.now();
    const key = getClientKey(req);
    const currentBucket = buckets.get(key);

    if (!currentBucket || currentBucket.expiresAt <= now) {
      buckets.set(key, {
        count: 1,
        expiresAt: now + windowMs
      });
      return next();
    }

    currentBucket.count += 1;

    if (currentBucket.count > max) {
      const retryAfterSeconds = Math.ceil((currentBucket.expiresAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(retryAfterSeconds, 1)));
      return res.status(429).json({ message });
    }

    return next();
  };
};

module.exports = createRateLimit;

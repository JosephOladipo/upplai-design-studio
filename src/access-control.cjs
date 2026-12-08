const crypto = require('node:crypto');

function equal(a, b) {
  const hash = value =>
    crypto.createHash('sha256').update(value).digest();

  return crypto.timingSafeEqual(hash(a), hash(b));
}

function installAccessControl(app) {
  const username = process.env.APP_USERNAME || 'admin';
  const password = process.env.APP_PASSWORD || '';

  const hosted =
    process.env.NODE_ENV === 'production' ||
    process.env.RENDER === 'true';

  if ((hosted || password) && password.length < 16) {
    throw new Error(
      'APP_PASSWORD must contain at least 16 characters.'
    );
  }

  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (!password) {
      const address = req.socket.remoteAddress;

      if (
        address === '127.0.0.1' ||
        address === '::1' ||
        address === '::ffff:127.0.0.1'
      ) return next();

      return res.status(403).send('Local access only.');
    }

    res.set('Cache-Control', 'no-store');

    const header = req.headers.authorization || '';

    if (header.startsWith('Basic ')) {
      const decoded = Buffer
        .from(header.slice(6), 'base64')
        .toString('utf8');

      const separator = decoded.indexOf(':');

      if (separator >= 0) {
        const user = decoded.slice(0, separator);
        const pass = decoded.slice(separator + 1);

        if (equal(user, username) && equal(pass, password)) {
          const origin = req.headers.origin;
          const expected = process.env.APP_ORIGIN;

          if (req.headers['sec-fetch-site'] === 'cross-site' &&
              !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            return res.status(403).send('Cross-site request blocked.');
          }

          if (origin && expected &&
              origin !== expected.replace(/\/$/, '') &&
              !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            return res.status(403).send('Origin not allowed.');
          }

          return next();
        }
      }
    }

    res.set(
      'WWW-Authenticate',
      'Basic realm="Upplai Design Studio", charset="UTF-8"'
    );

    return res.status(401).send('Authentication required.');
  });
}

module.exports = { installAccessControl };
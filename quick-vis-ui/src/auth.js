import crypto from 'crypto';

export function clientAddressIsLoopback(addr) {
  if (!addr) return true;
  const a = addr.replace(/^::ffff:/, '');
  return a === '127.0.0.1' || a === '::1';
}

function timingSafeEqual(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function bindIsLocalOnly(bindHost) {
  return bindHost === '127.0.0.1' || bindHost === '::1';
}

/**
 * @param config - loadConfig 結果
 * @param {import('http').IncomingMessage} req
 * @param {string} bindHost - listen() 使用的 host（來自設定檔）
 */
export function assertApiAuthorized(config, req, bindHost) {
  const mustAuth = !bindIsLocalOnly(bindHost) || config.server.requireToken;
  if (!mustAuth) return;

  const expected = config.server.token;
  if (!expected) {
    const e = new Error('server.token or QUICK_VIS_UI_TOKEN required for this bind mode');
    e.statusCode = 500;
    throw e;
  }
  const h = req.headers?.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  const got = m ? m[1].trim() : '';
  if (!timingSafeEqual(got, expected)) {
    const e = new Error('Unauthorized');
    e.statusCode = 401;
    throw e;
  }
}

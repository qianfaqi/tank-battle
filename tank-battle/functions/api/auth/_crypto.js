// 口令与 Token 工具（Web Crypto）
// 新口令使用 PBKDF2-SHA256（100000 次迭代）；旧版 SHA-256+salt 仍可校验，
// 登录成功后会由 login.js 自动升级为 PBKDF2。
const PBKDF2_ITERATIONS = 100000;
const encoder = new TextEncoder();
export const USERNAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9_.-]{3,20}$/;

function toHex(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualStr(a, b) {
  a = String(a == null ? '' : a);
  b = String(b == null ? '' : b);
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ca = a.length ? a.charCodeAt(i % a.length) : 0;
    const cb = b.length ? b.charCodeAt(i % b.length) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function validateUsername(username) {
  if (typeof username !== 'string') return '用户名格式不正确';
  if (username.length < 3 || username.length > 20) return '用户名长度需在 3-20 个字符之间';
  if (!USERNAME_PATTERN.test(username)) return '用户名只能包含中文、字母、数字、下划线、点和短横线';
  return null;
}

async function pbkdf2Hex(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: encoder.encode(String(salt)), iterations, hash: 'SHA-256' },
    key, 256
  );
  return toHex(bits);
}

export async function hashPassword(password, salt) {
  const hex = await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
  return 'pbkdf2$' + PBKDF2_ITERATIONS + '$' + hex;
}

export async function verifyPassword(password, salt, stored) {
  stored = String(stored || '');
  if (stored.indexOf('pbkdf2$') === 0) {
    const parts = stored.split('$');
    const iterations = parseInt(parts[1], 10);
    const expected = parts[2] || '';
    if (!isFinite(iterations) || iterations < 1 || iterations > 1000000 || !expected) return false;
    const actual = await pbkdf2Hex(password, salt, iterations);
    return timingSafeEqualStr(actual, expected);
  }
  // 旧版：SHA-256(password + salt)
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(password + salt));
  return timingSafeEqualStr(toHex(hashBuffer), stored);
}

export function passwordNeedsRehash(stored) {
  return String(stored || '').indexOf('pbkdf2$' + PBKDF2_ITERATIONS + '$') !== 0;
}

export function generateSalt() {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function generateToken() {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

export { timingSafeEqualStr, validateUsername };

export function getBearerToken(request) {
  const authHeader = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return m ? m[1].trim() : '';
}

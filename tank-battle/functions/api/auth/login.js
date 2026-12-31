// 登录：PBKDF2 校验（兼容旧 SHA-256 哈希并自动升级）+ 失败限流
import { verifyPassword, passwordNeedsRehash, hashPassword, generateToken } from './_crypto.js';

const INITIAL_TANKS = ['basic', 'armored_car'];

/* 登录失败限流（按 IP+用户名，Worker 实例内存内；无状态 Workers 下属于尽力而为的额外防线） */
const FAIL_LIMIT = 10;
const FAIL_WINDOW_MS = 10 * 60 * 1000;
const loginFails = new Map();

function rateKey(request, username) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  return ip + '|' + String(username || '').toLowerCase();
}
function getRate(key) {
  const rec = loginFails.get(key);
  if (!rec) return null;
  if (Date.now() - rec.first > FAIL_WINDOW_MS) { loginFails.delete(key); return null; }
  return rec;
}
function recordFail(key) {
  const now = Date.now();
  const rec = getRate(key);
  if (!rec) {
    if (loginFails.size > 5000) {
      for (const [k, v] of loginFails) { if (now - v.first > FAIL_WINDOW_MS) loginFails.delete(k); }
    }
    loginFails.set(key, { first: now, count: 1 });
    return 1;
  }
  rec.count++;
  return rec.count;
}

export async function onRequestPost({ request, env }) {
  let body = {};
  try { body = await request.json(); } catch (e) {}
  const username = body && body.username;
  const password = body && body.password;
  if (!username || !password) {
    return Response.json({ error: '用户名和密码不能为空' }, { status: 400 });
  }
  if (typeof username !== 'string' || typeof password !== 'string') {
    return Response.json({ error: '参数格式不正确' }, { status: 400 });
  }

  const key = rateKey(request, username);
  const rec = getRate(key);
  if (rec && rec.count >= FAIL_LIMIT) {
    const retry = Math.max(1, Math.ceil((FAIL_WINDOW_MS - (Date.now() - rec.first)) / 1000));
    return Response.json(
      { error: '登录尝试过于频繁，请稍后再试' },
      { status: 429, headers: { 'Retry-After': String(retry) } }
    );
  }

  const user = await env.DB.prepare(
    'SELECT id, username, password_hash, salt FROM users WHERE username = ?'
  ).bind(username).first();
  if (!user) {
    recordFail(key);
    return Response.json({ error: '用户名或密码错误' }, { status: 401 });
  }

  const ok = await verifyPassword(password, user.salt, user.password_hash);
  if (!ok) {
    recordFail(key);
    return Response.json({ error: '用户名或密码错误' }, { status: 401 });
  }
  loginFails.delete(key);

  // 旧版 SHA-256 哈希在登录成功后自动升级为 PBKDF2
  if (passwordNeedsRehash(user.password_hash)) {
    try {
      const upgraded = await hashPassword(password, user.salt);
      await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(upgraded, user.id).run();
    } catch (e) {}
  }

  await env.DB.prepare(
    `UPDATE users SET last_login = datetime('now') WHERE id = ?`
  ).bind(user.id).run();

  const token = generateToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare(
    'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)'
  ).bind(token, user.id, expiresAt).run();

  let save = await env.DB.prepare(
    'SELECT unlocked_tanks, total_wins, total_losses, total_games, total_damage FROM user_saves WHERE user_id = ?'
  ).bind(user.id).first();
  if (!save) {
    const initialTanksStr = INITIAL_TANKS.join(',');
    await env.DB.prepare(
      `INSERT INTO user_saves (user_id, unlocked_tanks) VALUES (?, ?)`
    ).bind(user.id, initialTanksStr).run();
    save = {
      unlocked_tanks: initialTanksStr,
      total_wins: 0, total_losses: 0, total_games: 0, total_damage: 0
    };
  }

  const unlockedArr = (save.unlocked_tanks || INITIAL_TANKS.join(','))
    .split(',').map(s => s.trim()).filter(Boolean);
  if (!unlockedArr.includes('basic')) unlockedArr.unshift('basic');

  return Response.json({
    success: true,
    token,
    user: { id: user.id, username: user.username },
    unlockedTanks: unlockedArr,
    stats: {
      total_wins:   save.total_wins   || 0,
      total_losses: save.total_losses || 0,
      total_games:  save.total_games  || 0,
      total_damage: save.total_damage || 0
    }
  });
}

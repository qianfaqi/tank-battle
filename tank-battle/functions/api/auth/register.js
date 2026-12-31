// 注册：PBKDF2-SHA256 + salt（Web Crypto），口令哈希见 ./_crypto.js
import { hashPassword, generateSalt, generateToken, validateUsername } from './_crypto.js';

// 与前端 INITIAL_TANKS 保持一致
const INITIAL_TANKS = ['basic', 'armored_car'];

export async function onRequestPost({ request, env }) {
  let body = {};
  try { body = await request.json(); } catch (e) {}
  let username = body && body.username;
  const password = body && body.password;

  if (!username || !password) {
    return Response.json({ error: '用户名和密码不能为空' }, { status: 400 });
  }
  if (typeof username !== 'string' || typeof password !== 'string') {
    return Response.json({ error: '参数格式不正确' }, { status: 400 });
  }
  username = username.trim();
  const nameErr = validateUsername(username);
  if (nameErr) {
    return Response.json({ error: nameErr }, { status: 400 });
  }
  if (password.length < 6) {
    return Response.json({ error: '密码长度至少 6 位' }, { status: 400 });
  }
  if (password.length > 128) {
    return Response.json({ error: '密码长度不能超过 128 位' }, { status: 400 });
  }

  // 检查用户名是否已存在
  const existing = await env.DB.prepare(
    'SELECT id FROM users WHERE username = ?'
  ).bind(username).first();
  if (existing) {
    return Response.json({ error: '用户名已被注册' }, { status: 409 });
  }

  // 创建用户
  const salt = generateSalt();
  const passwordHash = await hashPassword(password, salt);
  const result = await env.DB.prepare(
    'INSERT INTO users (username, password_hash, salt) VALUES (?, ?, ?)'
  ).bind(username, passwordHash, salt).run();
  const userId = result.meta.last_row_id;

  // 自动创建存档记录：默认解锁 basic + armored_car
  await env.DB.prepare(
    `INSERT INTO user_saves (user_id, unlocked_tanks) VALUES (?, ?)`
  ).bind(userId, INITIAL_TANKS.join(',')).run();

  // 创建会话 token（7 天）
  const token = generateToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare(
    'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)'
  ).bind(token, userId, expiresAt).run();

  return Response.json({
    success: true,
    token,
    user: { id: userId, username },
    unlockedTanks: INITIAL_TANKS.slice(),
    stats: { total_wins: 0, total_losses: 0, total_games: 0, total_damage: 0 }
  });
}

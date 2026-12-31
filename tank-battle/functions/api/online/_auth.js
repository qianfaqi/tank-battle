import { getBearerToken } from '../auth/_crypto.js';

export async function verifyToken(request, env) {
  const token = getBearerToken(request);
  if (!token) return null;
  const s = await env.DB.prepare(
    `SELECT s.user_id, s.expires_at, u.username
     FROM sessions s JOIN users u ON s.user_id = u.id
     WHERE s.token = ?`
  ).bind(token).first();
  if (!s || new Date(s.expires_at) < new Date()) return null;
  return s;
}
export function genRoomId() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)];
  return s;
}
// 房间活跃窗口：30 分钟内有更新才算有效
export const ROOM_IDLE_LIMIT_MS = 30 * 60 * 1000;
export function isRoomExpired(room) {
  if (!room || !room.updated_at) return true;
  const t = Date.parse(String(room.updated_at).replace(' ', 'T') + 'Z');
  if (!isFinite(t)) return false;
  return Date.now() - t > ROOM_IDLE_LIMIT_MS;
}

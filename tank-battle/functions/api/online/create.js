import { verifyToken, genRoomId } from './_auth.js';

export async function onRequestPost({ request, env }) {
  const s = await verifyToken(request, env);
  if (!s) return Response.json({ error: '未登录' }, { status: 401 });

  // 异常退出/残留的旧房间不再阻塞新建：先把自己名下未结束的房间统一结束
  // （无论它卡在 selecting 还是 playing，也不管是否超过 30 分钟）
  await env.DB.prepare(
    `UPDATE online_rooms
     SET status='ended', state_json=NULL, winner_team=NULL, updated_at=datetime('now')
     WHERE (host_id=? OR guest_id=?) AND status IN ('selecting','playing')`
  ).bind(s.user_id, s.user_id).run();

  let roomId = genRoomId();
  for (let i = 0; i < 8; i++) {
    const dup = await env.DB.prepare('SELECT 1 FROM online_rooms WHERE id=?').bind(roomId).first();
    if (!dup) break;
    roomId = genRoomId();
  }
  await env.DB.prepare(
    `INSERT INTO online_rooms (id, host_id, host_name, status) VALUES (?, ?, ?, 'selecting')`
  ).bind(roomId, s.user_id, s.username).run();

  return Response.json({ success: true, roomId });
}

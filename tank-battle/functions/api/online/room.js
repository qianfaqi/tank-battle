import { verifyToken, isRoomExpired } from './_auth.js';

export async function onRequestGet({ request, env }) {
  const s = await verifyToken(request, env);
  if (!s) return Response.json({ error: '未登录' }, { status: 401 });

  const url = new URL(request.url);
  const roomId = String(url.searchParams.get('id') || '').toUpperCase();
  // 默认返回 state_json：兼容仍在使用旧缓存页面、轮询时不带 state=1 的客户端。
  // 大厅只需要房间元信息，可显式传 state=0 精简响应；对局页始终带 state=1。
  const withState = url.searchParams.get('state') !== '0';

  const room = await env.DB.prepare('SELECT * FROM online_rooms WHERE id=?').bind(roomId).first();
  if (!room) return Response.json({ error: '房间不存在' }, { status: 404 });
  if (room.host_id !== s.user_id && room.guest_id !== s.user_id) {
    return Response.json({ error: '不是成员' }, { status: 403 });
  }
  // 超时未活动的房间统一终止，避免僵尸房间
  if (room.status !== 'ended' && isRoomExpired(room)) {
    await env.DB.prepare(
      `UPDATE online_rooms SET status='ended', winner_team=NULL, updated_at=datetime('now') WHERE id=? AND status=?`
    ).bind(roomId, room.status).run();
    room.status = 'ended';
    room.winner_team = null;
  }
  if (!withState) delete room.state_json;

  return Response.json({ room });
}

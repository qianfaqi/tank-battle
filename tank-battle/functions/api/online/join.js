import { verifyToken, isRoomExpired } from './_auth.js';

export async function onRequestPost({ request, env }) {
  const s = await verifyToken(request, env);
  if (!s) return Response.json({ error: '未登录' }, { status: 401 });

  let body = {};
  try { body = await request.json(); } catch {}
  const roomId = String((body && body.roomId) || '').toUpperCase();
  if (!roomId) return Response.json({ error: '缺少房间号' }, { status: 400 });

  const room = await env.DB.prepare('SELECT * FROM online_rooms WHERE id=?').bind(roomId).first();
  if (!room) return Response.json({ error: '房间不存在' }, { status: 404 });

  const isMember = room.host_id === s.user_id || room.guest_id === s.user_id;

  // 原房间成员（房主/加入者）凭房间号可以重新进入自己未结束的房间：
  // selecting → 回到房间详情；playing → 前端直接回到对局
  if (isMember) {
    if (room.status === 'ended') return Response.json({ error: '房间已结束' }, { status: 400 });
    if (isRoomExpired(room)) return Response.json({ error: '房间已过期' }, { status: 400 });
    return Response.json({ success: true, roomId, rejoin: true, status: room.status });
  }

  // 非成员：只能加入空闲的选坦克阶段房间
  if (room.status === 'ended') return Response.json({ error: '房间已结束' }, { status: 400 });
  if (room.status === 'playing') return Response.json({ error: '房间已开始' }, { status: 400 });
  if (room.status !== 'selecting') return Response.json({ error: '房间状态异常' }, { status: 400 });
  if (isRoomExpired(room)) return Response.json({ error: '房间已过期' }, { status: 400 });
  if (room.guest_id) return Response.json({ error: '房间已满' }, { status: 400 });

  // 条件更新避免并发加入相互覆盖：只有仍为 selecting 且 guest 为空时才写入
  const res = await env.DB.prepare(
    `UPDATE online_rooms SET guest_id=?, guest_name=?, updated_at=datetime('now')
     WHERE id=? AND status='selecting' AND guest_id IS NULL`
  ).bind(s.user_id, s.username, roomId).run();
  if (!res.meta || res.meta.changes !== 1) {
    return Response.json({ error: '房间已满或状态已变化' }, { status: 409 });
  }
  return Response.json({ success: true, roomId });
}

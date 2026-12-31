import { verifyToken } from './_auth.js';

// 对局中任一方退出：结束当前对局，但保留房间与双方成员，回到选坦克阶段
export async function onRequestPost({ request, env }) {
  const s = await verifyToken(request, env);
  if (!s) return Response.json({ error: '未登录' }, { status: 401 });

  let body = {};
  try { body = await request.json(); } catch {}
  const roomId = String((body && body.roomId) || '').toUpperCase();
  if (!roomId) return Response.json({ error: '缺少房间号' }, { status: 400 });

  const room = await env.DB.prepare('SELECT * FROM online_rooms WHERE id=?').bind(roomId).first();
  if (!room) return Response.json({ error: '房间不存在' }, { status: 404 });

  const isHost = room.host_id === s.user_id;
  const isGuest = room.guest_id === s.user_id;
  if (!isHost && !isGuest) return Response.json({ error: '不是成员' }, { status: 403 });

  if (room.status === 'selecting') {
    return Response.json({ success: true, roomId, alreadyInRoom: true });
  }
  if (room.status === 'ended') {
    return Response.json({ error: '房间已结束' }, { status: 400 });
  }

  // playing → selecting：清空对局状态与双方已选坦克，保留房间成员与地图
  await env.DB.prepare(
    `UPDATE online_rooms
     SET status='selecting', state_json=NULL, current_team='red', move_count=0,
         winner_team=NULL, host_tank=NULL, guest_tank=NULL, updated_at=datetime('now')
     WHERE id=? AND status='playing'`
  ).bind(roomId).run();

  return Response.json({ success: true, roomId });
}

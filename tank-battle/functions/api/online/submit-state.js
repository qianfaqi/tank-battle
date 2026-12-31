import { verifyToken, isRoomExpired } from './_auth.js';

const MAX_STATE_LENGTH = 200000;

export async function onRequestPost({ request, env }) {
  const s = await verifyToken(request, env);
  if (!s) return Response.json({ error: '未登录' }, { status: 401 });

  let body = {};
  try { body = await request.json(); } catch {}
  const roomId = String((body && body.roomId) || '').toUpperCase();
  const state = body && body.state;
  if (!roomId) return Response.json({ error: '缺少房间号' }, { status: 400 });

  const room = await env.DB.prepare('SELECT * FROM online_rooms WHERE id=?').bind(roomId).first();
  if (!room) return Response.json({ error: '房间不存在' }, { status: 404 });
  if (room.status !== 'playing') return Response.json({ error: '不在战斗中' }, { status: 400 });
  if (isRoomExpired(room)) return Response.json({ error: '房间已过期' }, { status: 400 });

  const isHost = room.host_id === s.user_id;
  const isGuest = room.guest_id === s.user_id;
  if (!isHost && !isGuest) return Response.json({ error: '不是成员' }, { status: 403 });

  const myTeam = isHost ? 'red' : 'blue';
  const isInit = room.move_count === 0;

  if (isInit) {
    // 首条状态只能由房主（红方）初始化
    if (!isHost || room.current_team !== 'red') {
      return Response.json({ error: '只能由房主初始化对局' }, { status: 403 });
    }
  } else if (room.current_team !== myTeam) {
    return Response.json({ error: '还没轮到你' }, { status: 400 });
  }

  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return Response.json({ error: '缺少状态' }, { status: 400 });
  }
  if (!Array.isArray(state.grid) || !Array.isArray(state.redUnits) || !Array.isArray(state.blueUnits) ||
      !state.redHQ || !state.blueHQ || typeof state.redHQ !== 'object' || typeof state.blueHQ !== 'object') {
    return Response.json({ error: '状态格式错误' }, { status: 400 });
  }
  if (state.mapId !== room.map_id) {
    return Response.json({ error: '地图不一致' }, { status: 400 });
  }
  let stateStr;
  try { stateStr = JSON.stringify(state); } catch (e) {
    return Response.json({ error: '状态无法序列化' }, { status: 400 });
  }
  if (!stateStr || stateStr.length > MAX_STATE_LENGTH) {
    return Response.json({ error: '状态过大' }, { status: 413 });
  }

  // 回合归属由服务端推导，不信任客户端提交的 currentTeam / winner
  const nextTeam = isInit ? 'red' : (myTeam === 'red' ? 'blue' : 'red');
  const redDead = Number(state.redHQ.hp) <= 0;
  const blueDead = Number(state.blueHQ.hp) <= 0;
  let winner = null;
  if (redDead && !blueDead) winner = 'blue';
  else if (blueDead && !redDead) winner = 'red';
  const newStatus = winner ? 'ended' : 'playing';

  const stored = Object.assign({}, state, { currentTeam: nextTeam });
  const storedStr = JSON.stringify(stored);

  // 乐观并发控制：move_count 必须仍是刚才读到的值
  const result = await env.DB.prepare(
    `UPDATE online_rooms
     SET state_json=?, current_team=?, move_count=move_count+1,
         winner_team=?, status=?, updated_at=datetime('now')
     WHERE id=? AND status='playing' AND move_count=?`
  ).bind(storedStr, nextTeam, winner, newStatus, roomId, room.move_count).run();
  if (!result.meta || result.meta.changes !== 1) {
    return Response.json({ error: '状态已变化，请重试' }, { status: 409 });
  }

  return Response.json({ success: true, winner, status: newStatus, move_count: room.move_count + 1 });
}

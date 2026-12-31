import { verifyToken, isRoomExpired } from './_auth.js';
import { ALL_UNLOCKABLE_TANKS, INITIAL_TANKS } from '../game/unlock.js';

const ALLOWED_MAPS = ['position_zero', 'crossroads', 'chu_han', 'twin_rivers', 'island', 'stone_field'];

export async function onRequestPost({ request, env }) {
  const s = await verifyToken(request, env);
  if (!s) return Response.json({ error: '未登录' }, { status: 401 });

  let body = {};
  try { body = await request.json(); } catch {}
  const roomId = String((body && body.roomId) || '').toUpperCase();
  if (!roomId) return Response.json({ error: '缺少房间号' }, { status: 400 });
  const tank = body && body.tank;
  const mapId = body && body.mapId;

  const room = await env.DB.prepare('SELECT * FROM online_rooms WHERE id=?').bind(roomId).first();
  if (!room) return Response.json({ error: '房间不存在' }, { status: 404 });
  if (room.status !== 'selecting') return Response.json({ error: '不在选坦克阶段' }, { status: 400 });
  if (isRoomExpired(room)) return Response.json({ error: '房间已过期' }, { status: 400 });

  const isHost = room.host_id === s.user_id;
  const isGuest = room.guest_id === s.user_id;
  if (!isHost && !isGuest) return Response.json({ error: '不是成员' }, { status: 403 });

  // 坦克白名单 + 用户解锁校验（不能靠直接 POST 选未解锁坦克）
  const hasTank = tank !== undefined && tank !== null && tank !== '';
  if (hasTank) {
    if (typeof tank !== 'string' || ALL_UNLOCKABLE_TANKS.indexOf(tank) < 0) {
      return Response.json({ error: '无效的坦克' }, { status: 400 });
    }
    const save = await env.DB.prepare('SELECT unlocked_tanks FROM user_saves WHERE user_id = ?').bind(s.user_id).first();
    let unlocked = (save && save.unlocked_tanks ? save.unlocked_tanks : INITIAL_TANKS.join(','))
      .split(',').map(x => x.trim()).filter(Boolean);
    INITIAL_TANKS.forEach(id => { if (unlocked.indexOf(id) < 0) unlocked.push(id); });
    if (unlocked.indexOf(tank) < 0) return Response.json({ error: '该坦克尚未解锁' }, { status: 403 });
  }

  // 地图白名单（仅房主可改）
  let hasMap = false;
  if (isHost && mapId !== undefined && mapId !== null && mapId !== '') {
    if (typeof mapId !== 'string' || ALLOWED_MAPS.indexOf(mapId) < 0) {
      return Response.json({ error: '无效的地图' }, { status: 400 });
    }
    hasMap = true;
  }

  if (isHost) {
    if (!hasTank && !hasMap) return Response.json({ error: '缺少要更新的内容' }, { status: 400 });
    const sets = [];
    const vals = [];
    if (hasTank) { sets.push('host_tank=?'); vals.push(tank); }
    if (hasMap) { sets.push('map_id=?'); vals.push(mapId); }
    await env.DB.prepare(
      `UPDATE online_rooms SET ${sets.join(', ')}, updated_at=datetime('now') WHERE id=?`
    ).bind(...vals, roomId).run();
  } else {
    if (!hasTank) return Response.json({ error: '缺少要选择的坦克' }, { status: 400 });
    await env.DB.prepare(
      `UPDATE online_rooms SET guest_tank=?, updated_at=datetime('now') WHERE id=?`
    ).bind(tank, roomId).run();
  }
  return Response.json({ success: true });
}

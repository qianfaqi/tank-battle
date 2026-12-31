// 管理员密钥校验：从请求头 X-Admin-Key 读取，对比环境变量 ADMIN_KEY（恒定时间比较）
import { timingSafeEqualStr } from '../auth/_crypto.js';

export function checkAdmin(request, env) {
  if (!env.ADMIN_KEY) {
    return { ok: false, error: '管理员功能未启用' };
  }
  const key = request.headers.get('X-Admin-Key');
  if (!key || !timingSafeEqualStr(key, env.ADMIN_KEY)) {
    return { ok: false, error: '管理员密钥错误' };
  }
  return { ok: true };
}

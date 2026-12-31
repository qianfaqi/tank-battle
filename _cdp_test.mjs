import { spawn } from 'node:child_process';
import fs from 'node:fs';

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ud = 'C:\\Users\\20020301002\\Downloads\\tank-battle-main (1)\\_edge_cdp';
const proc = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=9333', '--user-data-dir=' + ud, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await sleep(2000);
let list;
for (let i = 0; i < 10; i++) {
  try { list = await (await fetch('http://127.0.0.1:9333/json')).json(); break; } catch { await sleep(500); }
}
const target = list.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
const fileUrl = 'file:///' + encodeURI('C:/Users/20020301002/Downloads/tank-battle-main (1)/tank-battle/index.html');
await send('Page.navigate', { url: fileUrl });
await sleep(2000);
const r = await send('Runtime.evaluate', { expression: `JSON.stringify({w:innerWidth,h:innerHeight,dvh:CSS.supports('height','100dvh'),appH:document.getElementById('app').getBoundingClientRect().height,bottom:document.getElementById('bottombar').getBoundingClientRect().top,screenMain:document.getElementById('screen-main').classList.contains('active'),contentH:document.getElementById('content').getBoundingClientRect().height,topbar:document.getElementById('topbar').getBoundingClientRect().height, appVar: document.documentElement.style.getPropertyValue('--app-h')})`, returnByValue: true });
console.log(r.result && r.result.result ? r.result.result.value : JSON.stringify(r));
const shot = await send('Page.captureScreenshot', { format: 'png' });
if (shot.result && shot.result.data) fs.writeFileSync('C:\\Users\\20020301002\\Downloads\\tank-battle-main (1)\\_mobile_test2.png', Buffer.from(shot.result.data, 'base64'));
ws.close(); proc.kill();
await sleep(300); process.exit(0);

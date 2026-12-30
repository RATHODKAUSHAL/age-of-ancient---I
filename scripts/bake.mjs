// Draws public/scene/*.webp, public/goods/*.webp and public/symbols/*.webp. Start the game with `npm run dev`, then: node scripts/bake.mjs [scene|goods|symbols] [address]
// A few pictures only: node scripts/bake.mjs symbols/archer,moon
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [wanted = 'all', address = 'http://localhost:5173'] = process.argv.slice(2);
const [what, names] = wanted.split('/');
const profile = mkdtempSync(join(tmpdir(), 'bake-'));
const PORT = 9341;
const chrome = spawn(process.env.CHROME ?? 'google-chrome', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--enable-unsafe-swiftshader', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 60 && !page; i++) {
  await wait(250);
  page = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
}
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { socket.onopen = r; });
let id = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === 'Runtime.exceptionThrown') console.error(m.params.exceptionDetails.exception?.description);
  waiting.get(m.id)?.(m.result);
};
const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
  return r.result.value;
};
const open = async (path, ready) => {
  await send('Page.navigate', { url: `${address}/scripts/${path}` });
  for (let i = 0; i < 160; i++) {
    await wait(250);
    const found = await run(ready);
    if (found) return found;
  }
  throw new Error(`${path} did not finish`);
};
const store = (name, url) => {
  const file = new URL(`../public/${name}.webp`, import.meta.url);
  mkdirSync(new URL('.', file), { recursive: true });
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
};
try {
  await send('Runtime.enable');
  await send('Page.enable');
  for (const kind of ['goods', 'symbols']) {
    if (what !== 'all' && what !== kind) continue;
    await open(`${kind}/index.html`, 'window.ready');
    for (const [name, picture] of Object.entries(await run(`window.bake(${JSON.stringify(names?.split(','))})`))) store(`${kind}/${name}`, picture);
  }
  if (what === 'all' || what === 'scene') {
    await open('scene/index.html', 'window.ready');
    const city = await run("window.bake('city')");
    store('scene/city', city.picture);
    store('scene/city-mask', city.mask);
    store('scene/boat', (await run("window.bake('boat')")).picture);
    // The finished evening, with sky and water, as the live scene draws it.
    store('scene/still', await open('scene/still.html', 'window.still'));
    // Copy these into src/ui/liveScene.ts if they change.
    console.log(JSON.stringify({ water: city.water, smoke: city.smoke }));
  }
} finally {
  socket.close();
  chrome.kill();
  await wait(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}

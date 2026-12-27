/**
 * Takes the README screenshots, in English and French, on the invented demo factory.
 *   npm run build && node scripts/screenshots.mjs [name…]
 * MAP=/path/to/map.avif shows the game map behind the factory: use the one from the Ficsit Remote Monitoring mod
 * (www/map/map.avif). It is not part of this repository.
 * Needs Google Chrome (or CHROME=/path/to/chrome). Uses its own empty profile and a throwaway data folder.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs/images');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [PORT, GAME, DOCKER] = [3095, 17795, 12395];
const URL_ = `http://127.0.0.1:${PORT}`;
const DESKTOP = [1440, 900];
/** Shorter, for the pages of the server itself. */
const WIDE = [1440, 760];
const PHONE = [390, 844];
const only = process.argv.slice(2);

const zoomOut = (times) => `(async () => {
    for (let i = 0; i < ${times}; i++) {
      document.querySelector('[aria-label="Zoom out"], [aria-label="Dézoomer"], [aria-label="Zoom arrière"]').click();
      await new Promise((r) => setTimeout(r, 700));
    }
    await new Promise((r) => setTimeout(r, 1500));
  })()`;
/** name, size, address, what to do once the page is there. */
const SHOTS = [
  ['map', DESKTOP, '/factory/map?plein=1', zoomOut(2)],
  ['dashboard', DESKTOP, '/'],
  ['todo', DESKTOP, '/factory/todo'],
  ['production', DESKTOP, '/factory/production'],
  ['goals', DESKTOP, '/factory/goals'],
  ['saves', WIDE, '/saves', 'window.scrollTo(0, document.body.scrollHeight)'],
  ['settings', WIDE, '/settings', 'window.scrollTo(0, 340)'],
  ['docker', WIDE, '/docker'],
  ['console', WIDE, '/console', `(async () => {
    for (const i of [0, 1, 2]) {
      document.querySelectorAll('main section')[0].querySelectorAll('button')[i].click();
      await new Promise((r) => setTimeout(r, 700));
    }
  })()`],
  ['phone-dashboard', PHONE, '/'],
  ['phone-map', PHONE, '/factory/map?plein=1'],
  ['phone-todo', PHONE, '/factory/todo'],
  ['invite', DESKTOP, '/account', `(async () => {
    const card = [...document.querySelectorAll('section')].findLast((s) => /Invite a player|Inviter un joueur/.test(s.textContent));
    const input = card.querySelector('input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, localStorage.getItem('sfadmin.lang') === 'fr' ? 'Camille' : 'Robin');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
    card.querySelector('button[type=submit]').click();
    await new Promise((r) => setTimeout(r, 800));
    card.scrollIntoView({ block: 'center' });
    card.dataset.shot = '1';
  })()`],
];

const tmp = await mkdtemp(path.join(os.tmpdir(), 'hubkeeper-shots-'));
const children = [];
const run = (cmd, args, env = {}) => {
  const c = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', process.env.DEBUG ? 'inherit' : 'ignore'] });
  children.push(c);
  return c;
};
const until = async (what, fn) => {
  for (let i = 0; i < 80; i++) {
    const v = await fn().catch(() => null);
    if (v) return v;
    await sleep(250);
  }
  throw new Error(`Timed out: ${what}`);
};

try {
  await mkdir(OUT, { recursive: true });
  run(process.execPath, ['--import', 'tsx', 'server/dev/mockGameServer.ts'], { MOCK_DEMO: '1', MOCK_PORT: String(GAME), MOCK_DOCKER_PORT: String(DOCKER) });
  await sleep(1500);
  run(process.execPath, ['server/dist/index.js'], {
    SF_HOST: '127.0.0.1', SF_PORT: String(GAME), SF_API_TOKEN: 'mock-token', SESSION_SECRET: 'screenshots-only-not-a-secret', ADMIN_USERNAME: 'alex', ADMIN_DISPLAY_NAME: 'Alex', ADMIN_PASSWORD: 'Screenshots-only-42',
    HOST: '127.0.0.1', PORT: String(PORT), PUBLIC_URL: 'http://hubkeeper.home:3080', STATE_DIR: path.join(tmp, 'state'), DOCKER_PROXY_URL: `http://127.0.0.1:${DOCKER}`,
    FRM_ENABLED: 'true', FRM_TOKEN: 'frm-token', FRM_POLL_POWER_S: '5', FRM_POLL_FACTORY_S: '15', FRM_POLL_PLAYERS_S: '5', HISTORY_SAMPLE_S: '5', LOG_LEVEL: 'error',
  });
  await until('HubKeeper', async () => (await fetch(`${URL_}/api/health`)).ok);
  const login = await fetch(`${URL_}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alex', password: 'Screenshots-only-42' }) });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const me = (await login.json()).user.id;
  const patch = (url, body) => fetch(URL_ + url, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  await patch(`/api/auth/users/${me}`, { playerName: 'Alex' });

  if (process.env.MAP) {
    const form = new FormData();
    form.append('file', new Blob([await readFile(process.env.MAP)]), 'map');
    const r = await fetch(`${URL_}/api/factory/map-background`, { method: 'POST', headers: { cookie }, body: form });
    if (!r.ok) throw new Error(`Map refused: ${r.status}`);
  }

  for (const lang of ['en', 'fr']) {
    const profile = path.join(tmp, `chrome-${lang}`);
    const chrome = run(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-extensions', '--disable-features=BackForwardCache','about:blank']);
    const port = await until('Chrome', async () => (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
    const page = await until('Chrome page', async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page'));
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let id = 0;
    const waiting = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id) waiting.get(m.id)?.(m);
    });
    const cdp = (method, params = {}) => new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error(`${method}: no answer`)), 12_000);
      waiting.set(++id, (m) => { clearTimeout(late); if (m.error) no(new Error(`${method}: ${m.error.message}`)); else ok(m.result); });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const js = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'page error');
      return r.result.value;
    };
    const [name, value] = cookie.split('=');
    await cdp('Network.enable');
    await cdp('Network.setCookie', { name, value: value ?? '', url: URL_, httpOnly: true });
    await cdp('Page.enable');

    await patch('/api/auth/prefs', { lang });
    for (const [shot, [width, height], url, act] of SHOTS) {
      if (only.length && !only.includes(shot)) continue;
      const phone = width < 700;
      await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1.5, mobile: phone });
      // The chosen language reloads the page once: set it first, on a page that does nothing else.
      await cdp('Page.navigate', { url: `${URL_}/api/health` });
      await sleep(300);
      await js(`localStorage.setItem('sfadmin.lang', '${lang}')`);
      await cdp('Page.navigate', { url: URL_ + url });
      await sleep(shot.includes('map') ? 6000 : 3500);
      if (act) await js(act);
      const clip = await js(`(() => { const r = document.querySelector('[data-shot]')?.getBoundingClientRect(); return r ? { x: r.x - 16, y: r.y + scrollY - 16, width: r.width + 32, height: r.height + 32, scale: 1 } : null })()`);
      const { data } = await cdp('Page.captureScreenshot', { format: 'webp', quality: 86, ...(clip ? { clip } : {}) });
      await writeFile(path.join(OUT, `${shot}.${lang}.webp`), Buffer.from(data, 'base64'));
      console.log(`${shot}.${lang}.webp`, `${Math.round((data.length * 0.75) / 1024)} KB`);
    }
    ws.close();
    chrome.kill();
  }
} finally {
  for (const c of children) c.kill();
  await sleep(500);
  await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

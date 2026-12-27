/**
 * Faux serveur dédié Satisfactory pour le développement : HTTPS auto-signé,
 * POST /api/v1 avec le schéma {function, data}, réponses en lowerCamelCase
 * comme le vrai serveur. Usage : npm run mock  (port 17777 par défaut).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { frmHandle } from './mockFrm.js';

const PORT = Number(process.env.MOCK_PORT ?? 17777);
const TOKEN = process.env.MOCK_TOKEN ?? 'mock-token';
const GENERATED = 'ewogICJwbCI6ICJBUElUb2tlbiIKfQ==.0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF';
const ADMIN_PASSWORD = process.env.MOCK_ADMIN_PASSWORD ?? 'admin';

function selfSignedCert(): { key: Buffer; cert: Buffer } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sf-mock-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost'], {
    stdio: 'ignore',
  });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

interface Save { saveName: string; sessionName: string; saveDateTime: string; playDurationSeconds: number; bytes: Buffer }
const now = () => new Date().toISOString().replace(/[-:]/g, (c) => (c === '-' ? '.' : '.')).replace('T', '-').slice(0, 19);
const saves: Save[] = [
  { saveName: 'LAN factory_autosave_0', sessionName: 'LAN factory', saveDateTime: '2026.12.12-19.50.00', playDurationSeconds: 48_000, bytes: Buffer.from('SAVE0') },
  { saveName: 'LAN factory_autosave_1', sessionName: 'LAN factory', saveDateTime: '2026.12.12-19.45.00', playDurationSeconds: 47_700, bytes: Buffer.from('SAVE1') },
  { saveName: 'Nuclear test', sessionName: 'Sandbox', saveDateTime: '2026.11.30-10.00.00', playDurationSeconds: 3_600, bytes: Buffer.from('SAVE2') },
];
let state = {
  activeSessionName: 'LAN factory',
  numConnectedPlayers: 2,
  playerLimit: 4,
  techTier: 6,
  activeSchematic: "/Script/Engine.BlueprintGeneratedClass'/Game/FactoryGame/Schematics/Progression/Schematic_6-7.Schematic_6-7_C'",
  gamePhase: "/Script/FactoryGame.FGGamePhase'/Game/FactoryGame/GamePhases/GP_Project_Assembly_Phase_2.GP_Project_Assembly_Phase_2'",
  isGameRunning: true,
  totalGameDuration: 48_000,
  isGamePaused: false,
  averageTickRate: 29.7,
  autoLoadSessionName: 'LAN factory',
};
let options: Record<string, string> = {
  'FG.DSAutoPause': 'True',
  'FG.DSAutoSaveOnDisconnect': 'True',
  'FG.AutosaveInterval': '300.000000',
  'FG.ServerRestartTimeSlot': '0.000000',
  'FG.SendGameplayData': 'False',
  'FG.NetworkQuality': '3',
};
let pending: Record<string, string> = {};
let downUntil = 0;

function json(res: ServerResponse, status: number, body?: unknown) {
  if (body === undefined) {
    res.writeHead(status);
    res.end();
    return;
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
const err = (res: ServerResponse, status: number, errorCode: string, errorMessage: string) => json(res, status, { errorCode, errorMessage });

function parseMultipart(buf: Buffer, contentType: string): { data?: string; file?: Buffer; fileName?: string } {
  const m = contentType.match(/boundary=("?)([^";]+)\1/);
  if (!m) return {};
  const boundary = Buffer.from(`--${m[2]}`);
  const out: { data?: string; file?: Buffer; fileName?: string } = {};
  let pos = buf.indexOf(boundary);
  while (pos !== -1) {
    const start = pos + boundary.length + 2;
    const next = buf.indexOf(boundary, start);
    if (next === -1) break;
    const part = buf.subarray(start, next - 2);
    const sep = part.indexOf('\r\n\r\n');
    const headers = part.subarray(0, sep).toString();
    const body = part.subarray(sep + 4);
    const name = headers.match(/name="([^"]+)"/)?.[1];
    if (name === 'data') out.data = body.toString('utf8');
    if (name === 'saveGameFile') {
      out.file = Buffer.from(body);
      out.fileName = headers.match(/filename="([^"]+)"/)?.[1];
    }
    pos = next;
  }
  return out;
}

const { key, cert } = selfSignedCert();
https
  .createServer({ key, cert }, (req, res) => {
    if (req.method !== 'POST' || req.url !== '/api/v1') return json(res, 404, { errorCode: 'not_found' });
    if (Date.now() < downUntil) {
      req.socket.destroy();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      const ct = req.headers['content-type'] ?? '';
      let fn = '';
      let data: Record<string, unknown> = {};
      let upload: ReturnType<typeof parseMultipart> = {};
      try {
        if (ct.startsWith('multipart/form-data')) {
          upload = parseMultipart(raw, ct);
          const env = JSON.parse(upload.data ?? '{}');
          fn = env.function;
          data = env.data ?? {};
        } else {
          const env = JSON.parse(raw.toString('utf8') || '{}');
          fn = env.function;
          data = env.data ?? {};
        }
      } catch {
        return json(res, 400, { errorCode: 'bad_request', errorMessage: 'JSON invalide' });
      }
      const auth = req.headers.authorization;
      const authed = [TOKEN, 'admin-session-token', GENERATED].some((x) => auth === `Bearer ${x}`);
      const needsAuth = !['HealthCheck', 'PasswordLogin', 'PasswordlessLogin', 'frm'].includes(fn);
      if (needsAuth && !auth) return err(res, 403, 'insufficient_scope', 'Authentication required');
      if (needsAuth && !authed) return json(res, 401, { errorCode: 'unauthorized', errorMessage: 'Token invalide' });
      console.log(`[mock] ${fn}`, JSON.stringify(data).slice(0, 120));

      if (fn === 'frm') {
        const env = JSON.parse(raw.toString('utf8')) as { endpoint?: string; data?: Record<string, unknown> };
        const needsToken = ['setEnabled', 'setSwitches', 'sendChatMessage'].includes(env.endpoint ?? '');
        if (needsToken && req.headers['x-frm-authorization'] !== (process.env.MOCK_FRM_TOKEN ?? 'frm-token')) {
          return json(res, 401, { errorCode: 'frm_unauthorized', errorMessage: 'X-FRM-Authorization manquant ou invalide' });
        }
        const r = frmHandle(env.endpoint ?? '', env.data);
        return json(res, r.status, r.body);
      }
      switch (fn) {
        case 'HealthCheck':
          return json(res, 200, { data: { health: state.averageTickRate < 10 ? 'slow' : 'healthy', serverCustomData: '' } });
        case 'QueryServerState':
          return json(res, 200, { data: { serverGameState: state } });
        case 'PasswordLogin':
          if (data.Password !== ADMIN_PASSWORD) return err(res, 401, 'wrong_password', 'Wrong password');
          return json(res, 200, { data: { authenticationToken: 'admin-session-token' } });
        case 'EnumerateSessions': {
          const names = [...new Set(saves.map((s) => s.sessionName))];
          return json(res, 200, {
            data: {
              sessions: names.map((n) => ({
                sessionName: n,
                saveHeaders: saves
                  .filter((s) => s.sessionName === n)
                  .map((s) => ({
                    saveVersion: 46, buildVersion: 415558, saveName: s.saveName, mapName: 'Persistent_Level', mapOptions: '',
                    sessionName: s.sessionName, playDurationSeconds: s.playDurationSeconds, saveDateTime: s.saveDateTime,
                    isModdedSave: false, isEditedSave: false, isCreativeModeEnabled: s.sessionName === 'Sandbox',
                  })),
              })),
              currentSessionIndex: names.indexOf(state.activeSessionName),
            },
          });
        }
        case 'SaveGame': {
          const name = String(data.SaveName ?? '').trim();
          if (!name) return err(res, 400, 'save_game_failed', 'Nom vide');
          saves.unshift({ saveName: name, sessionName: state.activeSessionName, saveDateTime: now(), playDurationSeconds: state.totalGameDuration, bytes: Buffer.from(`SAVE ${name}`) });
          return json(res, 204);
        }
        case 'LoadGame': {
          const s = saves.find((x) => x.saveName === data.SaveName);
          if (!s) return err(res, 404, 'save_game_load_failed', 'Save introuvable');
          downUntil = Date.now() + 15_000;
          setTimeout(() => { state = { ...state, activeSessionName: s.sessionName, totalGameDuration: s.playDurationSeconds, numConnectedPlayers: 0 }; }, 15_000);
          return json(res, 202);
        }
        case 'DownloadSaveGame': {
          const s = saves.find((x) => x.saveName === data.SaveName);
          if (!s) return err(res, 404, 'file_not_found', 'Fichier introuvable');
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${s.saveName}.sav"`, 'Content-Length': s.bytes.length });
          return res.end(s.bytes);
        }
        case 'UploadSaveGame': {
          if (!upload.file || upload.file.length === 0) return err(res, 400, 'invalid_save_game', 'Fichier manquant');
          if (upload.file.subarray(0, 3).toString() === 'BAD') return err(res, 400, 'invalid_save_game', 'Malformed header');
          const name = String(data.SaveName);
          saves.unshift({ saveName: name, sessionName: `Import ${name}`, saveDateTime: now(), playDurationSeconds: 0, bytes: upload.file });
          if (data.LoadSaveGame) downUntil = Date.now() + 10_000;
          return json(res, 201);
        }
        case 'RunCommand': {
          const cmd = String(data.Command ?? '');
          if (/^help$/i.test(cmd)) return json(res, 200, { data: { commandResult: 'server.SaveGame\nserver.GenerateAPIToken\nserver.InvalidateAPITokens\nFG.AutosaveInterval\nquit', returnValue: true } });
          if (/^server\.GenerateAPIToken$/i.test(cmd)) return json(res, 200, { data: { commandResult: `Generated API Token: ${GENERATED}`, returnValue: true } });
          if (/^FG\.\w+$/.test(cmd)) return json(res, 200, { data: { commandResult: `${cmd} = "${options[cmd] ?? '0'}"`, returnValue: true } });
          if (/^(quit|stop|exit)$/i.test(cmd)) { downUntil = Date.now() + 20_000; return json(res, 200, { data: { commandResult: '', returnValue: true } }); }
          return json(res, 200, { data: { commandResult: `Command not recognized: ${cmd}`, returnValue: false } });
        }
        case 'GetServerOptions':
          return json(res, 200, { data: { serverOptions: options, pendingServerOptions: pending } });
        case 'ApplyServerOptions': {
          const upd = (data.UpdatedServerOptions ?? {}) as Record<string, string>;
          for (const [k, v] of Object.entries(upd)) { if (k === 'FG.NetworkQuality') pending = { ...pending, [k]: v }; else options = { ...options, [k]: v }; }
          return json(res, 204);
        }
        case 'RenameServer':
        case 'SetClientPassword':
        case 'SetAutoLoadSessionName':
          return json(res, 204);
        case 'Shutdown':
          downUntil = Date.now() + 20_000;
          return json(res, 204);
        default:
          return json(res, 404, { errorCode: 'unknown_function', errorMessage: `Fonction inconnue : ${fn}` });
      }
    });
  })
  .listen(PORT, '127.0.0.1', () => console.log(`[mock] Faux serveur Satisfactory sur https://127.0.0.1:${PORT}/api/v1 (token: ${TOKEN}, admin: ${ADMIN_PASSWORD})`));

// ---------------------------------------------------------------- faux docker-socket-proxy
import http from 'node:http';
const DOCKER_PORT = Number(process.env.MOCK_DOCKER_PORT ?? 12375);
let containerStartedAt = new Date().toISOString();
const frame = (type: 1 | 2, text: string) => {
  const payload = Buffer.from(text, 'utf8');
  const header = Buffer.alloc(8);
  header[0] = type;
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload]);
};
http
  .createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const m = url.pathname.match(/^\/containers\/([^/]+)\/(json|logs|restart)$/);
    if (!m) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"message":"not allowed"}'); }
    if (m[1] !== 'satisfactory-server') { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"message":"No such container"}'); }
    console.log(`[mock-docker] ${req.method} ${url.pathname}`);
    if (m[2] === 'json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ Name: '/satisfactory-server', Config: { Image: 'robtme/satisfactory-server:latest', Tty: false }, RestartCount: 1, State: { Status: 'running', Running: true, StartedAt: containerStartedAt, FinishedAt: '0001-01-01T00:00:00Z', Health: { Status: 'healthy' } } }));
    }
    if (m[2] === 'restart') {
      if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
      containerStartedAt = new Date().toISOString();
      downUntil = Date.now() + 20_000;
      res.writeHead(204); return res.end();
    }
    // logs
    res.writeHead(200, { 'Content-Type': 'application/vnd.docker.raw-stream' });
    const tail = Number(url.searchParams.get('tail') ?? 50);
    for (let i = Math.max(0, 30 - tail); i < 30; i++) res.write(frame(1, `[${new Date(Date.now() - (30 - i) * 60000).toISOString()}] LogNet: Join succeeded: Pioneer ${i % 3}\n`));
    res.write(frame(2, 'LogStreaming: Warning: Texture pool exhausted\n'));
    if (url.searchParams.get('follow') !== '1') return res.end();
    let n = 0;
    const timer = setInterval(() => {
      n++;
      res.write(frame(n % 5 === 0 ? 2 : 1, `[${new Date().toISOString()}] ${n % 5 === 0 ? 'LogNet: Warning: packet loss 2%' : `LogGame: Autosave tick ${n}`}\n`));
    }, 2000);
    req.on('close', () => clearInterval(timer));
  })
  .listen(DOCKER_PORT, '127.0.0.1', () => console.log(`[mock-docker] Faux socket-proxy sur http://127.0.0.1:${DOCKER_PORT}`));

import { Response } from 'undici';
import { describe, expect, it } from 'vitest';
import { SatisfactoryClient } from '../src/sfapi/client.js';
import { SatisfactoryApiError, SatisfactoryResponseError, SatisfactoryUnreachableError } from '../src/sfapi/errors.js';
import { mockFetch } from './helpers.js';

const TOKEN = 'ewogICJwbCI6ICJBUElUb2tlbiIKfQ==.0123456789ABCDEF0123456789ABCDEF';

function makeClient(specs: Parameters<typeof mockFetch>[0], token: string | null = TOKEN) {
  const { fetchImpl, calls } = mockFetch(specs);
  const client = new SatisfactoryClient({ host: '192.168.1.50', port: 7777, token, fetchImpl, timeoutMs: 1000 });
  return { client, calls };
}

describe('SatisfactoryClient — transport', () => {
  it('envoie un POST JSON sur /api/v1 avec le Bearer token', async () => {
    const { client, calls } = makeClient([{ json: { data: { health: 'healthy', serverCustomData: '' } } }]);
    await client.healthCheck();
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe('https://192.168.1.50:7777/api/v1');
    expect(call.method).toBe('POST');
    expect(call.headers['authorization']).toBe(`Bearer ${TOKEN}`);
    expect(call.headers['content-type']).toMatch(/application\/json/);
    expect(call.body).toEqual({ function: 'HealthCheck', data: { ClientCustomData: '' } });
  });

  it('entoure une IPv6 de crochets', () => {
    const { client } = makeClient([]);
    expect(client.baseUrl).toBe('https://192.168.1.50:7777/api/v1');
    const v6 = new SatisfactoryClient({ host: 'fd00::10', token: TOKEN, fetchImpl: async () => { throw new Error('x'); } });
    expect(v6.baseUrl).toBe('https://[fd00::10]:7777/api/v1');
  });

  it('n’envoie pas d’Authorization quand token = null (PasswordLogin)', async () => {
    const { client, calls } = makeClient([{ json: { data: { authenticationToken: 'abc.def' } } }], null);
    const token = await client.passwordLogin('secret', 'Administrator');
    expect(token).toBe('abc.def');
    expect(calls[0]!.headers['authorization']).toBeUndefined();
    expect(calls[0]!.body).toEqual({
      function: 'PasswordLogin',
      data: { MinimumPrivilegeLevel: 'Administrator', Password: 'secret' },
    });
  });

  it('traduit une erreur réseau en SatisfactoryUnreachableError', async () => {
    const { client } = makeClient([{ throws: new Error('connect ECONNREFUSED') }]);
    await expect(client.healthCheck()).rejects.toBeInstanceOf(SatisfactoryUnreachableError);
  });

  it('lève SatisfactoryApiError avec errorCode/errorMessage du jeu', async () => {
    const { client } = makeClient([
      { status: 200, json: { errorCode: 'save_game_failed', errorMessage: 'Disque plein' } },
    ]);
    const err = await client.saveGame('x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SatisfactoryApiError);
    const apiErr = err as SatisfactoryApiError;
    expect(apiErr.errorCode).toBe('save_game_failed');
    expect(apiErr.message).toBe('Disque plein');
    expect(apiErr.httpStatus).toBe(200);
  });

  it('mappe un 401 sans corps sur errorCode unauthorized', async () => {
    const { client } = makeClient([{ status: 401, text: '' }]);
    const err = await client.queryServerState().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SatisfactoryApiError);
    expect((err as SatisfactoryApiError).errorCode).toBe('unauthorized');
    expect((err as SatisfactoryApiError).httpStatus).toBe(401);
  });

  it('mappe un 403 avec insufficient_scope', async () => {
    const { client } = makeClient([
      { status: 403, json: { errorCode: 'insufficient_scope', errorMessage: 'The client is missing required privileges' } },
    ]);
    const err = await client.enumerateSessions().catch((e: unknown) => e);
    expect((err as SatisfactoryApiError).errorCode).toBe('insufficient_scope');
    expect((err as SatisfactoryApiError).httpStatus).toBe(403);
  });

  it('accepte un 204 sans corps', async () => {
    const { client } = makeClient([{ status: 204 }]);
    await expect(client.renameServer('Mon serveur')).resolves.toBeUndefined();
  });

  it('refuse une réponse non JSON', async () => {
    const { client } = makeClient([{ status: 200, text: '<html>oops</html>' }]);
    await expect(client.healthCheck()).rejects.toBeInstanceOf(SatisfactoryResponseError);
  });
});

describe('SatisfactoryClient — normalisation de casse', () => {
  const stateLower = {
    activeSessionName: 'Usine LAN',
    numConnectedPlayers: 2,
    playerLimit: 4,
    techTier: 6,
    activeSchematic: "/Script/Engine.BlueprintGeneratedClass'/Game/FactoryGame/Schematics/Progression/Schematic_6-7.Schematic_6-7_C'",
    gamePhase: "/Script/FactoryGame.FGGamePhase'/Game/FactoryGame/GamePhases/GP_Project_Assembly_Phase_2.GP_Project_Assembly_Phase_2'",
    isGameRunning: true,
    totalGameDuration: 3600,
    isGamePaused: false,
    averageTickRate: 29.8,
    autoLoadSessionName: 'Usine LAN',
  };

  it('lit QueryServerState tel que le serveur le renvoie (lowerCamelCase)', async () => {
    const { client } = makeClient([{ json: { data: { serverGameState: stateLower } } }]);
    const state = await client.queryServerState();
    expect(state.activeSessionName).toBe('Usine LAN');
    expect(state.numConnectedPlayers).toBe(2);
    expect(state.averageTickRate).toBeCloseTo(29.8);
  });

  it('lit QueryServerState tel que la doc l’écrit (PascalCase)', async () => {
    const pascal: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(stateLower)) pascal[k.charAt(0).toUpperCase() + k.slice(1)] = v;
    const { client } = makeClient([{ json: { data: { ServerGameState: pascal } } }]);
    const state = await client.queryServerState();
    expect(state.activeSessionName).toBe('Usine LAN');
    expect(state.playerLimit).toBe(4);
    expect(state.isGameRunning).toBe(true);
  });

  it('préserve les clés des maps d’options', async () => {
    const { client } = makeClient([
      {
        json: {
          data: {
            ServerOptions: { 'FG.DSAutoPause': 'True', 'FG.AutosaveInterval': '300.000000' },
            PendingServerOptions: { 'FG.NetworkQuality': '3' },
          },
        },
      },
    ]);
    const opts = await client.getServerOptions();
    expect(opts.serverOptions['FG.DSAutoPause']).toBe('True');
    expect(opts.pendingServerOptions['FG.NetworkQuality']).toBe('3');
  });

  it('parse EnumerateSessions avec ses SaveHeaders', async () => {
    const { client } = makeClient([
      {
        json: {
          data: {
            sessions: [
              {
                sessionName: 'Usine LAN',
                saveHeaders: [
                  {
                    saveVersion: 46,
                    buildVersion: 365306,
                    saveName: 'Usine LAN_autosave_0',
                    mapName: 'Persistent_Level',
                    mapOptions: '',
                    sessionName: 'Usine LAN',
                    playDurationSeconds: 12345,
                    saveDateTime: '2026.12.12-20.15.00',
                    isModdedSave: false,
                    isEditedSave: false,
                    isCreativeModeEnabled: false,
                  },
                ],
              },
            ],
            currentSessionIndex: 0,
          },
        },
      },
    ]);
    const r = await client.enumerateSessions();
    expect(r.currentSessionIndex).toBe(0);
    expect(r.sessions[0]!.saveHeaders[0]!.saveName).toBe('Usine LAN_autosave_0');
    expect(r.sessions[0]!.saveHeaders[0]!.playDurationSeconds).toBe(12345);
  });

  it('parse RunCommand', async () => {
    const { client, calls } = makeClient([{ json: { data: { CommandResult: 'line1\nline2', ReturnValue: true } } }]);
    const r = await client.runCommand('help');
    expect(r).toEqual({ commandResult: 'line1\nline2', returnValue: true });
    expect(calls[0]!.body).toEqual({ function: 'RunCommand', data: { Command: 'help' } });
  });
});

describe('SatisfactoryClient — fichiers', () => {
  it('DownloadSaveGame renvoie le flux quand Content-Disposition est présent', async () => {
    const { client, calls } = makeClient([
      {
        status: 200,
        text: 'SAVEDATA',
        headers: { 'content-disposition': 'attachment; filename="x.sav"', 'content-type': 'application/octet-stream', 'content-length': '8' },
      },
    ]);
    const file = await client.downloadSaveGame('Usine LAN_autosave_0');
    expect(calls[0]!.body).toEqual({ function: 'DownloadSaveGame', data: { SaveName: 'Usine LAN_autosave_0' } });
    expect(file.contentDisposition).toContain('attachment');
    expect(file.contentLength).toBe(8);
    const text = await new Response(file.body as never).text();
    expect(text).toBe('SAVEDATA');
  });

  it('DownloadSaveGame lève file_not_found sur une erreur JSON', async () => {
    const { client } = makeClient([{ status: 404, json: { errorCode: 'file_not_found', errorMessage: 'Nope' } }]);
    const err = await client.downloadSaveGame('absent').catch((e: unknown) => e);
    expect((err as SatisfactoryApiError).errorCode).toBe('file_not_found');
  });

  it('UploadSaveGame envoie un multipart avec les parts data, saveGameFile et _charset_', async () => {
    const { client, calls } = makeClient([{ status: 201 }]);
    await client.uploadSaveGame({ saveName: 'Import', file: new Uint8Array([1, 2, 3]), loadSaveGame: true });
    const call = calls[0]!;
    expect(call.headers['content-type']).toBeUndefined(); // laissé au FormData (boundary)
    const form = call.rawBody as FormData;
    expect(typeof form.get).toBe('function');
    const data = JSON.parse(String(form.get('data')));
    expect(data).toEqual({
      function: 'UploadSaveGame',
      data: { SaveName: 'Import', LoadSaveGame: true, EnableAdvancedGameSettings: false },
    });
    expect(form.get('_charset_')).toBe('utf-8');
    const file = form.get('saveGameFile') as unknown as { name: string; size: number };
    expect(file.name).toBe('Import.sav');
    expect(file.size).toBe(3);
  });

  it('UploadSaveGame remonte invalid_save_game', async () => {
    const { client } = makeClient([{ status: 200, json: { errorCode: 'invalid_save_game', errorMessage: 'Malformed header' } }]);
    const err = await client.uploadSaveGame({ saveName: 'Import', file: new Uint8Array([0]) }).catch((e: unknown) => e);
    expect((err as SatisfactoryApiError).errorCode).toBe('invalid_save_game');
  });
});

describe('SatisfactoryClient — FRM (V3)', () => {
  it('envoie {function:"frm", endpoint} et renvoie le JSON brut', async () => {
    const { client, calls } = makeClient([{ json: [{ CircuitGroupID: 0, FuseTriggered: true }] }]);
    const r = await client.frm<{ FuseTriggered: boolean }[]>('getPower');
    expect(calls[0]!.body).toEqual({ function: 'frm', endpoint: 'getPower' });
    expect(r[0]!.FuseTriggered).toBe(true);
  });
});

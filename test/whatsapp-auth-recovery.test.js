import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  clearUncommittedPairingArtifacts,
  isWhatsAppCredentialsRegistered,
  isWhatsAppWebSocketOpen,
  quarantineWhatsAppAuthDirectory,
  shouldRecoverRejectedWhatsAppAuth,
  waitForWhatsAppWebSocketOpen,
  waitForWhatsAppWebSocketStable
} from '../src/core/whatsapp-auth-recovery.js';

test('runtime imports the WebSocket-open helper used by the bounded pairing retry path', async () => {
  const runtimeSource = await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(runtimeSource, /import\s*\{[^}]*\bisWhatsAppWebSocketOpen\b[^}]*\}\s*from\s*['"]\.\/core\/whatsapp-auth-recovery\.js['"]/s);
  assert.match(runtimeSource, /if\s*\(!isWhatsAppWebSocketOpen\(sock\)\)/);
});

test('only explicit logged-out 401 allows one auth-state recovery', () => {
  assert.equal(shouldRecoverRejectedWhatsAppAuth({ code: 401, recoveryUsed: false }), true);
  assert.equal(shouldRecoverRejectedWhatsAppAuth({ code: 401, recoveryUsed: true }), false);
  for (const code of [403, 405, 408, 411, 428, 440, 500, 503]) {
    assert.equal(shouldRecoverRejectedWhatsAppAuth({ code, recoveryUsed: false }), false, `status ${code} must preserve auth`);
  }
});

test('registered state uses creds.registered, not the provisional creds.me set by pairing-code flow', () => {
  assert.equal(isWhatsAppCredentialsRegistered({ registered: false, me: { id: '628123456789@s.whatsapp.net' }, pairingCode: 'ABC12345' }), false);
  assert.equal(isWhatsAppCredentialsRegistered({ registered: true, me: { id: '628123456789@s.whatsapp.net' } }), true);
  assert.equal(isWhatsAppCredentialsRegistered({ me: { id: '628123456789@s.whatsapp.net' } }), false);
});

test('pairing artifacts from a failed unregistered request are cleared without touching identity keys', () => {
  const creds = {
    registered: false,
    me: { id: '628123456789@s.whatsapp.net', name: '~' },
    pairingCode: 'ABCD1234',
    noiseKey: { public: Buffer.from('public-key') },
    signedIdentityKey: { public: Buffer.from('identity-key') }
  };
  assert.equal(clearUncommittedPairingArtifacts(creds, '628123456789'), true);
  assert.equal('me' in creds, false);
  assert.equal('pairingCode' in creds, false);
  assert.ok(creds.noiseKey);
  assert.ok(creds.signedIdentityKey);
});

test('pairing artifacts are not cleared for registered sessions or a different phone number', () => {
  const registered = { registered: true, me: { id: '628123456789@s.whatsapp.net' }, pairingCode: 'ABCD1234' };
  const otherNumber = { registered: false, me: { id: '628123456789@s.whatsapp.net' }, pairingCode: 'ABCD1234' };
  assert.equal(clearUncommittedPairingArtifacts(registered, '628123456789'), false);
  assert.equal(clearUncommittedPairingArtifacts(otherNumber, '628111111111'), false);
});

test('pairing waits for actual WebSocket OPEN instead of the early connecting event', async () => {
  let checks = 0;
  const sock = { ws: { isOpen: false, readyState: 0 } };
  const result = await waitForWhatsAppWebSocketOpen(sock, {
    timeoutMs: 200,
    pollIntervalMs: 10,
    pause: async () => {
      checks += 1;
      if (checks === 2) { sock.ws.isOpen = true; sock.ws.readyState = 1; }
    }
  });
  assert.equal(result.ready, true);
  assert.equal(isWhatsAppWebSocketOpen(sock), true);
});

test('pairing readiness aborts when socket closes or is replaced', async () => {
  const closed = await waitForWhatsAppWebSocketOpen({ ws: { isOpen: false, isClosing: true, readyState: 2 } }, { timeoutMs: 50 });
  assert.deepEqual(closed, { ready: false, reason: 'websocket_closed' });
  const replaced = await waitForWhatsAppWebSocketOpen({ ws: { isOpen: false, readyState: 0 } }, { timeoutMs: 50, isCurrent: () => false });
  assert.deepEqual(replaced, { ready: false, reason: 'socket_replaced' });
});

test('401 quarantines the complete auth directory, preserves backup, and enforces cooldown', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-auth-recovery-'));
  const authDir = path.join(root, 'sessions', 'ocha-lidya');
  const ledgerPath = path.join(root, 'data', 'operations', 'whatsapp-auth-recovery.json');
  try {
    await fs.mkdir(path.join(authDir, 'keys'), { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(authDir, 'creds.json'), '{"registered":true}');
    await fs.writeFile(path.join(authDir, 'keys', 'sender-key.json'), '{"key":"keep"}');

    const first = await quarantineWhatsAppAuthDirectory({ authDir, ledgerPath, allowedRoot: root, statusCode: 401, now: () => 1_800_000_000_000, processId: 7, cooldownMs: 60_000 });
    assert.equal(first.quarantined, true);
    assert.equal(await fs.readFile(path.join(first.backupDir, 'creds.json'), 'utf8'), '{"registered":true}');
    assert.equal(await fs.readFile(path.join(first.backupDir, 'keys', 'sender-key.json'), 'utf8'), '{"key":"keep"}');
    await assert.rejects(fs.access(path.join(authDir, 'creds.json')));
    assert.equal((await fs.stat(authDir)).isDirectory(), true);

    const second = await quarantineWhatsAppAuthDirectory({ authDir, ledgerPath, allowedRoot: root, statusCode: 401, now: () => 1_800_000_030_000, processId: 7, cooldownMs: 60_000 });
    assert.equal(second.quarantined, false);
    assert.equal(second.reason, 'recovery_cooldown_active');
    assert.equal(await fs.readdir(authDir).then(items => items.length), 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('405 and 428 never quarantine auth files even with a Connection Failure message', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-auth-preserve-'));
  const authDir = path.join(root, 'sessions', 'ocha-lidya');
  const ledgerPath = path.join(root, 'data', 'whatsapp-auth-recovery.json');
  try {
    await fs.mkdir(authDir, { recursive: true });
    await fs.writeFile(path.join(authDir, 'creds.json'), '{"registered":true}');
    for (const statusCode of [405, 428]) {
      const result = await quarantineWhatsAppAuthDirectory({ authDir, ledgerPath, allowedRoot: root, statusCode });
      assert.equal(result.quarantined, false);
      assert.equal(result.reason, 'not_a_definitive_logout');
    }
    assert.equal(await fs.readFile(path.join(authDir, 'creds.json'), 'utf8'), '{"registered":true}');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});


test('pairing requires a stable WebSocket OPEN window and aborts if it closes during settling', async () => {
  let clock = 0;
  let checks = 0;
  const sock = { ws: { isOpen: true, readyState: 1 } };
  const ready = await waitForWhatsAppWebSocketStable(sock, {
    timeoutMs: 8000, stableMs: 5000, pollIntervalMs: 1000,
    now: () => clock,
    pause: async ms => { clock += ms; checks += 1; }
  });
  assert.equal(ready.ready, true);
  assert.equal(ready.stableForMs, 5000);
  assert.equal(checks, 5);

  clock = 0;
  checks = 0;
  const unstable = await waitForWhatsAppWebSocketStable(sock, {
    timeoutMs: 8000, stableMs: 5000, pollIntervalMs: 1000,
    now: () => clock,
    pause: async ms => {
      clock += ms; checks += 1;
      if (checks === 2) { sock.ws.isOpen = false; sock.ws.readyState = 3; }
    }
  });
  assert.deepEqual(unstable, { ready: false, reason: 'websocket_closed' });
  sock.ws.isOpen = true; sock.ws.readyState = 1;
});

test('auth quarantine rejects paths outside the configured application root', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-auth-root-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-auth-outside-'));
  try {
    await fs.mkdir(path.join(outside, 'session'), { recursive: true });
    await assert.rejects(
      quarantineWhatsAppAuthDirectory({ authDir: path.join(outside, 'session'), ledgerPath: path.join(root, 'ledger.json'), allowedRoot: root, statusCode: 401 }),
      /outside the allowed application directory/
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  }
});


test('auth quarantine rejects parent-directory symlinks that escape the application root', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-auth-symlink-root-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-auth-symlink-outside-'));
  try {
    await fs.mkdir(path.join(outside, 'session'), { recursive: true });
    await fs.symlink(outside, path.join(root, 'linked'), 'dir');
    await assert.rejects(
      quarantineWhatsAppAuthDirectory({
        authDir: path.join(root, 'linked', 'session'),
        ledgerPath: path.join(root, 'data', 'ledger.json'),
        allowedRoot: root,
        statusCode: 401
      }),
      /parent symlink outside/
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  }
});

test('pairing retry constants are finite and strictly bounded', async () => {
  const policy = await import('../src/core/whatsapp-auth-recovery.js');
  assert.equal(policy.PAIRING_REQUEST_MAX_ATTEMPTS, 2);
  assert.equal(policy.PAIRING_REQUEST_RETRY_DELAY_MS, 5000);
  assert.equal(policy.PAIRING_SOCKET_STABLE_WINDOW_MS, 5000);
  assert.ok(policy.PAIRING_SOCKET_OPEN_TIMEOUT_MS >= policy.PAIRING_SOCKET_STABLE_WINDOW_MS);
});


test('pairing recovery records raw WebSocket close and stops automatic code rotation before registration', async () => {
  const runtimeSource = await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const closeListener = runtimeSource.indexOf("sock.ws.on('close'");
  const pairingBranch = runtimeSource.indexOf('if (interruptedPairing)');
  const cleanup = runtimeSource.indexOf('persistCleanPairingState(state, saveCreds, code)', pairingBranch);
  const intervention = runtimeSource.indexOf("pairing_failed_before_registration_owner_restart_required", cleanup);
  const branchEnd = runtimeSource.indexOf('const hasPartialAuthState', pairingBranch);
  assert.ok(closeListener >= 0);
  assert.match(runtimeSource.slice(closeListener, closeListener + 900), /websocketCloseCode/);
  assert.match(runtimeSource.slice(closeListener, closeListener + 900), /websocketCloseReason/);
  assert.ok(pairingBranch >= 0 && cleanup > pairingBranch && intervention > cleanup && branchEnd > intervention);
  const branch = runtimeSource.slice(pairingBranch, branchEnd);
  const interruptionDeclaration = runtimeSource.lastIndexOf('const interruptedPairing = AUTH_MODE', pairingBranch);
  assert.ok(interruptionDeclaration >= 0 && interruptionDeclaration < pairingBranch);
  assert.match(runtimeSource.slice(interruptionDeclaration, pairingBranch), /pairingCodeIssued && !registeredSession/);
  assert.match(branch, /Automatic code rotation is disabled/);
  assert.equal(branch.includes('scheduleReconnect('), false);

  const listener = runtimeSource.indexOf("sock.ev.on('connection.update'");
  const closeHandler = runtimeSource.indexOf(
    "if (connection === 'close') {\n        // Baileys emits this update before afterConnectionEnded",
    listener
  );
  assert.ok(closeHandler >= 0);
  const closeSource = runtimeSource.slice(closeHandler, closeHandler + 900);
  assert.equal(closeSource.includes('setImmediate(() => {'), true);
  assert.equal(closeSource.includes('queueMicrotask'), false);
});

test('runtime delegates transient reconnects to Baileys without replacing the socket', async () => {
  const runtimeSource = await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const policyStart = runtimeSource.indexOf('const decision = getBaileysManagedReconnectDecision');
  const closeBranch = runtimeSource.indexOf('const managedReconnect = internalReconnectScheduled', policyStart);
  assert.match(runtimeSource, /autoConnect:\s*false/);
  assert.match(runtimeSource, /browser:\s*Browsers\.ubuntu\('Chrome'\)/);
  assert.match(runtimeSource, /sock\.connect\(\)/);
  assert.ok(policyStart >= 0 && closeBranch > policyStart);
  assert.equal(runtimeSource.slice(policyStart, closeBranch).includes('pairingCodeIssued'), true);
  assert.equal(runtimeSource.slice(closeBranch, closeBranch + 900).includes('Baileys mempertahankan socket yang sama'), true);
  assert.equal(runtimeSource.slice(closeBranch, closeBranch + 900).includes('scheduleReconnect('), false);
});

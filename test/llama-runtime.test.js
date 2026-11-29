import test from 'node:test';
import assert from 'node:assert/strict';
import { getLlamaRuntimeStatus } from '../src/ai/llama-runtime.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('local Llama runtime remains dormant when its module is loaded', () => {
  const status = getLlamaRuntimeStatus();
  assert.equal(status.serverRunning, false);
  assert.equal(status.modelAvailable, false);
  assert.equal(status.baseUrl, 'http://127.0.0.1:11434');
  assert.equal(status.model, 'llama3.2:3b');
});

test('Ocha startup does not probe or invoke the Llama binary', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const entry = fs.readFileSync(path.join(root, 'src/index.js'), 'utf8');
  assert.doesNotMatch(packageJson.scripts.prestart, /llama|ollama/i);
  assert.doesNotMatch(packageJson.scripts.predev, /llama|ollama/i);
  assert.doesNotMatch(entry, /checkLlamaInstallation/);
  const status = getLlamaRuntimeStatus();
  assert.equal(status.serverRunning, false);
  assert.equal(status.modelAvailable, false);
});

test('Llama is ordered after ChatNivo and startup bootstrap does not start or pull a model', () => {
  const providers = fs.readFileSync(path.join(root, 'src/ai/providers.js'), 'utf8');
  assert.ok(providers.indexOf('generateWithChatNivo(messages') < providers.indexOf('generateWithLlama(messages'));
  const bootstrap = fs.readFileSync(path.join(root, 'scripts/bootstrap/llama-runtime.js'), 'utf8');
  assert.doesNotMatch(bootstrap, /spawn\([^\n]*\[\s*['"]serve['"]/);
  assert.doesNotMatch(bootstrap, /ollama['"],\s*\[['"]pull['"]/);
});

test('final local Llama activation starts only on generation and uses only a preinstalled model', async t => {
  const { generateWithLlama, setLlamaOwnerNotifier } = await import('../src/ai/llama-runtime.js');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ocha-llama-test-'));
  const fakeBin = path.join(temp, 'bin');
  fs.mkdirSync(fakeBin, { recursive: true });
  const executable = path.join(fakeBin, 'ollama');
  const logFile = path.join(temp, 'ollama-args.log');
  fs.writeFileSync(
    executable,
    `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(logFile)}\ncase "$1" in --version) echo 'ollama version test'; exit 0 ;; serve) exit 0 ;; pull) exit 0 ;; *) exit 0 ;; esac\n`,
    { mode: 0o700 },
  );
  fs.chmodSync(executable, 0o700);
  const previousPath = process.env.PATH;
  const previousFetch = globalThis.fetch;
  const notifications = [];
  let tagCalls = 0;
  process.env.PATH = `${fakeBin}${path.delimiter}${previousPath || ''}`;
  setLlamaOwnerNotifier(async message => notifications.push(message));
  globalThis.fetch = async url => {
    if (String(url).endsWith('/api/tags')) {
      tagCalls += 1;
      if (tagCalls <= 3) throw new TypeError('Ollama server is not running yet');
      const models = [{ name: 'llama3.2:3b', model: 'llama3.2:3b' }];
      return new Response(JSON.stringify({ models }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (String(url).endsWith('/api/chat')) {
      return new Response(
        JSON.stringify({ message: { content: 'Jawaban dari Llama lokal.' }, prompt_eval_count: 12, eval_count: 8 }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    throw new Error(`Unexpected Ollama URL: ${url}`);
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    setLlamaOwnerNotifier(null);
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const result = await generateWithLlama([{ role: 'user', content: 'Halo' }], { timeoutMs: 5000 });
  assert.equal(result.content, 'Jawaban dari Llama lokal.');
  assert.equal(result.provider, 'llama-local');
  assert.ok(tagCalls >= 4, 'server readiness and model catalogue are checked before inference');
  assert.ok(notifications.some(message => message.includes('OCHA LLAMA AI DIAKTIFKAN')));
  const args = fs.readFileSync(logFile, 'utf8');
  assert.match(args, /--version/);
  assert.match(args, /serve/);
  assert.doesNotMatch(args, /pull/);
});

test('final Llama fallback fails closed when the configured model is missing and never auto-pulls it', async t => {
  const { generateWithLlama } = await import('../src/ai/llama-runtime.js');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ocha-llama-missing-model-'));
  const fakeBin = path.join(temp, 'bin');
  fs.mkdirSync(fakeBin, { recursive: true });
  const executable = path.join(fakeBin, 'ollama');
  const logFile = path.join(temp, 'ollama-args.log');
  fs.writeFileSync(
    executable,
    `#!/bin/sh\nprintf '%s\n' "$*" >> ${JSON.stringify(logFile)}\ncase "$1" in --version) echo 'ollama version test'; exit 0 ;; *) exit 0 ;; esac\n`,
    { mode: 0o700 },
  );
  fs.chmodSync(executable, 0o700);
  const previousPath = process.env.PATH;
  const previousFetch = globalThis.fetch;
  process.env.PATH = `${fakeBin}${path.delimiter}${previousPath || ''}`;
  globalThis.fetch = async url => {
    if (String(url).endsWith('/api/tags')) {
      return new Response(JSON.stringify({ models: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error(`Unexpected Ollama URL: ${url}`);
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    fs.rmSync(temp, { recursive: true, force: true });
  });

  await assert.rejects(
    generateWithLlama([{ role: 'user', content: 'Halo' }], { timeoutMs: 5000 }),
    error => error.code === 'LLAMA_MODEL_MISSING' && /ollama pull/.test(error.message),
  );
  const args = fs.readFileSync(logFile, 'utf8');
  assert.match(args, /--version/);
  assert.doesNotMatch(args, /pull|serve/);
});

test('Ollama binary installation is opt-in and never downloaded implicitly by npm start', () => {
  const bootstrap = fs.readFileSync(path.join(root, 'scripts/bootstrap/llama-runtime.js'), 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const runtime = JSON.parse(fs.readFileSync(path.join(root, 'config/runtime.json'), 'utf8'));
  assert.equal(runtime.llama.autoInstallRuntime, false);
  assert.equal(packageJson.scripts['llama:install'], 'node scripts/bootstrap/llama-runtime.js --install');
  assert.match(bootstrap, /const explicitInstall = process\.argv\.includes\('--install'\)/);
  assert.doesNotMatch(bootstrap, /OCHA_LLAMA_INSTALL/);
  assert.ok(bootstrap.indexOf('if (!explicitInstall)') < bootstrap.indexOf("run('curl',"));
});

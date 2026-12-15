/** Exercises server configuration flags, real prompts, and dotenv output without real secrets. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseEnv, stripVTControlCharacters } from 'node:util';
import { REGION_PROMPT, SERVER_CONFIG, runCommand, runInteractive, snapshot } from './cli.js';

const CONFIGURE = 'Configure Antom credentials now?';
const PROMPTS = [CONFIGURE, 'Client ID', 'Antom public key', 'Merchant private key'];
const FLAGS = ['--clientid', '012345', '--publickey', 'fake-public-key', '--privatekey', 'fake-private-key'];
// Explicitly bypass the region prompt when testing only credential behavior.
const REGION = ['--region', 'na'];
const GATEWAY = 'https://open-na-global.alipay.com';

test('credential flags populate only the selected server .env', async (t) => {
  const directory = await temporaryDirectory(t);
  for (const server of ['node', 'node-typescript']) {
    for (const paired of [false, true]) {
      const folder = `${server}-${paired}`;
      const result = runCommand(directory, [folder, '-t', server, ...(paired ? ['-t', 'react-ts'] : []),
        ...FLAGS, ...REGION, '--no-immediate'], { tty: [true, true] });
      assert.equal(result.status, 0, result.stderr);
      assert.doesNotMatch(result.stdout, new RegExp(CONFIGURE));
      assert.doesNotMatch(result.stdout + result.stderr, /fake-private-key/);
      const target = join(directory, folder, paired ? 'server' : '');
      const env = parseEnv(await readFile(join(target, '.env'), 'utf8'));
      assert.equal(env.ANTOM_CLIENT_ID, '012345');
      assert.equal(env.ANTOM_PUBLIC_KEY, 'fake-public-key');
      assert.equal(env.YOUR_PRIVATE_KEY, 'fake-private-key');
      assert.equal(env.PAYMENT_NOTIFY_URL, 'https://example.com/payment-notify');
      assert.doesNotMatch(await readFile(join(target, '.env.example'), 'utf8'), /fake-(public|private)-key/);
      if (process.platform !== 'win32') assert.equal((await stat(join(target, '.env'))).mode & 0o777, 0o600);
      if (paired) await assert.rejects(access(join(directory, folder, 'client/.env')), { code: 'ENOENT' });
    }
  }

  const help = runCommand(directory, ['--help']);
  for (const flag of ['--clientid', '--publickey', '--privatekey']) assert.ok(help.stdout.includes(flag));
  const pem = '-----BEGIN PRIVATE KEY-----\nFAKE+KEY/$&=\n-----END PRIVATE KEY-----';
  const publicPem = '-----BEGIN PUBLIC KEY-----\\nFAKE+KEY/=\\n-----END PUBLIC KEY-----';
  const escaped = runCommand(directory, ['pem', '-t', 'node', '--no-interactive', ...REGION,
    '--clientid', 'old', '--clientid=000123', `--publickey=${publicPem}`, `--privatekey=${pem}`]);
  assert.equal(escaped.status, 0, escaped.stderr);
  const decoded = parseEnv(await readFile(join(directory, 'pem/.env'), 'utf8'));
  assert.equal(decoded.ANTOM_CLIENT_ID, '000123');
  assert.equal(decoded.YOUR_PRIVATE_KEY, pem);
  assert.equal(decoded.ANTOM_PUBLIC_KEY, publicPem.replaceAll('\\n', '\n'));
  assert.doesNotMatch(escaped.stdout + escaped.stderr, /FAKE\+KEY/);
  const loaded = spawnSync(process.execPath, [`--env-file=${join(directory, 'pem/.env')}`, '-e',
    'process.stdout.write(JSON.stringify({ private: process.env.YOUR_PRIVATE_KEY, public: process.env.ANTOM_PUBLIC_KEY }))'],
  { env: {}, encoding: 'utf8' });
  assert.equal(loaded.status, 0, loaded.stderr);
  assert.deepEqual(JSON.parse(loaded.stdout), { private: pem, public: publicPem.replaceAll('\\n', '\n') });

  const partial = runCommand(directory, ['partial', '-t', 'node', '--no-interactive', ...REGION, '--clientid', 'partial-id']);
  assert.equal(partial.status, 0, partial.stderr);
  const defaults = parseEnv(await readFile(join(directory, 'partial/.env.example'), 'utf8'));
  const partialEnv = parseEnv(await readFile(join(directory, 'partial/.env'), 'utf8'));
  assert.deepEqual(partialEnv, { ...defaults, ANTOM_CLIENT_ID: 'partial-id', ANTOM_GATEWAY_URL: GATEWAY });
});

test('credential prompts support configure now, later, partial flags, and cancellation', async (t) => {
  const directory = await temporaryDirectory(t);
  const completed = await runInteractive(directory,
    ['y\r', 'typed-client\r', 'typed-public\r', 'typed-private\r'],
    ['typed', '-t', 'node', ...REGION, '--no-immediate'], { prompts: PROMPTS, env: { FORCE_COLOR: '1' } });
  assert.equal(completed.status, 0, completed.stderr);
  const env = parseEnv(await readFile(join(directory, 'typed/.env'), 'utf8'));
  assert.equal(env.ANTOM_CLIENT_ID, 'typed-client');
  assert.equal(env.ANTOM_PUBLIC_KEY, 'typed-public');
  assert.equal(env.YOUR_PRIVATE_KEY, 'typed-private');
  assert.equal(env.ANTOM_GATEWAY_URL, GATEWAY);
  assert.doesNotMatch(completed.stdout + completed.stderr, /typed-private/);
  assert.match(completed.stdout, /\u001b\[1mClient ID\u001b\[22m/);
  assert.match(completed.stdout, /\u001b\[36mAntom Dashboard > Developer/);
  const output = stripVTControlCharacters(completed.stdout);
  for (const [label, nextLabel, menu] of [
    ['Client ID', 'Antom public key', 'Quick Start'],
    ['Antom public key', 'Merchant private key', 'Key Configuration'],
    ['Merchant private key', 'Created ', 'Key Configuration'],
  ]) {
    const section = output.slice(output.indexOf(label), output.indexOf(nextLabel));
    assert.ok(section.startsWith(`${label}(`), section);
    assert.ok(section.includes(`Antom Dashboard > Developer > ${menu})`), section);
  }

  const partial = await runInteractive(directory, ['y\r', 'other-public\r', 'other-private\r'],
    ['partial', '-t', 'node-typescript', ...REGION, '--clientid', 'flag-client', '--no-immediate'], {
      prompts: [CONFIGURE, 'Antom public key', 'Merchant private key'],
    });
  assert.equal(partial.status, 0, partial.stderr);
  assert.doesNotMatch(partial.stdout, /Client ID/);
  assert.equal(parseEnv(await readFile(join(directory, 'partial/.env'), 'utf8')).ANTOM_CLIENT_ID, 'flag-client');
  assert.doesNotMatch(partial.stdout + partial.stderr, /other-private/);

  const laterPartial = runCommand(directory,
    ['later-partial', '-t', 'node', ...REGION, '--clientid', 'keep-client', '--no-immediate'], {
      tty: [true, true], input: 'n\r',
    });
  assert.equal(laterPartial.status, 0, laterPartial.stderr);
  const laterValues = parseEnv(await readFile(join(directory, 'later-partial/.env'), 'utf8'));
  assert.equal(laterValues.ANTOM_CLIENT_ID, 'keep-client');
  assert.equal(laterValues.YOUR_PRIVATE_KEY, 'YOUR_PKCS8_PRIVATE_KEY');

  for (const [index, input] of ['\r', 'n\r'].entries()) {
    const folder = `later-${index}`;
    const skipped = runCommand(directory, [folder, '-t', 'node', ...REGION, '--no-immediate'], { tty: [true, true], input });
    assert.equal(skipped.status, 0, skipped.stderr);
    assert.match(stripVTControlCharacters(skipped.stdout), /No, configure in server\/\.env file later/);
    assert.doesNotMatch(skipped.stdout, /Merchant private key/);
    assert.deepEqual(parseEnv(await readFile(join(directory, folder, '.env'), 'utf8')),
      { ...parseEnv(await readFile(join(directory, folder, '.env.example'), 'utf8')), ANTOM_GATEWAY_URL: GATEWAY });
  }

  for (let step = 0; step < PROMPTS.length; step++) {
    const folder = `cancel-${step}`;
    await mkdir(join(directory, folder));
    await writeFile(join(directory, folder, 'keep.txt'), 'keep');
    const inputs = ['y\r', 'cancel-client\r', 'cancel-public\r'].slice(0, step).concat('\u0003');
    const result = await runInteractive(directory, inputs,
      [folder, '-t', 'node', ...REGION, '--overwrite', '--no-immediate'], { prompts: PROMPTS.slice(0, step + 1) });
    assert.equal(result.status, 130, result.stderr);
    assert.deepEqual(await readdir(join(directory, folder)), ['keep.txt']);
    assert.equal(await readFile(join(directory, folder, 'keep.txt'), 'utf8'), 'keep');
  }
});

test('colors CLI status while keeping NO_COLOR and piped output plain', async (t) => {
  const directory = await temporaryDirectory(t);
  for (const [folder, env, tty] of [
    ['color', { FORCE_COLOR: '1' }, [false, false]],
    ['no-color', { NO_COLOR: '1' }, [true, true]],
    ['pipe', {}, [false, false]],
  ]) {
    const created = runCommand(directory, [folder, '-t', 'react', '--no-interactive', '--no-immediate'], { env, tty });
    const failed = runCommand(directory, ['--unknown'], { env, tty });
    assert.equal(created.status, 0, created.stderr);
    assert.equal(failed.status, 1, failed.stderr);
    if (folder === 'color') {
      assert.match(created.stdout, /\u001b\[32mCreated /);
      assert.match(created.stdout, /\u001b\[36mnpm install/);
      assert.match(failed.stderr, /\u001b\[31mUnknown option/);
    } else {
      assert.equal(created.stdout, stripVTControlCharacters(created.stdout));
      assert.equal(failed.stderr, stripVTControlCharacters(failed.stderr));
    }
  }
});

test('non-interactive, agent and client-only creation never prompt for credentials', async (t) => {
  const directory = await temporaryDirectory(t);
  for (const [index, [flags, options]] of [
    [['--no-interactive'], { tty: [true, true] }],
    [[], { tty: [false, false] }],
    [[], { tty: [true, false] }],
    [[], { tty: [false, true] }],
    [[], { tty: [true, true], env: { AI_AGENT: 'test-agent' } }],
    [[], { tty: [true, true], env: { CODEX_THREAD_ID: 'test-thread' } }],
  ].entries()) {
    const args = [`skip-${index}`, '-t', 'node', '--no-immediate', ...flags];
    const missing = runCommand(directory, args, options);
    assert.equal(missing.status, 1, missing.stderr);
    assert.match(missing.stderr, /Region is required.*--region/);
    assert.ok(!missing.stdout.includes(REGION_PROMPT));
    await assert.rejects(access(join(directory, `skip-${index}`)), { code: 'ENOENT' });
    const result = runCommand(directory, [...args, ...REGION], options);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!result.stdout.includes(CONFIGURE));
  }
  const client = runCommand(directory, ['client', '-t', 'react-ts', '--no-immediate'], { tty: [true, true] });
  assert.equal(client.status, 0, client.stderr);
  assert.ok(!client.stdout.includes(CONFIGURE));
  assert.ok(!client.stdout.includes(REGION_PROMPT));
});

test('invalid credentials fail without leaking values or clearing the destination', async (t) => {
  const directory = await temporaryDirectory(t);
  await mkdir(join(directory, 'existing'));
  await writeFile(join(directory, 'existing/keep.txt'), 'keep');
  const before = await snapshot(directory);
  for (const [flags, pattern] of [
    ...['clientid', 'publickey', 'privatekey'].flatMap((name) => [
      [[`--${name}`], /requires a value/],
      [[`--${name}=`], /requires a value/],
      [[`--no-${name}`], /requires a value/],
    ]),
    [['--clientid', 'one\nINJECTED=1'], /single line/],
    [['--privatekey', 'secret"invalid'], /unsupported characters/],
    [['--privatekey', '-----BEGIN PRIVATE KEY-----\nDO-NOT-ECHO-THIS-KEY\n-----END PRIVATE KEY-----'], /--option=value/],
  ]) {
    const result = runCommand(directory, ['existing', '-t', 'node', '--overwrite', '--no-interactive', ...flags]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, pattern);
    assert.doesNotMatch(result.stdout + result.stderr, /secret"invalid|INJECTED|DO-NOT-ECHO-THIS-KEY/);
    assert.deepEqual(await snapshot(directory), before);
  }
  const client = runCommand(directory, ['client', '-t', 'react', '--privatekey', 'private-sentinel']);
  assert.equal(client.status, 1, client.stderr);
  assert.match(client.stderr, /require a server template/);
  assert.doesNotMatch(client.stdout + client.stderr, /private-sentinel/);
  await assert.rejects(access(join(directory, 'client')), { code: 'ENOENT' });

  const failedWrite = runCommand(directory, ['existing', '-t', 'node', '--overwrite', '--no-interactive', ...REGION, ...FLAGS], {
    setup: `import fs from 'node:fs/promises';
      import { syncBuiltinESMExports } from 'node:module';
      const originalWrite = fs.writeFile;
      fs.writeFile = async (path, ...args) => {
        if (String(path).endsWith('/template/.env')) throw new Error('Injected credential write failure');
        return originalWrite(path, ...args);
      };
      syncBuiltinESMExports();`,
  });
  assert.equal(failedWrite.status, 1, failedWrite.stderr);
  assert.match(failedWrite.stderr, /Injected credential write failure/);
  assert.doesNotMatch(failedWrite.stdout + failedWrite.stderr, /fake-private-key/);
  assert.deepEqual(await snapshot(directory), before);
});

test('ignore keeps existing credential files, including symlinks, without reading or overwriting them', async (t) => {
  const directory = await temporaryDirectory(t);
  for (const link of [false, true]) {
    const folder = `existing-${link}`;
    await mkdir(join(directory, folder));
    const existing = 'ANTOM_CLIENT_ID=existing\nYOUR_PRIVATE_KEY=keep-this-key\nANTOM_GATEWAY_URL=https://open-de-global.alipay.com\n';
    const outside = join(directory, `${folder}.env`);
    await writeFile(outside, existing);
    if (link) await symlink(outside, join(directory, folder, '.env'));
    else await writeFile(join(directory, folder, '.env'), existing);
    const skipped = runCommand(directory, [folder, '-t', 'node', '--no-immediate'], {
      tty: [true, true], input: '\u001b[B\u001b[B\r',
    });
    assert.equal(skipped.status, 0, skipped.stderr);
    assert.ok(!skipped.stdout.includes(CONFIGURE));
    assert.ok(!skipped.stdout.includes(REGION_PROMPT));
    assert.equal(await readFile(join(directory, folder, '.env'), 'utf8'), existing);
    for (const flags of [['--privatekey', 'new-key'], ['--region', 'asia']]) {
      const supplied = runCommand(directory, [folder, '-t', 'node', ...flags], {
        tty: [true, true], input: '\u001b[B\u001b[B\r',
      });
      assert.equal(supplied.status, 1, supplied.stderr);
      assert.match(supplied.stderr, /Existing .env is preserved/);
    }
    assert.equal(await readFile(outside, 'utf8'), existing);
    assert.equal(await readFile(join(directory, folder, '.env'), 'utf8'), existing);
  }
});

test('maps all account regions and prompts before optional credentials', async (t) => {
  const directory = await temporaryDirectory(t);
  const regions = [
    ['us', 'https://open.antglobal-us.com'],
    ['na', GATEWAY],
    ['asia', 'https://open-sea-global.alipay.com'],
    ['eu', 'https://open-de-global.alipay.com'],
  ];
  for (const [index, [region, gateway]] of regions.entries()) {
    for (const server of ['node', 'node-typescript']) {
      for (const paired of [false, true]) {
        const folder = `${region}-${server}-${paired}`;
        const result = runCommand(directory, [folder, '-t', server, ...(paired ? ['-t', 'react-ts'] : []),
          '--no-interactive', ...SERVER_CONFIG, `--region=${region}`]);
        assert.equal(result.status, 0, result.stderr);
        assert.ok(!result.stdout.includes(REGION_PROMPT));
        const target = join(directory, folder, paired ? 'server' : '');
        assert.equal(parseEnv(await readFile(join(target, '.env'), 'utf8')).ANTOM_GATEWAY_URL, gateway);
        assert.equal(parseEnv(await readFile(join(target, '.env.example'), 'utf8')).ANTOM_GATEWAY_URL, '');
        if (paired) await assert.rejects(access(join(directory, folder, 'client/.env')), { code: 'ENOENT' });
      }
    }
    // Confirming the region is required even when all credentials are supplied or deferred.
    const withCredentials = index % 2 === 1;
    const inputs = ['\u001b[B'.repeat(index) + '\r', ...(withCredentials ? [] : ['n\r'])];
    const selected = await runInteractive(directory, inputs,
      [`selected-${region}`, '-t', 'node', '--no-immediate', ...(withCredentials ? FLAGS : [])], {
        prompts: [REGION_PROMPT, CONFIGURE],
      });
    assert.equal(selected.status, 0, selected.stderr);
    assert.match(selected.stdout, /check the domain in Antom[\s\S]*Dashboard/);
    assert.ok(selected.stdout.includes(gateway));
    if (withCredentials) assert.ok(!selected.stdout.includes(CONFIGURE));
    else assert.ok(selected.stdout.indexOf(REGION_PROMPT) < selected.stdout.indexOf(CONFIGURE));
    const values = parseEnv(await readFile(join(directory, `selected-${region}/.env`), 'utf8'));
    assert.equal(values.ANTOM_GATEWAY_URL, gateway);
    assert.equal(values.ANTOM_CLIENT_ID, withCredentials ? '012345' : 'SANDBOX_YOUR_CLIENT_ID');
  }
  const help = runCommand(directory, ['--help']);
  assert.match(help.stdout, /--region <name>/);
  for (const [region] of regions) assert.ok(help.stdout.includes(region));
});

test('invalid or cancelled region selection leaves the destination untouched', async (t) => {
  const directory = await temporaryDirectory(t);
  await mkdir(join(directory, 'existing'));
  await writeFile(join(directory, 'existing/keep.txt'), 'keep');
  const before = await snapshot(directory);
  for (const flags of [[], ['--region'], ['--region='], ['--no-region'],
    ['--region', 'unknown'], ['--region', 'https://untrusted.example/SECRET'],
    ['--region=asia\nINJECTED=1']]) {
    const result = runCommand(directory, ['existing', '-t', 'node', '--overwrite', '--no-interactive', ...flags]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /--region/);
    assert.doesNotMatch(result.stdout + result.stderr, /SECRET|INJECTED/);
    assert.deepEqual(await snapshot(directory), before);
  }
  for (const folder of ['new/nested', 'existing']) {
    const cancelled = await runInteractive(directory, ['\u0003'],
      [folder, '-t', 'node-typescript', '-t', 'react-ts', '--overwrite'], { prompts: [REGION_PROMPT] });
    assert.equal(cancelled.status, 130, cancelled.stderr);
    assert.ok(!cancelled.stdout.includes(CONFIGURE));
    assert.deepEqual(await snapshot(directory), before);
  }
  const client = runCommand(directory, ['client', '-t', 'react-ts', '--region', 'asia']);
  assert.equal(client.status, 1, client.stderr);
  assert.match(client.stderr, /require a server template/);
  assert.deepEqual(await snapshot(directory), before);
});

async function temporaryDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), 'antom-credentials-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

/**
 * Covers CLI parsing, template selection, copying, and overwrite protection.
 */
import assert from 'node:assert/strict';
import { access, lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { parseEnv } from 'node:util';
import { createSample, TEMPLATE_GROUPS, TEMPLATE_NAMES } from '../dist/create-sample.js';
import { REGION_PROMPT, SERVER_CONFIG, runCommand, runInteractive, snapshot } from './cli.js';

const temporaryDirectories = [];
const { engines: { node: requiredNode } } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8'),
);
// Move from each default selection to the first option, None.
const SKIP_SERVER = '\u001b[A'.repeat(2) + '\r';
const SKIP_CLIENT = '\u001b[A'.repeat(4) + '\r';

after(async () => Promise.all(temporaryDirectories.map((directory) => rm(directory, {
  recursive: true,
  force: true,
}))));

test('creates every bundled template with a usable package and .gitignore', async () => {
  const baseDirectory = await temporaryDirectory();

  const templates = await readdir(new URL('../templates/client/', import.meta.url), { withFileTypes: true });
  for (const template of templates.filter((entry) => entry.isDirectory())) {
    assert.ok(TEMPLATE_NAMES.includes(template.name), `${template.name} must be registered in the CLI`);
  }

  for (const template of TEMPLATE_NAMES) {
    const group = template.startsWith('node') ? 'server' : 'client';
    const destination = await createSample(template, baseDirectory, {
      folder: template, serverConfig: group === 'server' ? { region: 'na' } : {},
    });
    const manifest = await readFile(join(destination, 'package.json'), 'utf8');
    assert.equal(JSON.parse(manifest).engines.node, requiredNode);
    assert.doesNotMatch(manifest, /\bnpm (?:run|start)\b/);
    assert.equal(manifest,
      await readFile(new URL(`../templates/${group}/${template}/package.json`, import.meta.url), 'utf8'));
    assert.match(await readFile(join(destination, '.gitignore'), 'utf8'), /^\.env$/m);
    if (group === 'server') assert.deepEqual(
      parseEnv(await readFile(join(destination, '.env'), 'utf8')),
      { ...parseEnv(await readFile(join(destination, '.env.example'), 'utf8')), ANTOM_GATEWAY_URL: 'https://open-na-global.alipay.com' },
    );
  }
});

test('creates a root npm workspace for every server and client combination', async () => {
  const directory = await temporaryDirectory();
  const expected = JSON.parse(await readFile(new URL('../templates/fullstack/package.json', import.meta.url), 'utf8'));
  assert.equal(expected.engines.node, requiredNode);
  assert.equal(expected.private, true);
  assert.deepEqual(expected.workspaces, ['server', 'client']);
  assert.deepEqual(expected.scripts, { dev: 'concurrently --kill-others --names server,client' });
  expected.scripts.dev += ' "npm run dev --workspace server" "npm run dev --workspace client"';
  assert.ok(expected.devDependencies.concurrently);
  for (const server of TEMPLATE_GROUPS.server) {
    for (const client of TEMPLATE_GROUPS.client) {
      const folder = `${server}-${client}`;
      const result = runCommand(directory, ['-t', server, '-t', client, folder, '--region', 'na', '--no-interactive']);
      assert.equal(result.status, 0, result.stderr);
      const destination = join(directory, folder);
      assert.deepEqual(JSON.parse(await readFile(join(destination, 'package.json'), 'utf8')), expected);
      assert.deepEqual(await readdir(destination), ['.gitignore', 'client', 'package.json', 'server']);
      assert.match(await readFile(join(destination, '.gitignore'), 'utf8'), /^node_modules\/$/m);
      await access(join(destination, 'server/.env'));
    }
  }
});

test('rejects unknown templates', async () => {
  await assert.rejects(createSample('unknown'), /Unknown template/);
  await assert.rejects(createSample([]), /At least one/);
  await assert.rejects(createSample(['node', 'unknown']), /Unknown template/);
  await assert.rejects(createSample(['node', 'node-typescript']), /at most one server/);
  await assert.rejects(createSample(['react', 'vue']), /at most one client/);
});

test('does not overwrite an existing directory', async () => {
  const baseDirectory = await temporaryDirectory();
  const destination = join(baseDirectory, 'node');
  await mkdirAndMark(destination);

  await assert.rejects(createSample('node', baseDirectory, { folder: 'node', interactive: false }), /--overwrite/);
  assert.equal(await readFile(join(destination, 'keep.txt'), 'utf8'), 'keep');
});

test('parses root CLI help and sample options', async () => {
  const baseDirectory = await temporaryDirectory();
  const runCli = (args, options) => runCommand(baseDirectory, args, options);

  for (const args of [['--help'], ['-h'], ['app', '--help'],
    ['-h', '-t', 'node', 'app'], ['--template', 'node', '--help']]) {
    const result = runCli(args);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /create-antom \[folder\] \[options\]/);
    assert.match(result.stdout, /create-antom --template <name> \[folder\]/);
    assert.match(result.stdout, /-t, --template/);
    assert.match(result.stdout, /--no-interactive/);
    assert.match(result.stdout, /--overwrite/);
    assert.match(result.stdout, /Templates:/);
    assert.doesNotMatch(result.stdout, /Commands:|antom sample|antom <command>/);
  }

  for (const [args, error] of [
    [[], /Template is required.*TTY/],
    [['--interactive'], /Template is required.*TTY/],
    [['sample', 'create', '-t', 'react'], /Only one target folder is allowed/],
    [['node', 'extra'], /create-antom \[folder\]/],
    [['-t', 'react', 'first', 'second'], /Only one target folder is allowed/],
    [['node', '--unknown'], /Unknown option: --unknown/],
    [['-x'], /Unknown option: -x/],
    [['-t', 'unknown'], /Unknown template/],
    [['--template=--help'], /Unknown template "--help"/],
    [['react'], /Template is required.*TTY/],
    [['-t'], /Template is required/],
    [['--no-template'], /--template requires a template name/],
    [['--templete', 'react'], /Unknown option: --templete/],
    [['-t', 'node', '--template', 'node-typescript'], /at most one server/],
    [['--template', 'vue', '-t', 'react'], /at most one client/],
  ]) {
    const result = runCli(args);
    assert.equal(result.status, 1, JSON.stringify(args));
    assert.match(result.stderr, error);
  }

  for (const tty of [[false, false], [false, true], [true, false]]) {
    const result = runCli([], { tty, input: '\r' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Template is required.*TTY/);
    assert.doesNotMatch(result.stdout, /Select a (?:server|client) template/);
  }

  for (const flags of [['--no-interactive'], ['--interactive=false'],
    ['--interactive', '--no-interactive'], ['--interactive', '--interactive=false']]) {
    for (const tty of [[false, false], [true, true]]) {
      const result = runCli([...flags], { tty, input: '\r' });
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, /Template is required.*--no-interactive/);
      assert.doesNotMatch(result.stdout, /Select a (?:server|client) template/);
    }
  }

  for (const env of [{ AI_AGENT: 'test-agent' }, { CODEX_THREAD_ID: 'test-thread' }]) {
    for (const tty of [[false, false], [true, true]]) {
      for (const flags of [[], ['--interactive']]) {
        const result = runCli([...flags], { tty, env, input: '\r' });
        assert.equal(result.status, 1, result.stderr);
        if (tty.every(Boolean)) {
          assert.match(result.stderr, /AI agent detected.*create-antom --template <name>.*--no-interactive/);
        } else {
          assert.match(result.stderr, /Template is required.*TTY/);
          assert.doesNotMatch(result.stderr, /AI agent detected/);
        }
        assert.doesNotMatch(result.stdout, /Select a (?:server|client) template/);
      }
    }
    const disabled = runCli(['--no-interactive'], { tty: [true, true], env });
    assert.match(disabled.stderr, /Template is required.*--no-interactive/);
    assert.doesNotMatch(disabled.stderr, /AI agent detected/);
  }
  assert.deepEqual(await readdir(baseDirectory), []);

  const cancelled = runCli([], { tty: [true, true], input: '\u0003' });
  assert.equal(cancelled.status, 130, cancelled.stderr);
  assert.match(cancelled.stdout, /Sample creation cancelled/);
  assert.deepEqual(await readdir(baseDirectory), []);

  for (const args of [['--template', 'react', 'webapp'],
    ['-t', 'node-typescript', '--region', 'na', '--', 'backend'],
    ['--no-interactive', '--template=vue', 'client']]) {
    const result = runCli(args);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Created .* sample at/);
    await access(join(baseDirectory, args.at(-1), '.gitignore'));
  }

  const selected = await runInteractive(baseDirectory, ['\r', SKIP_CLIENT, '\r', 'n\r'], ['selected', '--no-immediate']);
  assert.equal(selected.status, 0, selected.stderr);
  assert.match(selected.stdout, /Select a (?:server|client) template/);
  assert.match(selected.stdout, /Created node-typescript sample at/);
  await access(join(baseDirectory, 'selected', '.gitignore'));

  const explicit = runCli(['svelte', '-t', 'svelte', '--no-interactive'], { tty: [true, true] });
  assert.equal(explicit.status, 0, explicit.stderr);
  assert.doesNotMatch(explicit.stdout, /Select a (?:server|client) template/);
  await access(join(baseDirectory, 'svelte', '.gitignore'));

  for (const [template, flags] of [['react-ts', ['--no-interactive']], ['svelte-ts', []]]) {
    const result = runCli(['--template', template, template, ...flags], { env: { AI_AGENT: 'test-agent' } });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Created .* sample at/);
    assert.doesNotMatch(result.stdout, /Select a (?:server|client) template/);
    await access(join(baseDirectory, template, '.gitignore'));
  }
});

test('exposes create-antom and defaults to node-typescript and react-ts', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const lockfile = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
  assert.equal(manifest.name, 'create-antom');
  assert.deepEqual(manifest.bin, { 'create-antom': 'dist/index.js' });
  for (const metadata of [lockfile, lockfile.packages['']]) {
    assert.equal(metadata.name, manifest.name);
    assert.equal(metadata.version, manifest.version);
  }
  assert.deepEqual(lockfile.packages[''].bin, manifest.bin);

  const baseDirectory = await temporaryDirectory();
  const result = await runInteractive(baseDirectory, ['\r', '\r', '\r', 'n\r'], ['.', '--no-immediate']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Select a (?:server|client) template/);
  assert.match(result.stdout, /Created node-typescript \+ react-ts sample at/);
  assert.deepEqual(await readdir(baseDirectory), ['.gitignore', 'client', 'package.json', 'server']);
  await access(join(baseDirectory, 'server/src/server.ts'));
  await access(join(baseDirectory, 'client/src/main.tsx'));
});

test('can skip either template group, but cannot skip both or write after cancellation', async () => {
  for (const [inputs, status, template] of [
    [['\r', SKIP_CLIENT, '\r', 'n\r'], 0, 'node-typescript'],
    [[SKIP_SERVER, '\r'], 0, 'react-ts'],
    [[SKIP_SERVER, SKIP_CLIENT], 1],
    [['\r', '\u0003'], 130],
  ]) {
    const directory = await temporaryDirectory();
    const result = await runInteractive(directory, inputs, ['.', '--no-immediate']);
    assert.equal(result.status, status, result.stderr);
    if (template) {
      assert.match(result.stdout, new RegExp(`Created ${template} sample at`));
      await access(join(directory, '.gitignore'));
      await assert.rejects(access(join(directory, 'server')), { code: 'ENOENT' });
      await assert.rejects(access(join(directory, 'client')), { code: 'ENOENT' });
    } else {
      assert.deepEqual(await readdir(directory), []);
      if (status === 1) assert.match(result.stderr, /At least one/);
    }
  }
});

test('creates in the current directory, an empty directory, or a custom nested folder', async () => {
  for (const folder of [undefined, '', '.', 'empty', 'my app', 'nested/app', '-folder', 'sample', 'create']) {
    const baseDirectory = await temporaryDirectory();
    if (folder === 'empty') await mkdir(join(baseDirectory, folder));
    const result = runCommand(baseDirectory, ['-t', 'react',
      ...(folder === undefined ? [] : ['--', folder])]);
    assert.equal(result.status, 0, result.stderr);
    await access(join(baseDirectory, folder ?? '', 'package.json'));
    await access(join(baseDirectory, folder ?? '', '.gitignore'));
    assert.doesNotMatch(result.stdout, /Select a (?:server|client) template|How should creation continue/);
  }

  for (const flags of [
    ['--template', 'node', '--template', 'react-ts'], ['-t', 'node', '-t', 'react-ts'],
    ['--template', 'node', '-t', 'react-ts'], ['-t', 'node', '--template', 'react-ts'],
  ]) {
    const baseDirectory = await temporaryDirectory();
    const destination = join(baseDirectory, '123');
    await mkdir(destination);
    await seedTarget(destination);
    const result = runCommand(baseDirectory, [...flags, '--region', 'na', '--overwrite', '123']);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(await readdir(destination), ['.gitignore', 'client', 'package.json', 'server']);
    await access(join(destination, 'server/.gitignore'));
    await access(join(destination, 'client/.gitignore'));
  }
});

test('defaults to no, cancels without changes, and supports yes and ignore', async () => {
  for (const [choice, input] of [['no', '\r'], ['cancel', '\u0003'],
    ['yes', '\u001b[B\r'], ['ignore', '\u001b[B\u001b[B\r']]) {
    for (const [template, paired] of [['react', false], ['react', true],
      ['node', false], ['node', true], ['node-typescript', false], ['node-typescript', true]]) {
      const baseDirectory = await temporaryDirectory();
      await seedTarget(baseDirectory);
      const group = template === 'react' ? 'client' : 'server';
      const component = paired ? join(baseDirectory, group) : baseDirectory;
      if (paired) {
        await mkdir(component);
        await seedTarget(component);
      }
      const before = await snapshot(baseDirectory);
      const args = ['.', '--no-immediate', '-t', template, ...(paired ? ['-t', group === 'client' ? 'node' : 'react'] : [])];
      const asksCredentials = choice === 'yes' && (group === 'server' || paired)
        || choice === 'ignore' && group === 'client' && paired;
      const result = asksCredentials
        ? await runInteractive(baseDirectory, [input, '\r', 'n\r'], args, {
          prompts: ['How should creation continue', REGION_PROMPT, 'Configure Antom credentials now?'],
        })
        : runCommand(baseDirectory, args, { tty: [true, true], input });
      assert.match(result.stdout, /How should creation continue/);
      if (choice === 'no' || choice === 'cancel') {
        assert.equal(result.status, 130, result.stderr);
        assert.deepEqual(await snapshot(baseDirectory), before);
      } else {
        assert.equal(result.status, 0, result.stderr);
        assert.equal(await readFile(join(component, 'package.json'), 'utf8'),
          await readFile(new URL(`../templates/${group}/${template}/package.json`, import.meta.url), 'utf8'));
        if (group === 'client') assert.equal(await readFile(join(component, 'src/main.jsx'), 'utf8'),
          await readFile(new URL('../templates/client/react/src/main.jsx', import.meta.url), 'utf8'));
        if (group === 'server') assert.equal(await readFile(join(component, '.env'), 'utf8') === before[paired ? 'server/.env' : '.env'],
          choice === 'ignore');
        for (const path of ['keep.txt', '.keep', 'src/keep.txt']) {
          if (choice === 'yes') await assert.rejects(access(join(baseDirectory, path)), { code: 'ENOENT' });
          else assert.equal(await readFile(join(baseDirectory, path), 'utf8'), before[path]);
        }
        if (paired) await access(join(baseDirectory, 'server/.gitignore'));
        if (paired && choice === 'ignore') {
          assert.equal(await readFile(join(component, 'src/keep.txt'), 'utf8'), before[`${group}/src/keep.txt`]);
        }
        assert.ok((await readdir(baseDirectory)).every((name) => !name.startsWith('.antom-sample-')));
      }
    }
  }
});

test('requires explicit overwrite outside human interactive terminals', async () => {
  const baseDirectory = await temporaryDirectory();
  await seedTarget(baseDirectory);
  const before = await snapshot(baseDirectory);
  for (const [tty, env, flags, agentHint] of [
    [[false, false], {}, [], false],
    [[false, true], { AI_AGENT: 'test-agent' }, [], false],
    [[true, false], { AI_AGENT: 'test-agent' }, [], false],
    [[false, false], { AI_AGENT: 'test-agent' }, [], false],
    [[true, true], { AI_AGENT: 'test-agent' }, [], true],
    [[true, true], { AI_AGENT: 'test-agent' }, ['--no-interactive'], false],
    [[false, false], {}, ['--overwrite', '--overwrite=false'], false],
  ]) {
    const result = runCommand(baseDirectory, ['-t', 'react', ...flags], { tty, env });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /not empty.*--overwrite/);
    assert.equal(result.stderr.includes('AI agent detected'), agentHint);
    assert.doesNotMatch(result.stdout, /How should creation continue/);
    assert.deepEqual(await snapshot(baseDirectory), before);
  }

  for (const tty of [[false, false], [true, true]]) {
    const result = runCommand(baseDirectory, ['-t', 'react', '--overwrite'], {
      tty, env: { AI_AGENT: 'test-agent' },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /How should creation continue/);
    for (const path of ['keep.txt', '.keep', 'src/keep.txt']) {
      await assert.rejects(access(join(baseDirectory, path)), { code: 'ENOENT' });
    }
    await access(join(baseDirectory, 'package.json'));
  }

  const parent = await temporaryDirectory();
  await mkdir(join(parent, 'app'));
  await seedTarget(join(parent, 'app'));
  await writeFile(join(parent, 'keep.txt'), 'parent');
  const result = runCommand(parent, ['app', '-t', 'react', '--overwrite']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(join(parent, 'keep.txt'), 'utf8'), 'parent');
  await assert.rejects(access(join(parent, 'app/keep.txt')), { code: 'ENOENT' });
});

test('rejects unsafe destinations and invalid templates before clearing anything', async () => {
  const baseDirectory = await temporaryDirectory();
  const outside = await temporaryDirectory();
  await mkdirAndMark(join(baseDirectory, 'app'));
  await writeFile(join(baseDirectory, 'file'), 'keep');
  await writeFile(join(outside, 'keep.txt'), 'outside');
  await symlink(outside, join(baseDirectory, 'link'), 'dir');
  for (const folder of ['../escape', outside, '/', 'file', 'link', 'link/nested']) {
    const result = runCommand(baseDirectory, ['-t', 'react', folder, '--overwrite']);
    assert.equal(result.status, 1, folder);
    assert.match(result.stderr, /inside the current directory|not a file or symbolic link/);
    assert.equal(await readFile(join(outside, 'keep.txt'), 'utf8'), 'outside');
  }
  const invalid = runCommand(baseDirectory, ['-t', 'unknown', 'app', '--overwrite']);
  assert.equal(invalid.status, 1, invalid.stderr);
  assert.match(invalid.stderr, /Unknown template/);
  assert.equal(await readFile(join(baseDirectory, 'app/keep.txt'), 'utf8'), 'keep');
});

test('ignore replaces conflicting symlinks without writing outside the target', async () => {
  const baseDirectory = await temporaryDirectory();
  const outside = await temporaryDirectory();
  await writeFile(join(outside, 'main.jsx'), 'outside');
  await symlink(outside, join(baseDirectory, 'src'), 'dir');
  const result = runCommand(baseDirectory, ['.', '-t', 'react', '--no-immediate'], {
    tty: [true, true], input: '\u001b[B\u001b[B\r',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(join(outside, 'main.jsx'), 'utf8'), 'outside');
  assert.equal((await lstat(join(baseDirectory, 'src'))).isSymbolicLink(), false);
  await access(join(baseDirectory, 'src/main.jsx'));
});

test('restores original files when writing fails after overwrite or ignore', async () => {
  for (const flags of [['-t', 'react', '--overwrite'], ['-t', 'react'],
    ['-t', 'node', '-t', 'react', '--overwrite'], ['-t', 'node', '-t', 'react']]) {
    const baseDirectory = await temporaryDirectory();
    await seedTarget(baseDirectory);
    const before = await snapshot(baseDirectory);
    const result = runCommand(baseDirectory, ['.', ...flags, ...(flags.includes('node') ? SERVER_CONFIG : [])], {
      tty: [true, true], input: '\u001b[B\u001b[B\r',
      env: { npm_config_user_agent: flags.includes('node') ? 'pnpm/12.5.1' : 'npm/10.8.2' },
      setup: `import fs from 'node:fs/promises';
        import { syncBuiltinESMExports } from 'node:module';
        const originalRename = fs.rename;
        fs.rename = async (source, target) => {
          if (source.includes('/template/') && !target.includes('/.antom-sample-')
            && (source.endsWith('/src') || source.endsWith('/src/main.jsx') || source.endsWith('/server'))) {
            throw new Error('Injected write failure');
          }
          return originalRename(source, target);
        };
        syncBuiltinESMExports();`,
    });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Injected write failure/);
    assert.deepEqual(await snapshot(baseDirectory), before);
  }
});

async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'antom-cli-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function seedTarget(directory) {
  await mkdir(join(directory, 'src'));
  for (const path of ['keep.txt', '.keep', '.env', '.gitignore', 'src/keep.txt', 'package.json', 'src/main.jsx']) {
    await writeFile(join(directory, path), `original ${path}`);
  }
}

async function mkdirAndMark(directory) {
  await mkdir(directory);
  await writeFile(join(directory, 'keep.txt'), 'keep');
}

/** Verifies post-creation consent and package manager execution without installing dependencies. */
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { REGION_PROMPT, SERVER_CONFIG, runCommand, runInteractive } from './cli.js';

const PROMPT = 'Install with npm and start now?';

test('installs and starts only after creation and consent, propagating npm failures', async (t) => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'antom-immediate-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let index = 0;
  const run = (args, options = {}, folder = `app-${index++}`) => ({
    ...runCommand(directory, [folder, ...args,
      ...(args.includes('node') || args.includes('node-typescript') ? SERVER_CONFIG : [])], {
      setup: mockPackageManager(), ...options,
    }),
    destination: join(directory, folder),
  });

  const help = run(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /-i, --immediate/);
  assert.match(help.stdout, /--no-immediate/);
  assert.deepEqual(packageManagerCalls(help), []);

  for (const templates of [['-t', 'node'], ['-t', 'react-ts'], ['-t', 'node-typescript', '-t', 'react-ts']]) {
    for (const flags of [['--immediate'], ['-i'], ['--no-immediate', '-i'],
      ['-i=false', '--immediate'], ['--immediate=false', '--immediate']]) {
      const result = run([...templates, ...flags, '--no-interactive']);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(packageManagerCalls(result), expectedCalls(result.destination));
      assert.ok(result.stdout.indexOf('Created ') < result.stdout.indexOf('PM_CALL '));
      assert.ok(!result.stdout.includes(PROMPT));
    }
  }

  for (const [flags, options, agentHint = false] of [
    [[], {}],
    [[], { tty: [true, false] }],
    [[], { tty: [false, true] }],
    [['--no-interactive'], { tty: [true, true] }],
    [['--interactive', '--interactive=false'], { tty: [true, true] }],
    [['--no-immediate'], { tty: [true, true], input: 'y\r' }],
    [['-i', '--no-immediate'], { tty: [true, true] }],
    [['--immediate', '-i=false'], { tty: [true, true] }],
    [['--immediate', '--immediate=false'], { tty: [true, true] }],
    [[], { env: { AI_AGENT: 'test-agent' } }],
    [[], { tty: [true, true], env: { AI_AGENT: 'test-agent' } }, true],
    [[], { tty: [true, true], env: { CODEX_THREAD_ID: 'test-thread' } }, true],
    [['--no-interactive'], { tty: [true, true], env: { AI_AGENT: 'test-agent' } }],
  ]) {
    const result = run(['-t', 'node', ...flags], options);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(packageManagerCalls(result), []);
    assert.ok(!result.stdout.includes(PROMPT));
    assert.equal(result.stdout.includes('AI agent detected'), agentHint);
    assert.match(result.stdout, /npm install\n  npm run dev/);
    await access(join(result.destination, 'package.json'));
  }

  for (const [input, status, start] of [['\r', 0, false], ['n\r', 0, false],
    ['y\r', 0, true], ['\u0003', 130, false]]) {
    const result = run(['-t', 'node'], { tty: [true, true], input });
    assert.equal(result.status, status, result.stderr);
    assert.ok(result.stdout.includes(PROMPT));
    assert.ok(result.stdout.indexOf('Created ') < result.stdout.indexOf(PROMPT));
    assert.deepEqual(packageManagerCalls(result), start ? expectedCalls(result.destination) : []);
    await access(join(result.destination, 'package.json'));
    if (status === 130) assert.match(result.stdout, /Created files were kept/);
  }

  const selected = await runInteractive(directory, ['\r', '\r', '\r', 'n\r', 'y\r'], ['selected'], {
    prompts: ['Select a server template', 'Select a client template', REGION_PROMPT, 'Configure Antom credentials now?', PROMPT],
    setup: mockPackageManager(),
  });
  assert.equal(selected.status, 0, selected.stderr);
  assert.deepEqual(packageManagerCalls(selected), expectedCalls(join(directory, 'selected')));
  await access(join(directory, 'selected/server/src/server.ts'));
  await access(join(directory, 'selected/client/src/main.tsx'));

  const explicitAgent = run(['-t', 'node', '-i'], {
    tty: [true, true], env: { AI_AGENT: 'test-agent' },
  });
  assert.equal(explicitAgent.status, 0, explicitAgent.stderr);
  assert.deepEqual(packageManagerCalls(explicitAgent), expectedCalls(explicitAgent.destination));
  assert.ok(!explicitAgent.stdout.includes(PROMPT));

  for (const [results, status, message] of [
    [[{ status: 17 }], 17, /npm install exited with code 17/],
    [[{ status: 0 }, { status: 23 }], 23, /npm run dev exited with code 23/],
    [[{ status: null, signal: 'SIGINT' }], 130, /npm install stopped by SIGINT/],
    [[{ error: 'spawn npm ENOENT' }], 1, /Could not run npm install.*ENOENT/],
  ]) {
    const result = run(['-t', 'node', '--immediate'], { setup: mockPackageManager(results) });
    assert.equal(result.status, status, result.stderr);
    assert.match(result.stderr, message);
    assert.deepEqual(packageManagerCalls(result), expectedCalls(result.destination).slice(0, results.length));
    await access(join(result.destination, '.env'));
  }

  for (const [args, options, status] of [
    [['-t', 'unknown', '--immediate'], {}, 1],
    [['--immediate'], { tty: [true, true], input: '\u0003' }, 130],
  ]) {
    const result = run(args, options);
    assert.equal(result.status, status, result.stderr);
    assert.deepEqual(packageManagerCalls(result), []);
    await assert.rejects(access(result.destination), { code: 'ENOENT' });
  }
  const nonempty = runCommand(directory, ['selected', '-t', 'node', '--immediate'], { setup: mockPackageManager() });
  assert.equal(nonempty.status, 1, nonempty.stderr);
  assert.deepEqual(packageManagerCalls(nonempty), []);

  const specialPath = run(['-t', 'node', '-i'], {}, 'sample with spaces;$(touch injected)');
  assert.equal(specialPath.status, 0, specialPath.stderr);
  assert.deepEqual(packageManagerCalls(specialPath), expectedCalls(specialPath.destination));
  await assert.rejects(access(join(directory, 'injected')), { code: 'ENOENT' });

  const literal = join(directory, 'literal');
  await mkdir(literal);
  const afterSeparator = runCommand(literal, ['-t', 'node', '--region', 'na', '--', '-i'], { setup: mockPackageManager() });
  assert.equal(afterSeparator.status, 0, afterSeparator.stderr);
  assert.deepEqual(packageManagerCalls(afterSeparator), []);
  await access(join(literal, '-i/package.json'));
});

test('adapts install, dev, prompts and workspace configuration to the invoking package manager', async (t) => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'antom-managers-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const cases = [
    ['npm/10.8.2 node/v22.23.5', 'npm', ['install'], ['run', 'dev'], [
      'npm run dev --workspace server', 'npm run dev --workspace client',
    ]],
    ['pnpm/12.5.1 npm/? node/v22.23.5', 'pnpm', ['install'], ['dev'], [
      'pnpm --filter ./server dev', 'pnpm --filter ./client dev',
    ]],
    ['yarn/1.22.22 npm/? node/v22.23.5', 'yarn', [], ['dev'], [
      'yarn workspace antom-node-typescript-sample dev', 'yarn workspace antom-react-ts-sample dev',
    ]],
    ['bun/1.3.0 npm/?', 'bun', ['install'], ['dev'], [
      'bun --filter ./server dev', 'bun --filter ./client dev',
    ]],
    ['deno/2.5.0 npm/?', 'deno', ['install'], ['task', 'dev'], [
      'deno task --filter antom-node-typescript-sample dev', 'deno task --filter antom-react-ts-sample dev',
    ]],
    ...['', 'unknown/1.0.0', 'npm;touch-injected/1.0.0', '/tmp/untrusted/1.0.0'].map((agent) => [
      agent, 'npm', ['install'], ['run', 'dev'], [
        'npm run dev --workspace server', 'npm run dev --workspace client',
      ],
    ]),
  ];
  for (const [index, [agent, manager, install, dev, workspaceCommands]] of cases.entries()) {
    const env = { npm_config_user_agent: agent };
    for (const paired of [false, true]) {
      const folder = `app-${index}-${paired}`;
      const destination = join(directory, folder);
      const flags = ['-t', 'node-typescript', ...(paired ? ['-t', 'react-ts'] : []), folder, '--region', 'na'];
      const result = runCommand(directory, [...flags, '--immediate', '--no-interactive'], { env, setup: mockPackageManager() });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(packageManagerCalls(result), expectedCalls(destination, manager, [install, dev]));
      const manifest = JSON.parse(await readFile(join(destination, 'package.json'), 'utf8'));
      assert.equal(manifest.scripts.setup, undefined);
      if (paired) {
        assert.equal(manifest.scripts.dev, 'concurrently --kill-others --names server,client '
          + workspaceCommands.map((command) => JSON.stringify(command)).join(' '));
        assert.deepEqual(manifest.workspaces, manager === 'pnpm' ? undefined : ['server', 'client']);
      } else {
        assert.equal(manifest.workspaces, undefined);
        assert.equal(manifest.scripts.dev, 'tsc -p tsconfig.json && node --env-file=.env dist/src/server.js');
      }
      const yaml = join(destination, 'pnpm-workspace.yaml');
      if (paired && manager === 'pnpm') {
        assert.equal(await readFile(yaml, 'utf8'), 'packages:\n  - server\n  - client\n');
      } else await assert.rejects(access(yaml), { code: 'ENOENT' });
    }
    const prompt = runCommand(directory, ['-t', 'node', `prompt-${index}`, ...SERVER_CONFIG], {
      env, tty: [true, true], input: 'n\r', setup: mockPackageManager(),
    });
    assert.equal(prompt.status, 0, prompt.stderr);
    assert.ok(prompt.stdout.includes(`Install with ${manager} and start now?`));
    assert.ok(prompt.stdout.includes([install, dev].map((args) => [manager, ...args].join(' ')).join('\n  ')));
    assert.deepEqual(packageManagerCalls(prompt), []);
  }
});

function mockPackageManager(results = [{ status: 0 }, { status: 0 }]) {
  // Patch the builtin before loading the CLI; no real install or server is allowed in these tests.
  return `import cp from 'node:child_process';
    import assert from 'node:assert/strict';
    import { existsSync } from 'node:fs';
    import { join } from 'node:path';
    import { syncBuiltinESMExports } from 'node:module';
    const results = ${JSON.stringify(results)};
    cp.spawnSync = (command, args, options) => {
      assert.ok(existsSync(join(options.cwd, 'package.json')), 'Must finish creation before install');
      console.log('PM_CALL ' + JSON.stringify({ command, args, ...options }));
      const result = results.shift();
      assert.ok(result, 'Unexpected package manager invocation');
      if (result.error) result.error = new Error(result.error);
      return result;
    };
    syncBuiltinESMExports();`;
}

function packageManagerCalls(result) {
  return result.stdout.split('\n').filter((line) => line.startsWith('PM_CALL '))
    .map((line) => JSON.parse(line.slice('PM_CALL '.length)));
}

function expectedCalls(cwd, command = 'npm', commands = [['install'], ['run', 'dev']]) {
  return commands.map((args) => ({
    command, args, cwd, stdio: 'inherit', shell: process.platform === 'win32',
  }));
}

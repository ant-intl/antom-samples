/** Checks the first directory question without changing template or overwrite behavior. */
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { REGION_PROMPT, runCommand, runInteractive, snapshot } from './cli.js';

const FOLDER_PROMPT = 'Target directory';

test('asks for a missing folder first, with an empty input and antom-sample fallback', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'antom-folder-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [index, [input, folder]] of [
    ['\r', 'antom-sample'], ['   \r', 'antom-sample'],
    ['custom\r', 'custom'], ['nested/my app\r', 'nested/my app'], ['.\r', '.'],
  ].entries()) {
    const cwd = join(directory, `input-${index}`);
    await mkdir(cwd);
    const result = runCommand(cwd, ['-t', 'react-ts', '--no-immediate'], { tty: [true, true], input });
    assert.equal(result.status, 0, result.stderr);
    const output = stripVTControlCharacters(result.stdout);
    assert.ok(output.indexOf(FOLDER_PROMPT) < output.indexOf('Created '));
    assert.match(output, /antom-sample/);
    await access(join(cwd, folder, 'package.json'));
    // A typed value must replace the placeholder, not append to prefilled text.
    if (folder !== 'antom-sample') await assert.rejects(access(join(cwd, 'antom-sample')), { code: 'ENOENT' });
  }

  const prompts = [FOLDER_PROMPT, 'Select a server template', 'Select a client template', REGION_PROMPT,
    'Configure Antom credentials now?'];
  const selected = await runInteractive(directory, ['fullstack\r', '\r', '\r', '\r', 'n\r'],
    ['--no-immediate'], { prompts });
  assert.equal(selected.status, 0, selected.stderr);
  const positions = prompts.map((prompt) => selected.stdout.indexOf(prompt));
  assert.ok(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1])));
  await access(join(directory, 'fullstack/server/src/server.ts'));
  await access(join(directory, 'fullstack/client/src/main.tsx'));
});

test('skips the folder question for explicit folders, automation, and help', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'antom-folder-skip-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const cases = [
    [['named'], { tty: [true, true] }, 'named'],
    [['.'], { tty: [true, true] }, '.'],
    [['--no-interactive'], { tty: [true, true] }, '.'],
    [['--interactive', '--interactive=false'], { tty: [true, true] }, '.'],
    [[], { tty: [false, false] }, '.'],
    [[], { tty: [false, true] }, '.'],
    [[], { tty: [true, false] }, '.'],
    [[], { tty: [true, true], env: { AI_AGENT: 'test-agent' } }, '.'],
    [[], { tty: [true, true], env: { CODEX_THREAD_ID: 'test-thread' } }, '.'],
  ];
  for (const [index, [args, options, folder]] of cases.entries()) {
    const cwd = join(directory, `skip-${index}`);
    await mkdir(cwd);
    const result = runCommand(cwd, [...args, '-t', 'react', '--no-immediate'], options);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!result.stdout.includes(FOLDER_PROMPT));
    await access(join(cwd, folder, 'package.json'));
    await assert.rejects(access(join(cwd, 'antom-sample')), { code: 'ENOENT' });
  }
  const help = runCommand(directory, ['--help'], { tty: [true, true] });
  assert.equal(help.status, 0, help.stderr);
  assert.ok(!help.stdout.includes(FOLDER_PROMPT));
  assert.match(help.stdout, /default: antom-sample/);
});

test('cancellation, unsafe paths and a non-empty default folder do not change existing files', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'antom-folder-safe-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'antom-sample'));
  await writeFile(join(directory, 'antom-sample/keep.txt'), 'keep');
  const before = await snapshot(directory);
  const cancelled = runCommand(directory, ['--overwrite'], { tty: [true, true], input: '\u0003' });
  assert.equal(cancelled.status, 130, cancelled.stderr);
  assert.ok(!cancelled.stdout.includes('Select a server template'));
  assert.deepEqual(await snapshot(directory), before);

  const laterCancelled = await runInteractive(directory, ['new/nested\r', '\u0003'], ['--overwrite'], {
    prompts: [FOLDER_PROMPT, 'Select a server template'],
  });
  assert.equal(laterCancelled.status, 130, laterCancelled.stderr);
  assert.deepEqual(await snapshot(directory), before);

  const unsafe = runCommand(directory, ['-t', 'react', '--overwrite'], { tty: [true, true], input: '../outside\r' });
  assert.equal(unsafe.status, 1, unsafe.stderr);
  assert.match(unsafe.stderr, /inside the current directory/);
  assert.deepEqual(await snapshot(directory), before);

  const declined = await runInteractive(directory, ['\r', '\r'], ['-t', 'react', '--no-immediate'], {
    // Match the default option's hint; a long absolute path can wrap the question.
    prompts: [FOLDER_PROMPT, 'Cancel sample creation'],
  });
  assert.equal(declined.status, 130, declined.stderr);
  assert.deepEqual(await snapshot(directory), before);
  assert.deepEqual(await readdir(directory), ['antom-sample']);
});

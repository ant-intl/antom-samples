import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { nextReleaseVersion, release } from '../scripts/release.js';

test('bumps stable versions and starts prereleases at zero', () => {
  const history = ['0.1.0', '0.0.3'];
  for (const [bump, tag, expected] of [
    ['patch', 'latest', '0.1.1'],
    ['minor', 'latest', '0.2.0'],
    ['major', 'latest', '1.0.0'],
    ['patch', 'beta', '0.1.1-beta.0'],
    ['minor', 'beta', '0.2.0-beta.0'],
    ['major', 'pre', '1.0.0-pre.0'],
  ]) assert.equal(nextReleaseVersion(history, bump, tag), expected);
});

test('continues each active prerelease series from the highest published counter', () => {
  const history = ['0.1.0', '0.2.0-beta.10', '0.1.1-pre.3', '0.2.0-beta.9', '0.1.1-beta.20'];
  assert.equal(nextReleaseVersion(history, 'patch', 'beta'), '0.2.0-beta.11');
  assert.equal(nextReleaseVersion(history, 'major', 'pre'), '0.1.1-pre.4');
  assert.equal(nextReleaseVersion(history, 'minor', 'latest'), '0.2.0');
  assert.equal(nextReleaseVersion([...history, '0.2.0'], 'patch', 'beta'), '0.2.1-beta.0');
});

test('packs before tagging and retries a failed publish with the same version and tag', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'antom-release-')));
  const files = ['package.json', 'package-lock.json'];
  const version = '0.1.1-beta.0';
  const filename = `create-antom-${version}.tgz`;
  const actions = [];
  const manifestVersion = (cwd) => JSON.parse(readFileSync(join(cwd, files[0]), 'utf8')).version;
  const writeVersions = (cwd, next) => {
    for (const file of files) writeFileSync(join(cwd, file), JSON.stringify({ name: 'create-antom', version: next }));
  };
  writeVersions(root, '0.1.0');

  let head = 'initial-commit';
  let tagCommit;
  let packSucceeds = false;
  let publishSucceeds = false;
  const command = t.mock.method(childProcess, 'execFileSync', (program, args, { cwd }) => {
    const argv = program === process.execPath ? args.slice(1) : args;
    const [operation, firstArg, secondArg] = argv;
    const executable = program === process.execPath ? 'npm' : program;
    switch (`${executable} ${operation}`) {
      case 'git rev-parse':
        if (firstArg === '--show-toplevel') return root;
        if (firstArg === 'HEAD') return head;
        assert.equal(firstArg, `refs/tags/${version}^{commit}`);
        return tagCommit;
      case 'git status': return '';
      case 'npm view': return JSON.stringify(['0.1.0']);
      case 'git archive':
        assert.equal(argv.at(-1), head);
        return '';
      case 'tar -xf':
        for (const file of files) copyFileSync(join(root, file), join(argv.at(-1), file));
        return '';
      case 'npm version':
        assert.equal(firstArg, version);
        assert.notEqual(cwd, root);
        writeVersions(cwd, version);
        actions.push('version');
        return '';
      case 'npm pack':
        assert.equal(manifestVersion(cwd), version);
        if (packSucceeds) writeFileSync(join(cwd, filename), 'test archive');
        actions.push('pack');
        return '';
      case 'git add': return '';
      case 'git commit':
        assert.equal(manifestVersion(root), version);
        head = 'release-commit';
        actions.push('commit');
        return '';
      case 'git tag':
        if (firstArg === '--list') return tagCommit ? version : '';
        assert.deepEqual([firstArg, secondArg, argv.at(-1)], ['-a', version, head]);
        tagCommit = head;
        actions.push('tag');
        return '';
      case 'npm publish':
        assert.deepEqual(argv.slice(1, 4), [join(cwd, filename), '--tag', 'beta']);
        assert.equal(tagCommit, head);
        actions.push('publish');
        if (!publishSucceeds) throw new Error('Mock npm publish failure');
        return '';
      default: throw new Error(`Unexpected command: ${executable} ${operation}`);
    }
  });
  syncBuiltinESMExports();
  t.after(() => {
    command.mock.restore();
    syncBuiltinESMExports();
    rmSync(root, { recursive: true, force: true });
  });

  assert.throws(() => release(['--version', 'prerelease'], root), /patch\|minor\|major/);
  assert.throws(() => release(['--tag=rc'], root), /latest\|beta\|pre/);
  const options = ['--tag=beta'];
  assert.throws(() => release(options, root), /npm pack did not create a release tarball/);
  assert.equal(manifestVersion(root), '0.1.0');
  assert.equal(tagCommit, undefined);

  packSucceeds = true;
  assert.throws(() => release(options, root), /Retry with the same options/);
  assert.equal(manifestVersion(root), version);
  assert.equal(tagCommit, head);

  publishSucceeds = true;
  assert.equal(release(options, root), version);
  assert.deepEqual(actions, ['version', 'pack', 'version', 'pack', 'commit', 'tag', 'publish', 'pack', 'publish']);
});

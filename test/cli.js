/** Runs the real CLI with isolated terminal capabilities and agent detection. */
import { spawn, spawnSync } from 'node:child_process';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Bound each child process so an unanswered prompt cannot hang the test suite.
const TIMEOUT = 10_000;

/** Dummy server configuration that skips setup prompts in tests focused on other steps. */
export const SERVER_CONFIG = ['--region', 'na', '--clientid', 'test-client', '--publickey', 'test-public', '--privatekey', 'test-private'];

/** Stable prefix used to answer the account-region question. */
export const REGION_PROMPT = 'Select your Antom account region';

/**
 * Captures fixture contents to verify failed or cancelled creation leaves files untouched.
 * @param {string} directory Root of the test fixture.
 * @returns {Promise<object>} Relative paths mapped to file contents or null for directories.
 */
export async function snapshot(directory) {
  const paths = await readdir(directory, { recursive: true });
  const files = {};
  for (const path of paths.sort()) {
    files[path] = (await lstat(join(directory, path))).isDirectory()
      ? null : await readFile(join(directory, path), 'utf8');
  }
  return files;
}

/**
 * Runs a CLI command with optional terminal input and setup code.
 * @param {string} cwd Working directory for the CLI.
 * @param {string[]} args CLI arguments.
 * @param {object} options Isolated process settings.
 * @param {boolean[]} options.tty Whether stdin and stdout act as terminals.
 * @param {string} options.input Input sent to the CLI.
 * @param {object} options.env Environment variables, excluding the host environment.
 * @param {string} options.setup JavaScript evaluated before loading the CLI.
 * @returns {object} Exit status and captured output.
 */
export function runCommand(cwd, args, { tty = [false, false], input, env = {}, setup = '' } = {}) {
  return spawnSync(process.execPath, [...cliArguments(tty, setup), ...args], {
    cwd, env, input, encoding: 'utf8', timeout: TIMEOUT,
  });
}

/**
 * Answers interactive prompts in order as they appear.
 * @param {string} cwd Working directory for the CLI.
 * @param {string[]} inputs Keystrokes to send for each prompt.
 * @param {string[]} args CLI arguments.
 * @param {object} options Prompt matching and process setup.
 * @param {string[]} options.prompts Prompt text corresponding to each input.
 * @param {string} options.setup JavaScript evaluated before loading the CLI.
 * @param {object} options.env Environment variables, excluding the host environment.
 * @returns {Promise<object>} Exit status and captured output.
 */
export function runInteractive(cwd, inputs, args = [], {
  prompts = ['Select a server template', 'Select a client template', REGION_PROMPT, 'Configure Antom credentials now?'],
  setup = '',
  env = {},
} = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...cliArguments([true, true], setup), ...args], {
      cwd, env, timeout: TIMEOUT,
    });
    let stdout = '', stderr = '', step = 0;
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (step < inputs.length && stdout.includes(prompts[step])) {
        child.stdin.write(inputs[step++]);
        if (step === inputs.length) child.stdin.end();
      }
    });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr: status === null ? stdout + stderr : stderr }));
  });
}

function cliArguments(tty, setup) {
  // Exercise real prompts while isolating terminal capabilities and host agent markers.
  const terminal = `process.stdin.isTTY = ${tty[0]}; process.stdout.isTTY = ${tty[1]};
    process.stdout.columns = 200; process.stdin.setRawMode = () => process.stdin; ${setup}`;
  return ['--import', `data:text/javascript,${encodeURIComponent(terminal)}`,
    fileURLToPath(new URL('../dist/index.js', import.meta.url))];
}

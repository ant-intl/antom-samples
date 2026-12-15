/**
 * Resolves, creates, and optionally starts the bundled Antom samples.
 */
import { spawnSync } from 'node:child_process';
import { cp, lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, rmdir } from 'node:fs/promises';
import { constants, homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cancel, confirm, isCancel, select, text } from '@clack/prompts';
import { determineAgent } from '@vercel/detect-agent';
import pc from 'picocolors';
import { configureFullstack, getInstallCommand, getPackageManager, getRunCommand } from './package-manager.js';
import { resolveServerConfig, writeServerConfig, type ServerConfigOptions } from './server-config.js';

/** Template choices grouped by the directory they occupy in a combined sample. */
export const TEMPLATE_GROUPS = Object.freeze({
  server: Object.freeze(['node', 'node-typescript']),
  client: Object.freeze(['vue', 'vue-ts', 'react', 'react-ts', 'vanilla', 'vanilla-ts', 'svelte', 'svelte-ts']),
});
const TEMPLATE_PATHS = new Map<string, string>(Object.entries(TEMPLATE_GROUPS).flatMap(
  ([group, names]) => names.map((name): [string, string] => [name, `${group}/${name}`]),
));
const TEMPLATES_ROOT = fileURLToPath(new URL('../templates/', import.meta.url));

/** Names accepted by `create-antom --template <name>`. */
export const TEMPLATE_NAMES: readonly string[] = Object.freeze([...TEMPLATE_PATHS.keys()]);

/** Suggested directory when a human starts creation without a folder argument. */
export const DEFAULT_FOLDER = 'antom-sample';

/**
 * Asks for a missing folder before template selection in human interactive terminals.
 * @param folder Explicit folder argument; even `.` skips the question.
 * @param interactive Interactive flag values; the last repeated value takes precedence.
 * @returns Folder to create in, or undefined when the user cancels.
 */
export async function resolveFolder(
  folder: string | undefined,
  interactive: boolean | boolean[] = true,
): Promise<string | undefined> {
  if (folder !== undefined || !canPrompt(interactive) || (await determineAgent()).isAgent) {
    return folder ?? '.';
  }
  const choice = await text({
    message: pc.bold('Target directory'),
    placeholder: DEFAULT_FOLDER,
    defaultValue: DEFAULT_FOLDER,
  });
  if (isCancel(choice)) {
    cancel('Sample creation cancelled. No files were changed.');
    return undefined;
  }
  return choice.trim() || DEFAULT_FOLDER;
}

/**
 * Resolves explicit templates or prompts separately for server and client templates.
 * @param template Template option values, with at most one template per group.
 * @param interactive Interactive flag values; the last repeated value takes precedence.
 * @returns Selected template names, or undefined when selection is cancelled.
 */
export async function resolveTemplates(
  template: string | string[] | undefined,
  interactive: boolean | boolean[] = true,
): Promise<string[] | undefined> {
  const names = (template === undefined ? [] : Array.isArray(template) ? template : [template])
    .filter((name) => name !== '');
  if (names.length > 0) {
    if (names.some((name) => typeof name !== 'string')) {
      throw new Error('--template requires a template name.');
    }
    getTemplatePaths(names);
    return names;
  }

  // mri collects repeated flags; honor the last explicit value.
  if (!lastValue(interactive)) {
    throw new Error('Template is required with --no-interactive. Run "create-antom --template <name> [folder] --no-interactive".');
  }
  if (!canPrompt(interactive)) {
    throw new Error('Template is required when stdin or stdout is not a TTY. Use --template <name> or -t <name>.');
  }
  if ((await determineAgent()).isAgent) {
    throw new Error('AI agent detected. Run "create-antom --template <name> [folder] --no-interactive".');
  }

  const selected: string[] = [];
  for (const [group, choices] of Object.entries(TEMPLATE_GROUPS)) {
    const choice = await select({
      message: pc.bold(`Select a ${group} template`),
      initialValue: group === 'server' ? 'node-typescript' : 'react-ts',
      options: [
        { value: 'none', label: 'None', hint: `Skip ${group}` },
        ...choices.map((value) => ({ value, label: value })),
      ],
    });
    if (isCancel(choice)) {
      cancel('Sample creation cancelled.');
      return undefined;
    }
    if (choice !== 'none') selected.push(choice);
  }
  getTemplatePaths(selected);
  return selected;
}

/**
 * Creates a sample, nesting server/client directories only when both are selected.
 * @param templates One or two template names from {@link TEMPLATE_NAMES}.
 * @param baseDirectory Current directory used to resolve the target folder.
 * @param options Creation and overwrite options.
 * @param options.folder Relative target folder; defaults to the current directory.
 * @param options.interactive Whether terminal prompts are enabled.
 * @param options.overwrite Whether to clear the target without confirmation.
 * @param options.serverConfig Account region and optional credential flags.
 * @returns Absolute target path, or undefined when overwrite is declined or cancelled.
 */
export async function createSample(
  templates: string | string[],
  baseDirectory: string = process.cwd(),
  { folder = '.', interactive = true, overwrite = false, serverConfig = {} }: {
    folder?: string;
    interactive?: boolean | boolean[];
    overwrite?: boolean | boolean[];
    serverConfig?: ServerConfigOptions;
  } = {},
): Promise<string | undefined> {
  const templatePaths = getTemplatePaths(templates);
  const hasServer = templatePaths.some((path) => path.startsWith('server/'));
  const suppliedConfig = Object.values(serverConfig).some((value) => value !== undefined);
  if (!hasServer && suppliedConfig) throw new Error('Region and credential options require a server template.');
  const destination = await resolveDestination(baseDirectory, folder);
  let entries: string[];
  try {
    entries = await readdir(destination);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    entries = [];
  }

  let clear = Boolean(lastValue(overwrite));
  if (entries.length > 0 && !clear) {
    const message = `Directory "${destination}" is not empty. Add --overwrite to clear ALL its contents.`;
    if (!canPrompt(interactive)) {
      throw new Error(message);
    }
    if ((await determineAgent()).isAgent) {
      throw new Error(`AI agent detected. ${message}`);
    }
    const choice = await select({
      message: pc.yellow(`Directory "${destination}" is not empty. How should creation continue?`),
      initialValue: 'no',
      options: [
        { value: 'no', label: 'no', hint: 'Cancel sample creation' },
        { value: 'yes', label: 'yes', hint: pc.yellow('Remove ALL contents and create the sample') },
        { value: 'ignore', label: 'ignore', hint: 'Keep existing .env and other files; replace other template conflicts' },
      ],
    });
    if (isCancel(choice) || choice === 'no') {
      cancel('Sample creation cancelled. No files were changed.');
      return undefined;
    }
    clear = choice === 'yes';
  }

  let serverValues: Record<string, string> = {};
  if (hasServer) {
    const serverDirectory = templatePaths.length > 1 ? join(destination, 'server') : destination;
    const keepEnv = !clear && (await statIfExists(serverDirectory))?.isDirectory()
      && await statIfExists(join(serverDirectory, '.env'));
    if (keepEnv) {
      if (suppliedConfig) throw new Error('Existing .env is preserved by ignore. Edit its configuration manually.');
    } else {
      const values = await resolveServerConfig(serverConfig,
        canPrompt(interactive) && !(await determineAgent()).isAgent);
      if (values === undefined) {
        cancel('Sample creation cancelled. No files were changed.');
        return undefined;
      }
      serverValues = values;
    }
  }

  // Recheck after a prompt before touching the target's contents.
  await resolveDestination(baseDirectory, folder);
  const created = await mkdir(destination, { recursive: true });
  try {
    await writeSample(templatePaths, destination, clear, serverValues);
  } catch (error: unknown) {
    // Only remove a newly created directory if it is still empty after rollback.
    if (created) await rmdir(destination).catch(() => {});
    throw error;
  }

  return destination;
}

/**
 * Offers to install and start a successfully created sample with its package manager.
 * @param destination Absolute directory returned by createSample.
 * @param options Startup and interaction options.
 * @param options.interactive Whether terminal prompts are enabled.
 * @param options.immediate Whether to start now; omitted values allow confirmation.
 * @returns The package manager exit status, 130 on cancellation, or zero when skipped.
 */
export async function startSample(
  destination: string,
  { interactive = true, immediate }: {
    interactive?: boolean | boolean[];
    immediate?: boolean | boolean[];
  } = {},
): Promise<number> {
  const manager = getPackageManager();
  const commands = [getInstallCommand(manager), getRunCommand(manager, 'dev')];
  let start = lastValue(immediate);
  if (start === undefined && canPrompt(interactive)) {
    if ((await determineAgent()).isAgent) {
      console.log('AI agent detected. Use --no-interactive with --immediate to install and start, or --no-immediate to only create files.');
    } else {
      const choice = await confirm({ message: pc.bold(`Install with ${manager} and start now?`), initialValue: false });
      if (isCancel(choice)) {
        cancel('Installation and startup cancelled. Created files were kept.');
        return 130;
      }
      start = choice;
    }
  }
  if (!start) {
    console.log(`\nTo install and start, run in "${destination}":\n  ${pc.cyan(commands.map((command) => command.join(' ')).join('\n  '))}`);
    return 0;
  }

  for (const [executable, ...args] of commands) {
    const command = [executable, ...args].join(' ');
    console.log(pc.cyan(`\nRunning ${command}...`));
    // Executables are allowlisted; paths only reach cwd. Windows needs a shell for .cmd launchers.
    const { error, status, signal } = spawnSync(executable, args, {
      cwd: destination, stdio: 'inherit', shell: process.platform === 'win32',
    });
    if (error) throw new Error(`Could not run ${command}: ${error.message}`, { cause: error });
    if (status !== 0) {
      console.error(pc.red(`${command} ${signal ? `stopped by ${signal}` : `exited with code ${status}`}. Created files were kept.`));
      return status ?? (signal ? 128 + constants.signals[signal] : 1);
    }
  }
  return 0;
}

function getTemplatePaths(templates: string | string[]): string[] {
  const names = Array.isArray(templates) ? templates : [templates];
  if (names.length === 0) {
    throw new Error('At least one server or client template is required.');
  }
  const groups = new Set<string>();
  return names.map((name) => {
    const path = TEMPLATE_PATHS.get(name);
    if (!path) {
      throw new Error(`Unknown template "${name}". Choose: ${TEMPLATE_NAMES.join(', ')}`);
    }
    const group = dirname(path);
    if (groups.has(group)) {
      throw new Error(`Choose at most one ${group} template.`);
    }
    groups.add(group);
    return path;
  });
}

function lastValue<T>(value: T | T[]): T | undefined {
  return Array.isArray(value) ? value.at(-1) : value;
}

function canPrompt(interactive: boolean | boolean[]): boolean {
  return Boolean(lastValue(interactive) && process.stdin.isTTY && process.stdout.isTTY);
}

function isWithin(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
}

async function resolveDestination(baseDirectory: string, folder: string): Promise<string> {
  const base = await realpath(baseDirectory);
  const destination = resolve(base, folder);
  if (!isWithin(base, destination)) {
    throw new Error('Target folder must be inside the current directory.');
  }
  const templatesRoot = await realpath(TEMPLATES_ROOT);
  if (isWithin(destination, templatesRoot) || isWithin(templatesRoot, destination)
    || destination === resolve(homedir())) {
    throw new Error('Refusing to overwrite a home directory or the bundled templates.');
  }

  // Reject symlinked path components so cleanup cannot escape the selected directory.
  let current = base;
  for (const segment of relative(base, destination).split(sep).filter(Boolean)) {
    current = join(current, segment);
    const stat = await statIfExists(current);
    if (!stat) break;
    if (!stat.isDirectory()) {
      throw new Error(`Target "${current}" must be a directory, not a file or symbolic link.`);
    }
  }
  return destination;
}

async function statIfExists(path: string) {
  try {
    return await lstat(path);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return undefined;
  }
}

async function writeSample(
  templatePaths: string[], destination: string, clear: boolean, serverConfig: Record<string, string>,
): Promise<void> {
  const entries = await readdir(destination);
  const staging = await mkdtemp(join(destination, '.antom-sample-'));
  const prepared = join(staging, 'template');
  const backup = join(staging, 'backup');
  const moved: string[] = [];
  const written: string[] = [];
  let keepBackup = false;
  try {
    // Prepare every selected template before moving any existing files out of the way.
    await mkdir(prepared);
    // The ungrouped fullstack path places shared workspace files at the project root.
    const sources = templatePaths.length > 1 ? ['fullstack', ...templatePaths] : templatePaths;
    for (const templatePath of sources) {
      const target = templatePaths.length > 1 ? join(prepared, dirname(templatePath)) : prepared;
      await cp(resolve(TEMPLATES_ROOT, templatePath), target, { recursive: true });
      await rename(join(target, '_gitignore'), join(target, '.gitignore'));
    }
    if (templatePaths.length > 1) await configureFullstack(prepared);
    if (Object.keys(serverConfig).length > 0) {
      const serverDirectory = templatePaths.length > 1 ? join(prepared, 'server') : prepared;
      await writeServerConfig(join(serverDirectory, '.env'), serverConfig);
    }
    await mkdir(backup);
    if (clear) {
      for (const entry of entries) {
        await rename(join(destination, entry), join(backup, entry));
        moved.push(entry);
      }
    }
    await install(prepared);
  } catch (error: unknown) {
    try {
      for (const entry of written) await rm(join(destination, entry), { recursive: true, force: true });
      for (const entry of moved) await rename(join(backup, entry), join(destination, entry));
    } catch (restoreError: unknown) {
      keepBackup = true;
      throw new Error(`Could not restore the target directory. Backup retained at "${backup}".`, { cause: restoreError });
    }
    throw error;
  } finally {
    if (!keepBackup) await rm(staging, { recursive: true, force: true });
  }

  async function install(directory: string, prefix = ''): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(prefix, entry.name);
      const target = join(destination, path);
      const existing = await statIfExists(target);
      // Preserve local credentials unless the user explicitly chose to clear the target.
      if (!clear && entry.name === '.env' && existing) continue;
      if (entry.isDirectory() && existing?.isDirectory()) {
        await install(join(directory, entry.name), path);
        continue;
      }
      // Move conflicting files or symlinks aside; never follow a destination symlink.
      if (existing) {
        await mkdir(dirname(join(backup, path)), { recursive: true });
        await rename(target, join(backup, path));
        moved.push(path);
      }
      await rename(join(directory, entry.name), target);
      written.push(path);
    }
  }
}

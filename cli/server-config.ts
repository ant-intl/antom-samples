/** Collects the account region and optional credentials for the staged server .env. */
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { confirm, isCancel, password, select, text } from '@clack/prompts';
import pc from 'picocolors';

/** Server configuration flags; repeated flags use their last value. */
export type ServerConfigOptions = Partial<Record<'region' | 'clientid' | 'publickey' | 'privatekey', string | string[]>>;

/** Recommended online-payment gateways from https://docs.antom.com/ac/ams/api. */
export const REGIONS = [
  { value: 'us', label: 'North America (US merchants)', hint: 'https://open.antglobal-us.com' },
  { value: 'na', label: 'North America (non-US merchants)', hint: 'https://open-na-global.alipay.com' },
  { value: 'asia', label: 'Asia', hint: 'https://open-sea-global.alipay.com' },
  { value: 'eu', label: 'Europe', hint: 'https://open-de-global.alipay.com' },
] as const;

// Both key prompts point to the same merchant-dashboard menu.
const KEY_LOCATION = 'Antom Dashboard > Developer > Key Configuration';

// Only these server-owned variables may be populated; menu locations are hints, not defaults.
const FIELDS = [
  {
    option: 'clientid', variable: 'ANTOM_CLIENT_ID', label: 'Client ID',
    location: 'Antom Dashboard > Developer > Quick Start',
  },
  { option: 'publickey', variable: 'ANTOM_PUBLIC_KEY', label: 'Antom public key', location: KEY_LOCATION },
  { option: 'privatekey', variable: 'YOUR_PRIVATE_KEY', label: 'Merchant private key', location: KEY_LOCATION },
] as const;

/**
 * Confirms the account region before optionally collecting missing credentials.
 * @param options Explicit CLI configuration; omitted credentials retain placeholders.
 * @param interactive Whether this is a human interactive terminal.
 * @returns Environment values, or undefined when the user cancels creation.
 */
export async function resolveServerConfig(
  options: ServerConfigOptions,
  interactive: boolean,
): Promise<Record<string, string> | undefined> {
  const values: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = [options[field.option]].flat().at(-1);
    if (value === undefined) continue;
    if (typeof value !== 'string' || !value.trim()) throw new Error(`--${field.option} requires a value.`);
    const error = validate(value, field);
    if (error) throw new Error(error);
    values[field.variable] = normalize(value, field.option);
  }

  let region = [options.region].flat().at(-1);
  const choices = REGIONS.map(({ value }) => value).join(', ');
  if (region !== undefined && !REGIONS.some(({ value }) => value === region)) {
    throw new Error(`--region requires one of: ${choices}. Check your account region in Antom Dashboard.`);
  }
  if (region === undefined) {
    if (!interactive) {
      throw new Error(`Region is required without prompts. Check Antom Dashboard and pass --region <name> (${choices}).`);
    }
    const choice = await select({
      message: pc.bold('Select your Antom account region (check the domain in Antom Dashboard)'),
      options: [...REGIONS],
    });
    if (isCancel(choice)) return undefined;
    region = choice;
  }
  // Only official online-payment gateways may be selected; never infer an account's region.
  values.ANTOM_GATEWAY_URL = REGIONS.find(({ value }) => value === region)!.hint;

  const missing = FIELDS.filter((field) => values[field.variable] === undefined);
  if (!interactive || missing.length === 0) return values;
  const configure = await confirm({
    message: pc.bold('Configure Antom credentials now?'),
    active: 'Yes', inactive: `No, configure in ${pc.cyan("server/.env")} file later`, initialValue: false,
  });
  if (isCancel(configure)) return undefined;
  if (!configure) return values;

  for (const field of missing) {
    const prompt = field.option === 'privatekey' ? password : text;
    const value = await prompt({
      message: `${pc.bold(field.label)}(${pc.cyan(field.location)})`,
      validate: (input) => validate(input, field),
    });
    if (isCancel(value)) return undefined;
    values[field.variable] = normalize(value, field.option);
  }
  return values;
}

/**
 * Writes server configuration before the existing transactional install runs.
 * @param path Staged server .env path; never an existing user's .env or .env.example.
 * @param values Validated server configuration keyed by environment variable name.
 * @returns Resolves once the credential file is written with owner-only permissions.
 */
export async function writeServerConfig(path: string, values: Record<string, string>): Promise<void> {
  if (Object.keys(values).length === 0) return;
  let content = await readFile(path, 'utf8');
  for (const variable of ['ANTOM_GATEWAY_URL', ...FIELDS.map((field) => field.variable)]) {
    if (values[variable] === undefined) continue;
    // A replacement callback keeps dollar signs literal, rather than replacement tokens.
    content = content.replace(new RegExp(`^${variable}=.*$`, 'm'),
      () => `${variable}=${JSON.stringify(values[variable])}`);
  }
  await chmod(path, 0o600);
  await writeFile(path, content);
}

function normalize(value: string, option: string): string {
  return option === 'clientid' ? value.trim() : value.trim().replace(/\r\n?/g, '\n').replaceAll('\\n', '\n');
}

function validate(value: string | undefined, field: typeof FIELDS[number]): string | undefined {
  const normalized = normalize(value ?? '', field.option);
  if (!normalized) return `${field.label} is required.`;
  if (field.option === 'clientid' && /[\r\n]/.test(normalized)) return 'Client ID must be a single line.';
  // Validate dotenv round-tripping instead of allowing quotes or escapes to corrupt the file.
  if (normalized.includes('\0') || parseEnv(`VALUE=${JSON.stringify(normalized)}`).VALUE !== normalized) {
    return `${field.label} contains unsupported characters.`;
  }
}

#!/usr/bin/env node
/**
 * Parses create-antom arguments and starts sample creation.
 */
import mri from 'mri';
import pc from 'picocolors';
import { createSample, DEFAULT_FOLDER, resolveFolder, resolveTemplates, startSample, TEMPLATE_GROUPS } from './create-sample.js';
import { REGIONS, type ServerConfigOptions } from './server-config.js';

const HELP = `Welcome to use create-antom! the fastest way to start a Antom element sample project.

${pc.bold('Usage:')}
  create-antom [folder] [options]
  create-antom --template <name> [folder] --no-interactive
  create-antom -t node -t react [folder] --region <name> --no-interactive

${pc.bold('Options:')}
  -h, --help             Show this help message
  -t, --template <name>  Choose a template; repeat for one server and one client
  --interactive         Ask for a missing folder and templates in a TTY (default)
  --no-interactive      Require templates and a server region without prompting
  --overwrite           Clear ALL contents of a non-empty target directory
  --region <name>        Account region from Antom Dashboard: ${REGIONS.map(({ value }) => value).join(', ')}
  --clientid <value>     Set the Antom client ID in the server .env
  --publickey <value>    Set the Antom public key in the server .env
  --privatekey <value>   Set the merchant private key in the server .env
  -i, --immediate        Install dependencies and start dev after creation
  --no-immediate        Skip installation and startup

Omit folder to enter it first (default: ${DEFAULT_FOLDER}); pass . to use the current directory.
Without prompts, omitting folder still uses the current directory.

${pc.bold('Templates:')}
  server: ${TEMPLATE_GROUPS.server.join(', ')}
  client: ${TEMPLATE_GROUPS.client.join(', ')}`;

try {
  const argv = process.argv.slice(2);
  const positionalStart = argv.indexOf('--');
  const args = mri<{
    help?: boolean;
    template?: string | string[];
    t?: string | string[];
    interactive: boolean | boolean[];
    overwrite: boolean | boolean[];
    immediate?: boolean | boolean[];
  } & ServerConfigOptions>(argv.map((arg, index) => {
    // Normalize this alias before mri so a later --no-immediate cannot be lost.
    return positionalStart < 0 || index < positionalStart ? arg.replace(/^-i(?==|$)/, '--immediate') : arg;
  }), {
    // mri overwrites mixed repeated aliases, so collect both template spellings separately.
    alias: { h: 'help', t: [], template: [], immediate: [], region: [], clientid: [], publickey: [], privatekey: [] },
    string: ['template', 't', 'region', 'clientid', 'publickey', 'privatekey'],
    boolean: ['help', 'interactive', 'overwrite', 'immediate'],
    default: { interactive: true, overwrite: false },
    unknown: (flag) => {
      // Never echo a PEM key that mri mistook for an option because it begins with '-'.
      throw new Error(/^--?[a-z][\w-]{0,40}$/i.test(flag) ? `Unknown option: ${flag}`
        : 'Unknown option. Use --option=value for values starting with "-".');
    },
  });

  if (args.help) {
    console.log(HELP);
  } else if (args._.length > 1) {
    throw new Error(`Only one target folder is allowed.\n\n${HELP}`);
  } else {
    const folder = await resolveFolder(args._.at(0)?.toString(), args.interactive);
    const templates = folder === undefined ? undefined
      : await resolveTemplates([args.template ?? [], args.t ?? []].flat(), args.interactive);
    const destination = templates === undefined ? undefined : await createSample(templates, process.cwd(), {
      folder,
      interactive: args.interactive,
      overwrite: args.overwrite,
      serverConfig: { region: args.region, clientid: args.clientid, publickey: args.publickey, privatekey: args.privatekey },
    });
    if (destination === undefined) {
      process.exitCode = 130;
    } else {
      console.log(pc.green(`Created ${templates?.join(' + ')} sample at ${destination}`));
      process.exitCode = await startSample(destination, {
        interactive: args.interactive,
        immediate: args.immediate,
      });
    }
  }
} catch (error: unknown) {
  console.error(pc.red(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}

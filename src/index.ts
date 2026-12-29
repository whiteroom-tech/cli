#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const USAGE = `whiteroom — CLI for WhiteRoom agent governance

Usage:
  whiteroom health
  whiteroom register <agent_id> [--fleet <id>] [--role <role>]
  whiteroom task <agent_id> <task_name> [--minutes <n>] [--tokens <n>] [--fleet <id>]
  whiteroom report [--fleet <id>]
  whiteroom fleets
  whiteroom login <fleet_token>
  whiteroom practice run [--adapter "<command>"] [--key-env <VAR>] [--code-stdin]
  whiteroom practice adapter --lang js|python
  whiteroom sandbox run --provider <provider> -- <your agent command>
  whiteroom sandbox listen --adapter "<command>" [--code-stdin]
  whiteroom gateway-key new [--out <dir>]

Options:
  --url <base_url>   Server URL (default: WHITEROOM_URL or http://localhost:3000)
                     https, or http on localhost
  --key <api_key>    API key (default: WHITEROOM_API_KEY)
  -h, --help         Show this help
  -v, --version      Show the CLI's version
`;

const STRING = { type: "string" } as const;
const OPTIONS = {
  url: STRING, key: STRING, fleet: STRING, role: STRING, minutes: STRING, tokens: STRING,
  help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
} as const;

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === "practice" || argv[0] === "readiness") {
    const { practice } = await import("./practice/index.js");
    process.exitCode = await practice(argv.slice(1));
    return;
  }
  if (argv[0] === "sandbox") {
    const { sandbox } = await import("./sandbox/index.js");
    process.exitCode = await sandbox(argv.slice(1));
    return;
  }
  // A gateway's signing key pair (signed agent names): made on this computer, nothing is sent.
  if (argv[0] === "gateway-key") {
    const { gatewayKey } = await import("./gateway-key/index.js");
    process.exitCode = gatewayKey(argv.slice(1));
    return;
  }
  const { args, flags } = readArgs(argv);
  const command = args[0];

  if (flags.version) {
    console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
    process.exit(0);
  }
  if (!command || command === "help" || flags.help) {
    console.log(USAGE);
    process.exit(0);
  }

  const { Client, serverUrlProblem, WhiteRoomError } = await import("./client.js");
  const baseUrl = flags.url ?? process.env.WHITEROOM_URL ?? "http://localhost:3000";
  const problem = serverUrlProblem(baseUrl);
  if (problem) usageError(problem);
  const client = new Client(baseUrl, flags.key ?? process.env.WHITEROOM_API_KEY);

  try {
    switch (command) {
      case "health":
        print(await client.health());
        break;

      case "register":
        requireArg(args[1], "agent_id");
        print(await client.action("register_agent", { agent_id: args[1], fleet_id: flags.fleet, agent_role: flags.role }));
        break;

      case "task":
        requireArg(args[1], "agent_id");
        requireArg(args[2], "task_name");
        print(
          await client.action("complete_task", {
            agent_id: args[1],
            task_name: args[2],
            fleet_id: flags.fleet,
            minutes_spent: amount(flags.minutes, "--minutes"),
            tokens_used: amount(flags.tokens, "--tokens"),
          })
        );
        break;

      case "report":
        print(await client.action("fleet_report", { fleet_id: flags.fleet }));
        break;

      case "fleets":
        print(await client.action("list_fleets"));
        break;

      case "login":
        requireArg(args[1], "fleet_token");
        print(await client.action("token_login", { fleet_token: args[1] }));
        break;

      default:
        console.error(`Unknown command: ${command}\n`);
        console.log(USAGE);
        process.exit(1);
    }
  } catch (e) {
    if (e instanceof WhiteRoomError) {
      const { freeTierMessage } = await import("./responses.js");
      const { warn } = await import("./practice/text.js");
      warn(freeTierMessage({ status: e.status, body: e.body, retryAfter: e.retryAfter }, baseUrl) ?? `Error ${e.status}: ${e.message}`);
      process.exit(1);
    }
    throw e;
  }
}

function usageError(problem: string): never {
  console.error(`${problem}\nRun whiteroom --help to see the commands.`);
  process.exit(1);
}

/** The fleet commands' arguments: an unknown option, or one missing its value, stops before anything is sent. */
function readArgs(argv: string[]) {
  try {
    const { positionals, values } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
    return { args: positionals, flags: values };
  } catch (err) {
    return usageError((err as Error).message);
  }
}

function amount(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!value.trim() || !Number.isFinite(n) || n < 0) usageError(`${name} needs a number, 0 or more.`);
  return n;
}

function requireArg(value: string | undefined, name: string): asserts value is string {
  if (!value) {
    console.error(`Missing required argument: <${name}>`);
    process.exit(1);
  }
}

/** JSON.stringify escapes most control characters; C1 and bidi ones, which a terminal can act on, are escaped here. */
function print(data: unknown) {
  console.log(JSON.stringify(data, null, 2).replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));
}

main();

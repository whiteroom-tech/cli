#!/usr/bin/env node
import { parseArgs } from "./legacy-args.js";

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
  --key <api_key>    API key (default: WHITEROOM_API_KEY)
`;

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
  const { args, flags } = parseArgs(argv);
  const command = args[0];

  if (!command || command === "help" || command === "--help") {
    console.log(USAGE);
    process.exit(0);
  }

  const { Client, WhiteRoomError } = await import("./client.js");
  const baseUrl = flags.url ?? process.env.WHITEROOM_URL ?? "http://localhost:3000";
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
            minutes_spent: flags.minutes ? Number(flags.minutes) : undefined,
            tokens_used: flags.tokens ? Number(flags.tokens) : undefined,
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
      console.error(freeTierMessage({ status: e.status, body: e.body, retryAfter: e.retryAfter }, baseUrl) ?? `Error ${e.status}: ${e.message}`);
      process.exit(1);
    }
    throw e;
  }
}

function requireArg(value: string | undefined, name: string): asserts value is string {
  if (!value) {
    console.error(`Missing required argument: <${name}>`);
    process.exit(1);
  }
}

function print(data: unknown) {
  console.log(JSON.stringify(data, null, 2));
}

main();

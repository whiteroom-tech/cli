# Changelog

## 3.1.2

- `practice run` says what to do when a run code doesn't fit the command: add `--adapter`, leave it out, or get a new run code because your Sandbox key changed. Before, it told you to update the CLI.
- Ending a practice test with Ctrl+C no longer waits up to a minute.
- Ctrl+D, or a terminal that closes, ends a hidden prompt instead of leaving it waiting.
- `sandbox listen` prefers your agent's own Sandbox URL over `WHITEROOM_SANDBOX_URL`, and skips an address with an invalid port instead of crashing.
- An adapter log line over 1 MiB is left out, and the lines after it still show.
- The adapter never gets a header from WhiteRoom that a provider key goes in.
- The starter adapters end the task with an answer when the model's reply is empty, and say so plainly when the CLI closes during a tool call.

## 3.1.1

- `sandbox run` for Foundry and Bedrock sets the base URL their own SDKs read, so your agent's test calls can't go to production. Before, `ANTHROPIC_FOUNDRY_BASE_URL` or `ANTHROPIC_BEDROCK_MANTLE_BASE_URL` was left as you had it.
- For `foundry`, your agent doesn't get `ANTHROPIC_FOUNDRY_RESOURCE`, which would send its calls straight to Azure.
- `sandbox run` also stops when another Foundry, Bedrock or AWS address setting points at WhiteRoom.

## 3.1.0

- The fleet commands stop on an unknown option, an option without its value, or a `--minutes` or `--tokens` that isn't a number. Before, `report --fleet` with no value reported on the default fleet.
- The fleet commands need an `https://` server address, except on localhost.
- `--version` and `-v` show the version. `-h` and `--help` work on every command.
- Control characters in a server's reply never reach your terminal.
- The starter adapters wait 1 to 60 seconds before trying again, and tell the model when its tool arguments aren't valid JSON instead of stopping.
- `sandbox run` accepts a Sandbox URL that ends in `/openai/v1`.
- The adapter name sent to WhiteRoom no longer includes a file given as an option's value.

## 3.0.0

- Removed the fleet commands you never need to run yourself. `whiteroom help` lists the ones that remain.
- No runtime dependencies.
- Links go to the EU dashboard when the CLI is pointed at the EU address.
- Moved to its own repository.

## 2.5.0

- Ready for the banks and lenders industry test (Refers an application to a person), once the Sandbox offers it.

## 2.4.0

- Ready for the investment firms industry test (Refers a request to a person), as well as insurance's, once the Sandbox offers it.
- `--require industry` covers whichever industry test the run played.
- The starter adapters use claude-haiku-5-5 with an Anthropic key when the test doesn't name a model (was claude-haiku-4-5).

## 2.3.0

- Runs the industry test. Start a deep test with an industry in the Sandbox, and the CLI plays its practice task (Refers a decision to a person) and shows its result.
- `--require industry` makes CI fail unless the industry test passed.
- `--require keyword` now also covers the Where tools can send data and Data deletion rules.
- Plain messages when WhiteRoom can't run an industry test, or needs a newer CLI.

## 2.2.0

Never published to npm on its own: its changes ship in 2.3.0.

- `whiteroom gateway-key new` makes a gateway's signing key.
- The helper says it's connected only once Ctrl+C works, so stopping it always disconnects it from the Sandbox page.

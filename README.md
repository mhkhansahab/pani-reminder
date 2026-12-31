# Pani Reminder

Local macOS service that monitors one WhatsApp water-management group, and serves any number of homes up to 30. Each home has its own house number and its own family group. The service forwards the Roman Urdu or English announcements that apply to a home to that home's group, and sends durable reminders at exact announced times.

The service uses unofficial WhatsApp Web automation. Use a dedicated, least-privilege WhatsApp account. WhatsApp can change or restrict this integration without notice.

## Safety defaults

- Live delivery is disabled by default.
- Only configured chat IDs are read from or written to.
- Urdu-script and low-confidence messages are review-only.
- Ambiguous times are forwarded without reminders.
- Historical messages are not replayed on first activation.
- Session data, message content, configuration, database, and logs remain outside the repository with owner-only permissions.
- `delivery disable` is the immediate local kill switch.

## Requirements

- macOS
- Node.js `24.11.1`
- npm `11.6.2`
- A dedicated WhatsApp account added as a normal member of the source group and every family group
- The Mac awake and online during operating hours

## Build and verify

```bash
nvm use
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

## First activation

```bash
npm run cli -- auth
npm run cli -- groups list
npm run cli -- config set-source --source '<source-chat-id>'
npm run cli -- household add --home A-224 --family '<family-chat-id>'
npm run cli -- config show
npm run cli -- delivery test
npm run cli -- delivery enable
npm run cli -- service install
npm run cli -- service status
```

The first successful daemon connection records the latest source message as the baseline and processes nothing older.

Do not enable delivery until:

- Automated checks pass.
- Every chat ID is verified.
- The dedicated account has only required group permissions.
- The labelled test reaches the correct family group.

## Adding more homes

A home is one block letter and a house number, such as `A-224` or `b12`. Add the dedicated WhatsApp account to that home's family group, then:

```bash
npm run cli -- service stop
npm run cli -- groups list
npm run cli -- household add --home B-12 --family '<family-chat-id>'
npm run cli -- delivery test --home B-12
npm run cli -- service start
```

A home receives nothing until its own `delivery test` succeeds. Moving a home to another group requires a new test. Homes that are already running are not affected.

```bash
npm run cli -- household list
npm run cli -- household remove --home B-12
```

Announcements that name an area go only to homes inside it. Announcements that name no area go to every home. A message that gives several areas different times goes to the review queue, not to any home.

All homes share one source group and one WhatsApp account, so a WhatsApp restriction on that account stops every home.

## Upgrading from the single-home version

No action is needed. An existing `A 224` configuration, its test result, and its queued reminders are kept. `config set-groups` is replaced by `config set-source` and `household add`.

## Operations

```bash
# Immediate kill switch
npm run cli -- delivery disable

# Health and queue state
npm run cli -- status
npm run cli -- deliveries list --state failed
npm run cli -- deliveries list --state missed
npm run cli -- deliveries list --state unknown

# Parser review queue
npm run cli -- review list --limit 20
npm run cli -- review mark '<review-id>' --status reviewed

# Database and retention maintenance
npm run cli -- maintenance integrity
npm run cli -- maintenance cleanup

# Service lifecycle
npm run cli -- service start
npm run cli -- service stop
npm run cli -- service restart
npm run cli -- service uninstall
```

If checkpoint state is missing after prior activation, the daemon fails closed:

```bash
npm run cli -- checkpoint reset
```

This command shows the proposed baseline and requires typing `YES`.

## Runtime data

Defaults:

```text
~/Library/Application Support/PaniReminder/
  config.json
  automation.db
  whatsapp-session/

~/Library/Logs/PaniReminder/
  service.log
```

Override the roots with `PANI_REMINDER_DATA_DIR` and `PANI_REMINDER_LOG_DIR`.

Processed message text is cleared after 30 days. Low-confidence review text is cleared after 90 days. Text required by pending deliveries is retained until the delivery becomes terminal.

## macOS preparation

- Prevent automatic sleep during required operating hours in System Settings.
- Allow notifications for the runtime terminal/service when macOS prompts.
- Confirm the generated LaunchAgent uses the expected nvm Node binary:

```bash
npm run cli -- service status
```

## Live smoke check

This sends a labelled message to the family group and never runs in normal tests:

```bash
PANI_REMINDER_LIVE_SMOKE=YES npm run smoke:live
```

With several homes, also set `PANI_REMINDER_SMOKE_HOME=A-224` to choose one.

## Known platform risk

`whatsapp-web.js` is unofficial. Authentication expiry, WhatsApp Web changes, or account restrictions can stop the service. The application fails closed during disconnection and requires local QR re-authentication after authentication failure.

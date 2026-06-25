# Pani Reminder

Local macOS service that monitors one WhatsApp water-management group, filters updates for home `A 224`, forwards qualifying Roman Urdu or English announcements to one family group, and sends durable reminders at exact announced times.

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
- A dedicated WhatsApp account added as a normal member of the source and family groups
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
npm run cli -- config set-groups --source '<source-chat-id>' --family '<family-chat-id>'
npm run cli -- config show
npm run cli -- delivery test
npm run cli -- delivery enable
npm run cli -- service install
npm run cli -- service status
```

The first successful daemon connection records the latest source message as the baseline and processes nothing older.

Do not enable delivery until:

- Automated checks pass.
- Both chat IDs are verified.
- The dedicated account has only required group permissions.
- The labelled test reaches the correct family group.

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

This sends a labelled message to the configured family group and never runs in normal tests:

```bash
PANI_REMINDER_LIVE_SMOKE=YES npm run smoke:live
```

## Known platform risk

`whatsapp-web.js` is unofficial. Authentication expiry, WhatsApp Web changes, or account restrictions can stop the service. The application fails closed during disconnection and requires local QR re-authentication after authentication failure.

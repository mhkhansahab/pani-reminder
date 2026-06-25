# Pani Reminder — Implementation Plan

## 1. Goal and acceptance criteria

Build a local macOS service that listens to one configured WhatsApp water-management group, recognizes actionable Roman Urdu or English water announcements for home `A 224`, forwards them to one configured family group, and sends one reminder at each exact announced time.

The MVP is complete when:

- A dedicated WhatsApp account can authenticate by QR code and reconnect using persisted session state.
- Only new text messages from the configured source chat ID are processed.
- The representative message below is forwarded once and creates one reminder for 21:30 in `Asia/Karachi`:

  ```text
  A 205 to A 244
  Pani aj rat 9:30 bajay chalay ga.
  ```

- Out-of-area and irrelevant messages produce no family-group delivery.
- Actionable but ambiguous messages are forwarded with a no-reminder warning.
- Corrections, delays, cancellations, edits, duplicates, replies, multiple schedules, time ranges, restarts, and disconnections follow the accepted ADRs.
- The service starts automatically after macOS login, retains durable state, and can be stopped immediately with a local kill switch.

## 2. Technical foundation

### Runtime and packages

- Use Node.js `24.11.1`, npm `11.6.2`, TypeScript in strict mode, and CommonJS output for compatibility with `whatsapp-web.js`.
- Add `.nvmrc`, `package.json` engine/package-manager constraints, `tsconfig.json`, ESLint, and Prettier.
- Runtime dependencies:
  - `whatsapp-web.js` for group events and sends.
  - `better-sqlite3` for synchronous transactional SQLite access.
  - `luxon` for explicit `Asia/Karachi` parsing/display and UTC conversion.
  - `zod` for configuration validation.
  - `pino` plus rotating file transport for structured redacted logs.
  - `qrcode-terminal` for local first-time authentication.
  - `node-notifier` for re-authentication and unhealthy-session notifications.
- Development dependencies:
  - `typescript`, `tsx`, `vitest`, `eslint`, `prettier`, and relevant type packages.
- Pin exact dependency versions in `package-lock.json`; use `npm ci` for repeatable setup.

### Process boundaries

Keep one deployable Node.js process with these internal modules:

- **WhatsApp adapter:** authentication, connection state, group discovery, source events, quoted-message lookup, and family-group sends.
- **Ingestion service:** source allowlist, text-only checks, checkpointing, duplicate handling, edit/delete metadata, and transactional message persistence.
- **Parser:** pure deterministic functions producing structured classifications without database or WhatsApp access.
- **Schedule service:** area eligibility, schedule creation, revision correlation, cancellation, and delivery creation.
- **Delivery worker:** durable claims, family formatting, retries, expiry, and idempotency.
- **Maintenance worker:** retention cleanup, stale-claim recovery, health state, and desktop notifications.
- **CLI:** setup and local administration; no HTTP server or web UI.

Use dependency injection for the clock, WhatsApp adapter, database, and notifier so parser, scheduling, retry, and recovery behavior can be tested without a live account.

## 3. Configuration and local storage

### Paths and permissions

Use these defaults, overridable only through environment variables for later Linux/Docker migration:

```text
~/Library/Application Support/PaniReminder/
  config.json
  automation.db
  whatsapp-session/

~/Library/Logs/PaniReminder/
  service.log
```

- Create directories with mode `0700` and files with mode `0600`.
- Refuse startup if permissions are broader and cannot be corrected.
- Keep session data, database, configuration, and logs outside the repository.
- Store no QR content, phone number, participant ID, or message body in routine logs.

### Validated configuration

`config.json` must contain:

```ts
interface AppConfig {
  sourceChatId: string;
  familyChatId: string;
  home: { prefix: "A"; number: 224 };
  timezone: "Asia/Karachi";
  deliveryEnabled: boolean;
}
```

Rules:

- Source and family chat IDs are required, non-empty, and different.
- `deliveryEnabled` defaults to `false`.
- Config writes use a temporary file plus atomic rename.
- The daemon reloads `deliveryEnabled` before claiming each outgoing delivery, allowing an immediate CLI kill switch without restart.

## 4. Persistence model

Create numbered SQL migrations and enable SQLite foreign keys, WAL mode, and a busy timeout. Use UTC ISO timestamps in storage and generated UUIDs as internal IDs.

### Tables

1. `app_state`
   - Key/value state for schema version, first-activation completion, source checkpoint, connection health, and last maintenance run.

2. `inbound_messages`
   - Internal ID, SHA-256 external message key, external revision key, source timestamp, received timestamp, sender hash, original text, normalized text, forwarded flag, edited/forwarded/deleted flags, quoted-message key, parser version, classification, confidence, and processing status.
   - Unique constraint on external message key plus revision key.
   - Keep original and normalized text nullable so retention can clear content without deleting audit metadata.

3. `schedule_occurrences`
   - Parent inbound-message ID, event kind, service-area data, local date/time fields, timezone, UTC start, optional UTC end, precision (`exact`, `window`, `ambiguous`), state (`active`, `superseded`, `cancelled`, `completed`, `expired`), and superseded-schedule ID.
   - Multiple occurrences may belong to one source message.
   - Mark an exact active schedule `completed` when its reminder reaches `sent`, `failed`, or `missed`; mark an ambiguous occurrence `expired` during retention cleanup; preserve later revision relationships regardless of terminal state.

4. `outgoing_deliveries`
   - Kind (`family_update`, `reminder`, `correction`, `cancellation`, `test`), family chat ID, source/schedule references, stable idempotency key, eligibility time, first-attempt deadline, retry-expiry time, state (`pending`, `claimed`, `sent`, `failed`, `missed`, `cancelled`, `unknown`), attempt count, claim token, claim expiry, sent timestamp, and last failure category.
   - Unique constraint on idempotency key.

5. `delivery_attempts`
   - Delivery ID, attempt number, started/completed timestamps, outcome, redacted error code, and transient/permanent classification.

6. `review_queue`
   - Inbound-message ID, failure category, safe diagnostic details, parser version, review state, and expiry timestamp.

7. `message_relations`
   - Typed relationships for reply-to, edit-of, duplicate-of, correction-of, and source-to-schedule correlation.

### Transaction rules

- Persist inbound message, parse result, schedules, and outgoing delivery records in one transaction.
- Claim one due delivery using an atomic conditional update and a unique claim token.
- Reclaim a crashed worker claim after two minutes only if no successful attempt exists.
- Cancel/supersede old reminders and create replacements in one transaction.
- Never infer send success after a process crash. Mark the delivery `unknown` internally and require operator review rather than automatically resending when the WhatsApp send call may have completed but local commit did not. This avoids duplicate family messages.
- Define `PARSER_VERSION` as a source-code constant changed whenever parsing behavior changes; persist it with each result and never accept it from user configuration.

## 5. Deterministic parsing contract

### Input and output

The parser receives:

```ts
interface CandidateInput {
  messageKey: string;
  originalText: string;
  sourceTimestampUtc: string;
  isForwarded: boolean;
  quoted?: {
    messageKey: string;
    originalText: string;
    parsedContext?: ParsedMessage;
  };
}
```

It returns:

```ts
type EventKind = "new" | "correction" | "delay" | "cancellation";
type ParseStatus = "actionable" | "irrelevant" | "low_confidence";

interface ParsedMessage {
  status: ParseStatus;
  eventKind?: EventKind;
  areas: AreaSelector[];
  appliesToHome: boolean | "unknown";
  occurrences: ParsedOccurrence[];
  ambiguityReasons: string[];
  normalizedText: string;
  parserVersion: string;
}
```

Each occurrence contains its local source expression, resolved UTC start, optional UTC end, precision, and confidence. The caller forwards only `actionable` results that apply to `A 224` or are general announcements.

### Normalization

- Preserve original text exactly.
- For matching only: Unicode-normalize, lowercase, normalize whitespace, normalize punctuation/dashes, and strip harmless sentence punctuation.
- Normalize common variants through explicit dictionaries, including `pani/paani`, `aj/aaj`, `rat/raat`, `bajay/baje`, `ayega/aaega`, and separated/joined area IDs such as `A224`, `A 224`, and `A-224`.
- If Urdu-script characters are present, classify as `low_confidence` with `unsupported_language`; do not partially act on mixed-script text in the MVP.

### Classification and extraction

Run a fixed pipeline:

1. Detect water vocabulary and reject unrelated conversation.
2. Detect announcement intent and classify new schedule, correction, delay, or cancellation.
3. Reject questions and speculative discussion unless an explicit announcement clause is also present.
4. Extract area selectors: exact IDs and inclusive ranges.
5. Match `A 224`; process area-less messages as general announcements.
6. Extract date expressions, tense cues, point times, and ranges.
7. Resolve exact occurrences in `Asia/Karachi`, then convert to UTC.
8. Correlate reply-based corrections with quoted parsed context.
9. Return ambiguity reasons rather than guessing.

### Date and period rules

- `aj/aaj/today` means the source message's Karachi calendar date.
- `kal` means tomorrow only with recognized future-tense cues and yesterday only with recognized past-tense cues; otherwise it is ambiguous.
- Explicit calendar dates accept unambiguous day/month/year formats. A missing year uses the next non-past matching date; conflicting formats are ambiguous.
- Explicit `AM/PM` and 24-hour values are accepted.
- Bare 12-hour values are ambiguous.
- Roman Urdu periods resolve conservatively:
  - `subah`: 1:00–11:59 AM.
  - `dopahar`: 12:00 noon or 1:00–4:59 PM.
  - `shaam`: 4:00–7:59 PM.
  - `raat/rat`: 7:00–11:59 PM; `12 raat` means midnight starting the following calendar day.
  - Values outside these ranges are ambiguous.
- A range requires exact start and end. If the end appears earlier than the start and wording does not explicitly cross midnight, mark it ambiguous.
- One message may create multiple distinct occurrences. Deduplicate identical UTC point times or identical UTC ranges within that message.

### Area-to-schedule association

- A schedule on the same line as an area uses that area.
- Otherwise it inherits the nearest preceding area line within the same paragraph.
- A message with one area selector may apply it to all schedules.
- If several areas and schedules cannot be associated deterministically, classify the affected clauses as low confidence and create no delivery from them.

### Revisions and correlation

- A reply to a stored source message may inherit its area and correlate to its schedules.
- New correction text is authoritative; missing date or AM/PM is not inherited when that would require guessing.
- Without reply context, correlate only by explicit date/time and area against active schedules.
- If exactly one active schedule matches, revise it.
- If zero or more than one match, forward the correction when independently actionable but do not cancel any existing reminder.
- Deletion alone records metadata and changes no family delivery or reminder.

## 6. Message ingestion and checkpointing

- Subscribe to new-message, edit, deletion, authentication, ready, disconnected, and authentication-failure events supported by the WhatsApp adapter.
- Ignore non-text content, bot-authored messages, family-group input, system events, reactions, and every chat except the configured source chat ID.
- Process forwarded source text normally.
- Hash external message and sender identifiers before persistence and logging.
- On first activation:
  - Authenticate.
  - Verify both configured groups exist and the account can access them.
  - Record the newest observed source message as the initial checkpoint.
  - Process nothing older.
- On restart:
  - Resume event listening.
  - If available through synchronized chat history, inspect only messages newer than the checkpoint.
  - Apply unique keys and content/schedule duplicate checks before processing.
- Treat identical normalized content with the same resolved occurrences inside ten minutes as a likely duplicate. Do not merge the same wording when resolved dates differ.
- Advance the checkpoint only after the inbound transaction commits.
- Missing/corrupt checkpoint after prior activation is a fail-closed condition requiring `npm run cli -- checkpoint reset`.

## 7. Delivery and reminder behavior

### Family update formatting

Every message starts with:

```text
🤖 Automated water update
```

An exact update lists home `A 224`, event label, and all interpreted times in clear Karachi-local English, followed by unchanged original text. An ambiguous actionable update says:

```text
⚠️ Exact time was not provided, so no reminder was scheduled.
```

Do not include source phone numbers or participant identifiers.

### Reminder creation

- Create one reminder per exact point occurrence.
- Create one reminder at the start of each exact supply window and include the full range.
- Include the original source text in every reminder.
- No advance reminders.
- No reminder for an ambiguous, cancelled, past, out-of-area, irrelevant, or low-confidence occurrence.
- A reminder's first attempt is eligible at the scheduled UTC instant and expires 60 seconds later.
- The scheduler polls once per second and orders due work by eligibility time then internal ID.

### Sending and retries

- Before every send, verify WhatsApp is ready, delivery is enabled, destination matches configured family chat ID, and the schedule is still active.
- Use at most three attempts.
- Retry transient failures after approximately 5 seconds and 20 seconds, each with up to 20% random jitter.
- A timely reminder attempt may retry only until five minutes after the scheduled instant.
- A family update may retry only until one hour after its first eligibility time.
- Invalid destination, missing group access, expired authentication, or rejected payload is permanent until operator action.
- If the first reminder attempt never starts within 60 seconds, mark it missed and never send it late.
- Do not queue newly rendered outbound content while disconnected; durable pre-existing records remain pending and are re-evaluated after reconnection.

### Corrections and cancellations

- Forward the new correction/cancellation immediately with a clear label.
- Atomically cancel matching pending reminders.
- Create replacement reminders only for new exact future occurrences.
- Never delete or edit prior family messages.
- A late correction is still forwarded, even after the prior reminder was sent.

## 8. Connection lifecycle and health

- Persist WhatsApp `LocalAuth` data under the application-data directory.
- Connection states: `starting`, `qr_required`, `connecting`, `ready`, `disconnected`, and `auth_failed`.
- On transient disconnect, retry after 5, 15, 30, 60, and 120 seconds, then every five minutes, with the delay capped at five minutes.
- On authentication failure, stop reconnection attempts, enter fail-closed state, and show one desktop notification requiring QR login.
- Rate-limit repeated desktop notifications to once per state transition and once every six hours while unresolved.
- Expose health through `cli status`: connection state, last ready time, configured group names/IDs in redacted form, delivery-enabled state, pending reminders, failed deliveries, review count, and last cleanup.
- Normal process shutdown stops ingestion, releases no active send mid-call, closes the browser and database, and exits within 20 seconds.

## 9. CLI and setup workflow

Provide one executable CLI with these commands:

- `auth`: launch interactive QR authentication and persist the session.
- `groups list`: list joined group names and chat IDs after authentication.
- `config set-groups --source <id> --family <id>`: validate distinct accessible groups and save IDs.
- `config show`: display redacted effective configuration.
- `delivery test`: send one clearly labelled test message to the family group.
- `delivery enable`: require a successful test delivery, then set `deliveryEnabled=true`.
- `delivery disable`: activate the kill switch immediately.
- `status`: show local health and queue summary.
- `review list [--limit N]`: list unreviewed low-confidence records with protected original text.
- `review mark <id> --status reviewed|ignored|corpus`: update review state; `corpus` emits an anonymized test fixture only after explicit confirmation.
- `deliveries list --state failed|missed|unknown`: inspect terminal problems.
- `checkpoint reset`: show the proposed new baseline and require interactive confirmation.
- `service install|uninstall|start|stop|restart|status`: manage the macOS user service.

CLI commands return non-zero exit codes on validation or operational failure and never print session credentials or QR material after authentication completes.

## 10. macOS service

- Generate `~/Library/LaunchAgents/com.local.pani-reminder.plist`.
- Use the absolute Node binary from the pinned nvm installation and the built application entrypoint.
- Configure `RunAtLoad`, `KeepAlive` only for non-zero exits, a 30-second throttle interval, working directory, application-data environment variables, and log paths.
- Setup verifies that the user has disabled sleep during required operating hours and that desktop notifications are permitted.
- Document build/install flow:

  ```bash
  nvm use
  npm ci
  npm run build
  npm run cli -- auth
  npm run cli -- groups list
  npm run cli -- config set-groups ...
  npm run cli -- delivery test
  npm run cli -- delivery enable
  npm run cli -- service install
  ```

## 11. Retention and maintenance

- Run cleanup on startup and daily at 03:15 `Asia/Karachi`.
- Clear original and normalized text from successfully processed inbound messages after 30 days.
- Delete low-confidence message/review content after 90 days.
- Never clear source text while a related reminder or update delivery is non-terminal.
- Retain minimal hashed delivery metadata and parser/failure categories for diagnostics.
- Rotate logs daily or at 10 MB, retain seven files, and enforce redaction.
- Run `PRAGMA integrity_check` through an explicit maintenance CLI command; do not run expensive checks in the message path.

## 12. Testing strategy

### Unit tests

- Normalization variants, water/action vocabulary, questions, and irrelevant conversation.
- Exact area, inclusive range, out-of-area, area-less general messages, and ambiguous multi-area association.
- `aj`, future/past/ambiguous `kal`, explicit dates, AM/PM, 24-hour time, period words, midnight, ranges, and multiple occurrences.
- Representative `A 205`–`A 244` message resolves to `A 224`, today 21:30 Karachi.
- Bare `9:30`, vague `tomorrow morning`, Urdu script, conflicting tense, and malformed ranges produce no reminders.
- New, correction, delay, cancellation, reply context, edits, deletion metadata, and duplicate detection.
- Formatter snapshots for new schedules, ranges, ambiguity, correction, cancellation, reminder, and test messages.

### Persistence and scheduler tests

- Migrations from an empty database and repeat startup.
- Transaction rollback leaves no partial schedules or deliveries.
- Multiple active schedules coexist.
- Superseding/cancelling one schedule does not affect unrelated schedules.
- Concurrent worker ticks claim one delivery once.
- Restart preserves pending reminders and delivery attempts.
- First attempt at `T+60s` is allowed; after `T+60s` it is missed.
- Timely transient failures retry within five minutes; permanent failures do not retry.
- Kill switch prevents claims immediately.
- Retention clears eligible text but preserves pending reminder context.
- Crash-after-send uncertainty becomes operator-review state and is not automatically resent.

### Adapter integration tests

- Use a fake WhatsApp adapter for automated tests covering source filtering, edits, replies, disconnects, and sends.
- Add an opt-in live smoke script using dedicated test groups; never run it in standard CI.
- Verify group IDs, test delivery, QR persistence, reconnect, and desktop notification manually before enabling live delivery.

### Acceptance scenarios

1. Representative message forwards once and reminds at 21:30.
2. `A 100 to A 200` creates no output for `A 224`.
3. `Pani aj raat chalay ga` forwards with no reminder.
4. `Pani 7 se 9 subah chalay ga` reminds at 07:00 and displays the 07:00–09:00 window.
5. A clear reply correction cancels only the referenced reminder and schedules the replacement.
6. An uncertain correction forwards but cancels nothing.
7. A cancellation closes only clearly matched schedules.
8. Restart before a due time still sends once; restart after tolerance marks it missed.
9. Disconnect/auth expiry sends nothing and requires operator action.
10. Duplicate, edited, deleted, forwarded, multi-time, and late-correction flows match the ADRs.

## 13. Delivery sequence

Implement in vertical milestones:

1. **Project and storage:** TypeScript toolchain, config, secure paths, migrations, repositories, clock abstraction, and tests.
2. **Parser:** fixtures, pure parser pipeline, area/date/time/event extraction, structured results, and formatter tests.
3. **Core orchestration:** ingestion transactions, schedules, revisions, durable delivery worker, retries, retention, and fake-adapter end-to-end tests.
4. **WhatsApp integration:** QR auth, group discovery, source events, reply/edit/delete handling, session health, and redacted logging.
5. **Operations:** CLI, kill switch, notifications, launchd installer, setup documentation, and service recovery tests.
6. **Live activation:** authenticate dedicated account, configure chat IDs, establish initial checkpoint, send labelled test, enable delivery, install service, and monitor the first real messages through local status/review commands.

Do not enable live delivery until automated tests pass, the dedicated account is present in both groups with least privilege, group IDs are verified, and the labelled test delivery succeeds.

## 14. Explicit MVP boundaries

- No official WhatsApp Business API, AI/LLM parsing, Urdu-script parsing, media/OCR, HTTP API, web dashboard, remote commands, multi-household routing, or cloud deployment.
- No automated group administration, historical first-run replay, late reminder delivery, or deletion of earlier family messages.
- Server/Docker deployment remains a later migration; all paths and adapters must be configurable enough to support it without changing domain behavior.

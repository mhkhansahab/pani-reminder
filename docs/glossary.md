# Domain Glossary

## WhatsApp Account

The dedicated WhatsApp identity used by the automation. It is not the owner's primary personal account.

## Source Group

The allowlisted WhatsApp group from which water-supply updates are received.

## Family Group

The allowlisted WhatsApp group that receives forwarded updates and reminders.

## Water Update

A relevant source-group message that communicates a water-supply arrival, schedule change, delay, or cancellation.

## Candidate Message

Any new text message received in the source group. It becomes a water update only after classification.

## Message Classification

The process that determines whether a candidate message is relevant and whether it represents a new schedule, correction, delay, or cancellation.

## Actionable Update

A water update that announces a new schedule, changes or delays an existing schedule, or cancels it. Only actionable updates are forwarded.

## Schedule

The interpreted date, time, or time range associated with an actionable water update.

## Exact Reminder Time

A date and clock time that can be converted into one unambiguous instant using the configured local timezone.

## Ambiguous Schedule

An actionable schedule that lacks an exact reminder time. It can be forwarded but cannot create a reminder.

## Active Schedule

A water-supply schedule that has not been cancelled, superseded, completed, or expired. Multiple schedules may be active at once.

## Superseding Update

A correction or delay that replaces an active schedule and cancels its pending reminder.

## Schedule Correlation

The process of deciding which active schedule a correction, delay, or cancellation refers to. Existing schedules are changed only when this match is clear.

## Supply Window

A schedule with an exact start and end time. Its single reminder is sent at the start and includes the full time range.

## Service Area

The house, street, or numbered range covered by a water announcement, such as `A 205` through `A 244`.

## Home Identifier

The configured home address key used for service-area matching. The values are configured per household, such as `A 224`.

## General Announcement

An actionable update without a service-area identifier. It is treated as applicable to every configured home.

## Missed Reminder

A reminder whose scheduled time passed while it was unsent. It is recorded for auditing but is never delivered late.

## Idempotent Delivery

Processing that uses persisted identifiers and states so the same forwarded update or reminder is not sent more than once.

## Runtime Host

The computer running the automation. The MVP runtime host is the existing PC; a persistent Linux server may replace it later.

## Low-Confidence Message

A candidate message that deterministic rules cannot classify or parse safely. It is retained for review but causes no forwarding or reminder action.

## Parser Corpus

An anonymized collection of real message examples and expected structured results used to test and improve deterministic parsing.

## Review Queue

Low-confidence candidate messages stored locally with parsing diagnostics and awaiting manual review.

## Parser Version

The version identifier for the deterministic parsing rules that produced a classification result.

## Content Retention

The period during which private message text remains stored: 30 days for processed messages and 90 days for low-confidence messages.

## Delivery Metadata

Non-content operational data such as hashed message identifiers, timestamps, states, parser version, and failure category.

## Domain Timezone

`Asia/Karachi`, used to interpret relative dates and local clock times and to display schedules.

## Family Update

The message sent to the family group containing a clear interpreted schedule followed by the unchanged original source text.

## Chat ID

The stable WhatsApp identifier used to bind the source and family groups. Group names are not used for routing.

## Fail-Closed State

A disconnected state in which the automation performs no message ingestion or delivery until WhatsApp connectivity is restored.

## Operator Action

Manual intervention on the runtime host, such as scanning a new WhatsApp QR code after session expiry.

## Message Revision

An edited source message that is reclassified and reparsed while retaining its relationship to the original message.

## Likely Duplicate

A message with matching normalized content and schedule inside a bounded time window, even if its WhatsApp message identifier differs.

## Local Administration

Configuration and operational control performed through CLI commands on the runtime host, not through WhatsApp messages or a web endpoint.

## Launchd User Service

The macOS process definition that starts the automation after user login and restarts it after unexpected exits.

## Application Data Directory

The persistent, access-restricted location containing WhatsApp session data, the database, and runtime state.

## Durable Scheduler

A scheduler whose reminder records and delivery states live in SQLite and survive process or host restarts.

## Reminder Claim

The transactional state change that gives one scheduler execution exclusive responsibility for sending a due reminder.

## Delivery Attempt

One persisted attempt to send a family update or reminder through WhatsApp.

## Idempotency Key

A stable local identifier shared by all retry attempts for one logical outgoing message.

## Delivery Expiry

The point after which retrying is no longer useful: five minutes after a reminder time or one hour after a forwarded update becomes eligible.

## Live Delivery

The operating mode in which eligible updates and reminders are sent to the family group immediately.

## Kill Switch

A local configuration control that stops all outgoing WhatsApp delivery without deleting persisted schedules or audit history.

## Automation Disclosure

The `🤖 Automated water update` label included on every message sent by the automation.

## Reminder Context

The original source announcement stored with a schedule and repeated in its reminder.

## Schedule Occurrence

One distinct exact time or supply window extracted from an announcement. A source message may contain multiple occurrences.

## Source Checkpoint

The persisted position used to distinguish new or recoverable source messages from historical group messages.

## Initial Baseline

The checkpoint established during first activation without processing existing source-group history.

## Least-Privilege Account

The dedicated WhatsApp account configured as a normal group member with only the access needed to read the source group and post to the family group.

## Period Word

A word such as `subah`, `dopahar`, `shaam`, or `raat` that supplies AM/PM context for a 12-hour clock value.

## Bare Time

A 12-hour clock value without enough context to determine AM or PM. It cannot create a reminder.

## Tense Cue

A deterministic word or phrase used to decide whether an ambiguous relative date refers to the past or future.

## Ambiguous Kal

An occurrence of `kal` without clear past- or future-tense context. It cannot create a reminder.

## Reply Context

The quoted source-group message attached to a WhatsApp reply and used to correlate a correction or supply missing service-area context.

## Authoritative Change

The new information stated in a correction message. Quoted text provides context but does not override the correction.

## Late Correction

A schedule correction, delay, or cancellation received after an earlier family update or reminder has already been delivered.

## Immutable Family History

The policy of sending new correction messages instead of deleting or rewriting previously delivered family-group messages.

## Household Route

The configured path from one source group, through service-area matching for one home, to that home's family group. Each household has exactly one route.

## Forwarded Candidate

A text message relayed into the source group using WhatsApp forwarding. It receives no special trust and follows normal processing rules.

## Near-Term Schedule

An exact schedule whose reminder time is shortly after message processing. It has no special minimum lead-time requirement.

## Reminder Start Tolerance

The 60-second interval after a scheduled instant during which a reminder's first send attempt may still begin.

## Sensitive Runtime State

WhatsApp session credentials, QR data, group identifiers, configuration, private message text, and delivery records stored outside source control.

## Routine Log

Operational output intended for normal diagnostics. It excludes phone numbers, QR data, participant identifiers, and message bodies.

## Supported Message Language

Roman Urdu, English, or a mixture of both. Urdu-script messages are review-only in the MVP.

## Unsupported-Language Candidate

A candidate containing message language outside the MVP parser scope. It is stored in the local review queue and causes no delivery.

## Relative Date

A date expression such as `aj` (today) or `kal` (tomorrow), resolved from the source message timestamp in the configured local timezone.

## Reminder

An automated message sent to the family group at the scheduled water-supply time. Each active schedule has at most one reminder.

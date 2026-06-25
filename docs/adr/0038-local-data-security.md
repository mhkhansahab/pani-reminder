# ADR 0038: Protect Local Session and Message Data

- Status: Accepted
- Date: 2026-06-25

## Context

The automation stores WhatsApp authentication state, private group identifiers, message content, and delivery records. Exposure could compromise the dedicated account or reveal private conversations.

## Decision

- Store WhatsApp session state, SQLite data, configuration, and logs in a dedicated application-data directory outside the Git repository.
- Restrict directories and files to the runtime user using owner-only permissions where supported.
- Never commit credentials, session files, databases, `.env` files, or logs.
- Add repository ignore rules for local configuration and generated sensitive state.
- Redact phone numbers, participant identifiers, QR data, and message bodies from routine logs.
- Allow full message text only in the protected database records governed by retention policy.
- Never expose QR codes, session state, or administration over a public network endpoint.
- Document secure backup and deletion behavior before introducing backups.

## Consequences

- Accidental source-control disclosure risk is reduced.
- Local runtime-user compromise can still expose application data.
- Debugging relies on structured identifiers and protected review commands rather than verbose message logs.
- Service setup must create and validate secure filesystem permissions.


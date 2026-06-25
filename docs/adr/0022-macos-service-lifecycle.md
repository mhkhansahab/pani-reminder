# ADR 0022: Run as a macOS Launchd User Service

- Status: Accepted
- Date: 2026-06-25

## Context

The runtime PC must keep the automation available without requiring a terminal to remain open. The process should recover from ordinary crashes and resume after login or restart.

## Decision

Install the MVP as a macOS `launchd` user service.

- Start the service automatically when the configured user logs in.
- Restart after unexpected process exits with a bounded delay.
- Do not create a rapid restart loop.
- Store WhatsApp session data, the application database, and operational state in a persistent application-data directory.
- Write structured logs to a restricted persistent log directory with rotation.
- Provide local CLI commands to inspect status, start, stop, and restart the service.
- Require manual QR re-authentication when the WhatsApp session expires.

## Consequences

- The automation survives terminal closure and ordinary process crashes.
- It runs only while the selected macOS user session is available unless later promoted to a system service.
- Service installation and notification permissions require a documented setup step.
- Paths and process lifecycle must remain configurable for later Linux migration.


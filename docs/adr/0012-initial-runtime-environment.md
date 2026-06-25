# ADR 0012: Run the MVP on the Existing PC

- Status: Accepted
- Date: 2026-06-25

## Context

No always-on Linux server is currently available. Buying infrastructure before validating WhatsApp connectivity, message parsing, and reminder behavior would add cost and deployment work too early.

## Decision

Develop and run the initial automation on the existing PC.

- Persist the WhatsApp session and application database outside temporary directories.
- Keep the PC powered on, connected to the internet, and awake during expected update hours.
- Disable automatic sleep while the automation service is running.
- Design the application so it can later run in Docker on a Linux server.
- Do not make Docker or server deployment a requirement for the first working version.
- Accept that reminders can be missed while the PC is off, sleeping, or disconnected.

## Consequences

- The MVP can be validated without infrastructure cost.
- Availability depends on the PC remaining awake and connected.
- A later server migration remains straightforward if runtime state is stored in configurable persistent paths.

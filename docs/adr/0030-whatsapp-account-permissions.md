# ADR 0030: Use Least-Privilege Group Membership

- Status: Accepted
- Date: 2026-06-25

## Context

The dedicated automation account needs access to two private groups. Unnecessary administrator privileges increase the impact of account compromise or automation defects.

## Decision

- Add the dedicated account as a normal member of the source group and family group.
- Do not make the account a group administrator by default.
- The account reads text messages from the configured source group.
- The account sends only automation-generated messages to the configured family group.
- Grant administrator status only if the family group's posting settings prevent normal members from sending.
- If administrator status becomes necessary, do not use administrative capabilities such as changing group settings, membership, or metadata.

## Consequences

- A compromised account has fewer group-management capabilities.
- Admin-only posting settings may require an explicit exception.
- The application must never expose or implement group administration features.


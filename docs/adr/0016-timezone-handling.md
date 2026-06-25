# ADR 0016: Use Asia/Karachi as the Domain Timezone

- Status: Accepted
- Date: 2026-06-25

## Context

Announcements use relative dates such as `aj` and `kal` and informal clock times. Correct interpretation depends on one explicit local timezone.

## Decision

Use `Asia/Karachi` as the domain timezone.

- Resolve relative dates from the source message timestamp in `Asia/Karachi`.
- Interpret parsed local clock times in `Asia/Karachi`.
- Display dates and times to family members in `Asia/Karachi`.
- Store absolute timestamps internally in UTC.
- Store the original timezone identifier with each parsed schedule.
- Do not rely on the runtime host's implicit timezone.

## Consequences

- Results remain consistent if the application later moves to a server in another region.
- Persistence and scheduler code must convert explicitly between local time and UTC.
- Pakistan currently has no daylight-saving clock changes, but using an IANA timezone keeps historical and future rules explicit.


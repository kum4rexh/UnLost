# Security Policy

Thank you for helping keep **UnLost** and ABV-IIITM Gwalior students safe.

## Supported Versions

Only the latest production deployment on the `UnLost` branch is actively maintained and patched.

| Version | Supported |
| --- | --- |
| `UnLost` branch (live at `unlost.abv-iiitm.workers.dev`) | Yes |
| Older commits / forks | No |

## Reporting a Vulnerability

Please **do not** open a public GitHub Issue for security vulnerabilities.

Instead, report issues privately using either:

1. **GitHub Private Vulnerability Reporting:** [Open a private advisory](https://github.com/kum4rexh/UnLost/security/advisories/new)
2. **Email:** `bcs_2026052@iiitm.ac.in` (subject: `[UnLost Security] <short summary>`)

Please include:
- A clear description of the issue and potential impact.
- Steps to reproduce (or a proof of concept).
- The affected route, feature, or file (if known).

## What to Expect

- We aim to acknowledge reports within **48 hours**.
- Confirmed vulnerabilities are prioritized, patched on the live Worker, and disclosed only after a fix is deployed.
- Please avoid accessing, modifying, or deleting real student reports, claims, or QR tag data while testing. Use local dev mode whenever possible.

## In Scope

- Authentication or session bypasses (`@iiitm.ac.in` restriction, admin authorization).
- Exposure of private fields (`hidden_clue`, `desk_location`, `pickup_code`, emails, or secrets).
- Injection, CSRF, SSRF, XSS, or upload validation issues.
- Rate-limit bypasses or abuse of QR tag / claim flows.

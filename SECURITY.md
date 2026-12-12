# Security policy

The theme runs inside the Spotify app, so security reports are taken seriously.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately: on this repository, go to **Security → Report a vulnerability**. You'll get a reply within 7 days, and a fix is released before anything is made public.

Include the theme version or commit, what an attacker could do, and the steps to reproduce.

## What's in scope

- **`theme.js` and `user.css`:** anything that lets other content run code, inject styles or read data inside Spotify through the theme.
- **The install counter in `analytics/`:** ways to make it store or reveal information about users, or to break it for everyone.

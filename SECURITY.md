# Security

HubKeeper controls a game server, so please report flaws privately, not in a public issue:
**Security** tab of this repository → **Report a vulnerability**. Only the maintainer sees the report.

Say what an attacker can do, how to reproduce it, and which version you use. Remove your own tokens, passwords
and addresses from logs and screenshots. This is a hobby project: there is no bounty and no guaranteed delay.

Only the latest version gets fixes.

## What HubKeeper protects against

- Someone on the network without an account: they can only see the sign-in page.
- A viewer account trying to act on the server: rights are checked by the backend on every route.
- A web page open in the same browser trying to use your session.
- The game's access token reaching the browser.

## What it does not

- Direct exposure to the Internet without HTTPS. It is meant for a home network or a VPN.
- An administrator: they can run any console command on the game server.
- Someone who can read `.env` or the data folder on the machine.

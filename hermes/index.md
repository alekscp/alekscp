# Nine Months of Operating Hermes Agent

Aleks CP · December 23, 2026 · [Original article](https://alekscp.com/hermes/)

I started running Hermes Agent on a Linux server on March 31. Five days later I added a second gateway for another user. Each gateway had its own database, credentials and workspace.

Then I noticed that signing in to one dashboard signed me out of the other. Each container mounted a different volume at `/opt/data`. Hermes used that path to name the login cookie.

March 31 – December 23, 2026 (UTC) · Hermes v1.1.0 · Docker Compose · Tailscale

**Primary gateway** · 262 active days · 19,434 sessions · 96.7% scheduled · 66,298 tool calls

The primary gateway’s `state.db` recorded 18,800 scheduled sessions, 531 chats, 32 subagent sessions and 71 other sessions. Script-only jobs are excluded. The second gateway logged 1,616 sessions separately.

## Two gateways on one host

I run Hermes with Docker Compose. The gateways connect out to Telegram and Discord. Both dashboards listen on loopback, and I use Tailscale Serve to reach them over HTTPS. Neither dashboard is public.

- **Primary gateway** · 13 scheduled jobs · Dashboard credentials from 1Password · API listener disabled
- **Second gateway** · 3 scheduled jobs · Separate sign-in cookie · Independent recovery scripts

Both gateways use the same Hindsight service, each with its own memory bank. I can restore either gateway independently. If the host goes down, both stop.

## One login kept replacing the other

Tailscale served the dashboards on ports `:8443` and `:8445` of the same hostname. Browsers ignore the port when matching cookies. With identical names and paths, the second login overwrote the first.

I patched `hermes_cli/webapp_sign_in.py` to add a prefix before hashing the second gateway’s home path. That stopped the sign-outs. The browser still sends both cookies to both ports, so I’d use separate hostnames next time.

On the primary gateway, I also patched `stage2-hook.sh` to skip writing a plaintext API key when the API is disabled. I pin the checksum of each file in the Docker build. If either changes upstream, the build stops for review.

At startup, the primary gateway fetches fresh dashboard credentials from 1Password and discards the bootstrap token. If it can’t reach the vault after a reboot, the gateway stays down.

## How memory queries ended up in Langfuse

In October I set `HERMES_LANGFUSE_CAPTURE=metadata` on both gateways. In December I opened a trace in Langfuse and could read the full text of a memory lookup.

Hindsight had its own OpenTelemetry exporter. It sent traces directly to Langfuse, so the Hermes setting had no effect on them.

I set `HINDSIGHT_API_OTEL_TRACES_ENABLED=false` in Hindsight’s Compose file and removed its exporter settings. I added a memory lookup with a known phrase to my upgrade checklist.

## What I save before an upgrade

Between Hermes 0.22.x and 1.1.0, I moved `/opt/data` and `/workspace` into a single home directory. Reverting the container image alone would have left the old version looking at the new layout.

SQLite supports live backups. I still stop the gateway briefly so a scheduled job can’t change the workspace while I copy the database.

My `./ops/release` script refuses to checkpoint a running container. It tags the previous image, archives the database and workspace together, then compares the archive with the original files. I keep encrypted backups off the host.

After the upgrade I check the dashboard binding and sign in. Then I run the lookup and open Langfuse. I want to see the trace without being able to read the phrase I just sent.

Need help with your own setup? [Hermes consulting](https://alekscp.com/services/hermes-agent-deployment/) · [me@alekscp.com](mailto:me@alekscp.com)

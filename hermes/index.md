# Nine Months of Operating Hermes Agent

> Operational retrospective from nine months running two independent, self-hosted Hermes Agent gateways: 262 active days, 19,434 agent sessions, cutting monthly agent cron runs from 15,692 to ~95, stateful upgrades, trace privacy, and Docker cookie collisions.

- Author: Aleks CP ([alekscp.com](https://alekscp.com/))
- Window: March 31 – December 23, 2026 (UTC)
- Runtime: Hermes Agent v1.1.0, Docker Compose, Tailscale Serve HTTPS, Hindsight Memory, Langfuse, 1Password CLI
- Canonical URL: https://alekscp.com/hermes/

---

I started running Hermes Agent on my own Linux server on March 31, 2026, and deployed a second isolated instance for another user five days later (April 5).

By May, my primary gateway was generating 15,692 scheduled agent sessions a month. After moving high-frequency polling and deduplication into Python, that settled to an average of 95 per month across July–November.

Nine months, 19,434 recorded sessions, and 66,298 tool calls later, both gateways have migrated from `0.22.x` through `1.0.x` and are running Hermes Agent `v1.1.0`.

---

## 1. Telemetry

Counts below come from the primary gateway's SQLite database (`state.db`) through `2026-12-23 23:59:59 UTC`. They count agent-backed sessions only: `no_agent` subprocess jobs short-circuit in `cron/scheduler.py` before opening the session store, and the second gateway keeps its own separate SQLite database (1,616 sessions across 256 active days).

- **Active days:** 262 (primary gateway across nine months, UTC)
- **Recorded sessions:** 19,434 total
  - Scheduled (`cron`): 18,800 (96.7%)
  - Interactive Telegram: 477 (2.5%)
  - CLI, oneshot, local & TUI: 71 (0.4%: 47 CLI, 14 oneshot, 9 local, 1 TUI)
  - Interactive Discord: 54 (0.3%)
  - Delegated subagents: 32 (0.2%)
- **Recorded tool calls:** 66,298
- **Enabled recurring jobs:** 13 on the primary gateway (4 with `no_agent: true`, 7 with attached scripts); 3 on the second gateway
- **Independent gateways:** 2 (both on `v1.1.0`)

Because 96.7% of recorded sessions were scheduled runs, day-to-day issues looked like standard systems problems: stale credentials, schema migrations, silent retries, and memory drift.

### Evolution (Mar – Dec 2026)

- **Mar 31:** Primary gateway live with Telegram, CLI, and initial cron jobs.
- **Apr – May:** Second-user gateway added Apr 5. Agent-backed cron peaked at 15,692 sessions in May.
- **Jun – Jul:** High-frequency polling moved out of LLM sessions into deterministic scripts; monthly agent cron dropped to ~100/mo.
- **Aug:** Shared self-hosted Hindsight memory service added with isolated per-user banks.
- **Oct – Nov:** Langfuse restricted to metadata-only capture (`HERMES_LANGFUSE_CAPTURE=metadata`); encrypted off-host backups and cache pruning (`patch_hermes_backup.py`).
- **Dec:** `0.22.x → 1.0.x → 1.1.0` upgrades across both gateways: native workspace consolidation, `./ops/release` cold checkpoints, fail-closed 1Password dashboard startup, Hindsight OTLP disabled, and cookie namespacing.

---

## 2. Deterministic Code vs. LLM Execution

Early on, high-frequency polling ran as full agent cron sessions, driving the primary gateway to **15,692 cron sessions in May 2026**. Moving polling, deduplication, and delivery state into plain Python dropped monthly agent-backed cron sessions to an average of **95 per month** across July–November (72 in December through the 23rd; exact UTC total = 18,800):

| Month (UTC) | Primary agent cron sessions |
|---|---:|
| 2026-03 (Mar 31) | 2 |
| 2026-04 | 2,090 |
| 2026-05 | 15,692 |
| 2026-06 | 468 |
| 2026-07 | 123 |
| 2026-08 | 100 |
| 2026-09 | 86 |
| 2026-10 | 88 |
| 2026-11 | 79 |
| 2026-12 (through Dec 23) | 72 |
| **Total** | **18,800** |

Pattern used across recurring pipelines:

1. **Python (Poll & fetch):** concurrent API/RSS fetches via `no_agent` or pre-run scripts.
2. **Python (Filter & deduplicate):** URL/content hashing and local state checks skip unchanged items before building a prompt.
3. **LLM (Classify & synthesize):** model inference runs only on new items requiring judgment or summarization.
4. **Python (Deliver & reconcile):** idempotent notifications and persistent state updates with bounded retries.

---

## 3. System Architecture

Both gateways run in Docker Compose on a single Linux host with zero public inbound ports. Both instances share a single physical host and therefore a common failure domain; for two users, the operational simplicity is worth that trade-off.

- **Channels:** Telegram and Discord connect outbound from inside the containers to platform APIs (no public webhooks).
- **Private access boundary:** Both WebUI dashboards bind strictly to host loopback (`127.0.0.1:9120` and `127.0.0.1:9121`) and are exposed tailnet-only via Tailscale Serve HTTPS on two ports of one tailnet hostname.
- **Instance A (Primary, v1.1.0):** dedicated `HERMES_HOME`, SQLite state, 13 recurring jobs, declarative config merge in s6 `cont-init.d`, fail-closed 1Password dashboard launcher (`start_gateway.py`), API listener disabled (`API_SERVER_ENABLED=false`).
- **Instance B (Second user, v1.1.0):** added April 5, 2026; isolated volume, credentials, 3 recurring jobs, SHA-256-guarded build patch namespacing its sign-in cookie suffix, separate Hindsight memory bank, and independent checkpoint/recovery scripts.
- **Memory:** Shared self-hosted Hindsight service over an internal Docker bridge network with isolated per-user banks and `HINDSIGHT_API_OTEL_TRACES_ENABLED=false`.
- **Supporting services:** Self-hosted Langfuse (`HERMES_LANGFUSE_CAPTURE=metadata`), 1Password CLI, Ollama, encrypted off-host backups, Git + Docker Compose.

---

## 4. Three Operational Problems

### 4.1 Stateful Upgrades & Rollback (0.22.x -> 1.0.x -> 1.1.0)

- **What happened:** Migrating from `0.22.x` to `1.0.x` (and later `1.1.0`) consolidated legacy dual mounts (`/opt/data` and `/workspace`) into a single native home layout while 13 recurring jobs and active SQLite databases were live. Backups also bloated until I patched `hermes_cli/backup.py` to exclude rebuildable caches and toolchains.
- **Why cold checkpoints:** SQLite supports online backups (`sqlite3 .backup` / `VACUUM INTO`), so SQLite itself does not require downtime. Stopping writes before archiving provides one **consistent cross-artifact recovery point** pairing `state.db`, workspace files, cron state, and the exact prior container image (`hermes-local:rollback-<id>`) so an older binary is never restarted against migrated state.
- **How I fixed it:** Built `./ops/release` for the primary gateway plus parallel checkpoint/rehearsal scripts for the second. `checkpoint --approved` refuses a running container, checks disk headroom (source + 20% + 1 GiB + 10% reserve), tags the rollback image, archives and diffs the tree with GNU tar, verifies SHA-256 checksums, and records a release ledger with local Git tags after post-deploy verification.
- **Trade-offs:** Short planned maintenance pause and operator-driven `docker compose up -d --no-deps`.

```bash
# Actual operator release sequence for the primary gateway
./ops/release plan hermes
./ops/release validate hermes                 # diff --check, compose config, bash -n

docker compose -p hermes -f hermes/docker-compose.yml stop hermes
./ops/release checkpoint hermes --approved    # tags rollback image, tar + diff + SHA256SUMS

docker compose -p hermes -f hermes/docker-compose.yml up -d --no-deps hermes
./ops/release verify hermes 1.1.0             # checks /api/status, auth, 127.0.0.1:9120 binding
./ops/release record hermes <id> <sha> 1.1.0 <image_id> --approved
```

### 4.2 Sidecar OpenTelemetry Bypassing Metadata-Only Tracing

- **What happened:** Even after setting `HERMES_LANGFUSE_CAPTURE="metadata"` on both gateways in October, a December audit of self-hosted Langfuse (PostgreSQL, ClickHouse, Redis, MinIO) showed raw memory recall queries and text still arriving.
- **Why it happened:** The shared Hindsight memory container had its own native OpenTelemetry exporter (`HINDSIGHT_API_OTEL_TRACES_ENABLED="true"`) pointed directly at Langfuse's OTLP endpoint, bypassing Hermes's capture setting.
- **How I fixed it:** Kept `HERMES_LANGFUSE_CAPTURE="metadata"` on both gateways, set `HINDSIGHT_API_OTEL_TRACES_ENABLED="false"` in Hindsight's Compose definition, and removed its OTLP exporter variables. The post-upgrade checklist now verifies a known memory recall turn in Langfuse to confirm only metadata lands without message content.
- **Trade-offs:** Debugging prompt or recall regressions requires local inspection rather than browsing full payloads in Langfuse.

### 4.3 Docker Cookie Collisions, Plaintext Key Seeding, and Fail-Closed Vault Auth

- **What happened:** Signing into one gateway's dashboard over Tailscale Serve signed out the other. Separately, even with `API_SERVER_ENABLED="false"` on the primary gateway, upstream's `docker/stage2-hook.sh` still seeded a plaintext `API_SERVER_KEY`.
- **Why it happened:** Upstream's `hermes_cli/webapp_sign_in.py` names each gateway's cookie by hashing `str(home.absolute())`. Inside Docker, both containers mount `HERMES_HOME=/opt/data`, so both hashed the same path and emitted the same cookie name. Because HTTP cookies are scoped by hostname rather than port (RFC 6265), the two dashboards on ports `:8443` and `:8445` overwrote each other.
- **How I fixed it:** Added two SHA-256-verified Dockerfile patches instead of maintaining a fork: one namespaces the second gateway's cookie hash input, and one gates `API_SERVER_KEY` seeding in `stage2-hook.sh` on `API_SERVER_ENABLED != false`; if upstream modifies either file, the build fails loudly until reviewed. On the primary gateway, `start_gateway.py` runs after s6 drops root, fetches fresh 1Password dashboard credentials (`use_cache=False`), strips the bootstrap token from the child environment, and refuses to start if vault resolution fails.
- **Trade-offs & RFC 6265 caveat:** Distinct cookie names fix overwrite and sign-out loops, **not** cross-port transmission. Browsers still send both host-scoped cookies to both ports on the same hostname; true browser-level isolation requires separate hostnames. Fail-closed vault startup also requires working 1Password token access on reboot.

```dockerfile
# Sanitized Dockerfile patches (SHA-256 guard fails builds loudly on upstream drift)

# 1. Do not seed a plaintext API_SERVER_KEY when the API listener is disabled
RUN hook=/opt/hermes/docker/stage2-hook.sh \
 && echo "<pinned-sha256>  $hook" | sha256sum -c - \
 && sed -i '/^elif ! grep .*API_SERVER_KEY=/s/^elif !/elif [ "${API_SERVER_ENABLED:-}" != false ] \&\& !/' "$hook"

# 2. Namespace the second gateway's cookie suffix (both containers mount /opt/data)
RUN file=/opt/hermes/hermes_cli/webapp_sign_in.py \
 && echo "<pinned-sha256>  $file" | sha256sum -c - \
 && sed -i 's/sha256(str(home.absolute()).encode())/sha256(b"instance-b:" + str(home.absolute()).encode())/' "$file"
```

---

## 5. What I'd Do Differently

1. **Start pollers in plain Python from day one:** Running high-frequency checks as LLM cron jobs produced 15,692 sessions in May before moving to `no_agent` scripts.
2. **Give each gateway its own hostname:** Separate subdomains or Tailscale nodes avoid both cookie collisions and shared-host cookie scoping.
3. **Audit sidecar telemetry on day one:** Verify redaction at the destination analytics store, not just inside one container's config.
4. **Avoid split home and workspace mounts:** Keeping all durable state under one `HERMES_HOME` root from the start simplifies migrations, backups, and rollbacks.

---

## 6. What I'd Improve Upstream

1. **Explicit cookie namespace for containerized gateways:** Accept an instance ID or salt in `hermes_cli/webapp_sign_in.py` instead of hashing only `home.absolute()` (which is `/opt/data` in every container).
2. **Skip `API_SERVER_KEY` seeding when `API_SERVER_ENABLED=false`:** Check `API_SERVER_ENABLED` in `docker/stage2-hook.sh` before generating a plaintext key.
3. **Warn when memory sidecars bypass metadata-only tracing:** Detect or flag external memory plugins exporting raw OTLP spans while `HERMES_LANGFUSE_CAPTURE=metadata` is set.

---

Need help deploying, securing, or troubleshooting Hermes Agent on your own infrastructure? See [Self-hosted Hermes Agent consulting](https://alekscp.com/services/hermes-agent-deployment/) or email me@alekscp.com.

Contact: me@alekscp.com · [GitHub](https://github.com/alekscp) · [LinkedIn](https://www.linkedin.com/in/alekscp/)

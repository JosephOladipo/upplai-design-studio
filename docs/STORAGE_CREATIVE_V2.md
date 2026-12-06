# Storage & Creative V2 tracker

| Milestone | Status | Evidence / next action |
| --- | --- | --- |
| M0 Protection | PASS | Branch `codex/storage-creative-v2`; restored Creative Upgrade checkpoint `bf21c88`; existing stash preserved; generated media/backups ignored. |
| M1 Central media storage | WIP | Durable manifest, SHA-256 checksum, explicit local/sync/verified/failed states and retry queue added; Calendar fallbacks, AI Designer versions, variants, carousel visuals, publishing media and Reel uploads/visuals/renders register durable bytes and automatically sync when a preference selects an account. Verified Reel and Creative artwork retrieve from Drive when a local copy is unavailable. |
| M2 Multi-account Drive | WIP | Server OAuth, encrypted token store, stable identity enrichment, duplicate-account prevention, rename/disconnect, quota endpoint, private folders, checksum-verified resumable upload and authenticated retrieval are implemented. Live authorization awaits credentials. |
| M3 Recovery/backup/migration | WIP | Browser-side non-destructive scan classifies registered, recoverable-local and missing media; versioned metadata backups cover Calendar/caption/settings/preferences/manifest records. Restoration is explicitly confirmation-gated. Verified migration and restore UI remain. |
| M4 Memory/performance | TODO | Add quota/capacity reporting and safe cache controls. |
| M5 Storage workspace/library | WIP | Responsive Storage workspace lists actual Drive identity/available quota, supports account names, default/per-type preferences, and shows local durable media and queue state; destructive cleanup is intentionally unavailable. |
| M6 AI Designer | WIP | Existing restored upgrade remains checkpointed; consolidate direct creative flow after storage wiring. |
| M7 Production acceptance | TODO | Run targeted browser workflows after each milestone; live Drive requires user credentials. |

Browser evidence: focused non-browser contract tests pass. Calendar browser test is present but skipped in this environment because Playwright is unavailable. No artwork is regenerated automatically.

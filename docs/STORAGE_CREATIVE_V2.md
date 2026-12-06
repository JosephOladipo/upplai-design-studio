# Storage & Creative V2 tracker

| Milestone | Status | Evidence / next action |
| --- | --- | --- |
| M0 Protection | PASS | Branch `codex/storage-creative-v2`; restored Creative Upgrade checkpoint `bf21c88`; existing stash preserved; generated media/backups ignored. |
| M1 Central media storage | WIP | Durable manifest, SHA-256 checksum, explicit local/sync/verified/failed states and retry queue added; Calendar fallbacks, AI Designer versions, variants, carousel visuals, publishing media and Reel uploads/visuals/renders register durable bytes and automatically sync when a preference selects an account. Verified Reel and Creative artwork retrieve from Drive when a local copy is unavailable. |
| M2 Multi-account Drive | WIP | Server OAuth, encrypted token store, stable identity enrichment, duplicate-account prevention, rename/disconnect, quota endpoint, private folders, checksum-verified resumable upload and authenticated retrieval are implemented. Live authorization awaits credentials. |
| M3 Recovery/backup/migration | WIP | Browser-side non-destructive scan classifies registered, recoverable-local and missing media; sequential migration reports progress and preserves originals; versioned metadata backups cover Calendar/caption/settings/preferences/manifest records. Restore preview exposes conflicts and restoration needs confirmation plus overwrite consent. |
| M4 Memory/performance | WIP | Storage UI exposes configurable cache capacity; all cleanup remains opt-in because only cloud-verified copies may be eligible. Thumbnail/lazy media previews and verified cache eviction remain. |
| M5 Storage workspace/library | WIP | Responsive Storage workspace lists actual Drive identity/available quota, supports account names, default/per-type preferences, and shows local durable media and queue state; destructive cleanup is intentionally unavailable. |
| M6 AI Designer | WIP | Existing restored upgrade remains checkpointed; consolidate direct creative flow after storage wiring. |
| M7 Production acceptance | WIP | Storage scan/backup/restore-preview is accepted in a real Playwright-controlled Edge browser. The bundled Playwright Chromium binary is absent, so tests use the installed Edge executable. Broader Calendar/Designer/Resize/Reel/Publishing browser suite remains. |

Browser evidence: Storage scan, backup and restore-preview pass in Playwright with installed Microsoft Edge. No artwork is regenerated automatically.

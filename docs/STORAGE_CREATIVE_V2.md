# Storage & Creative V2 tracker

| Milestone | Status | Evidence / next action |
| --- | --- | --- |
| M0 Protection | PASS | Branch `codex/storage-creative-v2`; restored Creative Upgrade checkpoint `bf21c88`; existing stash preserved; generated media/backups ignored. |
| M1 Central media storage | WIP | Durable manifest, SHA-256 checksum, explicit local/sync/verified/failed states and retry queue added; Calendar fallbacks, AI Designer versions, variants, carousel visuals, publishing media and Reel uploads/visuals/renders register durable bytes and automatically sync when a preference selects an account. Verified Reel and Creative artwork retrieve from Drive when a local copy is unavailable. |
| M2 Multi-account Drive | WIP | Server OAuth, encrypted token store, stable identity enrichment, duplicate-account prevention, rename/disconnect, quota endpoint, private folders, checksum-verified resumable upload and authenticated retrieval are implemented. Live authorization awaits credentials. |
| M3 Recovery/backup/migration | WIP | Browser-side non-destructive scan classifies registered, recoverable-local and missing media; version-2 Drive backups carry allow-listed Calendar/caption/creative/carousel/Reel/audio/brand/publishing metadata plus stable media manifests. Discovery spans authorized accounts; preview, conflict consent, identity reconciliation and guarded restore are implemented. |
| M4 Memory/performance | WIP | Full-width summary cards report combined available quota, registered/verified/pending/failed assets and cache usage. Image thumbnails use verified Drive originals; cleanup is explicit and removes only local records with a verified Drive file, retaining metadata and all sole copies. |
| M5 Storage workspace/library | WIP | Responsive Storage workspace lists actual Drive identity/available quota, supports account names, default/per-type preferences, thumbnail cards, sync status, manual cloud backup/recovery and debounced cloud metadata synchronization. |
| M6 AI Designer | WIP | Existing restored upgrade remains checkpointed; consolidate direct creative flow after storage wiring. |
| M7 Production acceptance | WIP | Existing Edge browser evidence remains; new isolated/mocked cloud-portability coverage verifies versioned discovery routes, secret exclusion, explicit restore, account identity reconciliation and publish-history guarding. Browser-profile restoration against a real configured Drive remains the final live acceptance step. |

Browser evidence: Storage scan, backup and restore-preview pass in Playwright with installed Microsoft Edge. No artwork is regenerated automatically.

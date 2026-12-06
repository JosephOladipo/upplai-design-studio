# Storage & Creative V2 tracker

| Milestone | Status | Evidence / next action |
| --- | --- | --- |
| M0 Protection | PASS | Branch `codex/storage-creative-v2`; restored Creative Upgrade checkpoint `bf21c88`; existing stash preserved; generated media/backups ignored. |
| M1 Central media storage | WIP | Durable manifest, SHA-256 checksum, explicit local/sync/verified/failed states and retry queue added; variants, carousel visuals, Reel uploads/visuals/renders register durable bytes automatically. Legacy Calendar generation/recovery wiring remains. |
| M2 Multi-account Drive | WIP | Server OAuth, encrypted token store, independent connection IDs, rename/disconnect, quota endpoint, private folders and checksum-verified resumable upload are implemented. Live authorization awaits credentials. |
| M3 Recovery/backup/migration | TODO | Build browser scanner, verified migration and restore preview. |
| M4 Memory/performance | TODO | Add quota/capacity reporting and safe cache controls. |
| M5 Storage workspace/library | WIP | Responsive Storage workspace lists accounts, local durable media and queue state; destructive cleanup is intentionally unavailable. |
| M6 AI Designer | WIP | Existing restored upgrade remains checkpointed; consolidate direct creative flow after storage wiring. |
| M7 Production acceptance | TODO | Run targeted browser workflows after each milestone; live Drive requires user credentials. |

Browser evidence: focused non-browser contract tests pass. Calendar browser test is present but skipped in this environment because Playwright is unavailable. No artwork is regenerated automatically.

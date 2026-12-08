# Creative Upgrade V3

| ID | Status | Evidence | Blocker |
|---|---|---|---|
| M1 Design reliability | DONE | Calendar assets now retain editable DOM plus a reload-safe PNG fallback; generation failure keeps the preceding `resultRef`; focused checks: 11/11 passed. | Browser acceptance remains outstanding; existing legacy assets without a saved fallback can only use their already-stored DOM. |
| M2 Calendar Prompt Studio | DONE | Local prompt compiler, stable per-row storage, compact dialog and AI Designer transfer implemented. Playwright covered pending, generated, and legacy rows with no prompt-operation API calls. | None. |
| M3 Simplified AI Designer | DONE | AI Designer V3 now has one authoritative controller, full-width responsive workspace, durable artwork versions and direct prompt generation without a mandatory planning stage. | Calendar save, native edit and Reel actions remain next milestones. |
| M4 Independent Brand Control | DONE | Project-scoped Existing Brand Kit, Independent Custom Brand, Strict Custom Palette and Unrestricted Creative modes are compiled explicitly; unrestricted mode excludes global Brand Kit instructions. | Palette deviation reporting requires image-analysis support and is intentionally not claimed. |
| M5 Master Prompt Studio | DEFERRED | Removed from the active AI Designer workflow by product direction; prior project prompt/version data remains preserved for recovery and backup compatibility. | Direct Creative Prompt + Creative Direction generation is the active path. |
| M6 Exact prompt transparency | DONE | Each artwork version records its server-returned `submittedImagePrompt`, prompt version, dimensions, quality and durable asset reference before success is shown. | Browser acceptance is recorded with the V3 test suite. |
| M7 Calendar & recovery bridge | WIP | AI Designer can save the selected durable artwork into a Calendar review asset without regeneration; V3 project metadata is now included in the existing versioned cloud-backup allow-list. | Existing-post selection, folders, native editor and Reel entry actions remain to be completed. |
| M5 Design iterations | TODO | — | Depends on M1 media recovery contract. |
| M6 Production acceptance | TODO | — | Requires all milestone evidence. |

## Decisions

- Preserve existing localStorage and IndexedDB schemas; additions must be backward-compatible.
- Use mock AI responses for all development and acceptance coverage.
- Calendar asset records retain existing fields and add optional `fallbackBlob`, `width`, and `height`; current-session editing still uses editable DOM, while reload recovery uses the durable image.

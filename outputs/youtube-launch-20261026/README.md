# YouTube AI-assisted channel launch package

Prepared 26 October 2026. Start with [the research report](report.md), then open [the workbook](YouTube_Launch_Workbook.xlsx).

**Recommendation:** test an original everyday-systems explanation channel, using checked diagrams and AI-assisted production. The plan contains 30 Shorts, four long videos and a $120 first-month cash cap. It assumes roughly 100 working hours. The three view scenarios are 7,200, 40,000 and 105,500; none is a forecast or guarantee.

## Read in this order

1. [Report and evidence limitations](report.md).
2. [Editable workbook](YouTube_Launch_Workbook.xlsx): Model, Calendar, Daily operations, Performance, Experiments, Niches, Channels, Videos, Recent leads and Source checks.
3. [Full 34-video briefs](calendar.md) and [ten timed scripts](scripts.md).
4. [Daily tasks](daily_operations.csv) and [experiment register](experiments.csv).
5. [Channel profiles](channels.csv), [100 identity-checked videos](videos_100_identity_checked.csv), [broader selected metadata](videos.csv), [recent leads](recent_leads.csv) and [niche assessment](niches.csv).

## Material research limits

The fifty channel profiles are a contextual benchmark sample, **not fifty verified successful recent AI channels**. There are zero fully primary-verified channels meeting that combined cohort definition. The report identifies three source-reported recent profiles and additional leads. The 100 YouTube oEmbed checks confirm video title/author identity only. Views remain source-reported; no video playback, transcripts, private retention or historical first-month success was verified. This is not a completed fastest-growth census.

Date fields that could not be verified are blank. Selected-video means and threshold shares describe the biased selected sample, not an entire channel. Topic-source request failures may reflect an access restriction or timeout; they do not automatically prove a dead link. The report records where alternate official web retrieval succeeded.

## Workbook use and checks

In Model, choose 1 (Conservative), 2 (Base) or 3 (Stretch) in B4. Edit amber cells in the assumptions table. One active calculation updates; the report shows all three worked cases. Performance contains 102 blank 24/48/72h snapshot records for the 34 videos. Enter actual Studio values there. Do not replace unknowns with zero.

The builder checked all three scenarios, zero views, missing selected and unselected inputs. The saved XLSX contains no formula-error cells. Native image rendering exited during the first preview; a fallback read the saved OOXML geometry/styles to render approximate previews for visual inspection. Excel application's rendering/recalculation was not tested. The workbook uses standard formulas and cached Base results; [verification details](package_verification.json) state the checks and limits.

## Optional official API enrichment

[youtube_api_collect.py](youtube_api_collect.py) is a read-only collector for an authorized YouTube Data API key. It was syntax-checked, not executed against the API. Set your own `YOUTUBE_API_KEY` outside shared source files, then run:

```text
python youtube_api_collect.py --handles @example @another --out api_refresh --max-videos 300
```

It saves current channel/video observations and raw responses without the key. It does not infer AI use or historical launch views, inspect playback, classify Shorts from duration alone, or upload anything. Respect API quotas and data-retention requirements. All publishing in the launch plan remains a future human-reviewed action.

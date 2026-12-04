import pathlib,json,csv,collections,datetime
ROOT=pathlib.Path(__file__).resolve().parent
def save(name,rows):
    keys=list(dict.fromkeys(k for r in rows for k in r))
    with (ROOT/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=keys);w.writeheader();w.writerows(rows)
content=json.loads((ROOT/'content_data.json').read_text(encoding='utf-8'))
data=json.loads((ROOT/'research_data.json').read_text(encoding='utf-8'))
identities=json.loads((ROOT/'video_identity_checks.json').read_text(encoding='utf-8'))
save('videos_100_identity_checked.csv',identities)
primary={v['video_id']:v for v in identities}
for v in data['videos']:
    if v['video_id'] in primary:
        v.update({k:x for k,x in primary[v['video_id']].items() if k.startswith('primary_') or k in ['identity_check','playback_inspected']})
        v['identity_source']='https://www.youtube.com/oembed?url='+v['video_url']+'&format=json'
    else:v['identity_check']='Not checked against primary endpoint'
save('videos.csv',data['videos'])
recent=[
{'channel':'Chloe VS History','channel_url':'https://www.youtube.com/@ChloeVSHistory','channel_id':'','reported_date':'2026-02','date_type':'Reported launch, not creation','reported_views':'','reported_subscribers':'334K as of July 2026','source':'https://www.frontiersin.org/journals/communication/articles/10.3389/fcomm.2026.1927762/full','status':'Secondary lead; AI format reported; creation and first-month success unverified'},
{'channel':'BuildWithAI','channel_url':'https://www.youtube.com/@buildwithai14','channel_id':'UCfV2zYMU3CIAMBtTguqjYzg','reported_date':'2026-09-03','date_type':'Creation per third party','reported_views':46300,'reported_subscribers':236,'source':'https://socialcounts.org/youtube-channel-analytics/UCfV2zYMU3CIAMBtTguqjYzg','status':'As of 2026-10-22; below 100K; production method not proven'},
{'channel':'AI with Mustafa','channel_url':'https://www.youtube.com/@aiwithmustafa-k1m','channel_id':'UCLdI1gc-pU-5ttZqun2YiIA','reported_date':'2026-07-18','date_type':'Creation per third party','reported_views':2561,'reported_subscribers':6,'source':'https://socialcounts.org/youtube-channel-analytics/UCLdI1gc-pU-5ttZqun2YiIA','status':'As of 2026-10-15; below success threshold; indexed description declares AI entertainment'},
{'channel':'AI HISTORY','channel_url':'https://www.youtube.com/@theaihistory22','channel_id':'UCAYuF-mUUwfwnOOTePtWcUA','reported_date':'2025-07-05','date_type':'Creation per third party','reported_views':124590063,'reported_subscribers':320118,'source':'https://socialcounts.org/youtube-channel-analytics/UCAYuF-mUUwfwnOOTePtWcUA','status':'Outside 12-month window; older AI-declared benchmark'}]
save('recent_leads.csv',recent)
experiments=[
('E01','S01–S07','Object-led vs abstract question','72h engaged views','Five comparable Shorts per condition; exploratory','Topic and publish day confounded','Repeat two original topics only after coherent signal'),
('E02','S02,S13,S27','Prediction before explanation','72h viewed rate + retention','Compare with same-length direct question','Small sample; subject difference','Use a new episode rather than duplicate upload'),
('E03','S03,S04,S11','Follow one moving signal','72h average percentage viewed','Same 40–60s length band','Topic familiarity differs','Keep causal continuity if audience understands it'),
('E04','S08,S09,S14','Own demonstration vs diagram','72h engaged views per production hour','Separate format and factual review','Demonstration subject differs','Prefer sustainable format with sufficient viewer response'),
('E05','L01–L04','Related Short to deeper explanation','Owner traffic from related-video pathway','Track actual source and watch quality','No assumed conversion rate','Expand only if viewers use and watch the path'),
('E06','All Shorts','18:00 vs 20:00 WAT','72h engaged views','Exploratory; no causal timing claim','Topic, weekday, geography and DST','Use consistent time if no interpretable difference'),
('E07','Week 3 vs week 4','Simpler diagrams reduce confusion','Retention drop at explanatory transition','Match complexity and duration','Skill improves over time','Preserve labels and hold time if helpful'),
('E08','L02 or later','Object cutaway thumbnail','Eligible impressions CTR + AVD','Use native test if offered; otherwise observational','Traffic source and timing','Do not optimize clicks at the expense of satisfaction')]
experiments=[dict(experiment_id=a,planned_videos=b,hypothesis=c,primary_metric=d,comparison_rule=e,confounds=f,next_action=g,observed_result='',decision='Pending actual data') for a,b,c,d,e,f,g in experiments]
save('experiments.csv',experiments)
metrics=[]
for v in content['calendar']:
    for age in [24,48,72]:
        metrics.append(dict(video_id=v['video_id'],planned_day=v['day'],format=v['format'],snapshot_age_hours=age,published_at_actual='',measured_at='',public_views=None,engaged_views=None,viewed_rate=None,swiped_rate=None,average_view_duration_seconds=None,average_percentage_viewed=None,retention_drop_notes='',eligible_impressions=None,impressions_ctr=None,likes=None,comments=None,subscribers_gained=None,returning_viewer_notes='Channel-level where applicable',traffic_source='',production_hours_actual=None,cash_usd_actual=None,notes='Enter owner Studio data; missing values are not zero'))
save('performance_log.csv',metrics)
status=dict(research_date='2026-10-26',requested_window=['2025-10-26','2026-10-26'],priority_window=['2026-04-26','2026-10-26'],context_channel_profiles=len(data['channels']),strict_primary_verified_recent_successful_ai_channels=0,source_reported_recent_profiles=sum(c['recency_class']=='Within twelve months' for c in data['channels']),source_reported_priority_six_month_profiles=sum(c['recency_class']=='Priority six months' for c in data['channels']),selected_video_records=len(data['videos']),source_reported_at_least_100k=sum(v['views_approx']>=100000 for v in data['videos']),youtube_oembed_identity_checks=len(identities),successful_identity_checks=sum('primary_oembed_title' in v for v in identities),videos_watched=0,transcripts_inspected=0,official_data_api_used=False,planned_videos=len(content['calendar']),planned_shorts=30,planned_long=4,complete_scripts=10,cohort_limitation='50 contextual profiles are not 50 qualified recent AI successes')
(ROOT/'research_status.json').write_text(json.dumps(status,indent=2),encoding='utf-8')
parts=['# 30-day video production briefs\n\nDay 1 assumes 27 October 2026. All cost and performance figures are scenarios, not quotes or forecasts. See the report for evidence limitations. Long-form videos appear in addition to the daily Short.\n']
for v in content['calendar']:
    parts.append(f"## Day {v['day']} · {v['video_id']} · {v['working_title']}\n")
    for k,val in v.items():
        if k in ['day','video_id','working_title']:continue
        parts.append(f"**{k.replace('_',' ').capitalize()}:** {val}\n")
(ROOT/'calendar.md').write_text('\n'.join(parts),encoding='utf-8')
checks=json.loads((ROOT/'source_checks.json').read_text(encoding='utf-8'))
web_confirmed=['gs1-historical-timeline','what-is-a-packet','what-is-dns','what-is-https','keeping-us-time','runoff-surface','100-year-flood','what-is-a-cdn','what-is-caching','what-is-a-router','tcp-ip','tides.html','auroras/','putting-einstein-test','measure-second']
for c in checks:
    if any(p in c['url'] for p in web_confirmed):c['alternate_retrieval']='Relevant official page or corrected equivalent also retrieved via web tool; shell failure does not prove broken link'
save('topic_source_checks.csv',checks)
packet=dict(content,**data,identity_videos=identities,experiments=experiments,performance=metrics,recent_leads=recent,status=status,source_checks=checks)
(ROOT/'workbook_data.json').write_text(json.dumps(packet,indent=2,ensure_ascii=False),encoding='utf-8')
print(json.dumps(status,indent=2))

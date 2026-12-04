import json,re,pathlib,csv,statistics,datetime
ROOT=pathlib.Path(__file__).resolve().parent
ASOF=datetime.date(2026,10,26)
def number(s):
    m=re.search(r'([\d,.]+)\s*([KMB]?)',s)
    return float(m[1].replace(',',''))*{'':1,'K':1e3,'M':1e6,'B':1e9}[m[2]] if m else None
def before(lines,label):
    try:return number(lines[lines.index(label)-1])
    except:return None
def csvsave(name,rows):
    if not rows:return
    keys=list(dict.fromkeys(k for r in rows for k in r))
    with (ROOT/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=keys);w.writeheader();w.writerows(rows)
records=json.loads((ROOT/'source_records.json').read_text(encoding='utf-8'))
channels=[]; videos=[];failed=[]
for r in records:
    if 'error' in r:failed.append({'handle':r['handle'],'source':r['source'],'error':r['error']});continue
    lines=[l.strip() for l in r['text'].splitlines() if l.strip()]
    try: at=lines.index('@'+r['handle']); name=lines[at-1]; niche=lines[at+1]
    except:failed.append({'handle':r['handle'],'source':r['source'],'error':'No channel header'});continue
    joined=''
    try:joined=lines[lines.index('Joined')+1]; dt=datetime.date.fromisoformat(joined)
    except:dt=None
    population=[]; index={}
    for link in r['links']:
        if 'watch?v=' not in link['url']:continue
        p=link['parent'];m=re.search(r'([\d,.]+[KMB]?) views\s*[·•]\s*(.+? ago)',p)
        if not m:continue
        vid=link['url'].split('v=')[1].split('&')[0]
        if vid in index:continue
        # Prefer descriptive link over the duration/multiplier link.
        title=next((a['text'].strip() for a in r['links'] if a['url']==link['url'] and not re.match(r'^\s*[\d.]+x',a['text'])), '')
        if not title:continue
        dur=re.search(r'(\d+:\d{2}(?::\d{2})?)',p)
        age=m[2]; am=re.search(r'(\d+) (hour|day|week|month|year)',age)
        lower=upper=None
        if am:
            unit={'hour':1/24,'day':1,'week':7,'month':30,'year':365}[am[2]];lower=int(am[1])*unit;upper=(int(am[1])+1)*unit
        views=number(m[1])
        v={'channel':name,'handle':r['handle'],'title':title,'video_url':link['url'],'video_id':vid,'publication_date':'','views_approx':views,'duration_display':dur[1] if dur else '', 'age_display':age,'age_days_lower_assumption':lower,'age_days_upper_assumption':upper,'views_per_day_low_est':views/upper if upper else None,'views_per_day_high_est':views/max(lower,1/24) if lower else None,'likes':None,'comments':None,'opening_hook_observed':'Not inspected','first_5_seconds':'Not inspected','narrative_pacing_audio_ending':'Not inspected','thumbnail':'Not inspected','title_formula_hypothesis':'Question' if '?' in title else 'Specific topic / consequence','search_or_discovery':'Hypothesis only; traffic unavailable','format':'Unknown; duration alone does not prove Shorts','source':r['source'],'retrieved':'2026-10-26','evidence':'Third-party rounded metadata; publication date and playback unverified','within_window_evidence':'Relative age only; boundary uncertain' if lower is not None and lower<365 else 'Outside or unknown'}
        population.append(v);index[vid]=v
    # Balanced metadata sample, at most ten rows/source to limit reproduction.
    recent=[v for v in population if v['age_days_lower_assumption'] is not None and v['age_days_lower_assumption']<365]
    strong=[v for v in recent if v['views_approx']>=100000]
    chosen=(strong[-6:]+strong[:4])
    chosen=list({v['video_id']:v for v in chosen}.values())
    # Include weaker same-channel comparisons without representing them as strong performers.
    weak=[v for v in recent if v['views_approx']<100000]
    chosen=chosen[:8]+weak[-2:]
    videos.extend(chosen)
    nums=[v['views_approx'] for v in chosen]
    subs=before(lines,'Subscribers');total=before(lines,'Total views');count=before(lines,'Videos')
    mean=next((number(l.replace('average','')) for l in lines if l.startswith('average ')),None)
    freq=next((l for l in lines if 'uploads a week' in l),'')
    recentclass='Unknown' if not dt else ('Priority six months' if dt>=datetime.date(2026,4,26) else ('Within twelve months' if dt>=datetime.date(2025,10,26) else 'Older benchmark'))
    ai='AI declared in indexed description' if re.search(r'AI.generated|using advanced AI|AI filmmaking',r['text'],re.I) else 'Not established; faceless/format benchmark only'
    ch={'channel_name':name,'channel_url':'https://www.youtube.com/@'+r['handle'],'channel_id':'','creation_date_source_reported':joined if dt else '', 'creation_date_primary_verified':False,'first_public_video_date':'','age_days_from_reported_creation':(ASOF-dt).days if dt else None,'recency_class':recentclass,'niche':niche,'public_videos_approx':count,'subscribers_approx':subs,'cumulative_views_approx':total,'short_long_split':'Unavailable','upload_frequency_source':freq,'most_recent_upload_date':'','source_median_views_approx':before(lines,'Median views per video'),'source_mean_views_approx_unreconciled':mean,'selected_video_n':len(nums),'selected_median_views':statistics.median(nums) if nums else None,'selected_mean_views':statistics.mean(nums) if nums else None,'selected_pct_10k':sum(n>=10000 for n in nums)/len(nums) if nums else None,'selected_pct_100k':sum(n>=100000 for n in nums)/len(nums) if nums else None,'selected_pct_1m':sum(n>=1e6 for n in nums)/len(nums) if nums else None,'highest_selected_video':max(chosen,key=lambda v:v['views_approx'])['video_url'] if chosen else '', 'production_evidence':ai,'themes':niche,'apparent_advantage_hypothesis':'Established topical catalog / distinctive presentation; not causal evidence','weakness_or_gap_hypothesis':'Opportunity for shorter source-linked explanation; test with audience','consistent_growth_evidence':'Not established by selected-video snapshot','source':r['source'],'retrieved':'2026-10-26','limitations':'Rounded third-party snapshot; selected sample biased; IDs and first uploads unverified; source mean denominator unspecified'}
    channels.append(ch)
videos=list({v['video_id']:v for v in videos}.values())
csvsave('channels.csv',channels);csvsave('videos.csv',videos);csvsave('retrieval_failures.csv',failed)
(ROOT/'research_data.json').write_text(json.dumps({'channels':channels,'videos':videos,'failures':failed},indent=2,ensure_ascii=False),encoding='utf-8')
print(json.dumps({'channel_pages':len(channels),'video_metadata_cases':len(videos),'strong_cases':sum(v['views_approx']>=1e5 for v in videos),'primary_verified_recent_ai_successes':0,'recent_source_reported':[(c['channel_name'],c['creation_date_source_reported'],c['production_evidence']) for c in channels if c['recency_class'] in ['Priority six months','Within twelve months']],'failed_pages':len(failed)},indent=2))

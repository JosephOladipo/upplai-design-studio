"""Read-only official API enrichment. Requires a user-supplied YOUTUBE_API_KEY.
No uploads, OAuth account actions, hidden scraping, or historical-growth inference.
Run: python youtube_api_collect.py --handles @example @another --out api_refresh
"""
import argparse,os,json,pathlib,urllib.request,urllib.parse,datetime,statistics,time
def main():
    p=argparse.ArgumentParser();p.add_argument('--handles',nargs='+',required=True);p.add_argument('--out',default='api_refresh');p.add_argument('--max-videos',type=int,default=300);a=p.parse_args()
    key=os.environ.get('YOUTUBE_API_KEY')
    if not key:raise SystemExit('Missing YOUTUBE_API_KEY. Supply your own authorized key; no credentials were searched for.')
    if a.max_videos<1:raise SystemExit('--max-videos must be positive')
    out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True)
    now=datetime.datetime.now(datetime.timezone.utc);stamp=now.isoformat();raw=[]
    def get(endpoint,**params):
        params['key']=key
        url='https://www.googleapis.com/youtube/v3/'+endpoint+'?'+urllib.parse.urlencode(params)
        try:
            with urllib.request.urlopen(url,timeout=30) as resp:d=json.load(resp)
        except Exception as exc:
            # Do not log the query URL because it contains the secret.
            raise RuntimeError('YouTube API request failed at '+endpoint+'; check quota, key restrictions, and network access') from None
        raw.append({'endpoint':endpoint,'parameters':{k:v for k,v in params.items() if k!='key'},'retrieved':stamp,'response':d});return d
    channels=[];videos=[]
    for handle in a.handles:
        items=get('channels',part='snippet,statistics,contentDetails',forHandle=handle).get('items',[])
        if not items:continue
        c=items[0];uploads=c.get('contentDetails',{}).get('relatedPlaylists',{}).get('uploads');ids=[];token=None;complete=True
        if uploads:
            while True:
                params=dict(part='contentDetails',playlistId=uploads,maxResults=50)
                if token:params['pageToken']=token
                page=get('playlistItems',**params)
                ids.extend(x['contentDetails']['videoId'] for x in page.get('items',[]))
                token=page.get('nextPageToken')
                if not token:break
                if len(ids)>=a.max_videos:complete=False;break
        if len(ids)>a.max_videos:complete=False
        ids=list(dict.fromkeys(ids[:a.max_videos]));observed=[]
        for start in range(0,len(ids),50):
            for v in get('videos',part='snippet,statistics,contentDetails',id=','.join(ids[start:start+50])).get('items',[]):
                s=v.get('statistics',{});pub=v['snippet']['publishedAt'];age=(now-datetime.datetime.fromisoformat(pub.replace('Z','+00:00'))).total_seconds()/86400
                view=int(s['viewCount']) if 'viewCount' in s else None
                row={'id':v['id'],'channel_id':c['id'],'title':v['snippet']['title'],'published_at':pub,'retrieved':stamp,'views':view,'likes':int(s['likeCount']) if 'likeCount' in s else None,'comments':int(s['commentCount']) if 'commentCount' in s else None,'duration_iso':v['contentDetails']['duration'],'age_days':age,'lifetime_views_per_day':view/max(age,1/24) if view is not None else None,'short_or_long':'Unclassified; duration alone is insufficient','url':'https://www.youtube.com/watch?v='+v['id']};observed.append(row);videos.append(row)
        vals=[v['views'] for v in observed if v['views'] is not None];dates=[v['published_at'] for v in observed]
        channels.append({'id':c['id'],'name':c['snippet']['title'],'creation_timestamp':c['snippet']['publishedAt'],'statistics':c.get('statistics',{}),'retrieved':stamp,'visible_uploads_enumeration_complete':complete,'sample_n':len(vals),'earliest_retrieved_public_video':min(dates) if dates else None,'earliest_is_first_upload':'Not established; deleted/private uploads are not represented','sample_mean':statistics.mean(vals) if vals else None,'sample_median':statistics.median(vals) if vals else None,'sample_threshold_shares':{str(t):sum(v>=t for v in vals)/len(vals) if vals else None for t in [10000,100000,1000000]},'ai_production':'Requires separate evidence; not an API field'})
    (out/'raw_responses.json').write_text(json.dumps(raw,indent=2),encoding='utf-8')
    (out/'channels.json').write_text(json.dumps(channels,indent=2),encoding='utf-8')
    (out/'videos.json').write_text(json.dumps(videos,indent=2),encoding='utf-8')
    print('Saved',len(channels),'channels and',len(videos),'videos. Current observations do not prove first-month performance.')
if __name__=='__main__':main()

import pathlib,json,urllib.request,urllib.parse,concurrent.futures
ROOT=pathlib.Path(__file__).resolve().parent
d=json.loads((ROOT/'research_data.json').read_text(encoding='utf-8'))
strong=[v for v in d['videos'] if v['views_approx']>=100000]
selected=[]
for i in range(10):
    for ch in d['channels']:
        vs=[v for v in strong if v['handle']==ch['channel_url'].split('@')[-1]]
        if i<len(vs) and len(selected)<100:selected.append(vs[i])
def check(v):
    url='https://www.youtube.com/oembed?'+urllib.parse.urlencode({'url':v['video_url'],'format':'json'})
    try:
        with urllib.request.urlopen(url,timeout=10) as r:info=json.load(r)
        v.update(primary_oembed_title=info.get('title',''),primary_oembed_channel=info.get('author_name',''),identity_check='YouTube oEmbed retrieved; metadata identity only',playback_inspected=False)
    except Exception as e:v.update(identity_check='YouTube oEmbed unavailable: '+str(e),playback_inspected=False)
    return v
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
    rows=list(ex.map(check,selected))
(ROOT/'video_identity_checks.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False),encoding='utf-8')
print('Checked',len(rows),'YouTube oEmbed identities; retrieved',sum('primary_oembed_title' in v for v in rows),flush=True)

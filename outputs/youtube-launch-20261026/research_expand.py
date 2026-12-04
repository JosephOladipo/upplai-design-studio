import json,pathlib,concurrent.futures,re,urllib.request,runpy
ROOT=pathlib.Path(__file__).resolve().parent
# Reuse the public HTML parser without re-running its initial collection.
ns={'__file__':str(ROOT/'research_collect.py')}; exec((ROOT/'research_collect.py').read_text().split('with concurrent.futures.ThreadPoolExecutor')[0],ns)
records=json.loads((ROOT/'source_records.json').read_text(encoding='utf-8'))
seen={r['handle'] for r in records}; wanted=[]
for r in records:
    if r['handle'] in ['ai-foundations','jackvsai']: continue
    for l in r.get('links',[]):
        m=re.search(r'/youtube/channels/([^/?#]+)$',l['url'])
        if m and m[1] not in seen:
            seen.add(m[1]); wanted.append(m[1])
        if len(wanted)>=38: break
    if len(wanted)>=38: break
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
    for r in ex.map(ns['fetch'],wanted):
        records.append(r); print(r['handle'],r.get('error','OK'),flush=True)
(ROOT/'source_records.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
print('PUBLIC PAGES',sum('text' in r for r in records),flush=True)

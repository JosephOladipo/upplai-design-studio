import pathlib,json,urllib.request,concurrent.futures,re
ROOT=pathlib.Path(__file__).resolve().parent
content=json.loads((ROOT/'content_data.json').read_text(encoding='utf-8'))
urls=list(dict.fromkeys(x['topic_source'] for x in content['calendar'] if x['format']=='Short'))
urls+=['https://socialcounts.org/youtube-channel-analytics/UCfV2zYMU3CIAMBtTguqjYzg','https://socialcounts.org/youtube-channel-analytics/UCLdI1gc-pU-5ttZqun2YiIA','https://socialcounts.org/youtube-channel-analytics/UCAYuF-mUUwfwnOOTePtWcUA','https://www.frontiersin.org/journals/communication/articles/10.3389/fcomm.2026.1927762/full','https://support.gs1.org/support/solutions/articles/43000734131-the-barcode-birth','https://www.gs1.org/standards/barcodes/how-barcodes-work']
def fetch(url):
    try:
        with urllib.request.urlopen(url,timeout=25) as r:
            s=r.read().decode('utf-8',errors='replace');m=re.search(r'<title[^>]*>(.*?)</title>',s,re.S|re.I)
            return {'url':url,'status':r.status,'resolved_url':r.url,'page_title':re.sub('<[^>]+>','',m[1]).strip() if m else '', 'retrieved':'2026-10-26','review':'Retrieved; HTTP success is not claim validation'}
    except Exception as e:return {'url':url,'status':'Unavailable','error':str(e),'retrieved':'2026-10-26'}
rows=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
    for r in ex.map(fetch,urls):rows.append(r); print(r['status'],r['url'],flush=True)
(ROOT/'source_checks.json').write_text(json.dumps(rows,indent=2),encoding='utf-8')

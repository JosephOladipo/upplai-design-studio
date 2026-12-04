import urllib.request, re, json, pathlib, concurrent.futures
from html.parser import HTMLParser
class Node:
    def __init__(self,tag='',attrs=None,parent=None): self.tag=tag; self.attrs=dict(attrs or []); self.parent=parent; self.children=[]
    def text(self,sep=' '): return sep.join(c.text(sep) if isinstance(c,Node) else c.strip() for c in self.children if (isinstance(c,Node) or c.strip()))
    def walk(self):
        yield self
        for c in self.children:
            if isinstance(c,Node): yield from c.walk()
class Parser(HTMLParser):
    def __init__(self): super().__init__(); self.root=Node(); self.current=self.root; self.skip=0
    def handle_starttag(self,tag,attrs):
        n=Node(tag,attrs,self.current); self.current.children.append(n)
        if tag not in ['meta','link','img','input','br','hr','source','wbr','area','base','embed','param','track']: self.current=n
    def handle_endtag(self,tag):
        n=self.current
        while n.parent and n.tag!=tag: n=n.parent
        if n.parent: self.current=n.parent
    def handle_data(self,data):
        n=self.current
        while n.parent:
            if n.tag in ['script','style','nav','footer']: return
            n=n.parent
        self.current.children.append(data)
ROOT=pathlib.Path(__file__).resolve().parent
RAW=ROOT/'research'; RAW.mkdir(exist_ok=True)
SEEDS=['fern-tv','veritasium','asapscience','ridddlen','kingsandgenerals','ai-foundations','jackvsai','practicalengineeringchannel','realengineering','theengineeringmindset','branch-education','lesics','technologyconnections','minutephysics','kurzgesagt','teded','theactionlab','besmart','astrumspace','cosmoknowledge','chloevshistory','thedorbrothers','coltandmonty','viralcreed-p5r']
def fetch(handle):
    url='https://tubeai.app/youtube/channels/'+handle
    try:
        html=urllib.request.urlopen(url,timeout=35).read().decode()
        parser=Parser(); parser.feed(html); soup=parser.root
        txt=soup.text('\n')
        (RAW/(handle+'.txt')).write_text(txt,encoding='utf-8')
        links=[{'url':a.attrs['href'],'text':a.text(),'parent':a.parent.text()[:900]} for a in soup.walk() if a.tag=='a' and ('youtube.com/' in a.attrs.get('href','') or '/youtube/channels/' in a.attrs.get('href',''))]
        return {'handle':handle,'source':url,'retrieved':'2026-10-26','text':txt,'links':links}
    except Exception as e: return {'handle':handle,'source':url,'error':str(e)}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    records=list(ex.map(fetch,SEEDS))
(ROOT/'source_records.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
for r in records:
    print(r['handle'],r.get('error','OK'),len(r.get('links',[])),r.get('text','')[:350].replace('\n',' | '))
print('SAMPLE LINKS',json.dumps(records[0].get('links',[])[:9],indent=2))

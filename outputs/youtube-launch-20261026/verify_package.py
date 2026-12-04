import pathlib,json,zipfile,xml.etree.ElementTree as ET,re,csv,textwrap,math,datetime
from PIL import Image,ImageDraw,ImageFont
ROOT=pathlib.Path(__file__).resolve().parent
NS={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
book=ROOT/'YouTube_Launch_Workbook.xlsx'
def colnum(ref):
    n=0
    for c in re.match('[A-Z]+',ref)[0]:n=n*26+ord(c)-64
    return n
fontfile='C:/Windows/Fonts/arial.ttf'
font=ImageFont.truetype(fontfile,14); bold=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',14)
warnings=[]; previews=[]
with zipfile.ZipFile(book) as z:
    strings=[]
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si',NS):strings.append(''.join(si.itertext()))
    styles=ET.fromstring(z.read('xl/styles.xml'))
    formats={0:'General',1:'0',2:'0.00',9:'0%',10:'0.00%',14:'mm-dd-yy'}
    for nf in styles.findall('m:numFmts/m:numFmt',NS):formats[int(nf.attrib['numFmtId'])]=nf.attrib['formatCode']
    xfs=styles.find('m:cellXfs',NS); fills=styles.find('m:fills',NS);fonts=styles.find('m:fonts',NS)
    names=[s.attrib['name'] for s in ET.fromstring(z.read('xl/workbook.xml')).findall('m:sheets/m:sheet',NS)]
    formula_errors=[]
    for idx,name in enumerate(names,1):
        sheet=ET.fromstring(z.read(f'xl/worksheets/sheet{idx}.xml'))
        cells={c.attrib['r']:c for c in sheet.findall('.//m:sheetData/m:row/m:c',NS)}
        def value(c):
            t=c.attrib.get('t');v=c.find('m:v',NS)
            if t=='inlineStr':return ''.join(c.find('m:is',NS).itertext())
            if v is None:return ''
            if t=='s':return strings[int(v.text)]
            if t=='b':return 'TRUE' if v.text=='1' else 'FALSE'
            text=v.text or ''
            try:
                n=float(text);xf=xfs[int(c.attrib.get('s','0'))];fmt=formats.get(int(xf.attrib.get('numFmtId','0')),'General')
                if 'yy' in fmt.lower():return (datetime.datetime(1899,12,30)+datetime.timedelta(days=n)).strftime('%Y-%m-%d')
                if '%' in fmt:return f'{n*100:.1f}%'
                if fmt!='General':
                    decimals=len(re.search(r'\.([0#]+)',fmt)[1]) if re.search(r'\.([0#]+)',fmt) else 0
                    return ('$' if '$' in fmt else '')+format(n,','+f'.{decimals}f')
            except (ValueError,TypeError):pass
            return text
        for ref,c in cells.items():
            if c.attrib.get('t')=='e':formula_errors.append((name,ref,value(c)))
        maxcol=8 if idx==1 else 6;maxrow=18 if idx==1 else 5
        widths=[110]*maxcol
        for col in sheet.findall('m:cols/m:col',NS):
            for j in range(int(col.attrib['min']),min(maxcol,int(col.attrib['max']))+1):widths[j-1]=int(float(col.attrib.get('width','15'))*7+5)
        heights=[32]*maxrow
        for row in sheet.findall('m:sheetData/m:row',NS):
            rr=int(row.attrib['r'])
            if rr<=maxrow:heights[rr-1]=round(float(row.attrib.get('ht','24'))*1.333)
        xs=[0];ys=[38]
        for w in widths:xs.append(xs[-1]+w)
        for h in heights:ys.append(ys[-1]+h)
        im=Image.new('RGB',(xs[-1]+2,ys[-1]+2),'white');draw=ImageDraw.Draw(im);draw.text((8,8),name+' · saved OOXML layout preview',font=bold,fill='#24364B')
        merges={};covered=set()
        for merge in sheet.findall('m:mergeCells/m:mergeCell',NS):
            a,b=merge.attrib['ref'].split(':');c1=colnum(a);c2=colnum(b);r1=int(re.search(r'\d+',a)[0]);r2=int(re.search(r'\d+',b)[0]);merges[a]=(c2,r2)
            for rr in range(r1,r2+1):
                for cc in range(c1,c2+1):
                    if rr!=r1 or cc!=c1:covered.add((cc,rr))
        for ref,c in cells.items():
            cc=colnum(ref);rr=int(re.search(r'\d+',ref)[0])
            if cc>maxcol or rr>maxrow or (cc,rr) in covered:continue
            c2,r2=merges.get(ref,(cc,rr));c2=min(c2,maxcol);r2=min(r2,maxrow)
            x,y=xs[cc-1],ys[rr-1];w=xs[c2]-x;h=ys[r2]-y
            xf=xfs[int(c.attrib.get('s','0'))];fi=int(xf.attrib.get('fillId','0'));fo=int(xf.attrib.get('fontId','0'))
            fill=fills[fi].find('m:patternFill/m:fgColor',NS)
            color='#'+fill.attrib['rgb'][-6:] if fill is not None and 'rgb' in fill.attrib else '#FFFFFF'
            draw.rectangle((x,y,x+w,y+h),fill=color,outline='#E4E8ED')
            col=fonts[fo].find('m:color',NS);ink='#'+col.attrib['rgb'][-6:] if col is not None and 'rgb' in col.attrib else '#172334'
            text=value(c);f=bold if fonts[fo].find('m:b',NS) is not None else font
            # Render only the requested viewport; wrapping mirrors saved geometry approximately.
            chars=max(4,int((w-12)/7.1));lines=[]
            for para in text.splitlines() or ['']:lines.extend(textwrap.wrap(para,width=chars,break_long_words=True) or [''])
            cap=max(1,int((h-8)/18))
            if len(lines)>cap:
                warnings.append(f'{name}!{ref}: viewport text exceeds estimated cell height');lines=lines[:cap];lines[-1]=lines[-1][:-1]+'…'
            for n,line in enumerate(lines):draw.text((x+6,y+4+n*18),line,font=f,fill=ink)
        out=ROOT/'previews'/(name.replace(' ','_')+'_fallback.png');im.save(out);previews.append(out)
    assert not formula_errors,formula_errors
    modelxml=ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
    mc={c.attrib['r']:c for c in modelxml.findall('.//m:c',NS)}
    assert float(mc['B27'].find('m:v',NS).text)==40000
    assert len(names)==10
data=json.loads((ROOT/'workbook_data.json').read_text(encoding='utf-8'))
assert len(data['calendar'])==34 and len(data['tasks'])==30
assert len(data['niches'])>=20
assert len({x['video_url'] for x in data['identity_videos']})==100
assert sum(x['format']=='Short' for x in data['calendar'])==30
assert sum(x['format']=='Long' for x in data['calendar'])==4
assert sum(x['production_hours'] for x in data['calendar'])==84
assert abs(sum(x['cash_direct_usd'] for x in data['calendar'])-72)<1e-7
assert len(re.findall(r'^## S\d\d', (ROOT/'scripts.md').read_text(encoding='utf-8'),re.M))==10
assert all(x['public_views'] is None for x in data['performance'])
qa={'saved_xlsx_sheets':names,'saved_formula_errors':formula_errors,'base_views_cached':40000,'calendar_rows':34,'daily_rows':30,'script_count':10,'video_identity_rows':100,'performance_snapshots':len(data['performance']),'production_hours':84,'shared_hours':16,'cash_production':72,'cash_shared':48,'native_artifact_renderer':'Attempted twice; process exited during Model render; no native preview produced','fallback_renderer':'Read saved OOXML cell geometry and styles with Pillow; approximate preview, not Excel application verification','layout_warnings':warnings}
(ROOT/'package_verification.json').write_text(json.dumps(qa,indent=2),encoding='utf-8')
# Compact contact sheet of all saved-sheet previews.
thumbs=[]
for p in previews:
    im=Image.open(p);im.thumbnail((1000,500));canvas=Image.new('RGB',(1020,530),'#EDF0F4');canvas.paste(im,(10,10));thumbs.append(canvas)
contact=Image.new('RGB',(2040,530*math.ceil(len(thumbs)/2)),'#EDF0F4')
for i,im in enumerate(thumbs):contact.paste(im,((i%2)*1020,(i//2)*530))
contact.save(ROOT/'previews'/'contact_sheet.png')
print(json.dumps(qa,indent=2))

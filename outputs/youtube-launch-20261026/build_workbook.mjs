import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const root=path.dirname(fileURLToPath(import.meta.url));
const d=JSON.parse(await fs.readFile(path.join(root,'workbook_data.json'),'utf8'));
const wb=Workbook.create();
const model=wb.worksheets.add('Model');
const sheets={};
function table(name,rows,keys=Object.keys(rows[0])) {
  const s=wb.worksheets.add(name);s.showGridLines=false;
  const values=[keys.map(k=>k.replaceAll('_',' ')),...rows.map(r=>keys.map(k=>typeof r[k]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r[k])?new Date(r[k]+'T00:00:00Z'):(r[k]??null)))];
  s.getRangeByIndexes(0,0,values.length,keys.length).values=values;
  const all=s.getRangeByIndexes(0,0,values.length,keys.length);
  all.format.font={name:'Arial',size:10};all.format.verticalAlignment='top';all.format.wrapText=true;
  const widths=[];
  for(let col=0;col<keys.length;col++) {
    const sample=rows.map(r=>String(r[keys[col]]??''));
    const longest=Math.max(keys[col].length,...sample.map(v=>v.length));
    const width=Math.min(64,Math.max(15,longest>80?52:longest*0.85));widths.push(width);
    s.getRangeByIndexes(0,col,values.length,1).format.columnWidth=width;
    if(rows.some(r=>typeof r[keys[col]]==='number'))s.getRangeByIndexes(1,col,rows.length,1).setNumberFormat(keys[col].includes('pct')||keys[col].includes('rate')?'0.0%':keys[col].includes('usd')?'"$"#,##0.00':'#,##0.0');
    if(rows.some(r=>typeof r[keys[col]]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r[keys[col]])))s.getRangeByIndexes(1,col,rows.length,1).setNumberFormat('yyyy-mm-dd');
  }
  for(let row=0;row<rows.length;row++){
    const lines=Math.max(...keys.map((k,col)=>Math.ceil(String(rows[row][k]??'').length/Math.max(12,widths[col]*1.1))));
    s.getRangeByIndexes(row+1,0,1,keys.length).format.rowHeight=Math.max(36,lines*13+10);
  }
  s.getRangeByIndexes(0,0,1,keys.length).format={fill:'#24364B',font:{name:'Arial',bold:true,color:'#FFFFFF',size:10},wrapText:true,rowHeight:44,verticalAlignment:'center',horizontalAlignment:'center'};
  s.freezePanes.freezeRows(1);s.freezePanes.freezeColumns(Math.min(2,keys.length));
  s.tables.add(s.getRangeByIndexes(0,0,values.length,keys.length),true,name.replaceAll(' ','')+'Table');
  sheets[name]=s;return s;
}
model.showGridLines=false;model.tabColor='#24364B';
model.getRange('A1:H65').format.font={name:'Arial',size:10};
model.getRange('A1:H65').format.rowHeight=24;
model.getRange('A1:A65').format.columnWidth=42;
model.getRange('B1:B65').format.columnWidth=20;
model.getRange('C1:E65').format.columnWidth=18;
model.getRange('F1:H65').format.columnWidth=18;
model.getRange('A2').values=[['30-day organic view model']];model.getRange('A2').format.font={name:'Arial',size:16,bold:true};
model.getRange('A3').values=[['Research: 26 Oct 2026 · assumptions, not forecasts']];
model.getRange('A3:H3').merge();
model.getRange('A4:C4').values=[['Case selected (1/2/3)',2,null]];
model.getRange('C4').formulas=[['=CHOOSE(B4,"Conservative","Base","Stretch")']];
model.getRange('B4').dataValidation={rule:{type:'list',values:['1','2','3']}};
model.getRange('B4').format.fill='#FFF2CC';
model.getRange('A6:B6').values=[['Day-30 result','Active scenario']];
model.getRange('A6:B6').format={fill:'#24364B',font:{color:'#FFFFFF',bold:true}};
const outputs=[['Public views','=B27'],['Subscriber equivalents','=B32'],['Cash / 1,000 views','=B33'],['All-in / 1,000 views','=B34'],['Uploads','=B31'],['Required average to reach target','=B35'],['Target minus scenario views','=B36'],['No-breakout views','=B28'],['Gross breakout share','=B37']];
outputs.forEach(([label,f],i)=>{model.getCell(i+6,0).values=[[label]];model.getCell(i+6,1).formulas=[[f]];});
model.getRange('B7:B15').setNumberFormat('#,##0');model.getRange('B9:B10').setNumberFormat('"$"#,##0.00');model.getRange('B12').setNumberFormat('#,##0.00');model.getRange('B15').setNumberFormat('0.0%');
model.getRange('D7').values=[['Evidence limits']];model.getRange('D7').format.font.bold=true;
model.getRange('D8:H8').merge();model.getRange('D8').values=[['50 contextual profiles; zero fully qualified recent AI successes.']];
model.getRange('D9:H9').merge();model.getRange('D9').values=[['100 video identities checked; views remain third-party snapshots.']];
model.getRange('D10:H10').merge();model.getRange('D10').values=[['0 videos watched. No competitor retention or traffic-source data.']];
model.getRange('D11:H11').merge();model.getRange('D11').values=[['Public views and engaged Shorts views must stay separate.']];
model.getRange('D12:H13').merge();model.getRange('D12').values=[['Edit amber case inputs below. One active calculation updates; all three worked scenarios are in report.md.']];model.getRange('D12:H13').format.wrapText=true;
model.getRange('D15:H17').merge();model.getRange('D15').values=[['100,000 views is a stretch target. The chance of reaching it is not estimable from the selected sample. Subscriber ratios and costs are planning assumptions.']];model.getRange('D15:H17').format.wrapText=true;
model.getRange('A20:B20').values=[['Calculation','Value']];
const build=[
['Ordinary Shorts','=B44-B47-B49'],['Ordinary Short views','=B22*B46'],['Breakout A views','=B47*B48'],['Breakout B views','=B49*B50'],['Long-form views','=B45*B51'],['Total public views','=SUM(B23:B26)'],['No-breakout comparison','=B44*B46+B26'],['Incremental breakout views','=B27-B28'],['All-in cost','=B53+B54*B55'],['Upload count','=SUM(B44:B45)'],['Subscriber equivalents','=ROUND(B27*B52,0)'],['Cash cost / 1,000','=IF(B27=0,"n.a.",B53/B27*1000)'],['All-in cost / 1,000','=IF(B27=0,"n.a.",B30/B27*1000)'],['Required views / upload','=B56/B31'],['Gap to target','=B56-B27'],['Gross breakout share','=IF(B27=0,"n.a.",SUM(B24:B25)/B27)']];
build.forEach(([l,f],i)=>{model.getCell(i+21,0).values=[[l]];model.getCell(i+21,1).formulas=[[f]];});
model.getRange('B22:B36').setNumberFormat('#,##0.00');model.getRange('B37').setNumberFormat('0.0%');
model.getRange('A40').values=[['Editable planning assumptions']];model.getRange('A40').format.font.bold=true;
model.getRange('A41:E41').values=[['USD; views accrued by Day 30, not 30 days per upload',null,null,null,null]];
model.getRange('A42:E42').values=[['Driver','Active','Conservative','Base','Stretch']];
const assumptions=[['Short uploads',30,30,30],['Long uploads',4,4,4],['Ordinary views / Short',200,900,1500],['Breakout A count',0,2,2],['Breakout A views each',0,5000,15000],['Breakout B count',0,0,1],['Breakout B views each',0,0,25000],['Views / long',300,1200,2500],['Subs / public view',.001,.003,.005],['Cash budget USD',120,120,120],['Labor hours',100,100,100],['Labor USD / hour',5,5,5],['Public-view target',100000,100000,100000],['Launch days',30,30,30]];
assumptions.forEach(([label,...vals],i)=>{
  const row=44+i;model.getRange(`A${row}`).values=[[label]];model.getRange(`C${row}:E${row}`).values=[vals];
  model.getRange(`B${row}`).formulas=[[`=IF(CHOOSE($B$4,ISBLANK(C${row}),ISBLANK(D${row}),ISBLANK(E${row})),"Missing input",CHOOSE($B$4,C${row},D${row},E${row}))`]];
});
model.getRange('C44:E57').format.fill='#FFF2CC';model.getRange('B44:B57').format.fill='#E8EEF4';
model.getRange('B44:E57').setNumberFormat('#,##0.0');model.getRange('B52:E52').setNumberFormat('0.0%');
for(const r of ['A20:B20','A42:E42'])model.getRange(r).format={fill:'#24364B',font:{color:'#FFFFFF',bold:true},rowHeight:26};
model.getRange('A60:H62').merge();model.getRange('A60').values=[['Validation: breakout counts must not exceed Short uploads; negative ordinary counts require input correction. At zero scenario views CPM is unavailable. Cash excludes hardware/tax/FX; labor uses an illustrative rate.']];model.getRange('A60:H62').format.wrapText=true;
model.getRange('B22').conditionalFormats.add('cellIs',{operator:'lessThan',formula:0,format:{fill:'#FCE4D6',font:{color:'#9C0006',bold:true}}});
table('Calendar',d.calendar);table('Daily operations',d.tasks);table('Performance',d.performance);table('Experiments',d.experiments);
const nicheKeys=['niche','score','demand','discovery','repeatability','cost_ease','differentiation','evergreen','policy_resilience','sub_niche','evidence_level','benchmark_url','recent_success','format_duration','competition_est','production_difficulty','testing_frequency','cash_short_est_usd','cash_long_est_usd','production_method','monetization','risk','trend_evidence','new_channel_opportunity'];
table('Niches',d.niches,nicheKeys);
// Preserve transparent score arithmetic in cells with the declared fixed weights.
for(let i=0;i<d.niches.length;i++){const r=i+2;sheets.Niches.getRange(`B${r}`).formulas=[[`=(C${r}*20+D${r}*15+E${r}*20+F${r}*15+G${r}*10+H${r}*10+I${r}*10)/10`]];}
table('Channels',d.channels);table('Videos',d.identity_videos);table('Recent leads',d.recent_leads);table('Source checks',d.source_checks);
sheets.Performance.getRange('G2:R103').format.fill='#FFF9E5';
// Test the same active calculation under every selector and restore Base.
const expected=[7200,40000,105500];const cases=[];
for(let i=1;i<=3;i++){model.getRange('B4').values=[[i]];wb.recalculate();const result=model.getRange('B27').values[0][0];cases.push({case:i,views:result});if(Math.abs(result-expected[i-1])>.001)throw new Error('Scenario mismatch '+JSON.stringify(cases));}
model.getRange('B4').values=[[1]];model.getRange('C46').values=[[0]];model.getRange('C51').values=[[0]];wb.recalculate();if(model.getRange('B33').values[0][0]!=='n.a.')throw new Error('Zero views must not yield a CPM');
model.getRange('C46').values=[[200]];model.getRange('C51').values=[[300]];
model.getRange('D46').values=[[null]];model.getRange('B4').values=[[1]];wb.recalculate();if(model.getRange('B27').values[0][0]!==7200)throw new Error('Missing unselected assumption blocked case');
model.getRange('B4').values=[[2]];wb.recalculate();if(model.getRange('B46').values[0][0]!=='Missing input')throw new Error('Missing selected input not exposed');
model.getRange('D46').values=[[900]];model.getRange('B4').values=[[2]];wb.recalculate();
const errors=await wb.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#NUM!|#NULL!|#SPILL!|#CALC!',options:{useRegex:true,maxResults:30},summary:'Final formula error scan'});
await fs.writeFile(path.join(root,'workbook_verification.json'),JSON.stringify({cases,zeroViewsCheck:true,missingInputChecks:true,errorsNdjson:errors.ndjson},null,2));
console.log(JSON.stringify({cases,errors}));
const previews=path.join(root,'previews');await fs.mkdir(previews,{recursive:true});
const output=await SpreadsheetFile.exportXlsx(wb);await output.save(path.join(root,'YouTube_Launch_Workbook.xlsx'));
console.log('Exported workbook');
if(process.env.SKIP_NATIVE_PREVIEW==='1')process.exit(0);
for(const name of ['Model',...Object.keys(sheets)]){
  console.log('Rendering '+name);
  const blob=await wb.render({sheetName:name,range:name==='Model'?'A1:H18':'A1:F5',scale:1.3,format:'png'});
  await fs.writeFile(path.join(previews,name.replaceAll(' ','_')+'.png'),new Uint8Array(await blob.arrayBuffer()));
}
console.log('Exported workbook and '+(1+Object.keys(sheets).length)+' previews');

'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{test}=require('node:test');
const A=require('./cycle-admission'),N=require('./cycle-local-data'),O=require('./local-data');
const code=fs.readFileSync(path.join(__dirname,'../built-cycle/MoneyWidget.js'),'utf8'),entryId=code.match(/^const MW_ENTRY_ID="([a-f0-9]{64})";/)[1],ASYNC=Object.getPrototypeOf(async function(){}).constructor;
const at=d=>Date.parse(d+'T10:00:00+08:00'),start=at('2026-12-09'),due=at('2026-12-10');
const rule={unit:'day',every:10,anchor:'2026-12-10',amount:1000000,resetBeforeCredit:false};
const form={name:'TEST',balance:'3000',debits:['1100','10000'],rule:{amount:'10000',unit:'day',every:'10',anchor:'2026-12-10',reset:false},options:{enabled:true,threshold:'10'}};
class Stack{constructor(){this.children=[]}addStack(){const c=new Stack();this.children.push(c);return c}addText(t){const c={text:t};this.children.push(c);return c}addSpacer(){}addImage(){return {}}centerAlignContent(){}layoutVertically(){}setPadding(){}setAction(label,options){this.action={label,...options}}}
class Draw{setStrokeColor(){}setLineWidth(){}strokeEllipse(){}addPath(){}strokePath(){}setFillColor(){}fillRect(){}getImage(){return {}}}
class Shape{addLines(){}}
const walk=x=>[x,...(x.children||[]).flatMap(walk)];
async function fixture(cloud,fn){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mw160-')),doc=path.join(dir,'documents'),icloud=path.join(dir,'icloud'),lib=path.join(dir,'library');
 try{
 for(const p of [doc,icloud,lib])fs.mkdirSync(p);const filename=path.join(cloud?icloud:doc,'MoneyWidget.js');fs.writeFileSync(filename,code);
 const mk=d=>({documentsDirectory:()=>d,libraryDirectory:()=>lib,joinPath:path.join,fileExists:fs.existsSync,isDirectory:p=>fs.statSync(p).isDirectory(),listContents:fs.readdirSync,readString:p=>fs.readFileSync(p,'utf8'),writeString:fs.writeFileSync,createDirectory:(p,r)=>fs.mkdirSync(p,{recursive:r}),remove:fs.unlinkSync});
 const FileManager={local:()=>mk(doc),iCloud:()=>mk(icloud)},Data={fromString:s=>({getBytes:()=>Array.from(Buffer.from(s,'utf8'))})};
 let now=start;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
 const base={module:{filename},FileManager,Data,entryId,config:{runsInApp:true,runsInWidget:false}};
 function access(){return A.admit(base)}
 function open(old=false){const a=access(),m=old?O:N;return m.session(m.createData(a.io(m.nativeIO(a.fm,a.root,a.guard))),()=>now)}
 async function run(config,args={},messages=[]){
 const alerts=[],html=[],results=[];let completed=0,widget,closed;
 class Alert{addAction(){}addCancelAction(){}async presentAlert(){alerts.push(this.title);return 0}}
 class WebView{async loadHTML(s){html.push(s);new Function(s.split('<script>')[1].split('</script>')[0])}present(full){assert.equal(full,false);return new Promise(r=>closed=r)}async evaluateJavaScript(js){if(js.includes('mwReady'))return true;if(js==='window.mwTakeString()'){if(messages.length)return JSON.stringify(messages.shift());closed();return ''}if(js.startsWith('window.mwResult(')){const raw=js.slice('window.mwResult('.length,js.lastIndexOf(')'));results.push(JSON.parse(raw));return 'OK'}throw Error('UNEXPECTED_JS:'+js)}}
 const env={module:{filename},FileManager,Data,config,args,Date:Clock,Alert,WebView,Timer:{schedule(ms,r,fn){setTimeout(fn,1)}},Script:{complete(){completed++},setWidget(w){widget=w}},ListWidget:Stack,Color:class{constructor(v){this.v=v}},Font:{systemFont:x=>x},Size:class{},Rect:class{},Point:class{},Path:Shape,DrawContext:Draw,Device:{screenSize:()=>({width:390,height:844})}};
 await new ASYNC(...Object.keys(env),code)(...Object.values(env));assert.equal(completed,1);return {alerts,html,results,widget}
 }
 await fn({access,open,run,time:t=>now=t,lib});
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
const app={runsInApp:true,runsInWidget:false},widget={runsInApp:false,runsInWidget:true,widgetFamily:'large'};
for(const cloud of [false,true])test('complete built script '+(cloud?'iCloud':'local')+' app creation, widget refresh, debit, undo and durable state',()=>fixture(cloud,async({run,open,time})=>{
 let r=await run(widget);assert(walk(r.widget).some(n=>n.text?.includes('先在 App 啟用')));
 r=await run(app,{},[{kind:'addItem',fields:form,generation:1}]);assert.deepEqual(r.alerts,['啟用 R5 Test','首次設定']);assert.equal(r.results.length,1);assert.equal(r.results[0].ok,true);assert.equal(open().readOnlySnapshot().state.items[0].rules[0].amount,1000000);
 time(due);r=await run(widget);let a=walk(r.widget).filter(n=>n.action);assert.equal(a.length,1);
 r=await run(widget,{widgetAction:{id:a[0].action.id}});assert.equal(open().readOnlySnapshot().state.items[0].R,1300000);a=walk(r.widget).filter(n=>n.action);assert.equal(a.length,3);
 const debit=a[1].action.id;r=await run(widget,{widgetAction:{id:debit}});assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,110000);assert(walk(r.widget).some(n=>n.borderWidth===2));
 r=await run(widget,{widgetAction:{id:debit}});assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,110000);
 const u=walk(r.widget).find(n=>n.action?.label==='復原最近扣款');assert(u);r=await run(widget,{widgetAction:{id:u.action.id}});assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,0);assert.equal(open().readOnlySnapshot().state.items[0].R,1300000);
}));
test('complete built script legacy migration via actual management message and retained archive',()=>fixture(false,async({access,open,run,time,lib})=>{
 access().create();let s=open(true);s.prepare();let x=s.commit(1,{type:'addItem',name:'LEGACY',initial:300000,shortcuts:[-100],rules:[rule,{...rule,every:5}]}).snapshot;const i=x.state.items[0],root=access().root,raw=fs.readFileSync(path.join(root,'state.json'),'utf8'),backup=fs.readFileSync(path.join(root,'backup.json'),'utf8');
 time(due);let r=await run(widget);assert(walk(r.widget).some(n=>n.text?.includes('升級週期設定')));assert.equal(fs.readFileSync(path.join(root,'state.json'),'utf8'),raw);
 r=await run(app,{},[{kind:'migrate',generation:x.generation,fields:{confirmed:true,items:[{id:i.id,keep:i.rules[0].id,options:{enabled:true,threshold:'10'}}]}}]);assert.equal(r.results[0].ok,true);assert.equal(r.results[0].snapshot.state.items[0].R,2300000);assert.equal(open().readOnlySnapshot().state.schemaVersion,3);const archive=JSON.parse(fs.readFileSync(path.join(root,'migration-v2.json'),'utf8'));assert.equal(archive.body.active,raw);assert.equal(archive.body.backup,backup);assert.equal(open(true).health().healthy,false);
}));

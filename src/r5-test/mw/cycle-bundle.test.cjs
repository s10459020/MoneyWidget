'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{test}=require('node:test');
const A=require('./cycle-admission'),N=require('./cycle-local-data'),O=require('./local-data');
const code=fs.readFileSync(path.join(__dirname,'../built-cycle/MoneyWidget.js'),'utf8'),entryId=code.match(/^const MW_ENTRY_ID="([a-f0-9]{64})";/)[1],ASYNC=Object.getPrototypeOf(async function(){}).constructor;
const at=d=>Date.parse(d+'T10:00:00+08:00'),start=at('2026-12-09'),due=at('2026-12-10');
const rule={unit:'day',every:10,anchor:'2026-12-10',amount:1000000,resetBeforeCredit:false};
const form={name:'TEST',balance:'3000',debit:'1100',rule:{amount:'10000',unit:'day',every:'10',anchor:'2026-12-10',reset:false},options:{enabled:true,threshold:'10'}};
class Stack{constructor(){this.children=[];this.ops=[]}addStack(){const c=new Stack();this.children.push(c);this.ops.push(c);return c}addText(t){const c={text:t};this.children.push(c);return c}addSpacer(n){this.ops.push(n===undefined?'flex':n)}addImage(){return {}}centerAlignContent(){}layoutVertically(){}setPadding(){}setAction(label,options){this.action={label,...options}}}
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
 const alerts=[],html=[],results=[],copied=[];let completed=0,widget,closed;
 class Alert{addAction(){}addCancelAction(){}async presentAlert(){alerts.push(this.title);return 0}}
 class WebView{async loadHTML(s){html.push(s);new Function(s.split('<script>')[1].split('</script>')[0])}present(full){assert.equal(full,false);return new Promise(r=>closed=r)}async evaluateJavaScript(js){if(js.includes('mwReady'))return true;if(js==='window.mwTakeString()'){if(messages.length)return JSON.stringify(messages.shift());closed();return ''}if(js.startsWith('window.mwResult(')){const raw=js.slice('window.mwResult('.length,js.lastIndexOf(')'));results.push(JSON.parse(raw));return 'OK'}throw Error('UNEXPECTED_JS:'+js)}}
 const env={module:{filename},FileManager,Data,config,args,Date:Clock,Alert,WebView,Pasteboard:{copyString(v){if(args.clipboardFail)throw Error('COPY_FAILED');copied.push(v)}},Timer:{schedule(ms,r,fn){setTimeout(fn,1)}},Script:{complete(){completed++},setWidget(w){widget=w}},ListWidget:Stack,Color:class{constructor(v){this.v=v}static dynamic(light,dark){return {v:light.v,light:light.v,dark:dark.v}}},LinearGradient:class{},Font:{systemFont:x=>x},Size:class{constructor(width,height){this.width=width;this.height=height}},Rect:class{},Point:class{},Path:Shape,DrawContext:Draw,Device:{screenSize:()=>({width:390,height:844}),isUsingDarkAppearance(){throw Error('unsupported Widget API')}}};
 await new ASYNC(...Object.keys(env),code)(...Object.values(env));assert.equal(completed,1);return {alerts,html,results,widget,copied}
 }
 await fn({access,open,run,time:t=>now=t,lib});
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
const app={runsInApp:true,runsInWidget:false},widget={runsInApp:false,runsInWidget:true,widgetFamily:'large'};
for(const cloud of [false,true])test('complete built script '+(cloud?'iCloud':'local')+' app creation, widget refresh, debit, undo and durable state',()=>fixture(cloud,async({run,open,time})=>{
 let r=await run(widget);assert(walk(r.widget).some(n=>n.text?.includes('先在 App 啟用')));
 r=await run(app,{},[{kind:'addItem',fields:form,generation:1}]);assert.deepEqual(r.alerts,['啟用 R5 Test']);assert.equal(r.results.length,1);assert.equal(r.results[0].ok,true);assert.equal(open().readOnlySnapshot().state.items[0].rules[0].amount,1000000);
 time(due);r=await run(widget);let a=walk(r.widget).filter(n=>n.action);assert.equal(a.length,1);
 r=await run(widget,{widgetAction:{id:a[0].action.id}});assert.equal(open().readOnlySnapshot().state.items[0].R,1300000);a=walk(r.widget).filter(n=>n.action);assert.equal(a.length,3);
 const debit=a[1].action.id;r=await run(widget,{widgetAction:{id:debit}});assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,110000);assert(walk(r.widget).some(n=>n.borderWidth===2));
 r=await run(widget,{widgetAction:{id:debit}});assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,110000);
 const second=walk(r.widget).find(n=>n.action?.label.includes('小額扣款'));assert(second&&walk(second).some(n=>n.text==='−'));r=await run(widget,{widgetAction:{id:second.action.id}});assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,121000);const u=walk(r.widget).find(n=>n.action?.label==='復原最近扣款');assert(u);r=await run(widget,{widgetAction:{id:u.action.id}});assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,110000);assert.equal(open().readOnlySnapshot().state.items[0].R,1190000);
}));
test('complete built script auto-upgrades legacy on App open, no migration page',()=>fixture(false,async({access,open,run,time})=>{
 access().create();let s=open(true);s.prepare();let x=s.commit(1,{type:'addItem',name:'LEGACY',initial:300000,shortcuts:[-100,-99],rules:[rule,{...rule,every:5}]}).snapshot;const root=access().root,raw=fs.readFileSync(path.join(root,'state.json'),'utf8');
 time(due);let r=await run(widget);assert(walk(r.widget).some(n=>n.text?.includes('刷新帳本')));assert.equal(fs.readFileSync(path.join(root,'state.json'),'utf8'),raw);
 r=await run(app);assert.equal(r.results.length,0);assert(!r.html[0].includes('升級週期預算'));const y=open().readOnlySnapshot();assert.equal(y.state.items[0].R,2300000);assert.equal(y.state.schemaVersion,3);assert.equal(y.state.items[0].rules.length,1);assert.equal(y.state.items[0].shortcuts.length,1);assert.equal(fs.readFileSync(path.join(root,'backup.json'),'utf8'),raw);assert.equal(open(true).health().healthy,false);
}));

test('built 1.8.1 App and Widget use compensation without dormant persisted fields',()=>fixture(false,async({run,open,time})=>{
 let r=await run(app,{},[{kind:'addItem',fields:{name:'COMP',balance:'5',debit:'10',compensation:true},generation:1}]);assert.equal(r.results[0].ok,true);let x=open().readOnlySnapshot(),c=x.state.items[0].id;
 r=await run(app,{},[{kind:'addItem',fields:{...form,name:'SOURCE',balance:'12',rule:{...form.rule,reset:true,compensationId:c}},generation:x.generation}]);assert.equal(r.results[0].ok,true);
 time(due);r=await run(widget);const refresh=walk(r.widget).find(n=>n.action?.label==='重新整理總覽');r=await run(widget,{widgetAction:{id:refresh.action.id}});x=open().readOnlySnapshot();assert.equal(x.state.items[0].R,1700);assert(!Object.hasOwn(x.state.items[0],'cycle'));assert(!Object.hasOwn(x.state.items[0],'rules'));assert(!Object.hasOwn(x.state.items[0],'B'));
 const debit=walk(r.widget).find(n=>n.action?.label==='COMP 小額扣款');assert(debit);r=await run(widget,{widgetAction:{id:debit.action.id}});assert.equal(open().readOnlySnapshot().state.items[0].R,1600);
 const undo=walk(r.widget).find(n=>n.action?.label==='復原最近扣款');await run(widget,{widgetAction:{id:undo.action.id}});assert.equal(open().readOnlySnapshot().state.items[0].R,1700);
}));

test('built native clipboard copies exact settings and never writes ledger; failed clipboard is not reported successful',()=>fixture(false,async({run,open,access})=>{let r=await run(app,{},[{kind:'addItem',fields:form,generation:1}]);assert(r.results[0].ok);const x=open().readOnlySnapshot(),root=access().root,read=()=>Object.fromEntries(fs.readdirSync(root).filter(n=>n.endsWith('.json')).map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')])),raw=read(),msg={kind:'copySettings',fields:{},generation:x.generation};r=await run(app,{},[msg]);assert.equal(r.results[0].ok,true);assert.equal(r.copied.length,1);assert.deepEqual(JSON.parse(r.copied[0]).state,x.state);assert.deepEqual(read(),raw);r=await run(app,{clipboardFail:true},[msg]);assert.equal(r.results[0].ok,false);assert.equal(r.copied.length,0);assert.deepEqual(read(),raw)}));

test('built script prefill weekly shortage warning is visible before first appointment, no ledger write',()=>fixture(false,async({run,open,access})=>{const fields={...form,balance:'3000',rule:{...form.rule,amount:'7000',unit:'week',every:'1',anchor:'2026-12-14'},options:{enabled:true,threshold:'10'}};let r=await run(app,{},[{kind:'addItem',fields,generation:1}]);assert.equal(r.results[0].ok,true);const x=open().readOnlySnapshot(),root=access().root,read=()=>fs.readFileSync(path.join(root,'state.json'),'utf8'),raw=read();r=await run(widget);assert(walk(r.widget).some(n=>n.borderWidth===3));assert.equal(open().readOnlySnapshot().state.items[0].cycle.S,0);assert.equal(read(),raw);assert.equal(open().readOnlySnapshot().generation,x.generation)}));

test('built script threshold zero keeps projected amount fill without warning border, no render writes',()=>fixture(false,async({run,open,access})=>{const fields={...form,balance:'3000',rule:{...form.rule,amount:'7000',unit:'week',every:'1',anchor:'2026-12-14'},options:{enabled:true,threshold:'0'}};let r=await run(app,{},[{kind:'addItem',fields,generation:1}]);assert.equal(r.results[0].ok,true);const x=open().readOnlySnapshot(),root=access().root,read=()=>fs.readFileSync(path.join(root,'state.json'),'utf8'),raw=read();r=await run(widget);assert(walk(r.widget).some(n=>n.backgroundGradient));assert(!walk(r.widget).some(n=>n.borderWidth>=2));assert.equal(read(),raw);assert.equal(open().readOnlySnapshot().generation,x.generation)}));

test('built widget preserves remaining fill and amount text when proportion and warnings disabled',()=>fixture(false,async({run,open,access})=>{const fields={...form,balance:'7500',options:{enabled:false,threshold:'0'}};let r=await run(app,{},[{kind:'addItem',fields,generation:1}]);assert.equal(r.results[0].ok,true);const x=open().readOnlySnapshot(),root=access().root,read=()=>fs.readFileSync(path.join(root,'state.json'),'utf8'),raw=read();r=await run(widget);const nodes=walk(r.widget);const grad=nodes.find(n=>n.backgroundGradient).backgroundGradient;assert.deepEqual(Array.from(grad.locations),[0,.75,.75,1]);assert.equal(grad.colors[0].dark,'#202022');assert.equal(grad.colors[2].dark,'#303032');assert.equal(r.widget.backgroundColor.dark,'#101010');const frame=r.widget.children[0],col=frame.children[0],head=col.children[0];assert.deepEqual(frame.ops,['flex',col,'flex']);assert.equal(col.size.width,head.size.width);assert.equal(col.children[1].size.width,head.size.width);const undo=head.children.at(-1);assert.deepEqual([undo.size.width,undo.size.height,undo.cornerRadius],[44,44,22]);const tile=col.children[1].children[0],[primary,right]=tile.children,[marker,info]=primary.children,[name,balance]=info.children,[debit,secondary]=right.children;assert.equal(marker.size.width,18);assert.equal(right.size.width,44);assert.equal(primary.size.width+right.size.width,tile.size.width);assert.equal(name.size.width,balance.size.width);assert.equal(balance.children[0].text,'$7,500');assert.equal(balance.children[0].font,24);assert.equal(debit.size.width,secondary.size.width);assert(nodes.some(n=>n.text==='$7,500'));assert(!nodes.some(n=>n.borderWidth>=2));assert(!nodes.some(n=>typeof n.text==='string'&&n.text.includes('%')));assert.equal(x.view.items[0].fill,.75);assert.equal(read(),raw);assert.equal(open().readOnlySnapshot().generation,x.generation)}));

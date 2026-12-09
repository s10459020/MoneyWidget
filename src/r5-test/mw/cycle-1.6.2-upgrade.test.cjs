'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),{test}=require('node:test');
const N=require('./cycle-local-data'),W=require('./cycle-widget'),E=require('./cycle-engine');
const prior='9323b7b6600d431d398574bb71a968d4b038dd16',at=d=>Date.parse(d+'T10:00:00+08:00'),start=at('2026-12-09'),due=at('2026-12-10'),later=at('2026-12-20');
const rule={unit:'day',every:10,anchor:'2026-12-10',amount:1000000,resetBeforeCredit:false},opts={enabled:true,threshold:10};
const id='a'.repeat(64);
function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mw162-'));try{
 for(const n of ['cycle-engine.js','engine.js','cycle-storage.js','cycle-local-data.js','hash.js'])fs.writeFileSync(path.join(dir,n),cp.execFileSync('git',['show',prior+':src/r5-test/mw/'+n]));
 const O=require(path.join(dir,'cycle-local-data.js'));let now=start,fault=null;const files={},io={exists:k=>Object.hasOwn(files,k),read:k=>files[k],write:(k,v)=>files[k]=v,remove:k=>delete files[k],replace(a,b){if(fault==='before')throw Error('BEFORE');files[b]=files[a];if(fault==='after')throw Error('AFTER');delete files[a]}};
 const old=O.session(O.createData(io),()=>now);old.prepare();const commit=(s,op)=>s.commit(s.readOnlySnapshot().generation,op).snapshot;
 let x=commit(old,{type:'addItem',name:'TEST',initial:300000,shortcuts:[-110000],rule,options:opts});const i=x.state.items[0];now=due;x=old.snapshot();x=commit(old,{type:'action',itemId:i.id,revision:i.revision,actionId:i.shortcuts[0].id});
 x=commit(old,{type:'scheduleCredit',itemId:i.id,date:'2026-12-20',amount:200000});x=commit(old,{type:'setCycle',itemId:i.id,rule:{...rule,anchor:'2026-12-20',amount:2000000},effectiveDate:'2026-12-20',confirmed:true});
 const open=()=>N.session(N.createData(io),()=>now);fn({files,io,open,old,x,time:t=>now=t,fault:v=>fault=v,commit});
 }finally{fs.rmSync(dir,{recursive:true,force:true})}}
test('actual 1.6.2 split state with pending cycle, scheduled credit, spend and undo upgrades unchanged; flat writes only',()=>fixture(({files,open,old,x,time})=>{
 const raw=files['state.json'],s=open();assert.deepEqual(s.readOnlySnapshot().state,E.normalize(x.state));assert.equal(files['state.json'],raw);const y=s.snapshot();assert.deepEqual(y.state,E.normalize(x.state));assert.equal(files['backup.json'],raw);assert.equal(JSON.parse(files['state.json']).body.schema,'mw-independent/v2');assert.equal(old.health().healthy,false);assert.equal(s.snapshot().generation,y.generation);
 time(later);const z=s.snapshot();assert.equal(z.state.items[0].R,3390000);assert.equal(z.state.items[0].cycle.P,2000000);assert.equal(z.state.items[0].cycle.S,0);assert.equal(z.state.items[0].scheduled.length,0);assert.equal(z.state.items[0].pendingCycle,undefined);assert.equal(s.snapshot().generation,z.generation);
}));
test('actual prior format conversion interrupted at native replacement preserves predecessor and pending operations',()=>{for(const mode of ['before','after'])fixture(({files,io,open,x,fault})=>{const raw=files['state.json'];fault(mode);assert.throws(()=>open().snapshot(),/COMMIT_UNKNOWN/);assert.equal(open().health().error,'UNFINISHED_COMMIT');fault(null);assert.equal(N.createData(io).recover(),mode==='before'?'RECOVERED':'ALREADY_COMMITTED');assert.deepEqual(open().readOnlySnapshot().state,E.normalize(x.state));assert.equal(files['backup.json'],raw);assert(!files['candidate.json'])})});
test('first debit on existing 1.6.2 same-day state converts once and preserves undo',()=>fixture(({files,open,x})=>{const s=open(),before=s.readOnlySnapshot(),i=x.state.items[0];const a=W.choices(before,id).find(q=>q.op.actionId===i.shortcuts[0].id+'.small');assert(a);const r=W.runAction(s,id,{id:a.id}).snapshot;assert.equal(r.state.items[0].R,i.R-11000);assert.equal(r.state.items[0].cycle.S,i.cycle.S);assert.throws(()=>W.runAction(s,id,{id:a.id}));const u=W.choices(r,id).find(q=>q.op.type==='undo');const restored=W.runAction(s,id,{id:u.id}).snapshot;assert.equal(restored.state.items[0].R,i.R);assert.equal(restored.state.items[0].cycle.S,i.cycle.S);assert.equal(JSON.parse(files['state.json']).body.schema,'mw-independent/v2')}));

test('pinned real 1.8.0 compensation ledger upgrades on normal settlement with unchanged relationships and undo',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mw180-'));try{
 for(const n of ['cycle-engine.js','legacy-reader.js','cycle-storage.js','cycle-local-data.js','hash.js'])fs.writeFileSync(path.join(dir,n),cp.execFileSync('git',['show','3a180b7805a78e44d035046e4fea9d8b25cd0b44:src/r5-test/mw/'+n]));
 const O=require(path.join(dir,'cycle-local-data.js'));let now=start;const files={},io={exists:k=>Object.hasOwn(files,k),read:k=>files[k],write:(k,v)=>files[k]=v,remove:k=>delete files[k],replace(a,b){files[b]=files[a];delete files[a]}};
 const old=O.session(O.createData(io),()=>now);old.prepare();const commit=(s,op)=>s.commit(s.readOnlySnapshot().generation,op).snapshot;
 let x=commit(old,{type:'addItem',name:'C',initial:500,shortcuts:[-100],compensation:true}),c=x.state.items[0].id;
 x=commit(old,{type:'addItem',name:'A',initial:1200,shortcuts:[-100],rule:{...rule,resetBeforeCredit:true,compensationId:c},options:opts});
 x=commit(old,{type:'scheduleCredit',itemId:c,amount:100,date:'2026-12-20'});
 const i=x.state.items[0];x=commit(old,{type:'action',itemId:c,revision:i.revision,actionId:i.shortcuts[0].id});
 const raw=files['state.json'],s=N.session(N.createData(io),()=>now),v=s.readOnlySnapshot();assert.equal(v.state.items[0].R,400);assert.equal(v.state.undo.itemId,c);assert.deepEqual(v.state.items[0].scheduled,x.state.items[0].scheduled);assert.deepEqual(v.state.items[1],x.state.items[1]);assert.equal(files['state.json'],raw);assert(!Object.hasOwn(v.state.items[0],'cycle'));
 now=due;const y=s.snapshot();assert.equal(y.state.items[0].R,1600);assert.equal(y.state.items[1].R,1000000);assert.equal(y.state.undo,null);assert.equal(files['backup.json'],raw);assert(!Object.hasOwn(JSON.parse(files['state.json']).body.state.items[0],'rules'));assert.equal(s.snapshot().generation,y.generation);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('pinned real 1.8.1 legacy compensation: initialize hidden ceiling before first debit; keep it across reopen; next compensation recalculates',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mw181-'));try{
 for(const n of ['cycle-engine.js','legacy-reader.js','cycle-storage.js','cycle-local-data.js','hash.js'])fs.writeFileSync(path.join(dir,n),cp.execFileSync('git',['show','85261e55fff5f30654fbb510b3f8212d1887b49c:src/r5-test/mw/'+n]));
 const O=require(path.join(dir,'cycle-local-data.js'));let now=start;const files={},io={exists:k=>Object.hasOwn(files,k),read:k=>files[k],write:(k,v)=>files[k]=v,remove:k=>delete files[k],replace(a,b){files[b]=files[a];delete files[a]}};
 const old=O.session(O.createData(io),()=>now);old.prepare();const commit=(s,op)=>s.commit(s.readOnlySnapshot().generation,op).snapshot;
 let x=commit(old,{type:'addItem',name:'C',initial:600000,shortcuts:[-200000],compensation:true}),c=x.state.items[0].id;assert(!Object.hasOwn(x.state.items[0],'growthLimit'));
 x=commit(old,{type:'addItem',name:'A',initial:50000,shortcuts:[-100],rule:{...rule,resetBeforeCredit:true,compensationId:c},options:opts});
 const raw=files['state.json'],open=()=>N.session(N.createData(io),()=>now);let s=open(),v=s.readOnlySnapshot();assert.equal(v.state.items[0].growthLimit,1000000);assert.equal(files['state.json'],raw);
 let a=W.choices(v,id).find(q=>q.itemId===c&&q.op.actionId===v.state.items[0].shortcuts[0].id);v=W.runAction(s,id,{id:a.id}).snapshot;assert.equal(v.state.items[0].R,400000);assert.equal(v.state.items[0].growthLimit,1000000);assert.equal(files['backup.json'],raw);assert.equal(open().readOnlySnapshot().state.items[0].growthLimit,1000000);
 now=due;s=open();v=s.snapshot();assert.equal(v.state.items[0].R,450000);assert.equal(v.state.items[0].growthLimit,500000);assert.equal(v.view.items[0].fill,.9);assert.equal(s.snapshot().generation,v.generation);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('actual 1.8.6 flat ledger with two rules upgrades before catch-up, preserves configuration, balances, prior spend, one-off and undo',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mw186-'));try{
 for(const n of ['cycle-engine.js','legacy-reader.js','cycle-storage.js','cycle-local-data.js','hash.js'])fs.writeFileSync(path.join(dir,n),cp.execFileSync('git',['show','de27ba6c940462b413238aea34d3fc931a8c51d3:src/r5-test/mw/'+n]));
 const O=require(path.join(dir,'cycle-local-data.js'));let now=start;const files={},io={exists:k=>Object.hasOwn(files,k),read:k=>files[k],write:(k,v)=>files[k]=v,remove:k=>delete files[k],replace(a,b){files[b]=files[a];delete files[a]}};
 const old=O.session(O.createData(io),()=>now);old.prepare();const commit=(s,op)=>s.commit(s.readOnlySnapshot().generation,op).snapshot;
 let x=commit(old,{type:'addItem',name:'KEEP',initial:300000,shortcuts:[-110000],rule,options:opts});now=due;x=old.snapshot();const i=x.state.items[0];x=commit(old,{type:'action',itemId:i.id,revision:i.revision,actionId:i.shortcuts[0].id});x=commit(old,{type:'scheduleCredit',itemId:i.id,amount:200000,date:'2026-12-25'});const planned={...rule,anchor:'2026-12-30',amount:2000000};x=commit(old,{type:'setCycle',itemId:i.id,rule:planned,effectiveDate:'2026-12-30',confirmed:true});const legacy=x.state.items[0],raw=files['state.json'];assert(legacy.pendingCycle);
 // Upgrade after a suppressed old due date, without first opening the new version.
 const delayed={...files},lateIO={exists:k=>Object.hasOwn(delayed,k),read:k=>delayed[k],write:(k,v)=>delayed[k]=v,remove:k=>delete delayed[k],replace(a,b){delayed[b]=delayed[a];delete delayed[a]}};
 const late=N.session(N.createData(lateIO),()=>later),lateView=late.snapshot();assert.equal(lateView.state.items[0].R,legacy.R);assert.equal(lateView.state.items[0].rules[0].amount,planned.amount);assert.equal(lateView.state.items[0].rules[0].startsOn,'2026-12-30');assert.deepEqual(lateView.state.undo,x.state.undo);assert.equal(delayed['backup.json'],raw);assert.equal(late.snapshot().generation,lateView.generation);
 const open=()=>N.session(N.createData(io),()=>now);let s=open(),v=s.readOnlySnapshot(),n=v.state.items[0];assert.equal(files['state.json'],raw);assert.equal(n.R,legacy.R);assert.equal(n.B,legacy.B);assert.equal(n.name,legacy.name);assert.deepEqual(n.shortcuts,legacy.shortcuts);assert.deepEqual(n.scheduled,legacy.scheduled);assert.deepEqual(v.state.undo,x.state.undo);assert.deepEqual({...n.cycle,suspended:undefined},{...legacy.cycle,suspended:undefined});assert(n.cycle.suspended);assert.equal(n.rules.length,1);assert.equal(n.rules[0].startsOn,'2026-12-30');assert.equal(n.rules[0].amount,planned.amount);assert.equal(n.rules[0].anchor,planned.anchor);assert(!n.pendingCycle);
 v=s.snapshot();assert.equal(files['backup.json'],raw);assert(!JSON.parse(files['state.json']).body.state.items[0].pendingCycle);assert.equal(s.snapshot().generation,v.generation);
 now=later;v=s.snapshot();assert.equal(v.state.items[0].R,legacy.R);assert.equal(v.state.items[0].cycle.S,legacy.cycle.S);now=at('2026-12-25');v=s.snapshot();assert.equal(v.state.items[0].R,legacy.R+200000);now=at('2026-12-30');v=s.snapshot();assert.equal(v.state.items[0].R,legacy.R+2200000);assert.equal(v.state.items[0].cycle.S,0);assert(!v.state.items[0].cycle.suspended);assert(!v.state.items[0].rules[0].startsOn);assert.equal(s.snapshot().generation,v.generation);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

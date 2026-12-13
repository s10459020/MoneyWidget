'use strict';
const S=require('./cycle-storage'),E=require('./cycle-engine'),V2=require('./legacy-reader');const need=(x,m)=>{if(!x)throw Error(m)};
function createData(io){
 const active='state.json',backup='backup.json',stage='candidate.json',current=k=>io.exists(k)?io.read(k):null,batch=fn=>typeof io.readBatch==='function'?io.readBatch(fn):fn();
 const cache=new Map();function inner(raw){if(cache.has(raw))return cache.get(raw);const v=S.read(raw);cache.set(raw,v);if(cache.size>3)cache.delete(cache.keys().next().value);return v}
 function predecessor(old,next){const a=inner(old),b=inner(next);need(b.generation===a.generation+1&&b.previous===a.sha&&b.format>=a.format&&b.state.schemaVersion>=a.state.schemaVersion,'RECOVERY_LINEAGE')}
 function verifyBackup(next,saved){if(inner(next).generation===1)need(saved===null,'UNEXPECTED_BACKUP');else{need(saved!==null,'MISSING_BACKUP');predecessor(saved,next)}}
 function read(){const {raw,backupRaw}=batch(()=>{need(!io.exists(stage),'UNFINISHED_COMMIT');return {raw:current(active),backupRaw:current(backup)}});if(raw===null){need(backupRaw===null,'MISSING_STATE');return {raw,backupRaw,value:null}}verifyBackup(raw,backupRaw);return {raw,backupRaw,value:inner(raw)}}
 function replace(old,next){batch(()=>{need(current(active)===old,'DATA_CONFLICT');need(current(stage)===next,'STAGE_CHANGED');need(current(backup)===old,'BACKUP_CHANGED')});io.replace(stage,active,{old,next,backup});batch(()=>{need(current(active)===next,'DATA_READBACK');need(current(backup)===old,'BACKUP_CHANGED');need(!io.exists(stage),'STAGE_CLEANUP')})}
 function commit(base,state,receipt=null){const raw=S.pack(state,base.value,receipt);inner(raw);batch(()=>{need(!io.exists(stage),'UNFINISHED_COMMIT');need(current(active)===base.raw,'DATA_CONFLICT');need(current(backup)===base.backupRaw,'BACKUP_CONFLICT')});if(base.raw!==null)predecessor(base.raw,raw);io.write(stage,raw);batch(()=>{need(current(stage)===raw,'STAGE_READBACK');need(current(active)===base.raw,'DATA_CONFLICT');need(current(backup)===base.backupRaw,'BACKUP_CONFLICT')});if(base.raw!==null){io.write(backup,base.raw);need(current(backup)===base.raw,'BACKUP_READBACK')}try{replace(base.raw,raw);return inner(raw)}catch(e){throw Error('COMMIT_UNKNOWN:'+e.message)}}
 function recover(){need(io.exists(stage),'NO_CANDIDATE');const next=io.read(stage),n=inner(next),old=current(active);if(old===next){verifyBackup(next,current(backup));need(current(stage)===next&&current(active)===next,'RECOVERY_CHANGED');io.remove(stage);need(!io.exists(stage)&&current(active)===next,'RECOVERY_READBACK');return 'ALREADY_COMMITTED'}if(old===null){need(!io.exists(backup)&&n.generation===1,'RECOVERY_UNKNOWN')}else{predecessor(old,next);const saved=current(backup);if(saved!==null&&saved!==old)predecessor(saved,old);if(saved!==old){io.write(backup,old);need(current(backup)===old,'BACKUP_READBACK')}}try{replace(old,next);return 'RECOVERED'}catch(e){throw Error('COMMIT_UNKNOWN:'+e.message)}}
 return {read,commit,recover}
}
// Scriptable move does not replace an existing destination. Keep the verified candidate
// and predecessor while writing the destination; do not delete the old state to make room.
// This is bounded recovery, not an atomic compare-and-swap or an interprocess lock.
function nativeIO(fm,root,guard=()=>{}){const p=k=>fm.joinPath(root,k),exists=k=>fm.fileExists(p(k)),read=k=>fm.readString(p(k)),current=k=>exists(k)?read(k):null,write=(k,v)=>{guard();if(!fm.fileExists(root))fm.createDirectory(root,true);fm.writeString(p(k),v)};return {exists,read,write,replace(a,b,{old,next,backup}){need(current(a)===next&&current(b)===old&&current(backup)===old,'NATIVE_REPLACE_GUARD');write(b,next);need(current(b)===next&&current(a)===next&&current(backup)===old,'NATIVE_REPLACE_READBACK');guard();fm.remove(p(a));need(!exists(a)&&current(b)===next&&current(backup)===old,'NATIVE_REPLACE_CLEANUP')},remove:k=>{guard();fm.remove(p(k))}}}

function session(data,clock=Date.now){
 const clone=x=>JSON.parse(JSON.stringify(x));
 function output(v,status='READ'){const state=clone(v.state),now=clock();return {status,generation:v.generation,state,date:E.localDate(now,state.timeZone),view:state.schemaVersion>=3?E.view(state,Math.max(now,state.lastTime)):V2.view(state),resultId:null}}
 function read(){const b=data.read();need(b.value,'NOT_INITIALIZED');return b}
 function apply(b,g,op){const v=b.value,s=v.state,now=clock();need(s.schemaVersion===4,'REFRESH_REQUIRED');need(E.localDate(now,s.timeZone)===E.localDate(s.lastTime,s.timeZone),'STALE_FORM_DATE');
 need(op&&['addItem','editItem','deleteItem','credit','scheduleCredit','cancelCredit','action','undo','setCycle','setOptions','cancelCycle','setStatistics'].includes(op.type),'OP');
 const keys=(x,ks)=>Object.keys(x).sort().join('|')===ks.slice().sort().join('|');if(op.type==='credit')need(keys(op,['type','itemId','amount']),'CREDIT_FIELDS');if(op.type==='action')need(keys(op,['type','itemId','actionId','revision']),'ACTION_FIELDS');if(op.type==='undo')need(keys(op,['type','itemId','undoId','revision']),'ACTION_FIELDS');if(op.type==='setStatistics')need(keys(op,['type','statistics'])&&op.statistics&&keys(op.statistics,op.statistics.period==='custom'?['period','days']:['period']),'STATISTICS_FIELDS');
 const req=S.digest({appId:'moneywidget',channel:'test',generation:g,operation:op});if(v.receipt?.base===g&&v.receipt.request===req)return {status:'ALREADY_COMMITTED_RELOAD',snapshot:output(v)};
 need(g===v.generation,'STALE_GENERATION');const a=E.apply(s,now,op);const n=data.commit(b,a.state,{base:g,request:req});return {status:'COMMITTED',snapshot:output(n)}
 }
 return {channel:'test',health(){try{return {healthy:true,compatible:true,empty:data.read().value===null}}catch(e){return {healthy:false,compatible:false,error:e.message}}},
 prepare(){const b=data.read();return output(b.value||data.commit(b,E.create({now:clock(),timeZone:'Asia/Taipei'})))},
 readOnlySnapshot(){return output(read().value)},
 snapshot(){const b=read(),v=b.value,s=v.state,now=clock();need(now>=s.lastTime,'CLOCK_ROLLBACK');if(v.format===2&&!v.needsSingleCycle&&s.schemaVersion===4&&E.localDate(now,s.timeZone)===E.localDate(s.lastTime,s.timeZone))return output(v,'UNCHANGED');
 const next=s.schemaVersion===2?E.migrate(s,now):E.settle(s,now).state;return output(data.commit(b,next),'SETTLED')},
 commit(g,op){return apply(read(),g,op)},commitResolved(resolve){const b=read();return apply(b,b.value.generation,resolve(output(b.value)))}
 }
}
module.exports={createData,nativeIO,session,decode:S.read,pack:S.pack};

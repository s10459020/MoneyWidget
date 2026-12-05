'use strict';
// MoneyWidget R2 - M03 candidate, loaded by SAM only.
(function(outer){
const factories={
'./engine':function(module,exports,require){
'use strict';
// MoneyWidget R2 M01, deterministic business engine. No IO, UI or platform commits.
const VERSION='1.0.0', LIMIT=6, MAX_EVENTS=10000, DAY=86400000;
const fail=(m)=>{throw new Error(m)}, need=(v,m)=>{if(!v)fail(m)};
const safe=n=>Number.isSafeInteger(n), positive=n=>safe(n)&&n>0;
const add=(a,b)=>{need(safe(a)&&safe(b),'INTEGER');const c=a+b;need(safe(c),'OVERFLOW');return c};
const copy=x=>JSON.parse(JSON.stringify(x));
function parseMoney(value){need(typeof value==='string'&&/^[+-]?\d+(?:\.\d{1,2})?$/.test(value),'MONEY_FORMAT');const negative=value[0]==='-',t=value.replace(/^[+-]/,'').split('.');const cents=Number(t[0]+(t[1]||'').padEnd(2,'0'));need(safe(cents),'OVERFLOW');return negative?-cents:cents;}
function amount(x,kind='any'){need(safe(x),'MONEY_INTEGER');if(kind==='positive')need(x>0,'CREDIT_AMOUNT');if(kind==='nonzero')need(x!==0,'ZERO_ACTION');return x===0?0:x;}
function date(y,m,d){need(Number.isInteger(y)&&y>=1&&y<=9999&&Number.isInteger(m)&&m>=1&&m<=12&&Number.isInteger(d)&&d>=1&&d<=31,'DATE');const a=new Date(0);a.setUTCFullYear(y,m-1,d);a.setUTCHours(0,0,0,0);need(a.getUTCFullYear()===y&&a.getUTCMonth()===m-1&&a.getUTCDate()===d,'DATE');return a;}
function dateText(y,m,d){date(y,m,d);return String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');}
function parts(s){need(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s),'DATE');const a=s.split('-').map(Number);date(...a);return a;}
function tzFormatter(tz){need(typeof tz==='string'&&tz.length>0,'TIMEZONE');return new Intl.DateTimeFormat('en-CA',{timeZone:tz,calendar:'iso8601',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});}
function localDate(ms,tz){need(safe(ms)&&Math.abs(ms)<=8640000000000000,'TIME');const p=Object.fromEntries(tzFormatter(tz).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return dateText(Number(p.year),Number(p.month),Number(p.day));}
function create({timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone,now}={}){tzFormatter(timeZone);localDate(now,timeZone);return {schemaVersion:1,timeZone,nextId:1,lastTime:now,items:[]};}
function nextId(s,prefix){const n=s.nextId;need(positive(n),'ID_COUNTER');s.nextId=add(n,1);return prefix+n;}
function item(s,id){const v=s.items.find(x=>x.id===id);need(v,'ITEM_UNKNOWN');return v;}
function rule(i,id){const v=i.rules.find(x=>x.id===id);need(v,'RULE_UNKNOWN');return v;}
function name(x){need(typeof x==='string'&&x.trim().length>0,'NAME');return x.trim();}
function shortcuts(s,a){need(Array.isArray(a)&&a.length>=2&&a.some(x=>safe(x)&&x>0)&&a.some(x=>safe(x)&&x<0),'SHORTCUTS_REQUIRE_BOTH_SIGNS');return a.map(x=>({id:nextId(s,'a'),amount:amount(x,'nonzero')}));}
function spec(r){need(r&&['day','week','month','year'].includes(r.unit)&&positive(r.every)&&typeof r.resetBeforeCredit==='boolean','RULE');const p=parts(r.anchor);if(r.unit==='month'||r.unit==='year')need(p[2]<=28,'DAY_1_28');return {unit:r.unit,every:r.every,anchor:r.anchor,amount:amount(r.amount,'positive'),resetBeforeCredit:r.resetBeforeCredit};}
function occurrence(r,k){need(safe(k)&&k>=0,'OCCURRENCE');const [y,m,d]=parts(r.anchor);const n=k*r.every;need(safe(n),'PERIOD_OVERFLOW');if(r.unit==='month'||r.unit==='year'){const v=(y-1)*12+m-1+n*(r.unit==='year'?12:1);if(!safe(v)||v>=9999*12)return null;return dateText(Math.floor(v/12)+1,v%12+1,d);}const step=n*(r.unit==='week'?7:1);if(!safe(step)||step>3660000)return null;const t=new Date(date(y,m,d).getTime()+step*DAY);if(!Number.isFinite(t.getTime())||t.getUTCFullYear()>9999)return null;return dateText(t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate());}
function firstAfter(r,cutoff){if(r.anchor>cutoff)return 0;const [y,m,d]=parts(r.anchor),[Y,M,D]=parts(cutoff);let units;if(r.unit==='month')units=(Y-y)*12+M-m;else if(r.unit==='year')units=Y-y;else units=Math.floor((date(Y,M,D)-date(y,m,d))/DAY/(r.unit==='week'?7:1));let k=Math.max(0,Math.floor(units/r.every));let v=occurrence(r,k);while(v!==null&&v<=cutoff){k=add(k,1);v=occurrence(r,k);}return k;}
function newRule(s,i,r,now,old){const v=spec(r);const rev=old?add(old.revision,1):1;return {...v,id:old?old.id:nextId(s,'r'),revision:rev,effectiveAt:now,nextOccurrence:firstAfter(v,localDate(now,s.timeZone))};}
function ratio(R,B){amount(R);need(safe(B)&&B>=0,'BASELINE');const raw=B===0?null:R/B;return {R,B,ratio:raw,fill:B===0?(R>0?1:0):Math.max(0,Math.min(1,raw))};}
function totals(s){let R=0,B=0;for(const i of s.items){R=add(R,i.R);B=add(B,i.B);}return ratio(R,B);}
function validate(s){need(s&&s.schemaVersion===1&&positive(s.nextId)&&safe(s.lastTime)&&Array.isArray(s.items)&&s.items.length<=LIMIT,'STATE');localDate(s.lastTime,s.timeZone);const seen=new Set();function id(x,p){need(typeof x==='string'&&new RegExp('^'+p+'[1-9]\\d*$').test(x)&&positive(Number(x.slice(1)))&&Number(x.slice(1))<s.nextId&&!seen.has(x),'ID');seen.add(x);}
 for(const i of s.items){id(i.id,'i');name(i.name);amount(i.R);need(safe(i.B)&&i.B>=0&&positive(i.revision)&&Array.isArray(i.rules)&&Array.isArray(i.shortcuts),'ITEM_STATE');need(i.shortcuts.some(a=>a.amount>0)&&i.shortcuts.some(a=>a.amount<0),'SHORTCUTS_REQUIRE_BOTH_SIGNS');for(const a of i.shortcuts){id(a.id,'a');amount(a.amount,'nonzero');}for(const r of i.rules){id(r.id,'r');spec(r);need(positive(r.revision)&&safe(r.effectiveAt)&&r.effectiveAt<=s.lastTime&&safe(r.nextOccurrence)&&r.nextOccurrence===firstAfter(r,localDate(s.lastTime,s.timeZone)),'RULE_STATE');}}
 totals(s);return s;}
// Gather due events from the committed cursor; group same item and local date.
// A skipped midnight is due on the first observed date at or beyond its nominal date.
function settleIn(s,now){localDate(now,s.timeZone);if(now<s.lastTime)return [];
 const today=localDate(now,s.timeZone),events=[];
 for(const i of s.items)for(const r of i.rules){let k=r.nextOccurrence;for(;;){const d=occurrence(r,k);if(d===null||d>today)break;need(events.length<MAX_EVENTS,'CATCHUP_LIMIT');events.push({itemId:i.id,ruleId:r.id,revision:r.revision,occurrence:k,date:d,amount:r.amount,reset:r.resetBeforeCredit,id:[i.id,r.id,r.revision,k].join('/')});k=add(k,1);}}
 events.sort((a,b)=>a.date.localeCompare(b.date)||a.itemId.localeCompare(b.itemId)||a.ruleId.localeCompare(b.ruleId));
 for(let k=0;k<events.length;){let j=k+1;while(j<events.length&&events[j].date===events[k].date&&events[j].itemId===events[k].itemId)j++;const group=events.slice(k,j),i=item(s,group[0].itemId);let sum=0;for(const e of group)sum=add(sum,e.amount);i.R=add(group.some(e=>e.reset)?0:i.R,sum);i.B=Math.max(0,i.R);for(const e of group){const r=rule(i,e.ruleId);need(r.revision===e.revision&&r.nextOccurrence===e.occurrence,'CURSOR');r.nextOccurrence=add(r.nextOccurrence,1);}totals(s);k=j;}
 s.lastTime=now;return events;}
function settle(state,now){validate(state);const s=copy(state),events=settleIn(s,now);validate(s);return {state:s,events};}
// Pure transaction: any failure discards the clone, including due credits.
// M02 must persist the returned state and event cursor in one safe commit.
function apply(state,now,op){validate(state);need(op&&typeof op.type==='string','OP');need(safe(now)&&now>=state.lastTime,'CLOCK_ROLLBACK');const s=copy(state),events=settleIn(s,now);let i,r,resultId=null;
 switch(op.type){
 case 'addItem': {need(s.items.length<LIMIT,'ITEM_LIMIT');const R=amount(op.initial??0);i={id:nextId(s,'i'),name:name(op.name),R,B:Math.max(0,R),revision:1,shortcuts:shortcuts(s,op.shortcuts??[-10000,10000]),rules:[]};need(op.rules===undefined||Array.isArray(op.rules),'RULES');for(const x of op.rules??[])i.rules.push(newRule(s,i,x,now));s.items.push(i);resultId=i.id;break;}
 case 'editItem': i=item(s,op.itemId);if(op.name!==undefined)i.name=name(op.name);if(op.shortcuts!==undefined){i.shortcuts=shortcuts(s,op.shortcuts);i.revision=add(i.revision,1);}break;
 case 'reorder': need(Array.isArray(op.ids)&&op.ids.length===s.items.length&&new Set(op.ids).size===op.ids.length,'ORDER');s.items=op.ids.map(id=>item(s,id));break;
 case 'deleteItem': i=item(s,op.itemId);need(op.confirmed===true,'DELETE_CONFIRM');s.items=s.items.filter(x=>x.id!==i.id);break;
 case 'adjust': i=item(s,op.itemId);i.R=add(i.R,amount(op.amount,'nonzero'));break;
 case 'action': i=item(s,op.itemId);need(op.revision===i.revision,'STALE_ACTION');{const a=i.shortcuts.find(x=>x.id===op.actionId);need(a,'ACTION_UNKNOWN');i.R=add(i.R,a.amount);}break;
 case 'addRule': i=item(s,op.itemId);r=newRule(s,i,op.rule,now);i.rules.push(r);resultId=r.id;break;
 case 'editRule': i=item(s,op.itemId);r=rule(i,op.ruleId);i.rules[i.rules.indexOf(r)]=newRule(s,i,op.rule,now,r);break;
 case 'deleteRule': i=item(s,op.itemId);r=rule(i,op.ruleId);i.rules=i.rules.filter(x=>x!==r);break;
 default: fail('OP_UNKNOWN');
 }
 validate(s);return {state:s,events,resultId};}
function view(s){validate(s);return {items:s.items.map(i=>({id:i.id,name:i.name,revision:i.revision,shortcuts:copy(i.shortcuts),...ratio(i.R,i.B)})),total:totals(s)};}
module.exports=Object.freeze({VERSION,MAX_EVENTS,create,parseMoney,localDate,occurrence,settle,apply,view,validate});

},
'./hash':function(module,exports,require){
"use strict";
  const SHA256_K = Object.freeze([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
    0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
    0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
    0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  function rotr(value, bits) {
    return (value >>> bits) | (value << (32 - bits));
  }

  function sha256Hex(inputBytes) {
    const bytes = Array.from(inputBytes, (value) => value & 0xff);
    const bitLength = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const high = Math.floor(bitLength / 0x100000000);
    const low = bitLength >>> 0;
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((high >>> shift) & 0xff);
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((low >>> shift) & 0xff);

    const hash = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    const words = new Array(64);

    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let index = 0; index < 16; index += 1) {
        const start = offset + index * 4;
        words[index] = (
          (bytes[start] << 24) |
          (bytes[start + 1] << 16) |
          (bytes[start + 2] << 8) |
          bytes[start + 3]
        ) >>> 0;
      }
      for (let index = 16; index < 64; index += 1) {
        const x = words[index - 15];
        const y = words[index - 2];
        const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
        const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
        words[index] = (words[index - 16] + s0 + words[index - 7] + s1) >>> 0;
      }

      let [a, b, c, d, e, f, g, h] = hash;
      for (let index = 0; index < 64; index += 1) {
        const sum1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const choice = (e & f) ^ (~e & g);
        const temp1 = (h + sum1 + choice + SHA256_K[index] + words[index]) >>> 0;
        const sum0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const majority = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (sum0 + majority) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      hash[0] = (hash[0] + a) >>> 0;
      hash[1] = (hash[1] + b) >>> 0;
      hash[2] = (hash[2] + c) >>> 0;
      hash[3] = (hash[3] + d) >>> 0;
      hash[4] = (hash[4] + e) >>> 0;
      hash[5] = (hash[5] + f) >>> 0;
      hash[6] = (hash[6] + g) >>> 0;
      hash[7] = (hash[7] + h) >>> 0;
    }

    return hash.map((value) => value.toString(16).padStart(8, "0")).join("");
  }







module.exports=sha256Hex;

},
'./storage':function(module,exports,require){
'use strict';
// M02 storage format 1. No network or runtime dependency besides injected local IO.
const E=require('./engine'), sha256=require('./hash');
const VERSION='1.0.0', SCHEMA=1, APP='moneywidget', FILE={state:'state.json',backup:'backup.json',pending:'transaction.json'};
const need=(v,m)=>{if(!v)throw Error(m)}, safe=Number.isSafeInteger, pos=n=>safe(n)&&n>0, clone=x=>JSON.parse(JSON.stringify(x));
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===k.slice().sort().join('|');
const chan=x=>x==='official'||x==='test';
function utf8(s){const a=[];for(const c of s){let n=c.codePointAt(0);if(n<128)a.push(n);else if(n<2048)a.push(192|n>>6,128|n&63);else if(n<65536)a.push(224|n>>12,128|n>>6&63,128|n&63);else a.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|n&63)}return a}
function canonical(x){if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);if(typeof x==='number'){need(safe(x),'NONINTEGER');return JSON.stringify(x)}if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';need(x&&typeof x==='object','INVALID_JSON');return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}'}
const digest=x=>sha256(utf8(canonical(x)));
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function seal(body){return {body,sha256:digest(body)}}
function unseal(x){need(keys(x,['body','sha256'])&&hex(x.sha256)&&digest(x.body)===x.sha256,'INTEGRITY');return x.body}
function split(s){E.validate(s);return {settings:{timeZone:s.timeZone,nextId:s.nextId,items:s.items.map(i=>({id:i.id,name:i.name,revision:i.revision,shortcuts:clone(i.shortcuts),rules:i.rules.map(({nextOccurrence,...r})=>r)}))},dynamic:{lastTime:s.lastTime,items:s.items.map(i=>({id:i.id,R:i.R,B:i.B,cursors:i.rules.map(r=>({id:r.id,revision:r.revision,nextOccurrence:r.nextOccurrence}))}))}}}
function join(settings,dynamic){need(keys(settings,['timeZone','nextId','items'])&&keys(dynamic,['lastTime','items'])&&Array.isArray(settings.items)&&Array.isArray(dynamic.items)&&settings.items.length===dynamic.items.length,'STATE_SHAPE');const items=settings.items.map((i,k)=>{const d=dynamic.items[k];need(keys(i,['id','name','revision','shortcuts','rules'])&&keys(d,['id','R','B','cursors'])&&d.id===i.id&&Array.isArray(i.rules)&&Array.isArray(i.shortcuts)&&Array.isArray(d.cursors)&&i.rules.length===d.cursors.length,'ITEM_SHAPE');need(i.shortcuts.every(a=>keys(a,['id','amount'])),'SHORTCUT_SHAPE');return {...i,R:d.R,B:d.B,rules:i.rules.map((r,j)=>{const c=d.cursors[j];need(keys(r,['id','revision','effectiveAt','unit','every','anchor','amount','resetBeforeCredit'])&&keys(c,['id','revision','nextOccurrence'])&&c.id===r.id&&c.revision===r.revision,'CURSOR_SHAPE');return {...r,nextOccurrence:c.nextOccurrence}})}});return E.validate({schemaVersion:1,timeZone:settings.timeZone,nextId:settings.nextId,lastTime:dynamic.lastTime,items})}
function envelope(s,ch,gen,prev,receipt){return seal({schema:'mw-local/v1',schemaVersion:SCHEMA,appId:APP,channel:ch,generation:gen,previous:prev,...split(s),receipt})}
function decode(x,ch){const b=unseal(x);need(keys(b,['schema','schemaVersion','appId','channel','generation','previous','settings','dynamic','receipt'])&&b.schema==='mw-local/v1'&&b.schemaVersion===1,'UNSUPPORTED_SCHEMA');need(b.appId===APP&&b.channel===ch&&pos(b.generation),'OWNER');need(b.generation===1?b.previous===null:hex(b.previous),'LINEAGE');const r=b.receipt;if(r!==null){need(keys(r,['base','request','resultId'])&&pos(r.base)&&r.base===b.generation-1&&hex(r.request)&&(r.resultId===null||typeof r.resultId==='string'),'RECEIPT')}return {x,b,state:join(b.settings,b.dynamic)}}
function journal(from,next){return seal({schema:'mw-transaction/v1',from:from?from.x.sha256:null,next:next.x})}
function readJournal(x,ch){const b=unseal(x);need(keys(b,['schema','from','next'])&&b.schema==='mw-transaction/v1'&&(b.from===null||hex(b.from)),'TRANSACTION');const next=decode(b.next,ch);need(next.b.previous===b.from&&(b.from===null)===(next.b.generation===1),'TRANSACTION_LINEAGE');return {from:b.from,next}}
function compatible(version,range){return version===SCHEMA&&!!range&&pos(range.readMin)&&pos(range.readMax)&&pos(range.write)&&range.readMin<=version&&version<=range.readMax&&range.write===SCHEMA}
function store(io,{channel,assertLock,compat={readMin:1,readMax:1,write:1}}){need(chan(channel),'CHANNEL');const lock=()=>{need(typeof assertLock==='function','LOCK_REQUIRED');assertLock()};const known=Object.values(FILE);let busy=false;
 function list(){const a=io.list();need(Array.isArray(a)&&a.every(x=>known.includes(x)),'UNKNOWN_DATA');return a}
 const exists=n=>io.exists(n);function parse(n){return JSON.parse(io.read(n))}
 function get(n){return decode(parse(n),channel)}
 function inspect(){list();if(exists(FILE.pending))throw Error('RECOVERY_REQUIRED');if(!exists(FILE.state)){need(!exists(FILE.backup),'MISSING_STATE');return null}const c=get(FILE.state);need(compatible(c.b.schemaVersion,compat),'DATA_COMPAT');if(c.b.generation===1){need(!exists(FILE.backup),'UNEXPECTED_BACKUP')}else{need(exists(FILE.backup),'MISSING_BACKUP');const b=get(FILE.backup);need(b.x.sha256===c.b.previous&&b.b.generation===c.b.generation-1,'BACKUP_LINEAGE')}return c}
 function write(n,x){lock();io.write(n,canonical(x));lock();need(canonical(parse(n))===canonical(x),'WRITE_READBACK')}
 function remove(n){lock();io.remove(n);lock();need(!exists(n),'CLEANUP')}
 function exact(n,x){try{return exists(n)&&canonical(parse(n))===canonical(x)}catch(_){return false}}
 function finish(from,next){if(from&&!exact(FILE.backup,from.x))write(FILE.backup,from.x);if(!exact(FILE.state,next.x))write(FILE.state,next.x);lock();need(get(FILE.state).x.sha256===next.x.sha256,'STATE_READBACK');if(from)need(get(FILE.backup).x.sha256===from.x.sha256,'BACKUP_READBACK');remove(FILE.pending);return inspect()}
 function commit(from,next){lock();const actual=inspect();need((actual?.x.sha256??null)===(from?.x.sha256??null),'BASE_CHANGED');need(next.b.generation===(from?from.b.generation+1:1),'GENERATION');write(FILE.pending,journal(from,next));return finish(from,next)}
 function exclusive(f){need(!busy,'BUSY');busy=true;try{lock();return f()}finally{busy=false}}
 const output=(c,status,resultId=null)=>({status,generation:c.b.generation,view:E.view(c.state),state:clone(c.state),resultId});
 function initialize({now,timeZone}={}){return exclusive(()=>{const c=inspect();if(c)return output(c,'EXISTING');need(compatible(SCHEMA,compat),'DATA_COMPAT');return output(commit(null,decode(envelope(E.create({now,timeZone}),channel,1,null,null),channel)),'INITIALIZED')})}
 function read(){return exclusive(()=>{const c=inspect();need(c,'NOT_INITIALIZED');return output(c,'READ')})}
 function health(){try{const c=inspect();return {healthy:true,compatible:compatible(c?.b.schemaVersion??SCHEMA,compat),empty:c===null}}catch(e){return {healthy:false,compatible:false,error:String(e.message)}}}
 function advance(now){return exclusive(()=>{const c=inspect();need(c,'NOT_INITIALIZED');const s=c.state;need(safe(now),'TIME');if(now<s.lastTime)return output(c,'CLOCK_ROLLBACK');if(E.localDate(now,s.timeZone)===E.localDate(s.lastTime,s.timeZone))return output(c,'UNCHANGED');const a=E.settle(s,now);const n=decode(envelope(a.state,channel,c.b.generation+1,c.x.sha256,null),channel);return output(commit(c,n),'SETTLED')})}
 function transact(request,now){return exclusive(()=>{const c=inspect();need(c,'NOT_INITIALIZED');need(keys(request,['appId','channel','generation','operation'])&&request.appId===APP&&request.channel===channel&&pos(request.generation),'REQUEST');const op=request.operation;need(op&&['addItem','editItem','reorder','deleteItem','adjust','action','addRule','editRule','deleteRule'].includes(op.type),'OP');if(op.type==='action')need(keys(op,['type','itemId','actionId','revision']),'ACTION_FIELDS');const req=digest(request);const r=c.b.receipt;if(r&&r.base===request.generation&&r.request===req)return output(c,'ALREADY_COMMITTED_RELOAD',r.resultId);need(request.generation===c.b.generation,'STALE_GENERATION');const a=E.apply(c.state,now,op);const n=decode(envelope(a.state,channel,c.b.generation+1,c.x.sha256,{base:c.b.generation,request:req,resultId:a.resultId}),channel);return output(commit(c,n),'COMMITTED',a.resultId)})}
 function recover(){return exclusive(()=>{list();if(!exists(FILE.pending)){const c=inspect();need(c,'NOT_INITIALIZED');return output(c,'NO_RECOVERY')}const j=readJournal(parse(FILE.pending),channel),n=j.next;need(compatible(n.b.schemaVersion,compat),'DATA_COMPAT');let c=null,b=null;try{if(exists(FILE.state))c=get(FILE.state)}catch(_){}try{if(exists(FILE.backup))b=get(FILE.backup)}catch(_){}
 if(j.from===null){need(!exists(FILE.backup)&&(!c||c.x.sha256===n.x.sha256),'RECOVERY_CONFLICT');return output(finish(null,n),'RECOVERED_FORWARD')}
 const predecessor=x=>x&&x.x.sha256===j.from&&x.b.generation===n.b.generation-1;
 if(c&&c.x.sha256===n.x.sha256){need(predecessor(b),'RECOVERY_BACKUP');return output(finish(b,n),'RECOVERED_FORWARD')}
 if(c){need(predecessor(c),'RECOVERY_CONFLICT');if(b)need(b.x.sha256===c.x.sha256||b.x.sha256===c.b.previous&&b.b.generation===c.b.generation-1,'RECOVERY_BACKUP_CONFLICT');return output(finish(c,n),'RECOVERED_FORWARD')}
 need(predecessor(b),'RECOVERY_UNPROVEN');return output(finish(b,n),'RECOVERED_FORWARD')})}
 return Object.freeze({initialize,read,health,advance,transact,recover})
}
function nativeStore(context,compat){need(context&&context.appId===APP&&chan(context.channel),'CONTEXT');const fm=FileManager.local(),j=(a,b)=>fm.joinPath(a,b),slot=j(j(j(j(fm.documentsDirectory(),'SAM-R2'),context.channel),'apps'),APP),root=j(slot,'data');need(context.dataRoot===root&&fm.fileExists(slot)&&fm.isDirectory(slot)&&fm.fileExists(root)&&fm.isDirectory(root),'ROOT');const o=JSON.parse(fm.readString(j(slot,'owner.json')));need(keys(o,['schema','channel','appId'])&&o.schema==='sam-r2-owner/v1'&&o.channel===context.channel&&o.appId===APP,'OWNER');const p=n=>{need(Object.values(FILE).includes(n),'FILE');return j(root,n)};const io={list:()=>fm.listContents(root),exists:n=>fm.fileExists(p(n)),read:n=>{need(!fm.isDirectory(p(n)),'FILE_TYPE');return fm.readString(p(n))},write:(n,s)=>fm.writeString(p(n),s),remove:n=>{need(!fm.isDirectory(p(n)),'FILE_TYPE');fm.remove(p(n))}};return store(io,{channel:context.channel,assertLock:context.assertLock,compat})}
function nativeHealth(ctx){try{need(ctx&&ctx.component==='app'&&ctx.packageId===APP&&ctx.api===1&&ctx.readOnly===true,'HEALTH_CONTEXT');return nativeStore({appId:ctx.packageId,channel:ctx.channel,dataRoot:ctx.dataRoot},ctx.compat??{readMin:1,readMax:1,write:1}).health()}catch(e){return {healthy:false,compatible:false,error:String(e.message)}}}
module.exports=Object.freeze({VERSION,SCHEMA,FILE,store,nativeStore,nativeHealth,canonical,digest,compatible});

},
'./ui':function(module,exports,require){
'use strict';
const E=require('./engine'), S=require('./storage');
const APP='moneywidget', COMPAT=Object.freeze({readMin:1,readMax:1,write:1});
const check=(v,m)=>{if(!v)throw Error(m)};
const channel=c=>c==='test'||c==='official';
const idOK=(s,p)=>typeof s==='string'&&new RegExp('^'+p+'[1-9]\\d*$').test(s)&&Number.isSafeInteger(Number(s.slice(1)));
// Exact decimal string, no floating point rounding or lost minus sign.
function money(n,sign=false){check(Number.isSafeInteger(n),'MONEY');const a=String(Math.abs(n)).padStart(3,'0'),whole=a.slice(0,-2),frac=a.slice(-2);return (n<0?'-':sign?'+':'')+whole+(frac==='00'?'':'.'+frac);}
function actionId(ch,g,i,a){check(channel(ch)&&Number.isSafeInteger(g)&&g>0&&idOK(i.id,'i')&&idOK(a.id,'a')&&Number.isSafeInteger(i.revision)&&i.revision>0,'ACTION_ID');return ['mw1',APP,ch,g,i.id,a.id,i.revision].join(':')}
function decodeAction(value,ch){check(channel(ch)&&typeof value==='string'&&value.length<=150,'ACTION_ID');const p=value.split(':');check(p.length===7&&p[0]==='mw1'&&p[1]===APP&&p[2]===ch,'ACTION_SCOPE');const num=s=>{check(/^[1-9]\d*$/.test(s)&&Number.isSafeInteger(Number(s)),'ACTION_ID');return Number(s)};check(idOK(p[4],'i')&&idOK(p[5],'a'),'ACTION_ID');return {appId:APP,channel:ch,generation:num(p[3]),operation:{type:'action',itemId:p[4],actionId:p[5],revision:num(p[6])}}}
function parseShortcuts(s){check(typeof s==='string','SHORTCUTS');const a=s.split(/[,，]/).map(v=>E.parseMoney(v.trim()));check(a.length>=2&&a.length<=4&&a.some(x=>x<0)&&a.some(x=>x>0)&&a.every(x=>x!==0),'SHORTCUTS_2_4_BOTH_SIGNS');return a}
function ruleFrom(fields,unit,reset){check(['day','week','month','year'].includes(unit),'RULE_UNIT');const [value,every,anchor]=fields;check(/^[1-9]\d*$/.test(every)&&Number.isSafeInteger(Number(every)),'RULE_INTERVAL');const amount=E.parseMoney(value);check(amount>0,'CREDIT_AMOUNT');check(/^\d{4}-\d{2}-\d{2}$/.test(anchor),'DATE');const r={unit,every:Number(every),anchor,amount,resetBeforeCredit:reset};if(unit==='month'||unit==='year')check(Number(anchor.slice(-2))<=28,'DAY_1_28');E.occurrence(r,0);return r;}
const ruleLabel=r=>`${money(r.amount,true)} 元｜每 ${r.every} ${({day:'日',week:'週',month:'月',year:'年'})[r.unit]}｜${r.anchor}｜${r.resetBeforeCredit?'重置':'累加'}`;
function model(snapshot,ch){check(snapshot&&snapshot.view&&channel(ch),'VIEW');const v=snapshot.view;check(v.items.length<=6,'ITEM_LIMIT');return {generation:snapshot.generation,total:money(v.total.R),fill:v.total.fill,rows:v.items.map(i=>({id:i.id,name:i.name,balance:money(i.R),negative:i.R<0,fill:i.fill,actions:i.shortcuts.map(a=>({label:money(a.amount,true),positive:a.amount>0,id:actionId(ch,snapshot.generation,i,a)}))})),rowHeight:v.items.length?228/v.items.length:0};}
function widgetPass(store,ch,args,now){let msg='',snapshot;const a=args?.widgetAction;
 if(a!==null&&a!==undefined){try{check(a&&typeof a==='object'&&typeof a.id==='string','ACTION_ID');const req=decodeAction(a.id,ch);const result=store.transact(req,now);snapshot=store.read();check(snapshot.generation===result.generation,'READBACK_GENERATION');msg=result.status==='COMMITTED'?'已更新':result.status==='ALREADY_COMMITTED_RELOAD'?'已處理，請重新點擊':'操作狀態不明';}catch(e){msg='未確認成功｜'+String(e.message);try{snapshot=store.read()}catch(_){return {snapshot:null,message:msg+'；資料需確認'}}}return {snapshot,message:msg};}
 const health=store.health();if(!health.healthy||!health.compatible)return {snapshot:null,message:'資料安全停止｜'+(health.error||'DATA_COMPAT')};if(health.empty)return {snapshot:null,message:'請先開啟 MoneyWidget 設定'};
 try{const result=store.advance(now);snapshot=store.read();check(snapshot.generation===result.generation,'READBACK_GENERATION');return {snapshot,message:result.status==='CLOCK_ROLLBACK'?'時間異常，暫停操作':''};}catch(e){return {snapshot:null,message:'資料安全停止｜'+String(e.message)}}
}
const palette={background:'#101827',card:'#1D2B40',text:'#F3F7FF',muted:'#B1C2D8',blue:'#65ACFF',green:'#82E1B0',red:'#FFA2A2',track:'#34465E'};
function txt(stack,s,size,color=palette.text,scale=.72,bold=false){const t=stack.addText(String(s));t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);t.textColor=new Color(color);t.lineLimit=1;t.minimumScaleFactor=scale;return t}
function ring(stack,fill){const p=stack.addProgress(fill*100,{style:'circular',progressColor:new Color(palette.blue),trackColor:new Color(palette.track),thickness:5});p.size=new Size(40,40);return p}
function line(stack,fill){const p=stack.addProgress(fill*100,{style:'linear',progressColor:new Color(palette.blue),trackColor:new Color(palette.track),thickness:3});p.size=new Size(54,4);return p}
function render(snapshot,ch,message='',enabled=true){const w=new ListWidget();w.backgroundColor=new Color(palette.background);w.setPadding(7,8,7,8);w.spacing=0;
 if(!snapshot){const head=w.addStack();txt(head,'MoneyWidget'+(ch==='test'?' · 測試':''),16,palette.text,.7,true);w.addSpacer();const t=w.addText(message||'無法取得資料');t.textColor=new Color(palette.red);t.font=Font.systemFont(13);w.addSpacer();return w}
 const m=model(snapshot,ch),head=w.addStack();head.centerAlignContent();head.size=new Size(0,42);ring(head,m.fill);head.addSpacer(7);const info=head.addStack();info.layoutVertically();txt(info,'總剩餘'+(ch==='test'?' · 測試':''),11,palette.muted);txt(info,'$'+m.total,20,m.total.startsWith('-')?palette.red:palette.text,.60,true);if(message)txt(info,message,9,palette.red,.65);head.addSpacer();w.addSpacer(3);
 if(!m.rows.length){w.addSpacer();txt(w,'尚無預算項目，請開啟管理介面',12,palette.muted);w.addSpacer();return w}
 for(const i of m.rows){const r=w.addStack();r.layoutVertically();r.size=new Size(0,m.rowHeight);r.spacing=1;r.addSpacer();const top=r.addStack();top.centerAlignContent();txt(top,i.name,11,palette.text,.65,true);top.addSpacer();txt(top,'$'+i.balance,12,i.negative?palette.red:palette.text,.65,true);const bottom=r.addStack();bottom.centerAlignContent();bottom.spacing=2;line(bottom,i.fill);bottom.addSpacer(2);
   // First release accepts at most four configured buttons; never silently hide any.
   if(i.actions.length>4){txt(bottom,'快捷額過多，請編輯',10,palette.red);}
   else for(const a of i.actions){const b=bottom.addStack();b.centerAlignContent();b.setPadding(1,3,1,3);b.backgroundColor=new Color(palette.card);b.cornerRadius=5;b.size=new Size(0,21);b.addSpacer();txt(b,a.label,11,a.positive?palette.green:palette.red,.65,true);b.addSpacer();if(enabled){if(typeof b.setAction!=='function')throw Error('INTERACTIVE_WIDGET_UNSUPPORTED');b.setAction(a.label+' 元',{id:a.id})}}
   r.addSpacer();}
 return w;
}
// Native management: each modal commit is explicit. All fields validated by M01/M02.
function nativeDialog(){return {choose:async(title,message,choices,cancel='取消')=>{const a=new Alert();a.title=title;a.message=message;for(const c of choices)a.addAction(c);a.addCancelAction(cancel);return a.presentAlert()},fields:async(title,message,fields)=>{const a=new Alert();a.title=title;a.message=message;for(const [label,value] of fields)a.addTextField(label,value);a.addAction('儲存');a.addCancelAction('取消');const i=await a.presentAlert();return i===0?fields.map((_,k)=>a.textFieldValue(k)):null},notice:async(title,message)=>{const a=new Alert();a.title=title;a.message=message;a.addAction('確定');await a.presentAlert()}}}
async function manage(store,ch,dialog,clock=Date.now){const d=dialog,request=(snap,operation)=>({appId:APP,channel:ch,generation:snap.generation,operation});
 async function commit(snap,op){const a=store.transact(request(snap,op),clock());const b=store.read();check(a.generation===b.generation,'READBACK_GENERATION');await d.notice(a.status==='COMMITTED'?'已儲存':'已處理，請重新操作','權威資料已重新讀取');return b;}
 async function editRule(snap,i,old){const units=['day','week','month','year'];let k=await d.choose('入帳週期','選擇每 N 日／週／月／年',['日','週','月','年']);if(k<0)return;const unit=units[k];let reset=await d.choose('入帳前重置','每次到期時是否先重置此項餘額？',['保留餘額並累加','重置後入帳']);if(reset<0)return;const f=await d.fields(old?'編輯入帳規則':'新增入帳規則','日期 YYYY-MM-DD；月／年只接受 1–28 日。生效日不補登。',[['入帳金額',old?money(old.amount):''],['每 N 個週期',old?String(old.every):'1'],['起始日期',old?old.anchor:E.localDate(clock(),snap.state.timeZone)]]);if(!f)return;const rule=ruleFrom(f,unit,reset===1);await commit(snap,{type:old?'editRule':'addRule',itemId:i.id,...(old?{ruleId:old.id}:{}),rule});}
 async function rules(snap,i){const k=await d.choose('入帳規則',i.name,['新增入帳規則',...i.rules.map(ruleLabel)]);if(k<0)return;if(k===0)return editRule(snap,i,null);const old=i.rules[k-1];const a=await d.choose('規則操作',ruleLabel(old),['編輯','刪除']);if(a===0)return editRule(snap,i,old);if(a===1&&await d.choose('確認刪除規則','只停止未來入帳，不撤銷已入帳金額。',['刪除'])===0)await commit(snap,{type:'deleteRule',itemId:i.id,ruleId:old.id});}
 async function itemMenu(snap,i){const k=await d.choose(i.name,'餘額 $'+money(i.R),['編輯名稱與快捷額','管理入帳規則','向上排序','向下排序','刪除項目']);if(k<0)return;
 if(k===0){const f=await d.fields('編輯項目','快捷額：2–4 個，以逗號分隔，須有正負額。',[['名稱',i.name],['快捷額',i.shortcuts.map(a=>money(a.amount,true)).join(',')]]);if(!f)return;const a=parseShortcuts(f[1]),op={type:'editItem',itemId:i.id,name:f[0]};if(JSON.stringify(a)!==JSON.stringify(i.shortcuts.map(x=>x.amount)))op.shortcuts=a;await commit(snap,op)}
 if(k===1)return rules(snap,i);
 if(k===2||k===3){const ids=snap.state.items.map(x=>x.id),idx=ids.indexOf(i.id),to=idx+(k===2?-1:1);if(to<0||to>=ids.length){await d.notice('無法移動','已在邊界');return} [ids[idx],ids[to]]=[ids[to],ids[idx]];await commit(snap,{type:'reorder',ids});}
 if(k===4&&await d.choose('確認刪除',`將永久移除「${i.name}」的餘額、入帳規則及快捷額，不移轉餘額。`,['確認刪除'])===0)await commit(snap,{type:'deleteItem',itemId:i.id,confirmed:true});
 }
 // Explicit initialization, no widget render creates data.
 let h=store.health();if(!h.healthy){if(h.error==='RECOVERY_REQUIRED'&&await d.choose('交易中斷','僅可嘗試經驗證的前向復原，不還原舊資料。',['驗證並復原'])===0){store.recover();h=store.health()}if(!h.healthy){await d.notice('資料安全停止',h.error||'未知狀態');return}}
 check(h.compatible,'DATA_COMPAT');if(h.empty){if(await d.choose('首次設定','建立空白本機預算，不匯入未知舊資料。',['建立'])!==0)return;store.initialize({now:clock()})}
 for(;;){try{const advanced=store.advance(clock()),snap=store.read();if(advanced.status==='CLOCK_ROLLBACK'){await d.notice('時間異常','請校正時間後再操作');return}const items=snap.state.items,choices=[...(items.length<6?['新增預算項目']:[]),...items.map(i=>i.name+'　$'+money(i.R))];const k=await d.choose('MoneyWidget'+(ch==='test'?' · 測試':''),`總剩餘 $${money(snap.view.total.R)}｜${items.length}/6 項`,choices,'離開');if(k<0)return;
 if(items.length<6&&k===0){const f=await d.fields('新增預算項目','可於項目內新增多組入帳規則。快捷額 2–4 個，正負都要有。',[['名稱',''],['初始餘額','0'],['快捷額','-100,+100']]);if(f)await commit(snap,{type:'addItem',name:f[0],initial:E.parseMoney(f[1]),shortcuts:parseShortcuts(f[2])})}else await itemMenu(snap,items[k-(items.length<6?1:0)]);
 }catch(e){await d.notice('未確認成功',String(e.message)+'；請重新讀取後操作。');const h=store.health();if(!h.healthy){if(h.error==='RECOVERY_REQUIRED'&&await d.choose('交易中斷','僅嘗試經驗證的前向復原。',['驗證並復原'])===0){try{store.recover();await d.notice('已復原','已重新核對資料');continue}catch(e){await d.notice('安全停止',String(e.message))}}return}}}
}
function app(identity,filename){const describe=()=>({...identity,filename});function health(ctx){const i=describe();if(!ctx||ctx.component!==i.component||ctx.packageId!==i.packageId||ctx.channel!==i.channel||ctx.version!==i.version||ctx.buildCommit!==i.buildCommit||ctx.api!==i.api||ctx.filename!==i.filename||ctx.readOnly!==true||typeof ctx.nonce!=='string'||!ctx.nonce)return {...i,nonce:ctx?.nonce,healthy:false,compatible:false,error:'HEALTH_IDENTITY'};return {...i,nonce:ctx.nonce,...S.nativeHealth(ctx)}}
 async function run(context){check(context&&context.appId===APP&&context.channel===identity.channel&&typeof context.assertLock==='function','CONTEXT');context.assertLock();const cfg=context.config||{},args=context.args||{};
 if(cfg.runsInWidget){if(cfg.widgetFamily!=='large'){Script.setWidget(render(null,identity.channel,'僅支援大型 4×4 Widget'));return}try{const st=S.nativeStore(context,COMPAT),result=widgetPass(st,identity.channel,args,Date.now());context.assertLock();Script.setWidget(render(result.snapshot,identity.channel,result.message,!result.message.startsWith('時間異常')))}catch(e){Script.setWidget(render(null,identity.channel,'安全停止｜'+String(e.message)))}return}
 check(cfg.runsInApp===true&&args.widgetAction==null,'UNSUPPORTED_CONTEXT');try{await manage(S.nativeStore(context,COMPAT),identity.channel,nativeDialog())}catch(e){await nativeDialog().notice('安全停止',String(e.message))}}
 return Object.freeze({describe,health,run});}
module.exports=Object.freeze({money,actionId,decodeAction,parseShortcuts,ruleFrom,model,widgetPass,render,manage,app,COMPAT});

},
};
const cache=Object.create(null);
function load(id){if(!Object.prototype.hasOwnProperty.call(factories,id))throw Error('MODULE_UNKNOWN');if(!cache[id]){const m={exports:{}};cache[id]=m;factories[id](m,m.exports,load)}return cache[id].exports}
const identity=Object.freeze({component:'app',packageId:'moneywidget',channel:'__APP_CHANNEL__',version:'__APP_VERSION__',buildCommit:'__BUILD_COMMIT__',api:1});
outer.exports=load('./ui').app(identity,outer.filename);
})(module);

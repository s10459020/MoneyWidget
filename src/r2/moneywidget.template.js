'use strict';
// MoneyWidget R2 - M03 candidate, loaded by SAM only.
(function(outer){
const factories={
'./engine':function(module,exports,require){
'use strict';
// MoneyWidget R2 M01, deterministic business engine. No IO, UI or platform commits.
const VERSION='2.0.0', LIMIT=6, MAX_EVENTS=10000, DAY=86400000;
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
function create({timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone,now}={}){tzFormatter(timeZone);localDate(now,timeZone);return {schemaVersion:2,timeZone,nextId:1,lastTime:now,items:[],undo:null};}
function nextId(s,prefix){const n=s.nextId;need(positive(n),'ID_COUNTER');s.nextId=add(n,1);return prefix+n;}
function item(s,id){const v=s.items.find(x=>x.id===id);need(v,'ITEM_UNKNOWN');return v;}
function rule(i,id){const v=i.rules.find(x=>x.id===id);need(v,'RULE_UNKNOWN');return v;}
function name(x){need(typeof x==='string'&&x.trim().length>0,'NAME');return x.trim();}
function normalizeSlots(a){need(Array.isArray(a)&&a.length<=2&&Array.from(a).every(x=>x===null||safe(x)&&x<0),'SHORTCUTS_0_2_DEBIT');const v=Array.from(a);while(v.length&&v.at(-1)===null)v.pop();return v;}
function shortcutSlots(a){const slots=[null,null];for(const x of a)slots[x.slot-1]=x.amount;return normalizeSlots(slots);}
function shortcuts(s,a){return normalizeSlots(a).flatMap((x,k)=>x===null?[]:[{id:nextId(s,'a'),slot:k+1,amount:x}]);}
function spec(r){need(r&&['day','week','month','year'].includes(r.unit)&&positive(r.every)&&typeof r.resetBeforeCredit==='boolean','RULE');const p=parts(r.anchor);if(r.unit==='month'||r.unit==='year')need(p[2]<=28,'DAY_1_28');return {unit:r.unit,every:r.every,anchor:r.anchor,amount:amount(r.amount,'positive'),resetBeforeCredit:r.resetBeforeCredit};}
function occurrence(r,k){need(safe(k)&&k>=0,'OCCURRENCE');const [y,m,d]=parts(r.anchor);const n=k*r.every;need(safe(n),'PERIOD_OVERFLOW');if(r.unit==='month'||r.unit==='year'){const v=(y-1)*12+m-1+n*(r.unit==='year'?12:1);if(!safe(v)||v>=9999*12)return null;return dateText(Math.floor(v/12)+1,v%12+1,d);}const step=n*(r.unit==='week'?7:1);if(!safe(step)||step>3660000)return null;const t=new Date(date(y,m,d).getTime()+step*DAY);if(!Number.isFinite(t.getTime())||t.getUTCFullYear()>9999)return null;return dateText(t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate());}
function firstAfter(r,cutoff){if(r.anchor>cutoff)return 0;const [y,m,d]=parts(r.anchor),[Y,M,D]=parts(cutoff);let units;if(r.unit==='month')units=(Y-y)*12+M-m;else if(r.unit==='year')units=Y-y;else units=Math.floor((date(Y,M,D)-date(y,m,d))/DAY/(r.unit==='week'?7:1));let k=Math.max(0,Math.floor(units/r.every));let v=occurrence(r,k);while(v!==null&&v<=cutoff){k=add(k,1);v=occurrence(r,k);}return k;}
function newRule(s,i,r,now,old){const v=spec(r);const rev=old?add(old.revision,1):1;return {...v,id:old?old.id:nextId(s,'r'),revision:rev,effectiveAt:now,nextOccurrence:firstAfter(v,localDate(now,s.timeZone))};}
function ratio(R,B){amount(R);need(safe(B)&&B>=0,'BASELINE');const raw=B===0?null:R/B;return {R,B,ratio:raw,fill:B===0?(R>0?1:0):Math.max(0,Math.min(1,raw))};}
function totals(s){let R=0,B=0;for(const i of s.items){R=add(R,i.R);B=add(B,i.B);}return ratio(R,B);}
function validate(s){need(s&&s.schemaVersion===2&&positive(s.nextId)&&safe(s.lastTime)&&Array.isArray(s.items)&&s.items.length<=LIMIT,'STATE');localDate(s.lastTime,s.timeZone);const seen=new Set();function id(x,p){need(typeof x==='string'&&new RegExp('^'+p+'[1-9]\\d*$').test(x)&&positive(Number(x.slice(1)))&&Number(x.slice(1))<s.nextId&&!seen.has(x),'ID');seen.add(x);}
 for(const i of s.items){id(i.id,'i');name(i.name);amount(i.R);need(safe(i.B)&&i.B>=0&&positive(i.revision)&&Array.isArray(i.rules)&&Array.isArray(i.shortcuts),'ITEM_STATE');need(i.shortcuts.length<=2,'SHORTCUTS_0_2_DEBIT');let prevSlot=0;for(const a of i.shortcuts){id(a.id,'a');need(safe(a.amount)&&a.amount<0&&Number.isInteger(a.slot)&&a.slot>prevSlot&&a.slot<=2,'SHORTCUTS_0_2_DEBIT');prevSlot=a.slot;}need(!Object.prototype.hasOwnProperty.call(i,'undo'),'PER_ITEM_UNDO');for(const r of i.rules){id(r.id,'r');spec(r);need(positive(r.revision)&&safe(r.effectiveAt)&&r.effectiveAt<=s.lastTime&&safe(r.nextOccurrence)&&r.nextOccurrence===firstAfter(r,localDate(s.lastTime,s.timeZone)),'RULE_STATE');}}
 if(s.undo!==null){need(s.undo&&positive(s.undo.amount)&&Object.keys(s.undo).sort().join('|')==='amount|id|itemId'&&s.items.some(i=>i.id===s.undo.itemId),'UNDO_STATE');id(s.undo.id,'u');}
 totals(s);return s;}
// Gather due events from the committed cursor; group same item and local date.
// A skipped midnight is due on the first observed date at or beyond its nominal date.
function settleIn(s,now){localDate(now,s.timeZone);if(now<s.lastTime)return [];
 const today=localDate(now,s.timeZone),events=[];
 for(const i of s.items)for(const r of i.rules){let k=r.nextOccurrence;for(;;){const d=occurrence(r,k);if(d===null||d>today)break;need(events.length<MAX_EVENTS,'CATCHUP_LIMIT');events.push({itemId:i.id,ruleId:r.id,revision:r.revision,occurrence:k,date:d,amount:r.amount,reset:r.resetBeforeCredit,id:[i.id,r.id,r.revision,k].join('/')});k=add(k,1);}}
 events.sort((a,b)=>a.date.localeCompare(b.date)||a.itemId.localeCompare(b.itemId)||a.ruleId.localeCompare(b.ruleId));
 for(let k=0;k<events.length;){let j=k+1;while(j<events.length&&events[j].date===events[k].date&&events[j].itemId===events[k].itemId)j++;const group=events.slice(k,j),i=item(s,group[0].itemId);let sum=0;for(const e of group)sum=add(sum,e.amount);i.R=add(group.some(e=>e.reset)?0:i.R,sum);i.B=Math.max(0,i.R);if(s.undo?.itemId===i.id)s.undo=null;for(const e of group){const r=rule(i,e.ruleId);need(r.revision===e.revision&&r.nextOccurrence===e.occurrence,'CURSOR');r.nextOccurrence=add(r.nextOccurrence,1);}totals(s);k=j;}
 s.lastTime=now;return events;}
function settle(state,now){validate(state);const s=copy(state),events=settleIn(s,now);validate(s);return {state:s,events};}
// Pure transaction: any failure discards the clone, including due credits.
// M02 must persist the returned state and event cursor in one safe commit.
function apply(state,now,op){validate(state);need(op&&typeof op.type==='string','OP');need(safe(now)&&now>=state.lastTime,'CLOCK_ROLLBACK');const s=copy(state),events=settleIn(s,now);let i,r,resultId=null;
 switch(op.type){
 case 'addItem': {need(s.items.length<LIMIT,'ITEM_LIMIT');const R=amount(op.initial??0);i={id:nextId(s,'i'),name:name(op.name),R,B:Math.max(0,R),revision:1,shortcuts:shortcuts(s,op.shortcuts??[]),rules:[]};need(op.rules===undefined||Array.isArray(op.rules),'RULES');for(const x of op.rules??[])i.rules.push(newRule(s,i,x,now));s.items.push(i);resultId=i.id;break;}
 case 'editItem': i=item(s,op.itemId);if(op.name!==undefined)i.name=name(op.name);if(op.balance!==undefined){const b=amount(op.balance);if(b!==i.R){i.R=b;if(s.undo?.itemId===i.id)s.undo=null;}}if(op.shortcuts!==undefined){const slots=normalizeSlots(op.shortcuts);if(JSON.stringify(slots)!==JSON.stringify(shortcutSlots(i.shortcuts))){i.shortcuts=shortcuts(s,op.shortcuts);i.revision=add(i.revision,1);}}break;
 case 'reorder': need(Array.isArray(op.ids)&&op.ids.length===s.items.length&&new Set(op.ids).size===op.ids.length,'ORDER');s.items=op.ids.map(id=>item(s,id));break;
 case 'deleteItem': i=item(s,op.itemId);need(op.confirmed===true,'DELETE_CONFIRM');s.items=s.items.filter(x=>x.id!==i.id);if(s.undo?.itemId===i.id)s.undo=null;break;
 case 'adjust': i=item(s,op.itemId);i.R=add(i.R,amount(op.amount,'nonzero'));if(s.undo?.itemId===i.id)s.undo=null;break;
 case 'action': i=item(s,op.itemId);need(op.revision===i.revision,'STALE_ACTION');{const a=i.shortcuts.find(x=>x.id===op.actionId);need(a,'ACTION_UNKNOWN');i.R=add(i.R,a.amount);s.undo={id:nextId(s,'u'),itemId:i.id,amount:-a.amount};}break;
 case 'undo': i=item(s,op.itemId);need(op.revision===i.revision,'STALE_ACTION');need(s.undo&&s.undo.itemId===i.id&&s.undo.id===op.undoId,'UNDO_UNAVAILABLE');i.R=add(i.R,s.undo.amount);s.undo=null;break;
 case 'addRule': i=item(s,op.itemId);r=newRule(s,i,op.rule,now);i.rules.push(r);resultId=r.id;break;
 case 'editRule': i=item(s,op.itemId);r=rule(i,op.ruleId);i.rules[i.rules.indexOf(r)]=newRule(s,i,op.rule,now,r);break;
 case 'deleteRule': i=item(s,op.itemId);r=rule(i,op.ruleId);i.rules=i.rules.filter(x=>x!==r);break;
 default: fail('OP_UNKNOWN');
 }
 validate(s);return {state:s,events,resultId};}
function view(s){validate(s);return {items:s.items.map(i=>({id:i.id,name:i.name,revision:i.revision,shortcuts:copy(i.shortcuts),...ratio(i.R,i.B)})),total:totals(s),undo:copy(s.undo)};}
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
// M02 storage format 2. No network or runtime dependency besides injected local IO.
const E=require('./engine'), sha256=require('./hash');
const VERSION='2.0.0', SCHEMA=2, APP='moneywidget', FILE={state:'state.json',backup:'backup.json',pending:'transaction.json'};
const need=(v,m)=>{if(!v)throw Error(m)}, safe=Number.isSafeInteger, pos=n=>safe(n)&&n>0, clone=x=>JSON.parse(JSON.stringify(x));
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===k.slice().sort().join('|');
const chan=x=>x==='official'||x==='test';
function utf8(s){const a=[];for(const c of s){let n=c.codePointAt(0);if(n<128)a.push(n);else if(n<2048)a.push(192|n>>6,128|n&63);else if(n<65536)a.push(224|n>>12,128|n>>6&63,128|n&63);else a.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|n&63)}return a}
function canonical(x){if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);if(typeof x==='number'){need(safe(x),'NONINTEGER');return JSON.stringify(x)}if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';need(x&&typeof x==='object','INVALID_JSON');return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}'}
const digest=x=>sha256(utf8(canonical(x)));
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function seal(body){return {body,sha256:digest(body)}}
function unseal(x){need(keys(x,['body','sha256'])&&hex(x.sha256)&&digest(x.body)===x.sha256,'INTEGRITY');return x.body}
function split(s){E.validate(s);return {settings:{timeZone:s.timeZone,nextId:s.nextId,items:s.items.map(i=>({id:i.id,name:i.name,revision:i.revision,shortcuts:clone(i.shortcuts),rules:i.rules.map(({nextOccurrence,...r})=>r)}))},dynamic:{lastTime:s.lastTime,undo:clone(s.undo),items:s.items.map(i=>({id:i.id,R:i.R,B:i.B,cursors:i.rules.map(r=>({id:r.id,revision:r.revision,nextOccurrence:r.nextOccurrence}))}))}}}
function join(settings,dynamic){need(keys(settings,['timeZone','nextId','items'])&&keys(dynamic,['lastTime','undo','items'])&&Array.isArray(settings.items)&&Array.isArray(dynamic.items)&&settings.items.length===dynamic.items.length,'STATE_SHAPE');const items=settings.items.map((i,k)=>{const d=dynamic.items[k];need(keys(i,['id','name','revision','shortcuts','rules'])&&keys(d,['id','R','B','cursors'])&&d.id===i.id&&Array.isArray(i.rules)&&Array.isArray(i.shortcuts)&&Array.isArray(d.cursors)&&i.rules.length===d.cursors.length,'ITEM_SHAPE');need(i.shortcuts.every(a=>keys(a,['id','slot','amount'])),'SHORTCUT_SHAPE');return {...i,R:d.R,B:d.B,rules:i.rules.map((r,j)=>{const c=d.cursors[j];need(keys(r,['id','revision','effectiveAt','unit','every','anchor','amount','resetBeforeCredit'])&&keys(c,['id','revision','nextOccurrence'])&&c.id===r.id&&c.revision===r.revision,'CURSOR_SHAPE');return {...r,nextOccurrence:c.nextOccurrence}})}});return E.validate({schemaVersion:2,timeZone:settings.timeZone,nextId:settings.nextId,lastTime:dynamic.lastTime,undo:dynamic.undo,items})}
function envelope(s,ch,gen,prev,receipt){return seal({schema:'mw-local/v2',schemaVersion:SCHEMA,appId:APP,channel:ch,generation:gen,previous:prev,...split(s),receipt})}
function decode(x,ch){const b=unseal(x);need(keys(b,['schema','schemaVersion','appId','channel','generation','previous','settings','dynamic','receipt'])&&b.schema==='mw-local/v2'&&b.schemaVersion===2,'UNSUPPORTED_SCHEMA');need(b.appId===APP&&b.channel===ch&&pos(b.generation),'OWNER');need(b.generation===1?b.previous===null:hex(b.previous),'LINEAGE');const r=b.receipt;if(r!==null){need(keys(r,['base','request','resultId'])&&pos(r.base)&&r.base===b.generation-1&&hex(r.request)&&(r.resultId===null||typeof r.resultId==='string'),'RECEIPT')}return {x,b,state:join(b.settings,b.dynamic)}}
function journal(from,next){return seal({schema:'mw-transaction/v2',from:from?from.x.sha256:null,next:next.x})}
function readJournal(x,ch){const b=unseal(x);need(keys(b,['schema','from','next'])&&b.schema==='mw-transaction/v2'&&(b.from===null||hex(b.from)),'TRANSACTION');const next=decode(b.next,ch);need(next.b.previous===b.from&&(b.from===null)===(next.b.generation===1),'TRANSACTION_LINEAGE');return {from:b.from,next}}
function compatible(version,range){return version===SCHEMA&&!!range&&pos(range.readMin)&&pos(range.readMax)&&pos(range.write)&&range.readMin===SCHEMA&&range.readMax===SCHEMA&&range.write===SCHEMA}
function store(io,{channel,assertLock,compat={readMin:2,readMax:2,write:2}}){need(chan(channel),'CHANNEL');const lock=()=>{need(typeof assertLock==='function','LOCK_REQUIRED');assertLock()};const known=Object.values(FILE);let busy=false;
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
 function initialize({now,timeZone,imported}={}){return exclusive(()=>{const c=inspect();if(c)return output(c,'EXISTING');need(compatible(SCHEMA,compat),'DATA_COMPAT');return output(commit(null,decode(envelope(imported===undefined?E.create({now,timeZone}):E.validate(clone(imported)),channel,1,null,null),channel)),'INITIALIZED')})}
 function read(){return exclusive(()=>{const c=inspect();need(c,'NOT_INITIALIZED');return output(c,'READ')})}
 function health(){try{const c=inspect();return {healthy:true,compatible:compatible(c?.b.schemaVersion??SCHEMA,compat),empty:c===null}}catch(e){return {healthy:false,compatible:false,error:String(e.message)}}}
 function advance(now){return exclusive(()=>{const c=inspect();need(c,'NOT_INITIALIZED');const s=c.state;need(safe(now),'TIME');if(now<s.lastTime)return output(c,'CLOCK_ROLLBACK');if(E.localDate(now,s.timeZone)===E.localDate(s.lastTime,s.timeZone))return output(c,'UNCHANGED');const a=E.settle(s,now);const n=decode(envelope(a.state,channel,c.b.generation+1,c.x.sha256,null),channel);return output(commit(c,n),'SETTLED')})}
 function transact(request,now){return exclusive(()=>{const c=inspect();need(c,'NOT_INITIALIZED');need(keys(request,['appId','channel','generation','operation'])&&request.appId===APP&&request.channel===channel&&pos(request.generation),'REQUEST');const op=request.operation;need(op&&['addItem','editItem','reorder','deleteItem','adjust','action','undo','addRule','editRule','deleteRule'].includes(op.type),'OP');if(op.type==='action')need(keys(op,['type','itemId','actionId','revision']),'ACTION_FIELDS');if(op.type==='undo')need(keys(op,['type','itemId','undoId','revision']),'ACTION_FIELDS');const req=digest(request);const r=c.b.receipt;if(r&&r.base===request.generation&&r.request===req)return output(c,'ALREADY_COMMITTED_RELOAD',r.resultId);need(request.generation===c.b.generation,'STALE_GENERATION');const a=E.apply(c.state,now,op);const n=decode(envelope(a.state,channel,c.b.generation+1,c.x.sha256,{base:c.b.generation,request:req,resultId:a.resultId}),channel);return output(commit(c,n),'COMMITTED',a.resultId)})}
 function recover(){return exclusive(()=>{list();if(!exists(FILE.pending)){const c=inspect();need(c,'NOT_INITIALIZED');return output(c,'NO_RECOVERY')}const j=readJournal(parse(FILE.pending),channel),n=j.next;need(compatible(n.b.schemaVersion,compat),'DATA_COMPAT');let c=null,b=null;try{if(exists(FILE.state))c=get(FILE.state)}catch(_){}try{if(exists(FILE.backup))b=get(FILE.backup)}catch(_){}
 if(j.from===null){need(!exists(FILE.backup)&&(!c||c.x.sha256===n.x.sha256),'RECOVERY_CONFLICT');return output(finish(null,n),'RECOVERED_FORWARD')}
 const predecessor=x=>x&&x.x.sha256===j.from&&x.b.generation===n.b.generation-1;
 if(c&&c.x.sha256===n.x.sha256){need(predecessor(b),'RECOVERY_BACKUP');return output(finish(b,n),'RECOVERED_FORWARD')}
 if(c){need(predecessor(c),'RECOVERY_CONFLICT');if(b)need(b.x.sha256===c.x.sha256||b.x.sha256===c.b.previous&&b.b.generation===c.b.generation-1,'RECOVERY_BACKUP_CONFLICT');return output(finish(c,n),'RECOVERED_FORWARD')}
 need(predecessor(b),'RECOVERY_UNPROVEN');return output(finish(b,n),'RECOVERED_FORWARD')})}
 return Object.freeze({initialize,read,health,advance,transact,recover})
}
// The v2 runtime never interprets legacy bytes as active state. A verified, read-only
// one-time import creates a new namespace; old files are not moved, changed or removed.
const LEGACY=['state.json','backup.json','transaction.json'], START='schema2-start.json', DONE='schema2-ready.json', DIR='v2';
function legacyState(io,ch){
 need(io.exists('state.json')&&!io.exists('transaction.json'),'LEGACY_PENDING_OR_MISSING');
 function readOld(n){const b=unseal(JSON.parse(io.read(n)));need(keys(b,['schema','schemaVersion','appId','channel','generation','previous','settings','dynamic','receipt'])&&b.schema==='mw-local/v1'&&b.schemaVersion===1&&b.appId===APP&&b.channel===ch&&pos(b.generation),'LEGACY_IDENTITY');need(b.generation===1?b.previous===null:hex(b.previous),'LEGACY_LINEAGE');if(b.receipt!==null)need(keys(b.receipt,['base','request','resultId'])&&b.receipt.base===b.generation-1&&hex(b.receipt.request)&&(b.receipt.resultId===null||typeof b.receipt.resultId==='string'),'LEGACY_RECEIPT');
  const a=clone(b.settings),d=clone(b.dynamic);need(keys(a,['timeZone','nextId','items'])&&keys(d,['lastTime','items'])&&Array.isArray(a.items)&&Array.isArray(d.items)&&a.items.length===d.items.length,'LEGACY_SHAPE');
  const all=new Set();const checkId=(id,p)=>{need(typeof id==='string'&&new RegExp('^'+p+'[1-9]\\d*$').test(id)&&pos(Number(id.slice(1)))&&Number(id.slice(1))<a.nextId&&!all.has(id),'LEGACY_ID');all.add(id)};
  for(let k=0;k<a.items.length;k++){const i=a.items[k],v=d.items[k];need(keys(i,['id','name','revision','shortcuts','rules'])&&keys(v,['id','R','B','cursors'])&&i.id===v.id&&Array.isArray(i.shortcuts)&&i.shortcuts.length>=2&&i.shortcuts.length<=4&&i.shortcuts.some(x=>x.amount>0)&&i.shortcuts.some(x=>x.amount<0)&&Array.isArray(i.rules),'LEGACY_SHAPE');checkId(i.id,'i');for(const x of i.shortcuts){need(keys(x,['id','amount'])&&safe(x.amount)&&x.amount!==0,'LEGACY_SHORTCUT');checkId(x.id,'a')}for(const r of i.rules)checkId(r.id,'r');const negatives=i.shortcuts.filter(x=>x.amount<0);need(negatives.length<=2,'LEGACY_SELECT_DEBITS_REQUIRED');need(pos(i.revision)&&safe(i.revision+1),'LEGACY_REVISION');i.shortcuts=negatives.map((x,k)=>({...x,slot:k+1}));i.revision++;}
  return {body:b,state:join(a,{...d,undo:null}),hash:digest(b)};
 }
 const c=readOld('state.json');if(c.body.generation===1)need(!io.exists('backup.json'),'LEGACY_LINEAGE');else{need(io.exists('backup.json'),'LEGACY_LINEAGE');const b=readOld('backup.json');need(b.hash===c.body.previous&&b.body.generation===c.body.generation-1,'LEGACY_LINEAGE');}
 return {state:c.state,hash:c.hash};
}
function nativeStore(context,compat={readMin:2,readMax:2,write:2}){
 need(context&&context.appId===APP&&chan(context.channel),'CONTEXT');const fm=FileManager.local(),j=(a,b)=>fm.joinPath(a,b),slot=j(j(j(j(fm.documentsDirectory(),'SAM-R2'),context.channel),'apps'),APP),root=j(slot,'data'),dir=j(root,DIR),mark=j(root,START),done=j(root,DONE),ch=context.channel;need(context.dataRoot===root&&fm.fileExists(slot)&&fm.isDirectory(slot)&&fm.fileExists(root)&&fm.isDirectory(root),'ROOT');const o=JSON.parse(fm.readString(j(slot,'owner.json')));need(keys(o,['schema','channel','appId'])&&o.schema==='sam-r2-owner/v1'&&o.channel===ch&&o.appId===APP,'OWNER');
 const lock=()=>{need(typeof context.assertLock==='function','LOCK_REQUIRED');context.assertLock()};
 const ioAt=(base,allowed)=>{const p=n=>{need(allowed.includes(n),'FILE');return j(base,n)};return {list:()=>fm.fileExists(base)?fm.listContents(base):[],exists:n=>fm.fileExists(p(n)),read:n=>{need(!fm.isDirectory(p(n)),'FILE_TYPE');return fm.readString(p(n))},write:(n,s)=>{lock();need(fm.isDirectory(base),'ROOT');fm.writeString(p(n),s)},remove:n=>{lock();need(!fm.isDirectory(p(n)),'FILE_TYPE');fm.remove(p(n))}}};
 const old=ioAt(root,LEGACY),io=ioAt(dir,Object.values(FILE)),active=store(io,{channel:ch,compat,assertLock:context.assertLock});
 function initial(m){const names=fm.listContents(root);let imported;if(m.source!==null){const l=legacyState(old,ch);need(l.hash===m.source,'MIGRATION_SOURCE_CHANGED');imported=l.state}else need(!names.some(n=>LEGACY.includes(n)),'UNEXPECTED_LEGACY');const state=imported??E.create({now:m.now,timeZone:m.timeZone});need(envelope(state,ch,1,null,null).sha256===m.initial,'INITIAL_INTENT_CHANGED');return state}
 function marker(p){need(!fm.isDirectory(p),'MARKER_TYPE');return unseal(JSON.parse(fm.readString(p)))}
 function status(){need(compatible(2,compat),'DATA_COMPAT');const names=fm.listContents(root);need(names.every(n=>[...LEGACY,START,DONE,DIR].includes(n)),'UNKNOWN_DATA');
  if(fm.fileExists(mark)){const m=marker(mark);need(keys(m,['schema','appId','channel','source','now','timeZone','initial'])&&m.schema==='mw-schema2-start/v2'&&m.appId===APP&&m.channel===ch&&(m.source===null||hex(m.source))&&safe(m.now)&&typeof m.timeZone==='string'&&hex(m.initial),'START_MARKER');
   if(fm.fileExists(done)){const d=marker(done);need(keys(d,['schema','intent'])&&d.schema==='mw-schema2-ready/v1'&&d.intent===digest(m),'READY_MARKER');need(fm.fileExists(dir)&&fm.isDirectory(dir)&&fm.listContents(dir).length>0,'V2_INITIALIZATION_INTERRUPTED');return {mode:'active',health:active.health()};}
   const state=initial(m);if(fm.fileExists(dir)){need(fm.isDirectory(dir),'ROOT');const ns=fm.listContents(dir);need(ns.every(n=>[FILE.state,FILE.pending].includes(n)),'INITIALIZATION_CONFLICT');if(io.exists(FILE.state)){const c=decode(JSON.parse(io.read(FILE.state)),ch);need(c.x.sha256===m.initial&&c.b.generation===1,'INITIALIZATION_CONFLICT')}if(io.exists(FILE.pending)){const j=readJournal(JSON.parse(io.read(FILE.pending)),ch);need(j.from===null&&j.next.x.sha256===m.initial,'INITIALIZATION_CONFLICT')}}
   return {mode:'resume',m,state,health:{healthy:true,compatible:true,empty:m.source===null,migrationRequired:m.source!==null,resumeRequired:true}};
  }
  need(!fm.fileExists(dir)&&!fm.fileExists(done),'UNMARKED_V2');if(names.length){const l=legacyState(old,ch);return {mode:'legacy',legacy:l,health:{healthy:true,compatible:true,empty:false,migrationRequired:true}};}return {mode:'fresh',health:{healthy:true,compatible:true,empty:true}};
 }
 function health(){try{return status().health}catch(e){return {healthy:false,compatible:false,error:String(e.message)}}}
 function writeMarker(p,m){lock();need(!fm.fileExists(p),'MARKER_EXISTS');const x=seal(m);fm.writeString(p,canonical(x));lock();need(canonical(JSON.parse(fm.readString(p)))===canonical(x),'MARKER_READBACK')}
 function prepare({now,migrate=false,timeZone}={}){lock();let x=status();if(x.mode==='active'){need(x.health.healthy&&x.health.compatible,'DATA_HEALTH_STOP');return active.read()}need(!!x.health.migrationRequired===migrate,'MIGRATION_CONFIRM_REQUIRED');if(x.mode!=='resume'){const state=x.legacy?.state??E.create({now,timeZone});const m={schema:'mw-schema2-start/v2',appId:APP,channel:ch,source:x.legacy?.hash??null,now:state.lastTime,timeZone:state.timeZone,initial:envelope(state,ch,1,null,null).sha256};writeMarker(mark,m);x=status()}
  if(!fm.fileExists(dir)){lock();fm.createDirectory(dir,false);lock()}const v=io.exists(FILE.pending)?active.recover():active.initialize({imported:x.state});lock();need(v.generation===1&&decode(JSON.parse(io.read(FILE.state)),ch).x.sha256===x.m.initial,'INITIAL_READBACK');writeMarker(done,{schema:'mw-schema2-ready/v1',intent:digest(x.m)});return active.read();}
 function use(method){return (...args)=>{lock();const x=status();need(x.mode==='active','INITIALIZATION_REQUIRED');return active[method](...args)}}
 return Object.freeze({health,prepare,read:use('read'),advance:use('advance'),transact:use('transact'),recover:use('recover')});
}
function nativeHealth(ctx){try{need(ctx&&ctx.component==='app'&&ctx.packageId===APP&&ctx.api===1&&ctx.readOnly===true,'HEALTH_CONTEXT');return nativeStore({appId:ctx.packageId,channel:ctx.channel,dataRoot:ctx.dataRoot},ctx.compat??{readMin:2,readMax:2,write:2}).health()}catch(e){return {healthy:false,compatible:false,error:String(e.message)}}}
module.exports=Object.freeze({VERSION,SCHEMA,FILE,store,nativeStore,nativeHealth,legacyState,canonical,digest,compatible});

},
'./gui':function(module,exports,require){
'use strict';
const E=require('./engine');
const check=(v,m)=>{if(!v)throw Error(m)};
const money=n=>{check(Number.isSafeInteger(n),'MONEY');let s=String(Math.abs(n)).padStart(3,'0');return (n<0?'-':'')+s.slice(0,-2)+(s.endsWith('00')?'':'.'+s.slice(-2))};
function debitFields(a){check(Array.isArray(a)&&a.length===2&&a.every(x=>typeof x==='string'),'DEBIT_FIELDS');const slots=a.map(x=>{if(x.trim()==='')return null;const n=E.parseMoney(x.trim());check(n>0,'DEBIT_POSITIVE');return -n});while(slots.length&&slots.at(-1)===null)slots.pop();return slots}
function ruleFields(f){check(f&&['day','week','month','year'].includes(f.unit)&&typeof f.every==='string'&&/^[1-9]\d*$/.test(f.every)&&Number.isSafeInteger(Number(f.every))&&typeof f.reset==='boolean','RULE_FIELDS');const amount=E.parseMoney(f.amount.trim());check(amount>0,'CREDIT_AMOUNT');const rule={amount,unit:f.unit,every:Number(f.every),anchor:f.anchor,resetBeforeCredit:f.reset};check(E.occurrence(rule,0)!==null,'RULE_DATE');if(['month','year'].includes(rule.unit))check(Number(rule.anchor.slice(-2))<=28,'DAY_1_28');return rule}
function operation(message,snap){check(message&&message.generation===snap.generation,'STALE_FORM');const f=message.fields||{},i=snap.state.items.find(x=>x.id===message.itemId);switch(message.kind){
 case 'addItem':return {type:'addItem',name:f.name,initial:E.parseMoney(f.balance.trim()),shortcuts:debitFields(f.debits)};
 case 'editItem':check(i,'ITEM_UNKNOWN');return {type:'editItem',itemId:i.id,name:f.name,balance:E.parseMoney(f.balance.trim()),shortcuts:debitFields(f.debits)};
 case 'reorder':{check(i&&[1,-1].includes(f.delta),'ORDER');const ids=snap.state.items.map(x=>x.id),a=ids.indexOf(i.id),b=a+f.delta;check(b>=0&&b<ids.length,'ORDER');[ids[a],ids[b]]=[ids[b],ids[a]];return {type:'reorder',ids}}
 case 'deleteItem':check(i&&f.confirmed===true,'DELETE_CONFIRM');return {type:'deleteItem',itemId:i.id,confirmed:true};
 case 'addRule':check(i,'ITEM_UNKNOWN');return {type:'addRule',itemId:i.id,rule:ruleFields(f)};
 case 'editRule':check(i&&i.rules.some(r=>r.id===message.ruleId),'RULE_UNKNOWN');return {type:'editRule',itemId:i.id,ruleId:message.ruleId,rule:ruleFields(f)};
 case 'deleteRule':check(i&&i.rules.some(r=>r.id===message.ruleId)&&f.confirmed===true,'DELETE_CONFIRM');return {type:'deleteRule',itemId:i.id,ruleId:message.ruleId};
 default:throw Error('GUI_OPERATION');}}
// Explicit allow-list bridge. The HTML is wholly local, with no remote resources or scripts.
function page(snapshot,channel){const json=JSON.stringify({snapshot,channel}).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; connect-src 'none'"><title>MoneyWidget</title><style>
:root{color-scheme:light dark;--bg:#f2f4f8;--card:#fff;--fg:#182438;--muted:#607188;--line:#dde3ec;--blue:#2063b7;--danger:#a22d39}@media(prefers-color-scheme:dark){:root{--bg:#101827;--card:#1d2b40;--fg:#f3f7ff;--muted:#b1c2d8;--line:#34465e;--blue:#8bc3ff;--danger:#ffa2a2}}*{box-sizing:border-box}body{margin:0;padding:env(safe-area-inset-top) 16px 24px;background:var(--bg);color:var(--fg);font:16px -apple-system,BlinkMacSystemFont,sans-serif}header{padding:16px 0 10px}h1{font-size:26px;margin:0}h2{font-size:20px;margin:16px 0 8px}p{margin:6px 0}small,.muted,label{color:var(--muted)}.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin:10px 0}.total{font-size:32px;font-weight:700;font-variant-numeric:tabular-nums}.row{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap}.row strong{overflow-wrap:anywhere}.buttons{display:flex;gap:8px;flex-wrap:wrap}button,input,select{font:inherit;color:var(--fg);border:1px solid var(--line);border-radius:10px;background:var(--card);padding:11px;min-height:44px}button{cursor:pointer}button.primary{background:#2063b7;color:white;border-color:#2063b7}button.danger{color:var(--danger)}button:disabled{opacity:.48}label{display:block;margin:12px 0 5px}input:not([type=checkbox]),select{width:100%}input[type=checkbox]{min-height:0;width:20px;height:20px;vertical-align:middle}nav{position:sticky;bottom:0;padding:10px 0;background:var(--bg);display:flex;gap:8px;justify-content:space-between}nav button{flex:1}.error{color:var(--danger);overflow-wrap:anywhere}.hint{font-size:13px;line-height:1.4}.number{font-variant-numeric:tabular-nums}dialog{color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:16px;max-width:90%;padding:18px}dialog::backdrop{background:#0008}
</style></head><body><header><h1>MoneyWidget</h1><small id="channel"></small></header><div id="notice" role="status" aria-live="polite"></div><main id="main"></main><script>
'use strict';const initial=${json};let snap=initial.snapshot, pending=false, handler=null, queued=null;const main=document.getElementById('main'),notice=document.getElementById('notice');document.getElementById('channel').textContent=initial.channel==='test'?'測試環境':'正式環境';
const node=(tag,t,cls)=>{const x=document.createElement(tag);if(t!==undefined)x.textContent=t;if(cls)x.className=cls;return x};function add(p,...xs){p.append(...xs);return p}function clear(){main.replaceChildren()}function fmt(n){let s=String(Math.abs(n)).padStart(3,'0');return(n<0?'-':'')+s.slice(0,-2)+(s.endsWith('00')?'':'.'+s.slice(-2))}const item=id=>snap.state.items.find(x=>x.id===id);
function btn(label,fn,cls='',disabled=false){const x=node('button',label,cls);x.type='button';x.disabled=disabled;x.onclick=()=>{if(!pending)fn()};return x}function card(){return node('section',undefined,'card')}function message(kind,fields={},itemId,ruleId){if(pending)return;pending=true;notice.textContent='處理中…';const m={kind,fields,generation:snap.generation,itemId,ruleId};if(handler){const h=handler;handler=null;h(m)}else queued=m;}
window.mwTake=cb=>{if(queued){const m=queued;queued=null;cb(m)}else handler=cb};window.mwResult=r=>{pending=false;if(r.snapshot)snap=r.snapshot;notice.className=r.ok?'muted':'error';notice.textContent=r.message||'';home()};
function home(){clear();const t=card();add(t,node('small','總剩餘預算'),node('div','$'+fmt(snap.view.total.R),'total'),node('small',snap.state.items.length+'/6 項'));main.append(t);for(const [index,i] of snap.state.items.entries()){const c=card(),r=node('div',undefined,'row');add(r,node('strong',i.name),node('strong','$'+fmt(i.R),'number'));const b=node('div',undefined,'buttons');add(b,btn('編輯',()=>edit(i.id),'primary'),btn('↑',()=>message('reorder',{delta:-1},i.id),'',index===0),btn('↓',()=>message('reorder',{delta:1},i.id),'',index===snap.state.items.length-1));add(c,r,node('p','入帳規則 '+i.rules.length+' 組｜扣款 '+i.shortcuts.map(a=>fmt(-a.amount)).join(' / '),'hint'),b);main.append(c)}main.append(btn('＋ 新增預算項目',()=>edit(null),'primary',snap.state.items.length>=6));main.append(btn('重新讀取',()=>message('refresh')))}
function ask(text,yes){const d=node('dialog'),p=node('p',text),b=node('div',undefined,'buttons');add(b,btn('取消',()=>{d.close();d.remove()}),btn('確認',()=>{d.close();d.remove();yes()},'danger'));add(d,p,b);document.body.append(d);d.addEventListener('cancel',()=>d.remove(),{once:true});d.showModal()}
function field(p,label,value,type='text'){const id='f'+Math.random().toString(36).slice(2),l=node('label',label),x=node('input');l.htmlFor=id;x.id=id;x.type=type;x.value=value;x.autocomplete='off';if(type==='text'&&label.includes('金額')||label.includes('餘額')||label.includes('扣款'))x.inputMode='decimal';add(p,l,x);return x}
function edit(id){clear();const i=id?item(id):null;if(id&&!i){home();return}const c=card();add(c,node('h2',i?'編輯預算':'新增預算'));const n=field(c,'項目名稱',i?i.name:''),b=field(c,'目前餘額',i?fmt(i.R):'0'),first=i?.shortcuts.find(a=>a.slot===1),second=i?.shortcuts.find(a=>a.slot===2),d1=field(c,'扣款 1（選填）',first?fmt(-first.amount):''),d2=field(c,'扣款 2（選填）',second?fmt(-second.amount):'');const orig=[n.value,b.value,d1.value,d2.value],dirty=()=>[n.value,b.value,d1.value,d2.value].some((v,k)=>v!==orig[k]),leave=fn=>dirty()?ask('放棄未儲存的編輯？',fn):fn();add(c,node('p','輸入正數扣款金額；空白不顯示。修改餘額會清除該項復原資訊。','hint muted'));main.append(c);const nav=node('nav');add(nav,btn('取消',()=>leave(home)),btn('儲存',()=>message(i?'editItem':'addItem',{name:n.value,balance:b.value,debits:[d1.value,d2.value]},id),'primary'));main.append(nav);if(i){const rr=card();add(rr,node('h2','入帳規則'),node('p','管理規則前請先儲存或取消本頁變更。','hint muted'));for(const r of i.rules){const q=node('div',undefined,'row');add(q,node('span',fmt(r.amount)+' 元 · 每 '+r.every+' '+({day:'日',week:'週',month:'月',year:'年'})[r.unit]+' · '+r.anchor+(r.resetBeforeCredit?' · 重置':'')),btn('編輯',()=>leave(()=>ruleEdit(i.id,r.id))));rr.append(q)}rr.append(btn('＋ 新增入帳規則',()=>leave(()=>ruleEdit(i.id,null))));main.append(rr);main.append(btn('刪除項目',()=>ask('刪除「'+i.name+'」及其所有規則？',()=>message('deleteItem',{confirmed:true},i.id)),'danger'))}}
function ruleEdit(id,rid){clear();const i=item(id),r=i.rules.find(x=>x.id===rid),c=card();add(c,node('h2',r?'編輯入帳規則':'新增入帳規則'));const a=field(c,'入帳金額',r?fmt(r.amount):''),e=field(c,'每 N 個週期',r?String(r.every):'1'),sel=node('select');for(const [k,t] of Object.entries({day:'日',week:'週',month:'月',year:'年'})){const o=node('option',t);o.value=k;sel.append(o)}sel.value=r?r.unit:'month';add(c,node('label','週期'),sel);const dt=field(c,'起始日期',r?r.anchor:snap.date,'date'),l=node('label',''),ck=node('input');ck.type='checkbox';ck.checked=!!r?.resetBeforeCredit;add(l,ck,node('span',' 入帳前重置餘額'));add(c,l,node('p','月／年週期只接受 1–28 日；規則生效當日不補登。','hint muted'));main.append(c);const nav=node('nav');add(nav,btn('取消',()=>edit(id)),btn('儲存',()=>message(r?'editRule':'addRule',{amount:a.value,every:e.value,unit:sel.value,anchor:dt.value,reset:ck.checked},id,rid),'primary'));main.append(nav);if(r)main.append(btn('刪除規則',()=>ask('只停止未來入帳，確定刪除？',()=>message('deleteRule',{confirmed:true},id,rid)),'danger'))}home();
</script></body></html>`}
// Bridge is injectable for desktop tests. A closed WebView cannot initiate a new transaction.
async function manage(session,webFactory=()=>new WebView()){
 let snapshot=await session.snapshot();const w=webFactory();await w.loadHTML(page(snapshot,session.channel));w.shouldAllowRequest=()=>false;let closed=false;const closing=w.present(true).then(()=>{closed=true;return {closed:true}});try{while(!closed){const waiting=w.evaluateJavaScript('window.mwTake(completion)',true).then(message=>({message}),error=>({error}));const v=await Promise.race([closing,waiting]);if(closed||v.closed)break;if(v.error)throw v.error;let result;try{const m=v.message;check(m&&typeof m==='object','GUI_MESSAGE');if(m.kind==='refresh'){snapshot=await session.snapshot();result={ok:true,message:'已重新讀取',snapshot}}else{const op=operation(m,snapshot);const committed=await session.commit(m.generation,op);snapshot=committed.snapshot;result={ok:true,message:committed.status==='ALREADY_COMMITTED_RELOAD'?'已處理，請重新操作':'已儲存',snapshot}}}catch(e){try{snapshot=await session.snapshot()}catch(_){}result={ok:false,message:'未確認成功：'+String(e.message)+'。請核對目前資料後重新操作。',snapshot}}if(!closed){const payload=JSON.stringify(result).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');await w.evaluateJavaScript('window.mwResult('+payload+')',false)}}}finally{closed=true}}
module.exports=Object.freeze({debitFields,ruleFields,operation,page,manage});

},
'./ui':function(module,exports,require){
'use strict';
const E=require('./engine'), S=require('./storage'), G=require('./gui');
const APP='moneywidget', COMPAT=Object.freeze({readMin:2,readMax:2,write:2});
const check=(v,m)=>{if(!v)throw Error(m)};
const channel=c=>c==='test'||c==='official';
const idOK=(s,p)=>typeof s==='string'&&new RegExp('^'+p+'[1-9]\\d*$').test(s)&&Number.isSafeInteger(Number(s.slice(1)));
// Exact decimal string, no floating point rounding or lost minus sign.
function money(n,sign=false){check(Number.isSafeInteger(n),'MONEY');const a=String(Math.abs(n)).padStart(3,'0'),whole=a.slice(0,-2),frac=a.slice(-2);return (n<0?'-':sign?'+':'')+whole+(frac==='00'?'':'.'+frac);}
function actionId(ch,g,i,a){check(channel(ch)&&Number.isSafeInteger(g)&&g>0&&idOK(i.id,'i')&&idOK(a.id,a.kind==='undo'?'u':'a')&&Number.isSafeInteger(i.revision)&&i.revision>0,'ACTION_ID');return ['mw2',APP,ch,g,i.id,a.id,i.revision].join(':')}
function decodeAction(value,ch){check(channel(ch)&&typeof value==='string'&&value.length<=150,'ACTION_ID');const p=value.split(':');check(p.length===7&&p[0]==='mw2'&&p[1]===APP&&p[2]===ch,'ACTION_SCOPE');const num=s=>{check(/^[1-9]\d*$/.test(s)&&Number.isSafeInteger(Number(s)),'ACTION_ID');return Number(s)};check(idOK(p[4],'i')&&(idOK(p[5],'a')||idOK(p[5],'u')),'ACTION_ID');const undo=p[5][0]==='u';return {appId:APP,channel:ch,generation:num(p[3]),operation:{type:undo?'undo':'action',itemId:p[4],[undo?'undoId':'actionId']:p[5],revision:num(p[6])}}}
function ruleFrom(fields,unit,reset){check(['day','week','month','year'].includes(unit),'RULE_UNIT');const [value,every,anchor]=fields;check(/^[1-9]\d*$/.test(every)&&Number.isSafeInteger(Number(every)),'RULE_INTERVAL');const amount=E.parseMoney(value);check(amount>0,'CREDIT_AMOUNT');check(/^\d{4}-\d{2}-\d{2}$/.test(anchor),'DATE');const r={unit,every:Number(every),anchor,amount,resetBeforeCredit:reset};if(unit==='month'||unit==='year')check(Number(anchor.slice(-2))<=28,'DAY_1_28');E.occurrence(r,0);return r;}
const ruleLabel=r=>`${money(r.amount,true)} 元｜每 ${r.every} ${({day:'日',week:'週',month:'月',year:'年'})[r.unit]}｜${r.anchor}｜${r.resetBeforeCredit?'重置':'累加'}`;
function model(snapshot,ch){check(snapshot&&snapshot.view&&channel(ch),'VIEW');const v=snapshot.view;check(v.items.length<=6,'ITEM_LIMIT');const target=v.undo&&v.items.find(i=>i.id===v.undo.itemId);return {generation:snapshot.generation,total:money(v.total.R),fill:v.total.fill,undo:target?actionId(ch,snapshot.generation,target,{...v.undo,kind:'undo'}):null,rows:v.items.map(i=>({id:i.id,name:i.name,balance:money(i.R),negative:i.R<0,fill:i.fill,actions:i.shortcuts.map(a=>({label:money(a.amount,true),kind:'debit',id:actionId(ch,snapshot.generation,i,a)}))})),rowHeight:v.items.length?228/v.items.length:0};}
function widgetPass(store,ch,args,now){let msg='',snapshot;const a=args?.widgetAction;
 if(a!==null&&a!==undefined){try{check(a&&typeof a==='object'&&typeof a.id==='string','ACTION_ID');const req=decodeAction(a.id,ch);const result=store.transact(req,now);snapshot=store.read();check(snapshot.generation===result.generation,'READBACK_GENERATION');msg=result.status==='COMMITTED'?'已更新':result.status==='ALREADY_COMMITTED_RELOAD'?'已處理，請重新點擊':'操作狀態不明';}catch(e){msg='未確認成功｜'+String(e.message);try{snapshot=store.read()}catch(_){return {snapshot:null,message:msg+'；資料需確認'}}}return {snapshot,message:msg};}
 const health=store.health();if(!health.healthy||!health.compatible)return {snapshot:null,message:'資料安全停止｜'+(health.error||'DATA_COMPAT')};if(health.empty||health.migrationRequired)return {snapshot:null,message:health.migrationRequired?'請先開啟管理，確認資料轉換':'請先開啟 MoneyWidget 設定'};
 try{const result=store.advance(now);snapshot=store.read();check(snapshot.generation===result.generation,'READBACK_GENERATION');return {snapshot,message:result.status==='CLOCK_ROLLBACK'?'時間異常，暫停操作':''};}catch(e){return {snapshot:null,message:'資料安全停止｜'+String(e.message)}}
}
const palette={background:'#101827',card:'#1D2B40',text:'#F3F7FF',muted:'#B1C2D8',blue:'#65ACFF',green:'#82E1B0',red:'#FFA2A2',track:'#34465E'};
function txt(stack,s,size,color=palette.text,scale=.72,bold=false){const t=stack.addText(String(s));t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);t.textColor=new Color(color);t.lineLimit=1;t.minimumScaleFactor=scale;return t}
function ring(stack,fill){const p=stack.addProgress(fill*100,{style:'circular',progressColor:new Color(palette.blue),trackColor:new Color(palette.track),thickness:5});p.size=new Size(40,40);return p}
function line(stack,fill){const p=stack.addProgress(fill*100,{style:'linear',progressColor:new Color(palette.blue),trackColor:new Color(palette.track),thickness:3});p.size=new Size(54,4);return p}
function render(snapshot,ch,message='',enabled=true){const w=new ListWidget();w.backgroundColor=new Color(palette.background);w.setPadding(7,8,7,8);w.spacing=0;
 if(!snapshot){const head=w.addStack();txt(head,'MoneyWidget'+(ch==='test'?' · 測試':''),16,palette.text,.7,true);w.addSpacer();const t=w.addText(message||'無法取得資料');t.textColor=new Color(palette.red);t.font=Font.systemFont(13);w.addSpacer();return w}
 const m=model(snapshot,ch),head=w.addStack();head.centerAlignContent();head.size=new Size(0,42);ring(head,m.fill);head.addSpacer(7);const info=head.addStack();info.layoutVertically();txt(info,'總剩餘'+(ch==='test'?' · 測試':''),11,palette.muted);txt(info,'$'+m.total,20,m.total.startsWith('-')?palette.red:palette.text,.60,true);if(message)txt(info,message,9,palette.red,.65);head.addSpacer();const u=head.addStack();u.centerAlignContent();u.setPadding(3,6,3,6);u.backgroundColor=new Color(palette.card);u.cornerRadius=5;txt(u,'↶',18,m.undo&&enabled?palette.text:palette.track,.8,true);if(enabled&&m.undo){check(typeof u.setAction==='function','INTERACTIVE_WIDGET_UNSUPPORTED');u.setAction('復原上一筆扣款',{id:m.undo})}w.addSpacer(3);
 if(!m.rows.length){w.addSpacer();txt(w,'尚無預算項目，請開啟管理介面',12,palette.muted);w.addSpacer();return w}
 for(const i of m.rows){const r=w.addStack();r.layoutVertically();r.size=new Size(0,m.rowHeight);r.spacing=1;r.addSpacer();const top=r.addStack();top.centerAlignContent();txt(top,i.name,11,palette.text,.65,true);top.addSpacer();txt(top,'$'+i.balance,12,i.negative?palette.red:palette.text,.65,true);const bottom=r.addStack();bottom.centerAlignContent();bottom.spacing=2;line(bottom,i.fill);bottom.addSpacer(2);
   // First release accepts at most two configured debit buttons; never silently hide any.
   if(i.actions.length>2){txt(bottom,'快捷額過多，請編輯',10,palette.red);}
   else for(const a of i.actions){const b=bottom.addStack();b.centerAlignContent();b.setPadding(1,3,1,3);b.backgroundColor=new Color(palette.card);b.cornerRadius=5;b.size=new Size(0,21);b.addSpacer();txt(b,a.label,11,palette.red,.65,true);b.addSpacer();if(enabled&&a.id){if(typeof b.setAction!=='function')throw Error('INTERACTIVE_WIDGET_UNSUPPORTED');b.setAction(a.label+' 元',{id:a.id})}}
   r.addSpacer();}
 return w;
}
// Only explicit initialization/recovery may use a native confirmation. Normal editing is WebView.
async function confirm(title,message){const a=new Alert();a.title=title;a.message=message;a.addAction('確認');a.addCancelAction('取消');return await a.presentAlert()===0}
async function notice(title,message){const a=new Alert();a.title=title;a.message=message;a.addAction('關閉');await a.presentAlert()}
function session(context,clock=Date.now){check(typeof context.withLock==='function','SCOPED_LOCK_REQUIRED');const use=fn=>context.withLock(assertLock=>fn(S.nativeStore({...context,assertLock},COMPAT)));const decorate=s=>({...s,date:E.localDate(clock(),s.state.timeZone)});return {channel:context.channel,health:()=>use(s=>s.health()),prepare:migrate=>use(s=>s.prepare({now:clock(),migrate})),recover:()=>use(s=>s.recover()),snapshot:()=>use(s=>{const a=s.advance(clock());check(a.status!=='CLOCK_ROLLBACK','CLOCK_ROLLBACK');return decorate(s.read())}),commit:(g,op)=>use(s=>{const now=clock(),before=s.read();check(E.localDate(now,before.state.timeZone)===E.localDate(before.state.lastTime,before.state.timeZone),'STALE_FORM_DATE');const a=s.transact({appId:APP,channel:context.channel,generation:g,operation:op},now),b=s.read();check(a.generation===b.generation,'READBACK_GENERATION');return {status:a.status,snapshot:decorate(b)}}),widget:args=>use(s=>widgetPass(s,context.channel,args,clock()))};}
function app(identity,filename){const describe=()=>({...identity,filename});function health(ctx){const i=describe();if(!ctx||ctx.component!==i.component||ctx.packageId!==i.packageId||ctx.channel!==i.channel||ctx.version!==i.version||ctx.buildCommit!==i.buildCommit||ctx.api!==i.api||ctx.filename!==i.filename||ctx.readOnly!==true||typeof ctx.nonce!=='string'||!ctx.nonce)return {...i,nonce:ctx?.nonce,healthy:false,compatible:false,error:'HEALTH_IDENTITY'};return {...i,nonce:ctx.nonce,...S.nativeHealth(ctx)}}
 async function run(context){check(context&&context.appId===APP&&context.channel===identity.channel&&typeof context.withLock==='function','SCOPED_LOCK_REQUIRED');const cfg=context.config||{},args=context.args||{},ss=session(context);
 if(cfg.runsInWidget){if(cfg.widgetFamily!=='large'){Script.setWidget(render(null,identity.channel,'僅支援大型 4×4 Widget'));return}try{const result=await ss.widget(args);Script.setWidget(render(result.snapshot,identity.channel,result.message,!result.message.startsWith('時間異常')))}catch(e){Script.setWidget(render(null,identity.channel,'安全停止｜'+String(e.message)))}return}
 check(cfg.runsInApp===true&&args.widgetAction==null,'UNSUPPORTED_CONTEXT');try{let h=await ss.health();if(!h.healthy&&h.error==='RECOVERY_REQUIRED'){if(!await confirm('交易中斷','僅驗證並完成原交易，不回滾舊資料。'))return;await ss.recover();h=await ss.health()}check(h.healthy&&h.compatible,h.error||'DATA_HEALTH_STOP');if(h.empty||h.migrationRequired){const migrate=!!h.migrationRequired;if(!await confirm(h.resumeRequired?'接續未完成設定':migrate?'轉換舊資料':'首次設定',h.resumeRequired?'驗證並接續已固定的初始資料，不重新匯入或覆蓋既有記帳。':migrate?'舊原件將保留。新版移除加款快捷，只保留最多兩個既有扣款額。':'建立新版空白預算。'))return;await ss.prepare(migrate)}await G.manage(ss)}catch(e){await notice('安全停止',String(e.message))}}
 return Object.freeze({describe,health,run});}
module.exports=Object.freeze({money,actionId,decodeAction,ruleFrom,model,widgetPass,render,session,app,COMPAT});

},
};
const cache=Object.create(null);
function load(id){if(!Object.prototype.hasOwnProperty.call(factories,id))throw Error('MODULE_UNKNOWN');if(!cache[id]){const m={exports:{}};cache[id]=m;factories[id](m,m.exports,load)}return cache[id].exports}
const identity=Object.freeze({component:'app',packageId:'moneywidget',channel:'__APP_CHANNEL__',version:'__APP_VERSION__',buildCommit:'__BUILD_COMMIT__',api:1});
outer.exports=load('./ui').app(identity,outer.filename);
})(module);

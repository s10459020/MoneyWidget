'use strict';
// MoneyWidget R2 M01, deterministic business engine. No IO, UI or platform commits.
const VERSION='2.0.0', LIMIT=12, MAX_EVENTS=10000, DAY=86400000;
const fail=(m)=>{throw new Error(m)}, need=(v,m)=>{if(!v)fail(m)};
const safe=n=>Number.isSafeInteger(n), positive=n=>safe(n)&&n>0;
const add=(a,b)=>{need(safe(a)&&safe(b),'INTEGER');const c=a+b;need(safe(c),'OVERFLOW');return c};
const copy=x=>JSON.parse(JSON.stringify(x));
function parseMoney(value){need(typeof value==='string'&&/^[+-]?\d+(?:\.\d{1,2})?$/.test(value),'MONEY_FORMAT');const negative=value[0]==='-',t=value.replace(/^[+-]/,'').split('.');const cents=Number(t[0]+(t[1]||'').padEnd(2,'0'));need(safe(cents),'OVERFLOW');return negative?-cents:cents;}
function amount(x,kind='any'){need(safe(x),'MONEY_INTEGER');if(kind==='positive')need(x>0,'CREDIT_AMOUNT');if(kind==='nonzero')need(x!==0,'ZERO_ACTION');return x===0?0:x;}
function date(y,m,d){need(Number.isInteger(y)&&y>=1&&y<=9999&&Number.isInteger(m)&&m>=1&&m<=12&&Number.isInteger(d)&&d>=1&&d<=31,'DATE');const a=new Date(0);a.setUTCFullYear(y,m-1,d);a.setUTCHours(0,0,0,0);need(a.getUTCFullYear()===y&&a.getUTCMonth()===m-1&&a.getUTCDate()===d,'DATE');return a;}
function dateText(y,m,d){date(y,m,d);return String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');}
function parts(s){need(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s),'DATE');const a=s.split('-').map(Number);date(...a);return a;}
// Formatter options and time zone are invariant within a script invocation. Never cache date values.
const formats=new Map();function tzFormatter(tz){need(typeof tz==='string'&&tz.length>0,'TIMEZONE');if(!formats.has(tz)){const f=new Intl.DateTimeFormat('en-CA',{timeZone:tz,calendar:'iso8601',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});formats.set(tz,f);if(formats.size>4)formats.delete(formats.keys().next().value)}return formats.get(tz)}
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
 // Manual credits are new allocations, not balance corrections. An explicit extra rule run
 // does not consume or modify any scheduled occurrence. Existing schema/cursor remains exact.
 case 'credit': i=item(s,op.itemId);i.R=add(i.R,amount(op.amount,'positive'));i.B=Math.max(0,i.R);if(s.undo?.itemId===i.id)s.undo=null;break;
 case 'triggerRule': i=item(s,op.itemId);r=rule(i,op.ruleId);need(op.confirmed===true&&op.ruleRevision===r.revision&&op.mode==='extra','RULE_TRIGGER_CONFIRM');i.R=add(r.resetBeforeCredit?0:i.R,r.amount);i.B=Math.max(0,i.R);if(s.undo?.itemId===i.id)s.undo=null;break;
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

'use strict';
// MoneyWidget R2 M01, deterministic business engine. No IO, UI or platform commits.
const VERSION='4.0.0', LIMIT=12, MAX_EVENTS=10000, MAX_SPEND_EVENTS=4000, DAY=86400000;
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
function create({timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone,now}={}){tzFormatter(timeZone);localDate(now,timeZone);return {schemaVersion:4,timeZone,nextId:1,lastTime:now,items:[],undo:null,spendEvents:[],statistics:{period:'month'}};}
function nextId(s,prefix){const n=s.nextId;need(positive(n),'ID_COUNTER');s.nextId=add(n,1);return prefix+n;}
function item(s,id){const v=s.items.find(x=>x.id===id);need(v,'ITEM_UNKNOWN');return v;}
function name(x){need(typeof x==='string'&&x.trim().length>0,'NAME');return x.trim();}
function normalizeSlots(a){need(Array.isArray(a)&&(a.length===0||a.length===1&&safe(a[0])&&a[0]<0),'DEBIT_AMOUNT');return a.slice()}
function shortcutSlots(a){return a.filter(x=>x.slot===1).map(x=>x.amount)}
function shortcuts(s,a){return normalizeSlots(a).map(x=>({id:nextId(s,'a'),slot:1,amount:x}))}
function derivedActions(i){const a=i.shortcuts.find(x=>x.slot===1);if(!a)return [];const n=-a.amount,small=Math.max(1,Math.floor(n/10)+(n%10>=5?1:0));return [copy(a),{id:a.id+'.small',slot:2,amount:-small}]}
// Hidden growth ceiling in cents. Keep exact 5/10 nodes; cap at the largest representable balance.
function growthLimit(balance){amount(balance);let n=500,m=2;while(n<balance){if(n>Math.floor(Number.MAX_SAFE_INTEGER/m))return Number.MAX_SAFE_INTEGER;n*=m;m=m===2?5:2}return n}
function compact(s){const today=localDate(s.lastTime,s.timeZone);for(const i of s.items){i.shortcuts=i.shortcuts.filter(x=>x.slot===1);if(isComp(i)){delete i.rules;delete i.cycle;delete i.B;if(i.growthLimit===undefined)i.growthLimit=growthLimit(i.R)}else if(i.pendingCycle){const p=i.pendingCycle;initialSchedule(s,i,p.rule,p.date,s.lastTime,today);i.revision=add(i.revision,1)}else{const r=i.rules[0];if(r.unit==='month'&&r.startsOn){const v=appointmentSpec(r,r.startsOn);if(v.anchor!==r.anchor){r.anchor=v.anchor;r.nextOccurrence=cursor(r,today);viable(r)}}}}return s}
function spec(r){need(r&&['day','week','month','year'].includes(r.unit)&&positive(r.every)&&typeof r.resetBeforeCredit==='boolean','RULE');const p=parts(r.anchor);if(r.unit==='month'||r.unit==='year')need(p[2]<=28,'DAY_1_28');return {unit:r.unit,every:r.every,anchor:r.anchor,amount:(need(safe(r.amount)&&r.amount>=0,'CREDIT_AMOUNT'),r.amount),resetBeforeCredit:r.resetBeforeCredit,...(r.compensationId!==undefined?(need(r.resetBeforeCredit&&typeof r.compensationId==='string'&&/^i[1-9]\d*$/.test(r.compensationId),'COMPENSATION_TARGET'),{compensationId:r.compensationId}):{})};}
function occurrence(r,k){need(safe(k)&&k>=0,'OCCURRENCE');const [y,m,d]=parts(r.anchor);const n=k*r.every;need(safe(n),'PERIOD_OVERFLOW');if(r.unit==='month'||r.unit==='year'){const v=(y-1)*12+m-1+n*(r.unit==='year'?12:1);if(!safe(v)||v>=9999*12)return null;return dateText(Math.floor(v/12)+1,v%12+1,d);}const step=n*(r.unit==='week'?7:1);if(!safe(step)||step>3660000)return null;const t=new Date(date(y,m,d).getTime()+step*DAY);if(!Number.isFinite(t.getTime())||t.getUTCFullYear()>9999)return null;return dateText(t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate());}
function firstAfter(r,cutoff){if(r.anchor>cutoff)return 0;const [y,m,d]=parts(r.anchor),[Y,M,D]=parts(cutoff);let units;if(r.unit==='month')units=(Y-y)*12+M-m;else if(r.unit==='year')units=Y-y;else units=Math.floor((date(Y,M,D)-date(y,m,d))/DAY/(r.unit==='week'?7:1));let k=Math.max(0,Math.floor(units/r.every));let v=occurrence(r,k);while(v!==null&&v<=cutoff){k=add(k,1);v=occurrence(r,k);}return k;}
function firstOnOrAfter(r,date){let n=firstAfter(r,date);if(n>0&&occurrence(r,n-1)===date)n--;return n}
function cursor(r,today){return Math.max(firstAfter(r,today),r.startsOn?firstOnOrAfter(r,r.startsOn):0)}
function newRule(s,i,r,now,old){const v=spec(r);const rev=old?add(old.revision,1):1;return {...v,id:old?old.id:nextId(s,'r'),revision:rev,effectiveAt:now,nextOccurrence:firstAfter(v,localDate(now,s.timeZone))};}
function ratio(R,B){amount(R);need(safe(B)&&B>=0,'BASELINE');const raw=B===0?null:R/B;return {R,B,ratio:raw,fill:B===0?(R>0?1:0):Math.max(0,Math.min(1,raw))};}
function totals(s){let R=0,B=0;for(const i of s.items){R=add(R,i.R);if(!isComp(i))B=add(B,i.B);}return ratio(R,B);}

// Candidate schema 4. Actual available funds, cycle spend and the bounded event ledger are independent.
const V2=require('./legacy-reader');
const keys=(o,ks)=>o&&typeof o==='object'&&Object.keys(o).sort().join('|')===ks.slice().sort().join('|');
const days=(a,b)=>(date(...parts(b))-date(...parts(a)))/DAY;
function options(o){need(o&&typeof o.enabled==='boolean'&&safe(o.threshold)&&o.threshold>=0&&o.threshold<=100,'CYCLE_OPTIONS');return {enabled:o.enabled,threshold:o.threshold}}
function emptyCycle(o){return {...options(o),start:null,end:null,P:0,S:0}}
function viable(r){need(occurrence(r,r.nextOccurrence)!==null,'NO_FUTURE_CYCLE');return r}
function isComp(i){return i.compensation===true}
function referenced(s,id){return s.items.some(i=>i.rules?.[0]?.compensationId===id||i.pendingCycle?.rule.compensationId===id)}
function checkTarget(s,r){if(r?.compensationId!==undefined)need(s.items.some(i=>i.id===r.compensationId&&isComp(i)),'COMPENSATION_TARGET')}
function validate(s){
 const schema3=s?.schemaVersion===3,schema4=s?.schemaVersion===4;
 need(s&&(schema3||schema4)&&keys(s,schema3?['schemaVersion','timeZone','nextId','lastTime','items','undo']:(Object.hasOwn(s,'statistics')?['schemaVersion','timeZone','nextId','lastTime','items','undo','spendEvents','statistics']:['schemaVersion','timeZone','nextId','lastTime','items','undo','spendEvents']))&&positive(s.nextId)&&safe(s.lastTime)&&Array.isArray(s.items)&&s.items.length<=LIMIT,'STATE');
 const today=localDate(s.lastTime,s.timeZone),seen=new Set();
 function id(x,p){need(typeof x==='string'&&new RegExp('^'+p+'[1-9]\\d*$').test(x)&&positive(Number(x.slice(1)))&&Number(x.slice(1))<s.nextId&&!seen.has(x),'ID');seen.add(x)}
 for(const i of s.items){
 const common=['id','name','R','revision','shortcuts','scheduled'],oldComp=isComp(i)&&Object.hasOwn(i,'cycle');
 need(keys(i,[...common,...(isComp(i)?['compensation',...(oldComp?['B','rules','cycle']:[]),...(i.growthLimit!==undefined?['growthLimit']:[])]:['B','rules','cycle',...(i.pendingCycle!==undefined?['pendingCycle']:[])])]),'ITEM_SHAPE');
 id(i.id,'i');name(i.name);amount(i.R);need(positive(i.revision)&&Array.isArray(i.shortcuts)&&i.shortcuts.length<=2&&Array.isArray(i.scheduled),'ITEM_STATE');
 if(isComp(i)&&i.growthLimit!==undefined)need(positive(i.growthLimit)&&growthLimit(i.growthLimit)===i.growthLimit,'GROWTH_LIMIT');
 if(!isComp(i)||oldComp)need(safe(i.B)&&i.B>=0&&Array.isArray(i.rules)&&i.rules.length===(isComp(i)?0:1),'ITEM_STATE');
 let slot=0;for(const a of i.shortcuts){id(a.id,'a');need(keys(a,['id','slot','amount'])&&safe(a.amount)&&a.amount<0&&Number.isInteger(a.slot)&&a.slot>slot&&a.slot<=2,'DEBIT');slot=a.slot}
 const r=i.rules?.[0];if(r){id(r.id,'r');spec(r);checkTarget(s,r);need(keys(r,['unit','every','anchor','amount','resetBeforeCredit','id','revision','effectiveAt','nextOccurrence',...(r.compensationId!==undefined?['compensationId']:[]),...(r.startsOn!==undefined?['startsOn']:[])])&&positive(r.revision)&&safe(r.effectiveAt)&&r.effectiveAt<=s.lastTime&&safe(r.nextOccurrence)&&r.nextOccurrence===cursor(r,today),'RULE_STATE');if(r.startsOn!==undefined){parts(r.startsOn);need(r.startsOn>today&&!i.pendingCycle&&(i.cycle.start===null||i.cycle.suspended===true),'INITIAL_SCHEDULE')}}else need(!i.pendingCycle,'COMPENSATION_CYCLE');
 if(i.pendingCycle!==undefined){const p=i.pendingCycle;need(keys(p,['date','rule'])&&p.date>today,'PENDING_CYCLE');parts(p.date);spec(p.rule);checkTarget(s,p.rule);need(keys(p.rule,['unit','every','anchor','amount','resetBeforeCredit',...(p.rule.compensationId!==undefined?['compensationId']:[])])&&occurrence(p.rule,firstAfter(p.rule,p.date))!==null,'NO_FUTURE_CYCLE')}
 const c=i.cycle;if(!isComp(i)||oldComp){need(keys(c,['enabled','threshold','start','end','P','S',...(c.suspended!==undefined?['suspended']:[])])&&(!Object.hasOwn(c,'suspended')||c.suspended===true&&c.start!==null&&!isComp(i)),'CYCLE_STATE');options(c);if(isComp(i))need(!c.enabled&&c.threshold===0&&c.start===null,'COMPENSATION_CYCLE');need(safe(c.S)&&c.S>=0,'SPENT');
 if(c.start===null)need(c.end===null&&c.P===0&&c.S===0,'UNKNOWN_PERIOD');else{parts(c.start);parts(c.end);need(c.start<=today&&safe(c.P)&&c.P>=0&&c.start<c.end&&(c.suspended===true||today<c.end&&c.end===occurrence(r,r.nextOccurrence)),'PERIOD_LINEAGE')}}
 for(const q of i.scheduled){need(keys(q,['id','date','amount']),'ONE_OFF');id(q.id,'q');parts(q.date);need(q.date>today&&positive(q.amount),'ONE_OFF')}
 }
 if(schema4){need(Array.isArray(s.spendEvents)&&s.spendEvents.length<=MAX_SPEND_EVENTS,'SPEND_EVENTS');let previousAt=-Infinity;for(const e of s.spendEvents){const hasTag=Object.hasOwn(e,'tag');need(keys(e,['id','itemId','at','amount',...(hasTag?['tag']:[]),...(e.reversedAt!==undefined?['reversedAt']:[])])&&safe(e.at)&&e.at>=previousAt&&e.at<=s.lastTime&&positive(e.amount),'SPEND_EVENT');id(e.id,'e');need(typeof e.itemId==='string'&&/^i[1-9]\d*$/.test(e.itemId)&&positive(Number(e.itemId.slice(1)))&&Number(e.itemId.slice(1))<s.nextId,'SPEND_ITEM');if(hasTag)name(e.tag);localDate(e.at,s.timeZone);if(e.reversedAt!==undefined){need(safe(e.reversedAt)&&e.reversedAt>=e.at&&e.reversedAt<=s.lastTime,'SPEND_REVERSAL');localDate(e.reversedAt,s.timeZone)}previousAt=e.at}if(s.statistics!==undefined){const st=s.statistics;need(st&&['day','month','year','custom'].includes(st.period),'STATISTICS_PERIOD');if(st.period==='custom')need(keys(st,['period','days'])&&Number.isInteger(st.days)&&st.days>=1&&st.days<=3650,'STATISTICS_DAYS');else need(keys(st,['period']),'STATISTICS_SETTINGS')}}
 if(s.undo!==null){const u=s.undo;need(keys(u,['amount','id','itemId',...(u.tracked!==undefined?['tracked']:[]),...(u.eventId!==undefined?['eventId']:[])])&&(u.tracked===undefined||u.tracked===false)&&positive(u.amount)&&s.items.some(i=>i.id===u.itemId),'UNDO_STATE');id(u.id,'u');const c=item(s,u.itemId).cycle;need(u.tracked===false?c?.suspended===true:!c||c.start===null||c.S>=u.amount,'UNDO_SPENT');if(u.eventId!==undefined){const event=s.spendEvents?.find(x=>x.id===u.eventId);need(event&&event.itemId===u.itemId&&event.amount===u.amount&&event.reversedAt===undefined,'UNDO_EVENT')}}
 totals(s);return s;
}
function onceCredit(s,i,n){amount(n,'positive');i.R=add(i.R,n);if(!isComp(i))i.B=add(i.B,n);if(s.undo?.itemId===i.id)s.undo=null}

// A change is a setting event, never a credit. The next actual credit alone resets S.
function activate(s,i,r,now,effective,includeDay=false){
 const old=i.rules[0],v=viable(newRule(s,i,r,now,old));v.nextOccurrence=firstAfter(v,effective);
 if(includeDay&&v.nextOccurrence>0&&occurrence(v,v.nextOccurrence-1)===effective)v.nextOccurrence--;
 viable(v);i.rules=[v];delete i.pendingCycle;
 if(i.cycle&&i.cycle.start!==null&&!i.cycle.suspended)i.cycle.end=occurrence(v,v.nextOccurrence);
 i.revision=add(i.revision,1);
}
// Monthly appointment phase starts at the first chosen calendar day on or after activation.
function appointmentSpec(r,when){const v=spec(r);if(v.unit==='month'){const [y,m,d]=parts(when),day=parts(v.anchor)[2],n=(y-1)*12+m-1+(day<d?1:0);need(n<9999*12,'NO_FUTURE_CYCLE');v.anchor=dateText(Math.floor(n/12)+1,n%12+1,day)}return v}
function initialSchedule(s,i,r,when,now,today){parts(when);need(when>today,'CYCLE_EFFECTIVE_DATE');const v=newRule(s,i,appointmentSpec(r,when),now,i.rules?.[0]);checkTarget(s,v);v.startsOn=when;v.nextOccurrence=cursor(v,today);i.rules=[viable(v)];delete i.pendingCycle;if(i.cycle.start!==null)i.cycle.suspended=true}
function setCycle(s,i,r,when,now,today){
 need(!isComp(i),'COMPENSATION_CYCLE');parts(when);need(when>=today,'CYCLE_EFFECTIVE_DATE');const v=when>today?appointmentSpec(r,when):spec(r);checkTarget(s,v);
 if(i.rules[0].startsOn===when&&JSON.stringify(spec(i.rules[0]))===JSON.stringify(v))return;
 if(when===today){activate(s,i,v,now,today);return}
 initialSchedule(s,i,v,when,now,today);i.revision=add(i.revision,1);
}
function settleIn(s,now){
 need(safe(now)&&now>=s.lastTime,'CLOCK_ROLLBACK');const today=localDate(now,s.timeZone),events=[];
 const order={cycle:0,once:1};
 const cmp=(a,b)=>a.date.localeCompare(b.date)||order[a.kind]-order[b.kind]||a.itemId.localeCompare(b.itemId)||a.id.localeCompare(b.id);
 for(;;){
 let next=null;const offer=x=>{if(x.date!==null&&x.date<=today&&(!next||cmp(x,next)<0))next=x};
 for(const i of s.items){const r=i.rules?.[0];if(r)offer({kind:'cycle',itemId:i.id,date:occurrence(r,r.nextOccurrence),amount:r.amount,id:[i.id,r.id,r.revision,r.nextOccurrence].join('/')});
 for(const q of i.scheduled)offer({kind:'once',itemId:i.id,date:q.date,amount:q.amount,id:q.id})}
 if(!next)break;need(events.length<MAX_EVENTS,'CATCHUP_LIMIT');const i=item(s,next.itemId),r=i.rules?.[0];
 if(next.kind==='cycle'){if(r.amount>0){if(r.resetBeforeCredit&&r.compensationId!==undefined&&i.R>0){const target=item(s,r.compensationId);need(isComp(target),'COMPENSATION_TARGET');next.compensationId=target.id;next.compensated=i.R;onceCredit(s,target,i.R);target.growthLimit=growthLimit(target.R)}i.R=add(r.resetBeforeCredit?0:i.R,r.amount);i.B=Math.max(0,i.R)}r.nextOccurrence=add(r.nextOccurrence,1);const end=occurrence(r,r.nextOccurrence);need(end!==null,'NO_FUTURE_CYCLE');i.cycle={...options(i.cycle),start:next.date,end,P:r.amount,S:0};if(s.undo?.itemId===i.id)s.undo=null}
 else{onceCredit(s,i,next.amount);i.scheduled=i.scheduled.filter(q=>q.id!==next.id)}
 events.push(next);
 }
 for(const i of s.items){const r=i.rules?.[0];if(r?.startsOn&&r.startsOn<=today)delete r.startsOn}
 s.lastTime=now;return events;
}
function normalize(state){validate(state);const s=copy(state);if(s.schemaVersion===3){s.schemaVersion=4;s.spendEvents=[]}if(s.statistics===undefined)s.statistics={period:'month'};for(const e of s.spendEvents??[])if(e.tag===undefined)e.tag=s.items.find(i=>i.id===e.itemId)?.name??'已刪除項目';return validate(compact(s))}
function settle(state,now){const s=compact(normalize(state)),events=settleIn(s,now);validate(s);return {state:s,events}}
function apply(state,now,op){
 const s=compact(normalize(state));need(op&&typeof op.type==='string','OP');const events=settleIn(s,now),today=localDate(now,s.timeZone);let i,resultId=null;
 switch(op.type){
 case 'addItem':{need(s.items.length<LIMIT,'ITEM_LIMIT');const R=amount(op.initial??0);i={id:nextId(s,'i'),name:name(op.name),R,revision:1,shortcuts:shortcuts(s,op.shortcuts),scheduled:[]};if(op.compensation===true){need(op.rule===undefined&&op.options===undefined,'COMPENSATION_CYCLE');i.compensation=true;i.growthLimit=growthLimit(R)}else{i.B=Math.max(0,R);i.cycle=emptyCycle(op.options);i.rules=[viable(newRule(s,i,op.rule,now))];if(op.effectiveDate!==undefined)initialSchedule(s,i,op.rule,op.effectiveDate,now,today)}s.items.push(i);resultId=i.id;break}
 case 'editItem':i=item(s,op.itemId);if(op.name!==undefined)i.name=name(op.name);if(op.balance!==undefined){const b=amount(op.balance);if(b!==i.R){i.R=b;if(s.undo?.itemId===i.id)s.undo=null}}if(op.shortcuts!==undefined){const a=normalizeSlots(op.shortcuts);const old=i.shortcuts[0]?.slot===1?shortcutSlots(i.shortcuts):[];if(JSON.stringify(a)!==JSON.stringify(old)){i.shortcuts=shortcuts(s,a);i.revision=add(i.revision,1)}}if(op.compensation!==undefined&&op.compensation!==isComp(i)){need(typeof op.compensation==='boolean'&&(!op.compensation||op.effectiveDate===undefined&&!i.rules?.[0]?.startsOn)&&!i.pendingCycle&&!referenced(s,i.id),'COMPENSATION_IN_USE');if(op.compensation){need(op.rule===undefined,'COMPENSATION_CYCLE');i.compensation=true;i.growthLimit=growthLimit(i.R);delete i.rules;delete i.cycle;delete i.B}else{delete i.compensation;delete i.growthLimit;i.B=Math.max(0,i.R);i.rules=[viable(newRule(s,i,op.rule,now))];i.cycle=emptyCycle(op.options);if(op.effectiveDate!==undefined)initialSchedule(s,i,op.rule,op.effectiveDate,now,today)}i.revision=add(i.revision,1);if(s.undo?.itemId===i.id)s.undo=null}if(op.cancelAppointment===true){need(op.confirmed===true&&!isComp(i)&&op.effectiveDate===undefined&&(i.pendingCycle||i.rules[0].startsOn),'PENDING_CYCLE');activate(s,i,op.rule??spec(i.rules[0]),now,today)}if(op.rule!==undefined){need(!isComp(i),'COMPENSATION_CYCLE');const r=spec(op.rule),old=spec(i.rules[0]);if(JSON.stringify(r)!==JSON.stringify(old)||op.effectiveDate!==undefined){need(op.confirmed===true,'CYCLE_CONFIRM');setCycle(s,i,r,op.effectiveDate??i.rules[0].startsOn??today,now,today)}}if(op.options&&!isComp(i))i.cycle={...i.cycle,...options(op.options)};break;
 case 'setCycle':i=item(s,op.itemId);need(op.confirmed===true,'CYCLE_CONFIRM');setCycle(s,i,op.rule,op.effectiveDate??today,now,today);if(op.options)i.cycle={...i.cycle,...options(op.options)};break;
 case 'cancelCycle':i=item(s,op.itemId);need(op.confirmed===true&&(i.pendingCycle||i.rules?.[0]?.startsOn),'PENDING_CYCLE');activate(s,i,spec(i.rules[0]),now,today);break;
 case 'setOptions':i=item(s,op.itemId);need(!isComp(i),'COMPENSATION_CYCLE');i.cycle={...i.cycle,...options(op.options)};break;
 case 'setStatistics':{const st=op.statistics;need(st&&['day','month','year','custom'].includes(st.period),'STATISTICS_PERIOD');if(st.period==='custom'){need(keys(st,['period','days'])&&Number.isInteger(st.days)&&st.days>=1&&st.days<=3650,'STATISTICS_DAYS');s.statistics={period:'custom',days:st.days}}else{need(keys(st,['period']),'STATISTICS_SETTINGS');s.statistics={period:st.period}}break}
 case 'credit':i=item(s,op.itemId);onceCredit(s,i,op.amount);break;
 case 'scheduleCredit':i=item(s,op.itemId);parts(op.date);need(op.date>today,'FUTURE_DATE_REQUIRED');resultId=nextId(s,'q');i.scheduled.push({id:resultId,date:op.date,amount:amount(op.amount,'positive')});break;
 case 'cancelCredit':i=item(s,op.itemId);need(op.confirmed===true&&i.scheduled.some(q=>q.id===op.creditId),'CREDIT_UNKNOWN');i.scheduled=i.scheduled.filter(q=>q.id!==op.creditId);break;
 case 'action':i=item(s,op.itemId);need(i.revision===op.revision&&i.shortcuts.some(a=>a.slot===1),'STALE_ACTION');{const a=derivedActions(i).find(x=>x.id===op.actionId);need(a,'ACTION_UNKNOWN');const spendAmount=-a.amount;need(s.spendEvents.length<MAX_SPEND_EVENTS,'SPEND_EVENT_LIMIT');const eventId=nextId(s,'e');s.spendEvents.push({id:eventId,itemId:i.id,tag:i.name,at:now,amount:spendAmount});i.R=add(i.R,a.amount);if(i.cycle&&i.cycle.start!==null&&!i.cycle.suspended)i.cycle.S=add(i.cycle.S,spendAmount);s.undo={id:nextId(s,'u'),itemId:i.id,amount:spendAmount,eventId,...(i.cycle?.suspended?{tracked:false}:{})}}break;
 case 'undo':i=item(s,op.itemId);need(i.revision===op.revision&&s.undo?.itemId===i.id&&s.undo.id===op.undoId,'UNDO_UNAVAILABLE');if(s.undo.eventId!==undefined){const event=s.spendEvents.find(x=>x.id===s.undo.eventId);need(event&&event.reversedAt===undefined,'UNDO_EVENT');event.reversedAt=now}i.R=add(i.R,s.undo.amount);if(i.cycle&&i.cycle.start!==null&&s.undo.tracked!==false)i.cycle.S=add(i.cycle.S,-s.undo.amount);s.undo=null;break;
 case 'deleteItem':i=item(s,op.itemId);need(op.confirmed===true,'DELETE_CONFIRM');need(!referenced(s,i.id),'COMPENSATION_IN_USE');s.items=s.items.filter(x=>x.id!==i.id);if(s.undo?.itemId===i.id)s.undo=null;break;
 default:fail('OP_UNKNOWN')
 }
 validate(s);return {state:s,events,resultId};
}
// Fixed defaults, no special upgrade form. Settle known old due events first.
function migrate(old,now){
 V2.validate(old);const s=V2.settle(old,now).state;need(now>=old.lastTime,'CLOCK_ROLLBACK');s.schemaVersion=4;s.spendEvents=[];s.statistics={period:'month'};
 for(const i of s.items){const r=i.rules[0]??newRule(s,i,{unit:'month',every:1,anchor:localDate(now,s.timeZone).slice(0,7)+'-01',amount:0,resetBeforeCredit:false},now);i.rules=[viable(r)];i.cycle=emptyCycle({enabled:r.amount>0,threshold:10});i.scheduled=[]}
 return validate(compact(s));
}
function progress(i,today){
 const c=i.cycle;
 if(!c||!c.enabled)return {status:'disabled',actual:null,expected:null,lead:null};
 if(c.start===null||c.P===0||c.suspended===true)return {status:'awaiting-cycle',actual:null,expected:null,lead:null};
 if(today>=c.end)return {status:'settlement-required',actual:null,expected:null,lead:null};
 const n=days(c.start,c.end),d=days(c.start,today)+1;need(n>0&&d>0&&d<=n,'PERIOD_DAY');
 // Exact integer comparison, not a floating point boundary decision.
 const P=BigInt(c.P),S=BigInt(c.S),D=BigInt(d),N=BigInt(n),diff=S*N-P*D;
 const status=c.threshold===0?'warnings-off':S>P?'over-supplement':diff*100n>=BigInt(c.threshold)*P*N?'ahead-N':diff>0n?'ahead':'normal';
 return {status,actual:c.S/c.P,expected:d/n,lead:c.S/c.P-d/n};
}
function kind(i){return isComp(i)?'compensation':i.rules[0].resetBeforeCredit?'reset':'accumulate'}
const rank={compensation:0,accumulate:1,reset:2};
function configuredRule(i){return i.rules[0]}
function sortAmount(i){return isComp(i)?i.R:configuredRule(i).amount}
// Read-only calendar projection, including dates before the first eligible credit.
// Extrapolate recurrence phase backwards without creating any occurrence or transaction.
function calendarPhase(r,today){
 const [y,m,d]=parts(r.anchor),[Y,M,D]=parts(today);
 let k,at;
 if(r.unit==='month'||r.unit==='year'){
  const step=BigInt(r.every)*(r.unit==='year'?12n:1n),a=BigInt((y-1)*12+m-1),t=BigInt((Y-1)*12+M-1);
  const q=t-a;let j=q/step;if(q<0n&&q%step!==0n)j--;
  k=j;at=z=>{const v=a+z*step;if(v<0n||v>=9999n*12n)return null;const n=Number(v);return dateText(Math.floor(n/12)+1,n%12+1,d)};
 }else{
  const step=BigInt(r.every)*(r.unit==='week'?7n:1n),a=BigInt(date(y,m,d).getTime()/DAY),t=BigInt(date(Y,M,D).getTime()/DAY),q=t-a;let j=q/step;if(q<0n&&q%step!==0n)j--;
  k=j;at=z=>{const v=a+z*step;if(v<BigInt(date(1,1,1).getTime()/DAY)||v>BigInt(date(9999,12,31).getTime()/DAY))return null;const dt=new Date(Number(v)*DAY);return dateText(dt.getUTCFullYear(),dt.getUTCMonth()+1,dt.getUTCDate())};
 }
 let start=at(k);if(start===null||start>today){k--;start=at(k)}
 const end=at(k+1n);if(start===null||end===null||!(start<=today&&today<end))return null;
 return {start,end,d:days(start,today)+1,n:days(start,end)};
}
function budgetProgress(i,today){
 if(isComp(i))return null;
 const r=configuredRule(i),P=BigInt(r.amount),R=BigInt(i.R),deficit=P>R?P-R:0n;
 const shortfall=P===0n?null:Number(deficit)/Number(P),phase=calendarPhase(r,today);
 const expected=phase?phase.d/phase.n:null;
 const out={baseline:r.amount,shortfall,expected,start:phase?.start??null,end:phase?.end??null,status:'normal'};
 if(!i.cycle.enabled)out.status='disabled';
 else if(i.cycle.threshold===0)out.status='warnings-off';
 else if(P===0n||!phase)out.status='no-baseline';
 else if((occurrence(i.rules[0],i.rules[0].nextOccurrence)??'9999-12-31')<=today)out.status='settlement-required';
 else{const N=BigInt(phase.n),D=BigInt(phase.d),diff=deficit*N-P*D;out.status=deficit>P?'over-supplement':diff*100n>=BigInt(i.cycle.threshold)*P*N?'ahead-N':diff>0n?'ahead':'normal'}
 return out;
}
function view(s,now=s.lastTime){validate(s);if(s.items.some(i=>i.pendingCycle||i.rules?.[0]?.unit==='month'&&i.rules[0].startsOn))s=compact(copy(s));need(now>=s.lastTime,'CLOCK_ROLLBACK');const today=localDate(now,s.timeZone);return {items:s.items.slice().sort((a,b)=>rank[kind(a)]-rank[kind(b)]||sortAmount(b)-sortAmount(a)||Number(a.id.slice(1))-Number(b.id.slice(1))).map(i=>({id:i.id,name:i.name,revision:i.revision,shortcuts:derivedActions(i),...ratio(i.R,isComp(i)?0:configuredRule(i).amount),budget:budgetProgress(i,today),type:kind(i),...(isComp(i)?{fill:Math.max(0,Math.min(1,i.R/(i.growthLimit??growthLimit(i.R))))}:{}),period:progress(i,today),negative:i.R<0})),total:totals(s),undo:copy(s.undo)}}
function addDays(day,n){const [y,m,d]=parts(day),t=date(y,m,d).getTime()+n*DAY,v=new Date(t);need(Number.isFinite(t)&&v.getUTCFullYear()>=1&&v.getUTCFullYear()<=9999,'DATE_RANGE');return dateText(v.getUTCFullYear(),v.getUTCMonth()+1,v.getUTCDate())}
function statisticsWindow(s,today=localDate(s.lastTime,s.timeZone)){
 validate(s);parts(today);const st=s.statistics??{period:'month'};let from,to,label;
 if(st.period==='day'){from=today;to=addDays(today,1);label='今日消費'}
 else if(st.period==='month'){from=today.slice(0,7)+'-01';const [y,m]=parts(from);to=m===12?dateText(y+1,1,1):dateText(y,m+1,1);label='本月消費'}
 else if(st.period==='year'){const y=parts(today)[0];from=String(y).padStart(4,'0')+'-01-01';to=dateText(y+1,1,1);label='今年消費'}
 else{from=addDays(today,1-st.days);to=addDays(today,1);label='近'+st.days+'日消費'}
 return {period:st.period,...(st.period==='custom'?{days:st.days}:{}),from,to,label};
}
function localTime(ms,tz){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return p.hour+':'+p.minute}
function spendingBetween(s,from,to){
 validate(s);parts(from);parts(to);need(from<to,'SPEND_RANGE');
 let total=0,count=0;const by=new Map(),events=[];
 const row=e=>{const k=e.itemId;if(!by.has(k))by.set(k,{itemId:k,tag:e.tag??s.items.find(i=>i.id===k)?.name??'已刪除項目',total:0,count:0,events:[]});return by.get(k)};
 for(const e of s.spendEvents??[]){
  if(e.reversedAt!==undefined)continue;
  const day=localDate(e.at,s.timeZone);if(day<from||day>=to)continue;
  const entry={id:e.id,itemId:e.itemId,tag:e.tag??s.items.find(i=>i.id===e.itemId)?.name??'已刪除項目',at:e.at,date:day,time:localTime(e.at,s.timeZone),amount:e.amount};
  total=add(total,e.amount);count++;events.push(entry);const r=row(e);r.total=add(r.total,e.amount);r.count++;r.events.push(entry);
 }
 events.sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id));
 const byTag=[...by.values()].sort((a,b)=>b.total-a.total||a.tag.localeCompare(b.tag,'zh-Hant')).map(r=>({...r,events:r.events.sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id))}));
 return {from,to,total,count,byTag,events};
}
function statistics(s,today=localDate(s.lastTime,s.timeZone)){const w=statisticsWindow(s,today),v=spendingBetween(s,w.from,w.to);return {...w,...v}}
module.exports=Object.freeze({VERSION,MAX_EVENTS,MAX_SPEND_EVENTS,create,parseMoney,localDate,localTime,occurrence,settle,apply,view,statisticsWindow,spendingBetween,statistics,validate,migrate,normalize,growthLimit});

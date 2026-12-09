'use strict';
const E=require('./cycle-engine');
const need=(x,m)=>{if(!x)throw Error(m)};
const money=n=>{const a=String(Math.abs(n)).padStart(3,'0');return(n<0?'-':'')+a.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,',')+(a.endsWith('00')?'':'.'+a.slice(-2))};
// IDs bind the displayed operation to this exact build, generation, item revision and action.
function actionID(snap,entryId,kind,i,a){return ['mw187',entryId,snap.generation,kind,i.id,i.revision,a].join(':')}
function choices(snap,entryId){if(snap.state.schemaVersion!==3)return [];need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');const out=[];for(const i of snap.view.items)for(const a of i.shortcuts)out.push({id:actionID(snap,entryId,'debit',i,a.id),label:a.slot===1?'主要扣款':'小額扣款',itemId:i.id,op:{type:'action',itemId:i.id,revision:i.revision,actionId:a.id}});const u=snap.state.undo;if(u){const i=snap.state.items.find(x=>x.id===u.itemId);need(i,'UNDO_STATE');out.push({id:actionID(snap,entryId,'undo',i,u.id),label:'復原',op:{type:'undo',itemId:i.id,revision:i.revision,undoId:u.id}})}return out}
function currentDay(snap){return snap.date===E.localDate(snap.state.lastTime,snap.state.timeZone)}
function resolveAction(snap,entryId,action){need(action&&typeof action.id==='string'&&action.id.length<=256&&action.isOn===undefined,'WIDGET_ACTION');need(currentDay(snap),'STALE_FORM_DATE');const selected=choices(snap,entryId).find(c=>c.id===action.id);need(selected,'STALE_WIDGET_ACTION');return selected.op}
function refreshID(entryId){need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');return 'mw187:'+entryId+':refresh'}
function isRefresh(entryId,action){return !!action&&action.isOn===undefined&&action.id===refreshID(entryId)}
function runAction(session,entryId,action){if(isRefresh(entryId,action))return {status:'REFRESHED',snapshot:session.snapshot()};return session.commitResolved(snap=>resolveAction(snap,entryId,action))}
// Point budgets estimate the large Widget frame from screen size; no native frame measurement.
function layoutPlan(count,screenWidth=390){need(Number.isInteger(count)&&count>=0&&count<=12,'WIDGET_COUNT');const sw=Number.isFinite(screenWidth)?screenWidth:390,compact=sw<380,wide=sw>=420,width=compact?292:wide?348:320,height=compact?300:wide?356:330,pad=count>=9?4:8,head=44,gap=count>=9?2:count>=5?4:6,inner=width-2*pad,cols=count<=2?1:2,rows=Math.ceil(count/cols),row=rows?Math.floor((height-2*pad-head-gap-(rows-1)*gap)/rows):0;let index=0;const tiles=Array.from({length:rows},(_,r)=>{const n=cols===1||r===0&&count%2===1?1:2,w=Math.floor((inner-(n-1)*gap)/n);return Array.from({length:n},()=>({index:index++,width:w,height:row}))});return {width,height,pad,head,gap,inner,cols,rows,row,tiles}}
// Asset overview: all net balances divided by configured recurring credits, including future appointments.
function overviewFill(snapshot){const base=snapshot.state.items.reduce((n,i)=>n+(i.compensation===true?0n:BigInt((i.pendingCycle?.rule??i.rules[0]).amount)),0n);const R=BigInt(snapshot.view.total.R);return base===0n||R<=0n?0:R>=base?1:Number(R)/Number(base)}
function consumption(i){return i.budget?Math.max(0,Math.min(1,i.budget.shortfall??(i.R<0?1:0))):i.B>0?Math.max(0,Math.min(1,1-i.R/i.B)):i.R<0?1:0}
// Opaque, fixed paired swatches. Ratio changes only the occupied width, not the colors.
// Reference hues: compensation blue, accumulate green, reset warm brown; exactly three warning colors.
const palette=Object.freeze({
 compensation:{light:['#e0eaf2','#77a6cb'],dark:['#22384b','#32658f']},
 accumulate:{light:['#dfeee4','#69b48b'],dark:['#1c382a','#2d704c']},
 reset:{light:['#eee9df','#bbaa86'],dark:['#393227','#73664d']},
 ahead:{light:['#f6ebcb','#e2b84a'],dark:['#3e3319','#80651f'],border:'#d6ad35'},
 'ahead-N':{light:['#f8e4d3','#eea16a'],dark:['#412a1d','#884b24'],border:'#e27b32'},
 'over-supplement':{light:['#f6dcdd','#e98a8a'],dark:['#41292a','#943638'],border:'#cf4141'}
});
function paintStyle(i,dark){
 const severity={ahead:1,'ahead-N':2,'over-supplement':3},actual=i.period?.status,projected=i.budget?.status;
 // Negative balances share the highest warning hue; there is no fourth warning color.
 const status=i.R<0?'over-supplement':(severity[projected]??0)>(severity[actual]??0)?projected:actual;
 const warning=severity[status]??0,swatch=palette[warning?status:i.type]??palette.accumulate,[base,fill]=swatch[dark?'dark':'light'];
 // Warning threshold zero does not disable the proportion. The separate proportion switch does.
 const fraction=i.type==='compensation'?i.fill:actual==='disabled'?0:consumption(i);
 return {fraction:Math.max(0,Math.min(1,fraction)),base,fill,border:warning?swatch.border:null,borderWidth:warning?warning+1:0};
}
function actionZones(width,count){need(Number.isInteger(count)&&count>=0&&count<=2,'ACTION_COUNT');const secondary=count===2?Math.min(width-50,Math.max(44,Math.round(width*.20))):0;return {primary:width-secondary,secondary}}
function makeWidget(snapshot,{ListWidget,Color,Font,Size,Rect,Point,Path,DrawContext,entryId,Device},message='隔離測試 · 直接扣款',options={}){
 const w=new ListWidget(),screen=Device&&typeof Device.screenSize==='function'?Device.screenSize():null,p=layoutPlan(snapshot?snapshot.view.items.length:0,screen?Math.min(screen.width,screen.height):390);
 const dark=Device&&typeof Device.isUsingDarkAppearance==='function'?Device.isUsingDarkAppearance():true;
 const color=(l,d)=>new Color(dark?d:l);
 const colors={bg:color('#f7f8fa','#141c27'),base:color('#edf1f5','#263343'),text:color('#182b3e','#f4f6fa'),muted:color('#40576b','#c3d4e3'),track:color('#d9e0e8','#34465b'),ring:color('#4c86b6','#8cb7d9'),secondary:color('#d8e2ec','#324559')};
 w.backgroundColor=colors.bg;w.spacing=0;w.setPadding(p.pad,p.pad,p.pad,p.pad);w.refreshAfterDate=new Date(Date.now()+5*60*1000);
 const fonts=new Map();const font=(n,bold=false)=>{const k=n+':'+bold;if(!fonts.has(k))fonts.set(k,bold&&typeof Font.semiboldSystemFont==='function'?Font.semiboldSystemFont(n):Font.systemFont(n));return fonts.get(k)};
 const txt=(s,v,n,c=colors.text,bold=false)=>{const t=s.addText(v);t.font=font(n,bold);t.textColor=c;t.lineLimit=1;t.minimumScaleFactor=.55;return t};
 const amountSize=(s,max,width)=>Math.max(9,Math.min(max,Math.floor((width-8)/(Math.max(4,s.length)*.57))));
 // Solid states need no bitmap; identical partial fills share one image within this render only.
 const fills=new Map();const paintFill=(tile,i,width,height)=>{const s=paintStyle(i,dark),f=s.fraction;if(s.border){tile.borderColor=new Color(s.border);tile.borderWidth=s.borderWidth}if(f===0||f===1){tile.backgroundColor=new Color(f===0?s.base:s.fill);return}const key=[width,height,f,s.base,s.fill].join(':');if(!fills.has(key)){const d=new DrawContext();d.size=new Size(width,height);d.opaque=true;d.respectScreenScale=false;d.setFillColor(new Color(s.base));d.fillRect(new Rect(0,0,width,height));d.setFillColor(new Color(s.fill));d.fillRect(new Rect(0,0,width*f,height));fills.set(key,d.getImage())}tile.backgroundImage=fills.get(key)};
 const ringImage=(parent,f)=>{if(typeof parent.addProgress==='function'){const a=parent.addProgress(f*100,{style:'circular',progressColor:colors.ring,trackColor:colors.track,thickness:4});a.size=new Size(36,36);return}const d=new DrawContext();d.size=new Size(36,36);d.opaque=false;d.respectScreenScale=false;d.setStrokeColor(colors.track);d.setLineWidth(4);d.strokeEllipse(new Rect(3,3,30,30));if(f>0){const path=new Path(),pts=[],n=Math.max(2,Math.ceil(f*40));for(let k=0;k<=n;k++){const a=-Math.PI/2+Math.PI*2*f*k/n;pts.push(new Point(18+15*Math.cos(a),18+15*Math.sin(a)))}path.addLines(pts);d.addPath(path);d.setStrokeColor(colors.ring);d.strokePath()}parent.addImage(d.getImage()).imageSize=new Size(36,36)};
 if(snapshot?.state.schemaVersion===2){snapshot=null;message='開啟 App 或刷新帳本';options={...options,retry:true}}if(!snapshot){txt(w,'MoneyWidget · 測試',15);w.addSpacer();txt(w,message,12);if(options.retry){w.addSpacer(8);const retry=w.addStack();retry.size=new Size(0,44);retry.centerAlignContent();retry.addSpacer();txt(retry,'↻  重新整理',14,colors.text,true);retry.addSpacer();if(typeof retry.setAction==='function')retry.setAction('重新整理',{id:refreshID(entryId)})}return w}
 const view=snapshot.view,head=w.addStack();head.size=new Size(0,p.head);head.centerAlignContent();head.spacing=0;
 const ring=head.addStack();ring.size=new Size(44,44);ring.centerAlignContent();ring.addSpacer();ringImage(ring,overviewFill(snapshot));ring.addSpacer();const native=typeof ring.setAction==='function',day=currentDay(snapshot);if(native)ring.setAction('重新整理總覽',{id:refreshID(entryId)});head.addSpacer(6);
 const info=head.addStack();info.layoutVertically();info.spacing=0;const total='$'+money(view.total.R);txt(info,total,amountSize(total,23,p.inner-100),colors.text,true);txt(info,options.holdActions?message:!native?'需新版 Scriptable · 唯讀':!day?'跨日 · 點圓環結算':message,9,colors.muted);head.addSpacer();
 const opts=native&&day&&!options.holdActions?choices(snapshot,entryId):[],undo=opts.find(o=>o.op.type==='undo'),u=head.addStack();u.size=new Size(44,44);u.centerAlignContent();u.addSpacer();txt(u,'↶',21,undo?colors.text:colors.track,true);u.addSpacer();if(undo)u.setAction('復原最近扣款',{id:undo.id});w.addSpacer(p.gap);
 if(!view.items.length){txt(w,'尚無預算項目',16);w.addSpacer(5);txt(w,'開啟 MoneyWidget 新增',12,colors.muted);return w}
 for(const [ri,tiles] of p.tiles.entries()){if(ri)w.addSpacer(p.gap);const row=w.addStack();row.spacing=0;row.size=new Size(0,p.row);
 for(const [ci,g] of tiles.entries()){if(ci)row.addSpacer(p.gap);const i=view.items[g.index],itemOpts=opts.filter(o=>o.itemId===i.id&&o.op.type==='action'),zone=actionZones(g.width,i.shortcuts.length);
 const tile=row.addStack();tile.size=new Size(g.width,g.height);tile.spacing=0;tile.cornerRadius=p.rows>=5?6:10;paintFill(tile,i,g.width,g.height);tile.setPadding(0,0,0,0);
 const primary=tile.addStack();primary.size=new Size(zone.primary,g.height);primary.layoutVertically();primary.spacing=0;primary.setPadding(3,6,3,4);primary.addSpacer();const balance='$'+money(i.R);txt(primary,i.name,p.rows>=5?10:p.rows>=3?12:15,colors.text);txt(primary,balance,amountSize(balance,p.rows>=5?15:p.rows>=3?19:28,zone.primary),colors.text,true);primary.addSpacer();
 if(itemOpts[0])primary.setAction(i.name+' 主要扣款',{id:itemOpts[0].id});
 if(zone.secondary){const right=tile.addStack();right.size=new Size(zone.secondary,g.height);right.layoutVertically();right.spacing=0;right.setPadding(2,0,2,0);const top=right.addStack();top.setPadding(0,3,0,2);top.addSpacer();const label='−'+money(-i.shortcuts[0].amount);txt(top,label,amountSize(label,11,zone.secondary),colors.text,true);right.addSpacer();const second=right.addStack();second.size=new Size(zone.secondary,Math.max(20,Math.min(34,g.height-17)));second.cornerRadius=7;second.borderWidth=1;second.borderColor=colors.text;second.backgroundColor=colors.secondary;second.centerAlignContent();second.addSpacer();txt(second,'−',p.rows>=5?14:19,colors.text,true);second.addSpacer();if(itemOpts[1])second.setAction(i.name+' 小額扣款',{id:itemOpts[1].id})}
 }}
 return w
}
module.exports={makeWidget,choices,resolveAction,runAction,currentDay,money,layoutPlan,refreshID,isRefresh,consumption,actionZones,paintStyle,overviewFill};

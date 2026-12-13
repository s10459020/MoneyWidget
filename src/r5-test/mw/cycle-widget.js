'use strict';
const E=require('./cycle-engine');
const need=(x,m)=>{if(!x)throw Error(m)};
const money=n=>{const a=String(Math.abs(n)).padStart(3,'0');return(n<0?'-':'')+a.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,',')+(a.endsWith('00')?'':'.'+a.slice(-2))};
// IDs bind the displayed operation to this exact build, generation, item revision and action.
function actionID(snap,entryId,kind,i,a){return ['mw191',entryId,snap.generation,kind,i.id,i.revision,a].join(':')}
function choices(snap,entryId){if(snap.state.schemaVersion!==4)return [];need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');const out=[];for(const i of snap.view.items)for(const a of i.shortcuts)out.push({id:actionID(snap,entryId,'debit',i,a.id),label:a.slot===1?'主要扣款':'小額扣款',itemId:i.id,op:{type:'action',itemId:i.id,revision:i.revision,actionId:a.id}});const u=snap.state.undo;if(u){const i=snap.state.items.find(x=>x.id===u.itemId);need(i,'UNDO_STATE');out.push({id:actionID(snap,entryId,'undo',i,u.id),label:'復原',op:{type:'undo',itemId:i.id,revision:i.revision,undoId:u.id}})}return out}
function currentDay(snap){return snap.date===E.localDate(snap.state.lastTime,snap.state.timeZone)}
function appURL(URLScheme){if(!URLScheme||typeof URLScheme.forRunningScript!=='function')return null;const base=URLScheme.forRunningScript();if(typeof base!=='string'||!base.startsWith('scriptable://'))return null;return base.split('?')[0]}
function resolveAction(snap,entryId,action){need(action&&typeof action.id==='string'&&action.id.length<=256&&action.isOn===undefined,'WIDGET_ACTION');need(currentDay(snap),'STALE_FORM_DATE');const selected=choices(snap,entryId).find(c=>c.id===action.id);need(selected,'STALE_WIDGET_ACTION');return selected.op}
function refreshID(entryId){need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');return 'mw191:'+entryId+':refresh'}
function isRefresh(entryId,action){return !!action&&action.isOn===undefined&&action.id===refreshID(entryId)}
function runAction(session,entryId,action){if(isRefresh(entryId,action))return {status:'REFRESHED',snapshot:session.snapshot()};return session.commitResolved(snap=>resolveAction(snap,entryId,action))}
// Single geometry authority in points. Device dimensions estimate the large widget frame;
// actual iOS margins are absorbed by symmetric native spacers, not guessed per item.
function layoutPlan(count,screenWidth=390){
 need(Number.isInteger(count)&&count>=0&&count<=12,'WIDGET_COUNT');
 const sw=Number.isFinite(screenWidth)?screenWidth:390,compact=sw<380,wide=sw>=420;
 const width=compact?292:wide?348:320,height=compact?300:wide?356:330,pad=count>=9?4:8,head=44,gap=count>=9?2:count>=5?4:6,inner=width-2*pad,cols=count<=2?1:2,rows=Math.ceil(count/cols),row=rows?Math.floor((height-2*pad-head-gap-(rows-1)*gap)/rows):0;
 const dense=rows>=5,small=rows>=3;
 const fonts={name:dense?10:small?11:count<=2?14:12,balance:dense?14:small?17:count<=2?24:19,debit:dense?9:11,total:23,status:9};
 const box=(x,y,width,height)=>({x,y,width,height});
 const icons={marker:dense?10:small?12:14,undo:24,refresh:18};
 const header={ring:box(0,0,44,44),info:box(50,0,inner-100,44),period:box(50,0,inner-100,10),total:box(50,11,inner-100,22),status:box(50,34,inner-100,10),undo:box(inner-44,0,44,44),gap:6};
 let index=0;
 const tiles=Array.from({length:rows},(_,r)=>{
  const n=cols===1||r===0&&count%2===1?1:2,w=(inner-(n-1)*gap)/n;
  return Array.from({length:n},(_,c)=>{
   const x=c*(w+gap),y=head+gap+r*(row+gap),inset=4,markerW=18,markerGap=3,opW=52,primaryW=w-opW;
   const nameH=fonts.name+3,balanceH=fonts.balance+4,lineGap=1,infoH=nameH+lineGap+balanceH,infoY=Math.floor((row-infoH)/2),infoX=inset+markerW+markerGap,infoW=primaryW-infoX-inset;
   const debitH=fonts.debit+3,button=Math.min(34,row-2*3-debitH-1),debitY=3,buttonY=row-3-button;
   need(infoY>=0&&infoW>=1&&button>=20&&buttonY>=debitY+debitH,'LAYOUT_GEOMETRY');
   const primary=box(0,0,primaryW,row),marker=box(inset,infoY,markerW,infoH),info=box(infoX,infoY,infoW,infoH),name=box(infoX,infoY,infoW,nameH),balance=box(infoX,infoY+nameH+lineGap,infoW,balanceH),operation=box(primaryW,0,opW,row),debit=box(primaryW,debitY,opW,debitH),secondary=box(primaryW,buttonY,opW,button);
   return {index:index++,x,y,width:w,height:row,primary,marker,info,name,balance,operation,debit,secondary,radius:dense?6:10};
  })
 });
 return {width,height,pad,head,gap,inner,cols,rows,row,fonts,icons,header,tiles};
}
// Asset overview: all net balances divided by configured recurring credits, including future appointments.
function overviewFill(snapshot){const base=snapshot.state.items.reduce((n,i)=>n+(i.compensation===true?0n:BigInt(i.rules[0].amount)),0n);const R=BigInt(snapshot.view.total.R);return base===0n||R<=0n?0:R>=base?1:Number(R)/Number(base)}
function daysBetween(from,to){return Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000)}
function addDays(day,n){const t=Date.parse(day+'T00:00:00Z')+n*86400000,d=new Date(t);need(Number.isFinite(t)&&d.getUTCFullYear()<=9999,'PERIOD_WINDOW');return d.toISOString().slice(0,10)}
function firstOccurrenceOnOrAfter(r,from){
 let k=r.nextOccurrence,d=E.occurrence(r,k);if(d===null||d>=from)return d===null?null:k;
 const delta=daysBetween(d,from);let jump=0;
 if(r.unit==='day'||r.unit==='week')jump=Math.floor(delta/(r.every*(r.unit==='week'?7:1)));
 else{const [y,m]=d.split('-').map(Number),[Y,M]=from.split('-').map(Number),units=r.unit==='month'?(Y-y)*12+M-m:Y-y;jump=Math.floor(units/r.every)}
 k+=jump;d=E.occurrence(r,k);while(d!==null&&d<from){k++;d=E.occurrence(r,k)}return d===null?null:k;
}
// Forecast = all balances already in the ledger + credits still scheduled in the selected
// forward window. Expenses are already reflected in R, so never subtract the spend ledger
// again. Compensation transfers only move existing balances and are not new income.
function periodRemaining(snapshot,stats=E.statistics(snapshot.state,snapshot.date)){
 const from=snapshot.date,to=stats.period==='custom'?addDays(from,stats.days):stats.to;need(to>from,'PERIOD_WINDOW');
 const current=BigInt(snapshot.view.total.R);let upcoming=0n,occurrences=0;
 for(const i of snapshot.state.items){
  const r=i.rules?.[0];
  if(r&&r.amount>0){
   let k=firstOccurrenceOnOrAfter(r,from);
   while(k!==null){const date=E.occurrence(r,k);if(date===null||date>=to)break;upcoming+=BigInt(r.amount);occurrences++;need(occurrences<=50000,'PROJECTION_LIMIT');k++}
  }
  for(const q of i.scheduled??[])if(q.date>=from&&q.date<to)upcoming+=BigInt(q.amount);
 }
 const total=current+upcoming,limit=BigInt(Number.MAX_SAFE_INTEGER);
 need(current<=limit&&current>=-limit&&upcoming<=limit&&total<=limit&&total>=-limit,'PERIOD_BUDGET_OVERFLOW');
 const label=stats.period==='day'?'今日預估可用':stats.period==='month'?'本月預估可用':stats.period==='year'?'今年預估可用':'未來'+stats.days+'日預估可用';
 const breakdown='帳上 $'+money(Number(current))+' + 待入帳 $'+money(Number(upcoming));
 return {current:Number(current),upcoming:Number(upcoming),remaining:Number(total),label,breakdown,from,to};
}
// Neutral opaque balance track/fill; markers never affect fill width.
const neutral=Object.freeze({light:['#e8e8ea','#c7c7cb'],dark:['#303032','#202022']});
const category=Object.freeze({compensation:{light:'#32658f',dark:'#65a9d9'},accumulate:{light:'#2d704c',dark:'#69b48b'},reset:{light:'#73664d',dark:'#bbaa86'}});
const warningColors=Object.freeze({ahead:'#d6ad35','ahead-N':'#e27b32','over-supplement':'#cf4141'});
function paintStyle(i,dark){
 const severity={ahead:1,'ahead-N':2,'over-supplement':3},actual=i.period?.status,projected=i.budget?.status;
 const status=i.R<0?'over-supplement':(severity[projected]??0)>(severity[actual]??0)?projected:actual;
 const warning=severity[status]??0,appearance=dark?'dark':'light',[base,fill]=neutral[appearance],border=warning?warningColors[status]:null;
 return {fraction:Math.max(0,Math.min(1,i.fill)),base,fill,marker:warning?'▲':'●',markerColor:border??(category[i.type]??category.accumulate)[appearance],border,borderWidth:warning?warning+1:0};
}
function makeWidget(snapshot,{ListWidget,Color,Font,Size,Rect,Point,Path,DrawContext,LinearGradient,SFSymbol,entryId,Device,URLScheme},message='隔離測試 · 直接扣款',options={}){
 const w=new ListWidget(),screen=Device&&typeof Device.screenSize==='function'?Device.screenSize():null,p=layoutPlan(snapshot?snapshot.view.items.length:0,screen?Math.min(screen.width,screen.height):390);
 // Native dynamic colors resolve at presentation; Device appearance is unsupported in widgets.
 const color=(l,d)=>Color.dynamic(new Color(l),new Color(d));
 const colors={bg:color('#f7f8fa','#101010'),text:color('#182b3e','#d6d6d6'),muted:color('#40576b','#a9a9ad'),track:color('#d9e0e8','#4a4a4d'),ring:color('#4c86b6','#8cb7d9'),secondary:color('#d8e2ec','#404042'),secondaryText:color('#182b3e','#d0d0d0'),outline:color('#b5b5b8','#666669')};
 w.backgroundColor=colors.bg;w.spacing=0;w.setPadding(p.pad,p.pad,p.pad,p.pad);w.refreshAfterDate=new Date(Date.now()+5*60*1000);
 const fonts=new Map();const font=(n,bold=false)=>{const k=n+':'+bold;if(!fonts.has(k))fonts.set(k,bold&&typeof Font.semiboldSystemFont==='function'?Font.semiboldSystemFont(n):Font.systemFont(n));return fonts.get(k)};
 const txt=(s,v,n,c=colors.text,bold=false)=>{const t=s.addText(v);t.font=font(n,bold);t.textColor=c;t.lineLimit=1;t.minimumScaleFactor=.55;return t};
 // Explicit line boxes isolate glyph widths and reserve a fixed baseline band.
 const fixed=(parent,b,vertical=false)=>{const st=parent.addStack();st.size=new Size(b.width,b.height);st.spacing=0;st.setPadding(0,0,0,0);if(vertical)st.layoutVertically();else st.centerAlignContent();return st};
 const line=(parent,b,value,size,c,bold=false,align='left')=>{const st=fixed(parent,b);if(value!==null){if(align!=='left')st.addSpacer();const text=txt(st,value,size,c,bold);if(align==='left'&&typeof text.leftAlignText==='function')text.leftAlignText();if(align==='right'&&typeof text.rightAlignText==='function')text.rightAlignText();if(align!=='right')st.addSpacer()}return st};
 // SF symbol images, not glyph text. Fit a square image into a fixed square slot.
 // Explicit equal side spacers avoid flexible-space competition; native tint follows appearance.
 const iconImages=new Map();
 const icon=(parent,b,name,diameter,tint)=>{need(diameter>0&&diameter<=Math.min(b.width,b.height),'ICON_GEOMETRY');if(!iconImages.has(name)){const symbol=SFSymbol.named(name)||(name==='arrow.uturn.left'?SFSymbol.named('arrow.counterclockwise'):null);need(symbol&&symbol.image,'ICON_UNAVAILABLE:'+name);iconImages.set(name,symbol.image)}const inset=(b.width-diameter)/2;if(inset>0)parent.addSpacer(inset);const image=parent.addImage(iconImages.get(name));image.imageSize=new Size(diameter,diameter);image.resizable=true;image.applyFittingContentMode();image.centerAlignImage();image.tintColor=tint;if(inset>0)parent.addSpacer(inset);return image};
 const circleButton=(parent,b,name,diameter,c)=>{const st=fixed(parent,b);st.cornerRadius=b.width/2;st.backgroundColor=colors.secondary;st.borderColor=colors.outline;st.borderWidth=1;icon(st,b,name,diameter,c);return st};
 // Native gradient with coincident stops preserves the exact full-card balance boundary.
 const paintFill=(tile,light,dark)=>{const f=light.fraction,base=color(light.base,dark.base),fill=color(light.fill,dark.fill);tile.borderColor=light.border?new Color(light.border):colors.outline;tile.borderWidth=light.borderWidth||1;if(f===0||f===1){tile.backgroundColor=f===0?base:fill;return}const gradient=new LinearGradient();gradient.startPoint=new Point(0,.5);gradient.endPoint=new Point(1,.5);gradient.colors=[fill,fill,base,base];gradient.locations=[0,f,f,1];tile.backgroundGradient=gradient};

 const ringImage=(parent,f)=>{if(typeof parent.addProgress==='function'){const a=parent.addProgress(f*100,{style:'circular',progressColor:colors.ring,trackColor:colors.track,thickness:4});a.size=new Size(36,36);return}const d=new DrawContext();d.size=new Size(36,36);d.opaque=false;d.respectScreenScale=false;d.setStrokeColor(new Color('#77777a'));d.setLineWidth(4);d.strokeEllipse(new Rect(3,3,30,30));if(f>0){const path=new Path(),pts=[],n=Math.max(2,Math.ceil(f*40));for(let k=0;k<=n;k++){const a=-Math.PI/2+Math.PI*2*f*k/n;pts.push(new Point(18+15*Math.cos(a),18+15*Math.sin(a)))}path.addLines(pts);d.addPath(path);d.setStrokeColor(new Color('#6996b5'));d.strokePath()}parent.addImage(d.getImage()).imageSize=new Size(36,36)};
 // All normal, empty and error views use the same centered content column.
 const frame=w.addStack();frame.spacing=0;frame.setPadding(0,0,0,0);frame.addSpacer();const content=frame.addStack();content.layoutVertically();content.size=new Size(p.inner,0);content.spacing=0;content.setPadding(0,0,0,0);frame.addSpacer();
 if(snapshot?.state.schemaVersion===2){snapshot=null;message='開啟 App 或刷新帳本';options={...options,retry:true}}
 if(!snapshot){line(content,{width:p.inner,height:24},'MoneyWidget · 測試',15,colors.text,true);content.addSpacer();line(content,{width:p.inner,height:24},message,12,colors.muted);if(options.retry){content.addSpacer(8);const retry=fixed(content,{width:p.inner,height:p.head});retry.addSpacer();const retryIcon=fixed(retry,{width:p.icons.refresh,height:p.icons.refresh});icon(retryIcon,{width:p.icons.refresh,height:p.icons.refresh},'arrow.clockwise',p.icons.refresh,colors.text);retry.addSpacer(6);txt(retry,'重新整理',14,colors.text,true);retry.addSpacer();if(typeof retry.setAction==='function')retry.setAction('重新整理',{id:refreshID(entryId)})}return w}
 const view=snapshot.view,h=p.header,F=p.fonts,head=fixed(content,{width:p.inner,height:p.head});
 const ring=fixed(head,h.ring);ring.addSpacer();ringImage(ring,overviewFill(snapshot));ring.addSpacer();const native=typeof ring.setAction==='function',day=currentDay(snapshot);if(native)ring.setAction('重新整理總覽',{id:refreshID(entryId)});head.addSpacer(h.gap);
 const info=fixed(head,h.info,true),stats=E.statistics(snapshot.state,snapshot.date),summary=periodRemaining(snapshot,stats);line(info,h.period,summary.label,F.status,colors.muted);info.addSpacer(h.total.y-h.period.y-h.period.height);const totalLine=line(info,h.total,'$'+money(summary.remaining),F.total,colors.text,true),target=appURL(URLScheme);if(target)totalLine.url=target;info.addSpacer(h.status.y-h.total.y-h.total.height);const statusText=options.holdActions?message:!native?'需新版 Scriptable · 唯讀':!day?'跨日 · 點圓環結算':summary.breakdown;line(info,h.status,statusText,F.status,colors.muted);info.addSpacer(h.info.height-h.status.y-h.status.height);head.addSpacer(h.gap);
 const opts=native&&day&&!options.holdActions?choices(snapshot,entryId):[],undo=opts.find(o=>o.op.type==='undo'),u=circleButton(head,h.undo,'arrow.uturn.left',p.icons.undo,undo?colors.secondaryText:colors.muted);if(undo)u.setAction('復原最近扣款',{id:undo.id});content.addSpacer(p.gap);
 if(!view.items.length){line(content,{width:p.inner,height:24},'尚無預算項目',16,colors.text);content.addSpacer(5);line(content,{width:p.inner,height:20},'開啟 MoneyWidget 新增',12,colors.muted);return w}
 for(const [ri,tiles] of p.tiles.entries()){if(ri)content.addSpacer(p.gap);const row=fixed(content,{width:p.inner,height:p.row});
 for(const [ci,g] of tiles.entries()){if(ci)row.addSpacer(p.gap);const i=view.items[g.index],itemOpts=opts.filter(o=>o.itemId===i.id&&o.op.type==='action'),style=paintStyle(i,false),darkStyle=paintStyle(i,true);
 const tile=fixed(row,g);tile.cornerRadius=g.radius;paintFill(tile,style,darkStyle);
 const primary=fixed(tile,g.primary);primary.addSpacer(g.marker.x);
 const marker=fixed(primary,g.marker);icon(marker,g.marker,style.marker==='▲'?'triangle.fill':'circle.fill',p.icons.marker,color(style.markerColor,darkStyle.markerColor));
 primary.addSpacer(g.info.x-g.marker.x-g.marker.width);
 const itemInfo=fixed(primary,g.info,true);
 line(itemInfo,g.name,i.name,F.name,colors.text);
 itemInfo.addSpacer(g.balance.y-g.name.y-g.name.height);
 line(itemInfo,g.balance,'$'+money(i.R),F.balance,colors.text,true);
 primary.addSpacer(g.primary.width-g.info.x-g.info.width);
 // The right column always exists; no shortcut can move the marker or either text line.
 const right=fixed(tile,g.operation,true);
 right.addSpacer(g.debit.y);
 line(right,g.debit,i.shortcuts.length?'−'+money(-i.shortcuts[0].amount):null,F.debit,colors.muted,true,'center');
 right.addSpacer(g.secondary.y-g.debit.y-g.debit.height);
 const second=fixed(right,g.secondary);
 if(i.shortcuts.length===2){const diameter=24;second.addSpacer((g.secondary.width-diameter)/2);const ring=second.addStack();ring.size=new Size(diameter,diameter);ring.cornerRadius=diameter/2;ring.backgroundColor=colors.bg;ring.borderColor=colors.outline;ring.borderWidth=1;ring.centerAlignContent();const dot=ring.addStack();dot.size=new Size(6,6);dot.cornerRadius=3;dot.backgroundColor=colors.secondaryText;second.addSpacer((g.secondary.width-diameter)/2);if(itemOpts[1])second.setAction(i.name+' 小額扣款',{id:itemOpts[1].id})}
 right.addSpacer(g.height-g.secondary.y-g.secondary.height);
 // One shortcut retains the whole-card tap target; two shortcuts have disjoint primary/secondary zones.
 if(itemOpts[0])(i.shortcuts.length===2?primary:tile).setAction(i.name+' 主要扣款',{id:itemOpts[0].id});
 }}

 return w
}
module.exports={makeWidget,choices,resolveAction,runAction,currentDay,money,layoutPlan,refreshID,isRefresh,paintStyle,overviewFill,periodRemaining,appURL};

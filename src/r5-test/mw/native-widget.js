'use strict';
const E=require('./engine');
const need=(x,m)=>{if(!x)throw Error(m)};
const money=n=>{const a=String(Math.abs(n)).padStart(3,'0');return(n<0?'-':'')+a.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,',')+(a.endsWith('00')?'':'.'+a.slice(-2))};
// IDs bind the displayed operation to this exact build, generation, item revision and action.
function actionID(snap,entryId,kind,i,a){return ['mw15',entryId,snap.generation,kind,i.id,i.revision,a].join(':')}
function choices(snap,entryId){need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');const out=[];for(const i of snap.state.items)for(const a of i.shortcuts)out.push({id:actionID(snap,entryId,'debit',i,a.id),label:'−'+money(-a.amount),itemId:i.id,op:{type:'action',itemId:i.id,revision:i.revision,actionId:a.id}});const u=snap.state.undo;if(u){const i=snap.state.items.find(x=>x.id===u.itemId);need(i,'UNDO_STATE');out.push({id:actionID(snap,entryId,'undo',i,u.id),label:'復原',op:{type:'undo',itemId:i.id,revision:i.revision,undoId:u.id}})}return out}
function currentDay(snap){return snap.date===E.localDate(snap.state.lastTime,snap.state.timeZone)}
function resolveAction(snap,entryId,action){need(action&&typeof action.id==='string'&&action.id.length<=256&&action.isOn===undefined,'WIDGET_ACTION');need(currentDay(snap),'STALE_FORM_DATE');const selected=choices(snap,entryId).find(c=>c.id===action.id);need(selected,'STALE_WIDGET_ACTION');return selected.op}
function refreshID(entryId){need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');return 'mw15:'+entryId+':refresh'}
function isRefresh(entryId,action){return !!action&&action.isOn===undefined&&action.id===refreshID(entryId)}
function runAction(session,entryId,action){if(isRefresh(entryId,action))return {status:'REFRESHED',snapshot:session.readOnlySnapshot()};return session.commitResolved(snap=>resolveAction(snap,entryId,action))}
// A conservative large-widget budget; screen width is only an estimate, not a measured widget frame.
function layoutPlan(count,screenWidth=390){need(Number.isInteger(count)&&count>=0&&count<=6,'WIDGET_COUNT');const screen=Number.isFinite(screenWidth)?screenWidth:390;const compact=screen<380,wide=screen>=420;const width=compact?292:wide?348:320,height=compact?300:wide?356:330,pad=12,head=count>=5?44:52,gap=count>=5?4:count>=3?6:8,available=height-2*pad-head-gap;const row=count?Math.floor((available-(count-1)*gap)/count):0;return {width,height,pad,head,gap,row,mode:count<=2?'roomy':count<=4?'balanced':'dense',inner:width-2*pad}}
function makeWidget(snapshot,{ListWidget,Color,Font,Size,Rect,Point,Path,DrawContext,entryId,Device},message='隔離測試 · 直接扣款'){
 const w=new ListWidget(),screen=Device&&typeof Device.screenSize==='function'?Device.screenSize():null,p=layoutPlan(snapshot?snapshot.view.items.length:0,screen?Math.min(screen.width,screen.height):390);
 const c=(light,dark)=>typeof Color.dynamic==='function'?Color.dynamic(new Color(light),new Color(dark)):new Color(dark);
 const colors={bg:c('#f2f5fa','#101a29'),card:c('#ffffff','#1b2a3d'),text:c('#15283d','#f4f8ff'),muted:c('#526981','#a9bfd6'),track:c('#e1e8f0','#3b4c62'),ok:c('#1676a6','#76c6f2'),warn:c('#94600e','#f4c171'),bad:c('#b53145','#ff92a2'),button:c('#e5eff9','#304963'),disabled:c('#e7ebf0','#253448')};
 const tone=i=>i.R<0?colors.bad:i.fill<.25?colors.warn:colors.ok;
 w.backgroundColor=colors.bg;w.setPadding(p.pad,p.pad,p.pad,p.pad);w.refreshAfterDate=new Date(Date.now()+5*60*1000);
 const font=(n,bold=false)=>bold&&typeof Font.semiboldSystemFont==='function'?Font.semiboldSystemFont(n):Font.systemFont(n);
 const txt=(s,v,n,color=colors.text,bold=false)=>{const t=s.addText(v);t.font=font(n,bold);t.textColor=color;t.lineLimit=1;t.minimumScaleFactor=.65;return t};
 const amountSize=(s,max)=>Math.max(9,Math.min(max,Math.floor(max*12/Math.max(12,s.length))));
 const progress=(parent,i,width,ring=false)=>{const f=Math.max(0,Math.min(1,i.fill)),color=tone(i),h=ring?38:5;
  if(typeof parent.addProgress==='function'){const a=parent.addProgress(f*100,{style:ring?'circular':'linear',progressColor:color,trackColor:colors.track,thickness:ring?4:5});a.size=new Size(ring?h:width,h);return}
  const d=new DrawContext();d.size=new Size(ring?h:width,h);d.opaque=false;d.respectScreenScale=false;if(ring){d.setStrokeColor(colors.track);d.setLineWidth(4);d.strokeEllipse(new Rect(3,3,32,32));if(f>0){const path=new Path(),n=Math.max(2,Math.ceil(f*40)),pts=[];for(let k=0;k<=n;k++){const a=-Math.PI/2+Math.PI*2*f*k/n;pts.push(new Point(19+16*Math.cos(a),19+16*Math.sin(a)))}path.addLines(pts);d.addPath(path);d.setStrokeColor(color);d.strokePath()}}else{d.setFillColor(colors.track);d.fillRect(new Rect(0,0,width,h));d.setFillColor(color);d.fillRect(new Rect(0,0,width*f,h))}parent.addImage(d.getImage()).imageSize=new Size(ring?h:width,h)};
 if(!snapshot){txt(w,'MoneyWidget · 測試',15);w.addSpacer();txt(w,message,12);return w}
 const view=snapshot.view,head=w.addStack();head.centerAlignContent();head.size=new Size(0,p.head);const ring=head.addStack();ring.centerAlignContent();ring.size=new Size(42,42);progress(ring,view.total,38,true);if(typeof ring.setAction==='function')ring.setAction('重新整理總覽',{id:refreshID(entryId)});head.addSpacer(8);const info=head.addStack();info.layoutVertically();txt(info,'總剩餘 · Test',10,colors.muted);const total='$'+money(view.total.R);txt(info,total,amountSize(total,p.mode==='dense'?22:26),tone(view.total),true);
 const native=typeof head.setAction==='function',day=currentDay(snapshot),opts=native&&day?choices(snapshot,entryId):[];txt(info,!native?'需新版 Scriptable · 唯讀':!day?'跨日 · 開啟管理結算':message,9,colors.muted);head.addSpacer();
 const button=(parent,label,choice,width,height)=>{const b=parent.addStack();b.centerAlignContent();b.cornerRadius=9;b.backgroundColor=choice?colors.button:colors.disabled;b.size=new Size(width,height);b.setPadding(2,3,2,3);b.addSpacer();txt(b,label,amountSize(label,p.mode==='dense'?12:15),choice?colors.text:colors.muted,true);b.addSpacer();if(choice)b.setAction(label,{id:choice.id});return b};
 button(head,'↶',opts.find(c=>c.op.type==='undo'),34,32);w.addSpacer(p.gap);
 if(!view.items.length){const empty=w.addStack();empty.layoutVertically();empty.backgroundColor=colors.card;empty.cornerRadius=12;empty.setPadding(14,14,14,14);txt(empty,'尚無預算項目',17,colors.text,true);empty.addSpacer(6);txt(empty,'開啟 MoneyWidget 新增',13,colors.muted);w.addSpacer();return w}
 for(const [index,i] of view.items.entries()){if(index)w.addSpacer(p.gap);const itemOpts=opts.filter(o=>o.itemId===i.id),row=w.addStack();row.size=new Size(0,p.row);row.backgroundColor=colors.card;row.cornerRadius=p.mode==='dense'?9:13;const inset=p.mode==='dense'?5:9;row.setPadding(inset,inset,inset,inset);row.centerAlignContent();
  const balance='$'+money(i.R);
  if(p.mode==='roomy'){
   row.layoutVertically();row.addSpacer();const labels=row.addStack();labels.centerAlignContent();txt(labels,i.name,p.mode==='roomy'?16:13,colors.text,true);labels.addSpacer(4);txt(labels,balance,amountSize(balance,p.mode==='roomy'?21:16),tone(i),true);row.addSpacer(4);progress(row,i,p.inner-inset*2);
   if(itemOpts.length){row.addSpacer(5);const buttons=row.addStack(),bw=Math.floor((p.inner-2*inset-(itemOpts.length-1)*6)/itemOpts.length);for(const [j,o] of itemOpts.entries()){if(j)buttons.addSpacer(6);button(buttons,o.label,o,bw,p.mode==='roomy'?32:23)}}
   row.addSpacer();
  }else{
   const detail=row.addStack();detail.layoutVertically();const buttonW=p.mode==='dense'?58:64,used=itemOpts.length*(buttonW+4),dw=p.inner-2*inset-used;detail.size=new Size(Math.max(84,dw),0);const labels=detail.addStack();if(p.mode==='balanced'){labels.layoutVertically();txt(labels,i.name,12,colors.text,true);txt(labels,balance,amountSize(balance,15),tone(i),true)}else{txt(labels,i.name,11,colors.text,true);labels.addSpacer(2);txt(labels,balance,amountSize(balance,13),tone(i),true)}detail.addSpacer(3);progress(detail,i,Math.max(70,dw));for(const o of itemOpts){row.addSpacer(4);button(row,o.label,o,buttonW,Math.max(25,p.row-2*inset))}
  }
 }
 return w
}
module.exports={makeWidget,choices,resolveAction,runAction,currentDay,money,layoutPlan,refreshID,isRefresh};

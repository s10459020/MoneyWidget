'use strict';
const E=require('../src/engine'),G=require('../src/gui'),fs=require('fs'),path=require('path');
let s=E.create({now:Date.parse('2026-12-06T00:00:00+08:00'),timeZone:'Asia/Taipei'});
for(const [name,initial,shortcuts] of [['餐飲',300000,[null,-10000]],['交通',180000,[-5000,-10000]]])s=E.apply(s,s.lastTime,{type:'addItem',name,initial,shortcuts}).state;
s=E.apply(s,s.lastTime,{type:'addRule',itemId:s.items[0].id,rule:{unit:'month',every:1,anchor:'2026-12-28',amount:500000,resetBeforeCredit:true}}).state;
const dir=path.resolve(__dirname,'../../evidence');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'gui-synthetic-preview.html'),G.page({state:s,view:E.view(s),generation:7,date:'2026-12-06'},'test'));

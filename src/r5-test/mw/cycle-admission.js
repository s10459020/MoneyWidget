'use strict';
const hash=require('./hash'),{verify}=require('./script-body');
const need=(v,m)=>{if(!v)throw Error(m)};
const ROOT='MoneyWidget-R5-synthetic-test-v1', OWNER='owner.json', BODY=JSON.stringify({schema:'mw-r5-test-owner/v1',scope:'synthetic-only',channel:'test',appId:'moneywidget'});
const DATA=['state.json','backup.json','candidate.json','migration-v2.json'];
function admit(e){
 const {FileManager,module,entryId,Data}=e,fm=FileManager.local(),cloud=FileManager.iCloud(),roots=[fm,cloud];
 need(fm.documentsDirectory()!==cloud.documentsDirectory(),'TEST_ROOT_ID');
 const matches=roots.filter(f=>f.joinPath(f.documentsDirectory(),'MoneyWidget.js')===module?.filename);
 need(matches.length===1,'TEST_SCRIPT_PATH_REQUIRED');
 const scripts=matches[0],other=roots.find(f=>f!==scripts),file=module.filename;
 function checkScript(){need(scripts.fileExists(file)&&!scripts.isDirectory(file),'TEST_SCRIPT_REQUIRED');const names=scripts.listContents(scripts.documentsDirectory());need(names.includes('MoneyWidget.js')&&!names.some(n=>n!=='MoneyWidget.js'&&n.toLowerCase()==='moneywidget.js'),'TEST_CASE_CONFLICT');need(!other.listContents(other.documentsDirectory()).some(n=>['moneywidget.js','moneywidget.js.backup','moneywidget.js.stage','moneywidget.js.receipt','moneywidget.js.intent'].includes(n.toLowerCase())),'TEST_OTHER_ROOT_CONFLICT')}
 checkScript();
 need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');
 const raw=scripts.readString(file);verify(raw,entryId,'MW_ENTRY_ID',x=>hash(Data.fromString(x).getBytes()));
 const root=fm.joinPath(fm.libraryDirectory(),ROOT),p=k=>fm.joinPath(root,k),owner=p(OWNER);
 const identity=()=>{checkScript();need(scripts.readString(file)===raw,'MW_EXECUTION_CHANGED')};
 function state(){identity();if(!fm.fileExists(root))return 'fresh';need(fm.isDirectory(root),'TEST_ROOT_TYPE');const names=fm.listContents(root);need(names.every(n=>n===OWNER||DATA.includes(n)),'TEST_UNKNOWN_FILE');need(fm.fileExists(owner)&&!fm.isDirectory(owner)&&fm.readString(owner)===BODY,'TEST_OWNER_REQUIRED');for(const n of names)need(!fm.isDirectory(p(n)),'TEST_FILE_TYPE');return 'owned'}
 function create(){need(e.config?.runsInApp===true&&!e.config?.runsInWidget,'TEST_APP_REQUIRED');need(state()==='fresh','TEST_ROOT_EXISTS');fm.createDirectory(root,false);need(fm.isDirectory(root)&&fm.listContents(root).length===0,'TEST_ROOT_CHANGED');identity();fm.writeString(owner,BODY);need(state()==='owned','TEST_OWNER_READBACK')}
 function guard(){need(state()==='owned','TEST_OWNER_REQUIRED')}
 function io(base){let reading=false;const check=k=>need(DATA.includes(k),'TEST_FILE_SCOPE'),readGuard=()=>{if(!reading)guard()},writeGuard=()=>{need(!reading,'TEST_READ_BATCH_WRITE');guard()};return {readBatch(fn){need(!reading,'TEST_READ_BATCH_NESTED');guard();reading=true;try{return fn()}finally{reading=false;guard()}},exists(k){check(k);readGuard();return base.exists(k)},read(k){check(k);readGuard();return base.read(k)},write(k,v){check(k);writeGuard();base.write(k,v);guard()},replace(a,b,o){check(a);check(b);check(o.backup);writeGuard();base.replace(a,b,o);guard()},remove(k){check(k);writeGuard();base.remove(k);guard()}}}
 return {fm,root,state,create,guard,io};
}
module.exports={admit,ROOT,OWNER,BODY};

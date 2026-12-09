'use strict';
const hash=require('./hash');
const need=(v,m)=>{if(!v)throw Error(m)};
const ROOT='MoneyWidget-R5-synthetic-test-v1', OWNER='owner.json', BODY=JSON.stringify({schema:'mw-r5-test-owner/v1',scope:'synthetic-only',channel:'test',appId:'moneywidget'});
const DATA=['state.json','backup.json','candidate.json'];
function admit(e){
 const {FileManager,module,entryId,Data}=e,fm=FileManager.local(),other=FileManager.iCloud(),file=fm.joinPath(fm.documentsDirectory(),'MoneyWidget.js'),otherFile=other.joinPath(other.documentsDirectory(),'MoneyWidget.js');
 need(module?.filename===file&&fm.fileExists(file)&&!fm.isDirectory(file),'TEST_LOCAL_SCRIPT_REQUIRED');
 need(other.documentsDirectory()!==fm.documentsDirectory()&&!other.listContents(other.documentsDirectory()).some(n=>n.toLowerCase()==='moneywidget.js'),'TEST_OTHER_ROOT_CONFLICT');
 const marker='const MW_ENTRY_ID="'+entryId+'";\n';need(/^[a-f0-9]{64}$/.test(entryId),'MW_ENTRY_ID');
 const raw=fm.readString(file);need(raw.startsWith(marker)&&hash(Data.fromString('const MW_ENTRY_ID="'+'0'.repeat(64)+'";\n'+raw.slice(marker.length)).getBytes())===entryId,'MW_EXECUTION_CHANGED');
 const root=fm.joinPath(fm.libraryDirectory(),ROOT),p=k=>fm.joinPath(root,k),owner=p(OWNER);
 const identity=()=>need(fm.fileExists(file)&&fm.readString(file)===raw,'MW_EXECUTION_CHANGED');
 function state(){identity();if(!fm.fileExists(root))return 'fresh';need(fm.isDirectory(root),'TEST_ROOT_TYPE');const names=fm.listContents(root);need(names.every(n=>n===OWNER||DATA.includes(n)),'TEST_UNKNOWN_FILE');need(fm.fileExists(owner)&&!fm.isDirectory(owner)&&fm.readString(owner)===BODY,'TEST_OWNER_REQUIRED');for(const n of names)need(!fm.isDirectory(p(n)),'TEST_FILE_TYPE');return 'owned'}
 function create(){need(e.config?.runsInApp===true&&!e.config?.runsInWidget,'TEST_APP_REQUIRED');need(state()==='fresh','TEST_ROOT_EXISTS');fm.createDirectory(root,false);need(fm.isDirectory(root)&&fm.listContents(root).length===0,'TEST_ROOT_CHANGED');identity();fm.writeString(owner,BODY);need(state()==='owned','TEST_OWNER_READBACK')}
 function guard(){need(state()==='owned','TEST_OWNER_REQUIRED')}
 function io(base){const check=k=>need(DATA.includes(k),'TEST_FILE_SCOPE');return {exists(k){check(k);guard();return base.exists(k)},read(k){check(k);guard();return base.read(k)},write(k,v){check(k);guard();base.write(k,v);guard()},replace(a,b,o){check(a);check(b);check(o.backup);guard();base.replace(a,b,o);guard()},remove(k){check(k);guard();base.remove(k);guard()}}}
 return {fm,root,state,create,guard,io};
}
module.exports={admit,ROOT,OWNER,BODY};

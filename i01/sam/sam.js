"use strict";
// R2 S02: single manually maintained SAM. No SAM self-update.
// SHA-256 implementation inherited from SAM-22, blob f441b2159285e3d7f789870143ccd386f08a203a.
const must=(v,m)=>{if(!v)throw Error(m)};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pos=n=>Number.isSafeInteger(n)&&n>0;
const hex=(s,n)=>typeof s==="string"&&s.length===n&&/^[0-9a-f]+$/.test(s);
const ver=s=>typeof s==="string"&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(s)&&s.split(".").every(x=>Number.isSafeInteger(Number(x)));
const cmp=(a,b)=>{const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;return 0};
const appId=x=>typeof x==="string"&&/^[a-z][a-z0-9-]{0,47}$/.test(x)&&!["sam","sam-core","manager"].includes(x);
const channel=x=>x==="official"||x==="test";
const API="https://api.github.com";
const allowed=u=>typeof u==="string"&&/^https:\/\/(api\.github\.com|github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)(\/|$)/.test(u);
const VERSION="0.1.4",BUILD="__BUILD_COMMIT__";
// Repository identity verified from GitHub; S03 still controls exact publication authorization.
const CATALOG=Object.freeze([{appId:"moneywidget",name:"MoneyWidget",repository:"s10459020/MoneyWidget",repositoryId:1481589629,entry:{official:"MoneyWidget",test:"MoneyWidget-Test"}}]);
const LEGACY_ENTRY_SHA={"test":"c9a5c1a379ee67386f7b012cf2133c073fc3c1e4d3c04ca110ca350cb8abccf4","official":"5ba74e04dd5c30f0fef2c7c5004686a24c64be7a19255bc4475282cca6837ce5"};
function legacyEntry(id,ch,bytes){return id==="moneywidget"&&channel(ch)&&sha256Hex(bytes)===LEGACY_ENTRY_SHA[ch]}
function engine(p,catalog=CATALOG){
 let busy=false;
 const row=id=>{must(appId(id),"APP_ID");const rows=catalog.filter(x=>x.appId===id);must(rows.length===1,"CATALOG");return rows[0]};
 function cfg(id,ch){const c=row(id);must(channel(ch),"CHANNEL");must(typeof c.repository==="string"&&/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(c.repository)&&pos(c.repositoryId),"SOURCE_NOT_CONFIGURED");return c}
 function q(id,ch){const c=row(id);must(channel(ch),"CHANNEL");const name=c.entry[ch];must(typeof name==="string"&&/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(name)&&name.toLowerCase()!=="sam","ENTRY_NAME");const root=p.join(p.documents(),"SAM-R2"),env=p.join(root,ch),apps=p.join(env,"apps"),slot=p.join(apps,id),j=n=>p.join(slot,n);return {root,env,apps,slot,owner:j("owner.json"),code:j("program.js"),meta:j("installed.json"),data:j("data"),pending:j("pending.json"),stage:j("candidate.js"),backup:j("recovery.js"),backupMeta:j("recovery.json"),oldEntry:j("entry-v013.js"),entry:p.entryPath(name),name,id,ch}}
 const locked=(q,f)=>p.withLock?p.withLock(q,f):f(()=>{});
 const own=q=>({schema:"sam-r2-owner/v1",channel:q.ch,appId:q.id});
 const read=x=>JSON.parse(p.decode(p.read(x)));
 function write(x,v){p.write(x,p.encode(JSON.stringify(v)));must(eq(read(x),v),"READBACK")}
 function checkOwner(q){if(p.exists(q.slot))must(p.exists(q.owner)&&eq(read(q.owner),own(q)),"OWNER");else must(!p.exists(q.entry),"ENTRY_COLLISION")}
 function exact(b,a){must(Array.isArray(b)&&b.length===a.bytes&&sha256Hex(b)===a.sha256,"BYTES_HASH");return b}
 const stem=(id,ch)=>"sam-app-"+id+"-"+ch;
 const assetURL=(c,id)=>API+"/repos/"+c.repository+"/releases/assets/"+id;
 async function req(url,accept,max){must(allowed(url),"URL");const r=await p.request(url,accept);must(r&&r.status===200&&allowed(r.url)&&Array.isArray(r.bytes)&&r.bytes.length<=max,"HTTP");return r.bytes}
 const get=async(u,max=131072)=>JSON.parse(p.decode(await req(u,"application/vnd.github+json",max)));
 function asset(c,r,name,max){const a=r.assets.filter(x=>x.name===name);must(a.length===1,"ASSET_UNIQUE");const v=a[0];must(pos(v.id)&&v.state==="uploaded"&&pos(v.size)&&v.size<=max&&typeof v.digest==="string"&&v.digest.startsWith("sha256:")&&hex(v.digest.slice(7),64)&&v.url===assetURL(c,v.id),"ASSET");return {id:v.id,name,bytes:v.size,sha256:v.digest.slice(7)}}
 function release(c,id,ch,r){must(r&&pos(r.id)&&r.draft===false&&r.prerelease===(ch==="test")&&typeof r.published_at==="string"&&r.published_at.length>0&&Array.isArray(r.assets),"RELEASE");const prefix=stem(id,ch)+"-v";must(typeof r.tag_name==="string"&&r.tag_name.startsWith(prefix)&&ver(r.tag_name.slice(prefix.length))&&hex(r.target_commitish,40),"TAG_VERSION");return r.tag_name.slice(prefix.length)}
 function target(c,id,ch,r){const version=release(c,id,ch,r),s=stem(id,ch);return {appId:id,channel:ch,repository:c.repository,repositoryId:c.repositoryId,tag:r.tag_name,version,buildCommit:r.target_commitish,releaseId:r.id,asset:asset(c,r,s+".js",131072),manifest:asset(c,r,s+".manifest.json",8192),api:1}}
 function manifest(t,m){const d=m&&m.compat&&m.compat.dataSchema;must(m&&m.schema==="sam-package-release/v1"&&m.component==="app"&&m.packageId===t.appId&&m.channel===t.channel&&m.version===t.version&&m.buildCommit===t.buildCommit&&m.api===1&&eq(m.updaterApi,{min:1,maxExclusive:2})&&m.asset&&m.asset.name===t.asset.name&&m.asset.bytes===t.asset.bytes&&m.asset.sha256===t.asset.sha256&&m.compat.platform==="scriptable-ios"&&d&&[d.readMin,d.readMax,d.write].every(pos)&&d.readMin<=d.write&&d.write<=d.readMax,"MANIFEST");return d}
 async function verify(t){const c=cfg(t.appId,t.channel),prefix=API+"/repos/"+c.repository;
 const repo=await get(API+"/repositories/"+c.repositoryId);must(repo.id===c.repositoryId&&repo.full_name===c.repository&&repo.private===false,"REPO");
 const r=await get(prefix+"/releases/"+t.releaseId);must(eq(target(c,t.appId,t.channel,r),t),"TARGET_DRIFT");
 const ref=await get(prefix+"/git/ref/tags/"+t.tag,8192);must(ref.ref==="refs/tags/"+t.tag&&ref.object&&ref.object.type==="commit"&&ref.object.sha===t.buildCommit,"TAG");
 return manifest(t,JSON.parse(p.decode(exact(await req(assetURL(c,t.manifest.id),"application/octet-stream",8192),t.manifest))))}
 async function discover(id,ch){const c=cfg(id,ch),rs=[];let done=false;
 for(let page=1;page<=10;page++){const a=await get(API+"/repos/"+c.repository+"/releases?per_page=30&page="+page,1048576);must(Array.isArray(a)&&a.length<=30,"RELEASE_LIST");for(const r of a){if(r.draft===false&&r.prerelease===(ch==="test")&&typeof r.tag_name==="string"&&r.tag_name.startsWith(stem(id,ch)+"-v"))rs.push(target(c,id,ch,r))}if(a.length<30){done=true;break}}
 must(done,"LATEST_NOT_PROVEN");rs.sort((a,b)=>cmp(b.version,a.version));if(!rs.length)return null;must(rs.length<2||rs[0].version!==rs[1].version,"DUPLICATE_VERSION");await verify(rs[0]);return rs[0]}
 // Entry source is constant for app/channel. It never starts SAM and never fetches network.
 function entrySource(q){return p.entrySource(q.id,q.ch)}
 function entryOK(q){return p.exists(q.entry)&&p.decode(p.read(q.entry))===entrySource(q)}
 function oldEntryOK(q){return p.exists(q.entry)&&legacyEntry(q.id,q.ch,p.read(q.entry))}
 function entryKnown(q){return entryOK(q)||oldEntryOK(q)}
 function baseline(q){checkOwner(q);must(![q.pending,q.stage,q.backup,q.backupMeta].some(x=>p.exists(x)),"PENDING_SAFE_STOP");const a=p.exists(q.code),b=p.exists(q.meta);must(a===b,"UNKNOWN_BASELINE");if(!a){must(!p.exists(q.entry)||entryOK(q),"ENTRY_COLLISION");return null}must(entryKnown(q),"ENTRY_COLLISION");const t=read(q.meta);must(t.appId===q.id&&t.channel===q.ch,"BASELINE_ID");exact(p.read(q.code),t.asset);return t}
 function ensure(q){for(const dir of [q.root,q.env,q.apps])if(!p.exists(dir))p.mkdir(dir);if(!p.exists(q.slot)){p.mkdir(q.slot);write(q.owner,own(q))}checkOwner(q);if(!p.exists(q.data))p.mkdir(q.data)}
 function identity(q,t){return {component:"app",packageId:q.id,channel:q.ch,version:t.version,buildCommit:t.buildCommit,api:1,filename:q.code}}
 function checkLoaded(q,t,m,d){const e=identity(q,t),nonce=p.nonce();must(m&&typeof m.describe==="function"&&typeof m.health==="function"&&typeof m.run==="function","MODULE");const a=m.describe(),b=m.health({...e,nonce,dataRoot:q.data,compat:d,readOnly:true});must([a,b].every(x=>x&&Object.entries(e).every(([k,v])=>x[k]===v))&&b.nonce===nonce&&b.healthy===true&&b.compatible===true,"LOADED_IDENTITY")}
 async function serial(f){must(!busy,"BUSY");busy=true;try{return await f()}finally{busy=false}}
 async function install(id,ch,chosen){return serial(async()=>{const q0=q(id,ch),old=baseline(q0),t=chosen||await discover(id,ch);if(!t)return {status:"UNAVAILABLE"};must(t.appId===id&&t.channel===ch,"TARGET_ID");if(old){const n=cmp(t.version,old.version);if(n===0){must(eq(t,old),"SAME_VERSION_DRIFT");return {status:"UNCHANGED"}}must(n>0,"DOWNGRADE")}
 const d=await verify(t);must(d.readMin===2&&d.readMax===2&&d.write===2,"SCHEMA2_REQUIRED");if(!await p.approve("Install/update",t))return {status:"CANCELLED"};must(eq(await verify(t),d),"COMPAT_DRIFT");const bytes=exact(await req(assetURL(cfg(id,ch),t.asset.id),"application/octet-stream",131072),t.asset);p.compile(p.decode(bytes));return locked(q0,async assertLock=>{assertLock();must(eq(baseline(q0),old),"BASELINE_CHANGED");must(p.canMutate(q0),"EXECUTION_BOUNDARY_UNPROVEN");
 // Existing data is opaque; compatibility must be checked by trusted candidate before promotion.
 // Candidate module may only be evaluated after exact verification, with read-only health contract.
 if(p.exists(q0.slot))must(p.exists(q0.data),"MISSING_EXISTING_DATA_ROOT");ensure(q0);const replaceEntry=oldEntryOK(q0);if(replaceEntry){must(!p.exists(q0.oldEntry)||legacyEntry(q0.id,q0.ch,p.read(q0.oldEntry)),"ENTRY_ARCHIVE_CONFLICT");}
 // Refuse an invalid migration before any staging, promotion or recovery journal.
 must(p.preflight(q0,t,d,bytes),"DATA_COMPAT_UNPROVEN");assertLock();write(q0.pending,{schema:"sam-r2-pending/v1",old,next:t,compat:d,phase:"staging",replaceEntry});
 p.write(q0.stage,bytes);exact(p.read(q0.stage),t.asset);
 if(old){p.copy(q0.code,q0.backup);p.copy(q0.meta,q0.backupMeta);exact(p.read(q0.backup),old.asset);must(eq(read(q0.backupMeta),old),"BACKUP")}
 must(p.preflight(q0,t,d),"DATA_COMPAT_UNPROVEN");
 assertLock();p.write(q0.code,p.read(q0.stage));exact(p.read(q0.code),t.asset);write(q0.meta,t);
 if(replaceEntry){assertLock();must(oldEntryOK(q0),"ENTRY_CHANGED");if(!p.exists(q0.oldEntry))p.write(q0.oldEntry,p.read(q0.entry));must(legacyEntry(q0.id,q0.ch,p.read(q0.oldEntry)),"ENTRY_ARCHIVE_READBACK");p.write(q0.entry,p.encode(entrySource(q0)));}else if(!p.exists(q0.entry))p.write(q0.entry,p.encode(entrySource(q0)));must(entryOK(q0),"ENTRY_READBACK");
 assertLock();write(q0.pending,{schema:"sam-r2-pending/v1",old,next:t,compat:d,phase:"staged",replaceEntry});return {status:"STAGED",target:t}})})}
 async function confirm(id,ch){return serial(async()=>{const q0=q(id,ch);return locked(q0,async assertLock=>{assertLock();checkOwner(q0);must(p.exists(q0.pending),"NO_PENDING");const j=read(q0.pending),t=j.next;must(j.schema==="sam-r2-pending/v1"&&j.phase==="staged"&&t.appId===id&&t.channel===ch&&eq(read(q0.meta),t)&&entryOK(q0),"PENDING");must(p.canMutate(q0),"EXECUTION_BOUNDARY_UNPROVEN");if(j.replaceEntry)must(p.exists(q0.oldEntry)&&legacyEntry(q0.id,q0.ch,p.read(q0.oldEntry)),"ENTRY_ARCHIVE_READBACK");exact(p.read(q0.code),t.asset);exact(p.read(q0.stage),t.asset);if(j.old){exact(p.read(q0.backup),j.old.asset);must(eq(read(q0.backupMeta),j.old),"BACKUP")}checkLoaded(q0,t,p.load(q0.code),j.compat);exact(p.read(q0.code),t.asset);must(eq(read(q0.meta),t)&&eq(read(q0.pending),j)&&entryOK(q0),"POST_LOAD_DRIFT");assertLock();for(const x of [q0.stage,q0.backup,q0.backupMeta,q0.pending])if(p.exists(x))p.remove(x);return {status:"CONFIRMED",target:t}})})}
 async function remove(id,ch){return serial(async()=>{const q0=q(id,ch),old=baseline(q0);if(!old)return {status:"UNCHANGED"};must(entryOK(q0),"UPDATE_ENTRY_FIRST");if(!await p.approve("Remove program; keep data",old))return {status:"CANCELLED"};return locked(q0,async assertLock=>{assertLock();must(eq(baseline(q0),old)&&p.canMutate(q0),"BASELINE_CHANGED");write(q0.pending,{schema:"sam-r2-pending/v1",old,phase:"removing"});p.remove(q0.entry);p.remove(q0.code);p.remove(q0.meta);p.remove(q0.pending);return {status:"REMOVED_DATA_KEPT"}})})}
 function listApps(ch){return catalog.map(c=>{try{const a=q(c.appId,ch),t=baseline(a);return {appId:c.appId,name:c.name,version:t?t.version:null,status:t?"INSTALLED":c.repository?"NOT_INSTALLED":"SOURCE_NOT_CONFIGURED"}}catch(e){return {appId:c.appId,name:c.name,status:"SAFE_STOP",error:String(e.message)}}})}
 return Object.freeze({listApps,discover,install,confirm,remove});
}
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






// Cooperative lock using documented no-overwrite copy. NOT an OS lock or proof
// of atomic cross-process admission. Never expire/steal or delete another owner.
function withAppLock(fm,id,ch,work){
 const dir=fm.documentsDirectory(),j=n=>fm.joinPath(dir,n);
 const key="SAM-R2-lock-"+ch+"-"+id,token=UUID.string(),src=j(key+"-"+token+".tmp"),dst=j(key+".json");
 const own=()=>fm.fileExists(dst)&&fm.readString(dst)===token;
 const cleanSource=()=>{if(fm.fileExists(src)&&fm.readString(src)===token)fm.remove(src)};
 const cleanOwner=()=>{if(own())fm.remove(dst)};
 return (async()=>{
   if(fm.fileExists(dst)||fm.fileExists(src))throw Error("APP_BUSY_OR_INTERRUPTED");
   // All acquisition steps are inside cleanup scope, including a copy or source
   // cleanup that throws after creating our lock. Never remove another token.
   try {
     fm.writeString(src,token);
     fm.copy(src,dst);
     if(!own())throw Error("LOCK_OWNERSHIP");
     cleanSource();
     return await work(()=>{if(!own())throw Error("LOCK_LOST")});
   }finally{
     // Attempt both even if one cleanup fails; don't retry business work.
     try{cleanSource()}finally{cleanOwner()}
   }
 })();
}
// A surviving token is not proof of abandonment; only inspect, never steal it.
function lockStatus(fm,id,ch){
 if(!appId(id)||!channel(ch))throw Error("LOCK_SCOPE");
 const name="SAM-R2-lock-"+ch+"-"+id+".json",p=fm.joinPath(fm.documentsDirectory(),name);
 return {status:fm.fileExists(p)?"BUSY_OR_INTERRUPTED":"NO_LOCK",name,automaticUnlock:false};
}

// Fixed standalone entry. The hash function is embedded from the same source.
// Never run an App while a manager transaction is pending.
function managedEntry(id,ch){
 must(appId(id)&&channel(ch),"ENTRY_CONFIG");
 return '"use strict";\n'+
 'const SHA256_K='+JSON.stringify(SHA256_K)+';\n'+rotr.toString()+'\n'+sha256Hex.toString()+'\n'+withAppLock.toString()+'\n'+
 '('+(function entryRuntime(id,ch){
   const fail=m=>{throw Error(m)};
   const fm=FileManager.local(),join=(a,b)=>fm.joinPath(a,b);
   const root=join(join(join(join(fm.documentsDirectory(),"SAM-R2"),ch),"apps"),id);
   const get=n=>join(root,n),read=n=>JSON.parse(fm.readString(get(n)));
   const pending=()=>["pending.json","candidate.js","recovery.js","recovery.json"].some(n=>fm.fileExists(get(n)));
   function checkFiles(expected,verifyHash=true){
     if(!fm.fileExists(get("owner.json"))||!fm.fileExists(get("installed.json")))fail("NOT_INSTALLED");
     const o=read("owner.json"),t=read("installed.json"),code=get("program.js");
     if(o.schema!=="sam-r2-owner/v1"||o.appId!==id||o.channel!==ch||t.appId!==id||t.channel!==ch)fail("OWNER");
     if(pending())fail("PENDING_SAFE_STOP");
     if(!fm.fileExists(code))fail("NOT_INSTALLED");
     if(verifyHash){const b=Array.from(Data.fromFile(code).getBytes());if(!t.asset||b.length!==t.asset.bytes||sha256Hex(b)!==t.asset.sha256)fail("BYTES_HASH");}
     if(expected&&(JSON.stringify(o)!==expected.owner||JSON.stringify(t)!==expected.meta))fail("SESSION_VERSION_CHANGED");
     return {owner:JSON.stringify(o),meta:JSON.stringify(t),t,code};
   }
   async function run(){
     const initial=await withAppLock(fm,id,ch,async assertLock=>{
       assertLock();const x=checkFiles(),t=x.t,code=x.code,m=importModule(code),e={component:"app",packageId:id,channel:ch,version:t.version,buildCommit:t.buildCommit,api:1,filename:code};
       if(!m||typeof m.describe!=="function"||typeof m.run!=="function"||typeof m.health!=="function")fail("MODULE");
       const nonce=Date.now()+":"+Math.random(),a=m.describe(),h=m.health({...e,nonce,dataRoot:get("data"),readOnly:true});
       if(![a,h].every(v=>v&&Object.entries(e).every(([k,x])=>v[k]===x))||h.nonce!==nonce)fail("IDENTITY");
       const healthy=h.healthy===true&&h.compatible===true;
       const recovery=id==="moneywidget"&&h.healthy===false&&h.compatible===false&&h.error==="RECOVERY_REQUIRED"&&config.runsInApp===true&&!config.runsInWidget&&args.widgetAction==null&&args.queryParameters?.samAction==null;
       if(!healthy&&!recovery)fail("DATA_HEALTH_STOP");
       checkFiles(x);assertLock();return {x,m};
     });
     // UI runs outside the cooperative lock. Each bounded transaction re-verifies the
     // same installed identity, owner, program bytes and manager journal while locked.
     // A manager update/removal invalidates an open old session; never reuse stale modules.
     const withLock=work=>withAppLock(fm,id,ch,async assertLock=>{
       const guarded=()=>{assertLock();checkFiles(initial.x,false)};assertLock();checkFiles(initial.x);const result=await work(guarded);assertLock();checkFiles(initial.x);return result;
     });
     await initial.m.run({appId:id,channel:ch,dataRoot:get("data"),config,args,withLock});
   }
   async function visibleStop(e){
     // Never expose financial state or offer a destructive reset in error UI.
     console.error(String(e));
     if(config.runsInWidget){
       const w=new ListWidget();w.addText("MoneyWidget｜安全停止");w.addText(String(e).includes("APP_BUSY_OR_INTERRUPTED")?"執行中或中斷；稍後重新開啟。請勿強制解鎖。":"未確認操作成功。請開啟 MoneyWidget 管理入口檢查；不要重設資料。");Script.setWidget(w);
     }else if(config.runsInApp){
       const a=new Alert();a.title="MoneyWidget｜安全停止";a.message=String(e).includes("APP_BUSY_OR_INTERRUPTED")?"目前有執行鎖。關閉其他執行後重試；若仍存在，請保留鎖與資料並由 SAM 檢查。不可單憑逾時解除鎖。":"未確認操作成功。請保留原資料及交易檔案，不要清除或重裝。";a.addAction("關閉");await a.presentAlert();
     }
   }
   return run().catch(async e=>{try{await visibleStop(e)}catch(uiError){console.error(String(uiError))}}).finally(()=>Script.complete());
 }).toString() +')('+JSON.stringify(id)+','+JSON.stringify(ch)+');\n';
}

// Native adapter uses cooperative admission; actual atomicity/entry visibility remain I01 gates.
function native(catalog=CATALOG){
 const fm=FileManager.local(),doc=fm.documentsDirectory(),root=fm.joinPath(doc,"SAM-R2");
 // Entry files follow the existing SAM script storage; all App data remains local.
 const cloud=FileManager.iCloud(),cloudDoc=cloud.documentsDirectory();
 const scriptPath=typeof module!=="undefined"?module.filename:"";
 const scriptFM=scriptPath===cloud.joinPath(cloudDoc,"SAM.js")?cloud:fm;
 const scriptDoc=scriptFM.documentsDirectory();
 const actualSAM=scriptFM.joinPath(scriptDoc,"SAM.js");
 const entryLocationKnown=scriptPath===actualSAM;
 const validId=x=>appId(x)&&catalog.some(c=>c.appId===x);
 const entryNames=catalog.flatMap(c=>Object.values(c.entry));
 const entryPaths=entryNames.map(n=>scriptFM.joinPath(scriptDoc,n+".js"));
 const storage=x=>entryPaths.includes(x)?scriptFM:fm;
 const inside=x=>{must(typeof x==="string"&&!x.split("/").some(s=>s===".."||s==="."),"PATH");
 if(entryPaths.includes(x))return x;
 const tail=x===root?"":x.startsWith(root+"/")?x.slice(root.length+1):null;
 must(tail!==null,"WRITE_BOUNDARY");
 const a=tail?tail.split("/"):[];
 must(a.length===0||(channel(a[0])&&(a.length===1||a[1]==="apps"&&(a.length===2||validId(a[2])&&(a.length===3||a.length===4&&["owner.json","program.js","installed.json","data","pending.json","candidate.js","recovery.js","recovery.json","entry-v013.js"].includes(a[3]))))),"WRITE_BOUNDARY");
 return x};
 const encode=s=>Array.from(Data.fromString(s).getBytes()),decode=b=>Data.fromBytes(b).toRawString("UTF-8");
 const entrySource=(id,ch)=>managedEntry(id,ch);
 const p={documents:()=>doc,join:(a,b)=>fm.joinPath(a,b),entryPath:n=>scriptFM.joinPath(scriptDoc,n+".js"),entrySource,exists:x=>storage(x).fileExists(x),read:x=>Array.from(storage(x).read(x).getBytes()),encode,decode,
 write:(x,b)=>{inside(x);must(!x.endsWith("/data"),"DATA_WRITE_FORBIDDEN");storage(x).write(x,Data.fromBytes(b))},mkdir:x=>fm.createDirectory(inside(x),false),copy:(a,b)=>{inside(a);inside(b);must(!b.endsWith("/data"),"DATA_WRITE_FORBIDDEN");fm.copy(a,b)},remove:x=>{inside(x);must(!x.endsWith("/data")&&!storage(x).isDirectory(x),"DATA_REMOVE_FORBIDDEN");storage(x).remove(x)},compile:s=>new Function("module","exports",s),load:x=>importModule(inside(x)),nonce:()=>Date.now()+":"+Math.random(),
 // The same cooperative admission is used by manager and standalone App.
 withLock:(q,f)=>withAppLock(fm,q.id,q.ch,f),
 canMutate:q=>{
   if(!entryLocationKnown||!validId(q.id)||!channel(q.ch))return false;
   if(storage(q.entry).fileExists(q.entry)){const b=Array.from(storage(q.entry).read(q.entry).getBytes());if(decode(b)!==entrySource(q.id,q.ch)&&!legacyEntry(q.id,q.ch,b))return false;}
   if(fm.fileExists(q.data)&&!fm.isDirectory(q.data))return false;
   return true;
 },
 preflight:(q,t,d,verifiedBytes)=>{
   if(!fm.fileExists(q.data)||!fm.isDirectory(q.data))return false;
   const b=verifiedBytes===undefined?Array.from(fm.read(q.stage).getBytes()):verifiedBytes;
   must(b.length===t.asset.bytes&&sha256Hex(b)===t.asset.sha256,"PREFLIGHT_HASH");
   // Evaluate exactly verified trusted candidate; no business migration in health.
   const mod={filename:q.stage,exports:{}};
   new Function("module","exports",decode(b))(mod,mod.exports);
   const m=mod.exports,nonce=Date.now()+":"+Math.random();
   const expected={component:"app",packageId:q.id,channel:q.ch,version:t.version,buildCommit:t.buildCommit,api:1,filename:q.stage};
   if(!m||typeof m.describe!=="function"||typeof m.health!=="function"||typeof m.run!=="function")return false;
   const a=m.describe(),h=m.health({...expected,nonce,dataRoot:q.data,compat:d,readOnly:true});
   return [a,h].every(v=>v&&Object.entries(expected).every(([k,x])=>v[k]===x))&&h.nonce===nonce&&h.healthy===true&&h.compatible===true;
 },
 request:async(url,accept)=>{must(allowed(url),"URL");const r=new Request(url);r.headers={"User-Agent":"SAM-R2","Accept":accept,"X-GitHub-Api-Version":"2026-03-10"};r.allowInsecureRequest=false;r.timeoutInterval=30;r.onRedirect=v=>allowed(v.url)?v:null;const d=await r.load();return {status:r.response.statusCode,url:r.response.url,bytes:Array.from(d.getBytes())}},
 approve:async(title,t)=>{const a=new Alert();a.title=title;a.message=JSON.stringify(t,null,2);a.addAction("Confirm");a.addCancelAction("Cancel");return await a.presentAlert()===0}};
 return engine(p,catalog)
}
async function main(){const e=native();let ch="official";while(true){const a=new Alert();a.title="SAM "+VERSION+" · "+ch;a.message=e.listApps(ch).map(x=>x.name+" — "+x.status+(x.version?" "+x.version:"")).join("\n");a.addAction("MoneyWidget");a.addAction(ch==="official"?"Switch to isolated test":"Switch to official");a.addCancelAction("Exit");const i=await a.presentAlert();if(i<0)return;if(i===1){ch=ch==="official"?"test":"official";continue}const b=new Alert();b.title="MoneyWidget";b.addAction("Check / install / update");b.addAction("Confirm pending");b.addAction("Remove (keep data)");b.addAction("Inspect execution lock");b.addCancelAction("Back");const k=await b.presentAlert();if(k<0)continue;const c=new Alert();if(k===3){try{const r=lockStatus(FileManager.local(),"moneywidget",ch);c.title=r.status;c.message=r.name+"\nRead-only. Close other executions and retry. A surviving token cannot prove abandonment. Preserve lock and data; do not delete it on a timeout."}catch(e){c.title="Stopped";c.message=String(e.message)}c.addAction("OK");await c.presentAlert();continue}try{let r=await (k===0?e.install("moneywidget",ch):k===1?e.confirm("moneywidget",ch):e.remove("moneywidget",ch));if(r.status==="STAGED"){try{r=await e.confirm("moneywidget",ch)}catch(err){r={status:"STAGED",target:r.target,confirmationError:String(err.message),next:"Reopen SAM and confirm pending; do not overwrite or reset data"}}}c.title=r.status;c.message=JSON.stringify(r)}catch(err){c.title="Stopped";c.message=String(err.message)}c.addAction("OK");await c.presentAlert();return}}
if(typeof module!=="undefined")module.exports=Object.freeze({engine,sha256Hex,managedEntry,native,withAppLock,lockStatus,CATALOG,VERSION,BUILD});
if(typeof Script!=="undefined")main().then(()=>Script.complete()).catch(e=>{console.error(e);Script.complete()});

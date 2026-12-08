from pathlib import Path
import hashlib,json,sys,re
p=Path(__file__).parent;out=p/'built';out.mkdir(exist_ok=True)
commit,version=sys.argv[1:3];assert re.fullmatch(r'[a-f0-9]{40}',commit) and re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)',version)
identity={'component':'app','packageId':'moneywidget','channel':'test','abi':'sam-app/v2-candidate','version':version,'buildCommit':commit}
names=['engine','hash','storage','gui','ui','session','native-widget','entry']
code='const modules={'+','.join(json.dumps('./'+n)+':(module,exports,require)=>{\n'+(p/(n+'.js')).read_text()+'\n}' for n in names)+'};\nconst cache={};function require(k){if(!cache[k]){const m={exports:{}};cache[k]=m;modules[k](m,m.exports,require)}return cache[k].exports}\nmodule.exports=require("./entry").createApp('+json.dumps(identity)+');\n'
stem='sam-app-moneywidget-v2-test';name=stem+'.js';raw=code.encode();assert len(raw)<=131072
(out/name).write_bytes(raw)
m={'schema':'sam-release/v3-candidate',**identity,'tag':stem+'-v'+version,'platform':'scriptable-ios','asset':{'name':name,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}}
(out/(stem+'.manifest.json')).write_text(json.dumps(m,indent=2)+'\n')

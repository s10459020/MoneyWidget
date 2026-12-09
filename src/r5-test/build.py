from pathlib import Path
import json,hashlib,os,sys,re
p=Path(__file__).parent;out=Path(os.environ.get("MW_BUILD_OUT",p/"built"));out.mkdir(parents=True,exist_ok=True)
def build(root,names,entry,file):
 code='const modules={'+','.join(json.dumps('./'+n)+':(module,exports,require)=>{\n'+(p/root/(n+'.js')).read_text()+'\n}' for n in names)+'};\nconst cache={};function require(k){if(!cache[k]){const m={exports:{}};cache[k]=m;modules[k](m,m.exports,require)}return cache[k].exports}\n'+entry+'\n'
 marker='const MW_ENTRY_ID="'+('0'*64)+'";\n'
 code=marker+code
 token=hashlib.sha256(code.encode('utf-8')).hexdigest()
 (out/file).write_text(code.replace('0'*64,token,1))
end='.catch(async e=>{if(config.runsInWidget){const w=new ListWidget();w.addText("MoneyWidget Test｜安全停止");w.addText(String(e.message));Script.setWidget(w);return}const a=new Alert();a.title="安全停止";a.message=String(e.message);a.addAction("關閉");await a.presentAlert()}).finally(()=>Script.complete());'
build('mw',['engine','hash','storage','gui','native-widget','local-data','script-body','admission','main'],'const env={module,Data,entryId:MW_ENTRY_ID,FileManager,Alert,WebView,Timer,Script,config,args,ListWidget,Color,Font,Size,Rect,Point,Path,DrawContext,Device:typeof Device==='undefined'?null:Device};await require("./main").launch(env)'+end,'MoneyWidget.js')
b=(out/'MoneyWidget.js').read_bytes();print(len(b),hashlib.sha256(b).hexdigest())

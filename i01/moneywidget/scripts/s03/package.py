#!/usr/bin/env python3
"""S03 candidate builder only. No release creation, upload, or credentials."""
import argparse, hashlib, json, pathlib, re, subprocess
from typing import Any
SHA = re.compile(r'[0-9a-f]{40}\Z')
SEMVER = re.compile(r'(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\Z')
REPO = 's10459020/MoneyWidget'
REPO_ID = 1481589629
MAXINT = 2**53-1

def require(ok, msg):
    if not ok: raise ValueError(msg)
def digest(b): return hashlib.sha256(b).hexdigest()
def canonical(v): return (json.dumps(v, ensure_ascii=False, sort_keys=True, indent=2)+'\n').encode('utf-8')
def commit(c): require(isinstance(c,str) and SHA.fullmatch(c), 'fixed lowercase commit SHA required'); return c
def version(v):
    require(isinstance(v,str) and SEMVER.fullmatch(v) and all(int(x)<=MAXINT for x in v.split('.')), 'numeric version required'); return v
def schema(a,b,c):
    require(all(type(x) is int and 0<x<=MAXINT for x in (a,b,c)) and a<=c<=b,'invalid data schema range'); return {'readMin':a,'readMax':b,'write':c}
def replace_once(src, token, value):
    token=token.encode(); require(src.count(token)==1, f'exactly one {token.decode()} required'); return src.replace(token,value.encode())
def build_sam(src,c):
    return replace_once(src,'__BUILD_COMMIT__',commit(c))
def asset(name,b): return {'name':name,'bytes':len(b),'sha256':digest(b)}
def build_mw(src,c,v,ch,compat):
    commit(c);version(v); require(ch in ('test','official'),'channel'); require(src.decode('utf-8').encode('utf-8')==src,'UTF-8')
    compat=schema(compat['readMin'],compat['readMax'],compat['write'])
    for token,val in [('__BUILD_COMMIT__',c),('__APP_VERSION__',v),('__APP_CHANNEL__',ch)]: src=replace_once(src,token,val)
    require(0<len(src)<=131072,'payload size')
    stem='sam-app-moneywidget-'+ch
    manifest={'schema':'sam-package-release/v1','component':'app','packageId':'moneywidget','channel':ch,'version':v,'buildCommit':c,'api':1,'updaterApi':{'min':1,'maxExclusive':2},'asset':asset(stem+'.js',src),'compat':{'platform':'scriptable-ios','dataSchema':compat}}
    # The S02 validator compares updaterApi via JSON.stringify and expects min before maxExclusive.
    mb=(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode('utf-8')
    require(len(mb)<=8192,'manifest size')
    identity={'repository':REPO,'repositoryId':REPO_ID,'tag':stem+'-v'+v,'buildCommit':c,'version':v,'channel':ch,'prerelease':ch=='test','asset':asset(stem+'.js',src),'manifest':asset(stem+'.manifest.json',mb),'releaseId':None,'assetId':None,'manifestAssetId':None,'status':'LOCAL_CANDIDATE_NOT_AUTHORIZED_OR_PUBLISHED'}
    return {stem+'.js':src,stem+'.manifest.json':mb,'candidate.json':canonical(identity)}
def read_git(path, c, src):
    commit(c); require(not pathlib.PurePosixPath(src).is_absolute() and '..' not in pathlib.PurePosixPath(src).parts,'source path')
    root=pathlib.Path(path)
    def git(*args):return subprocess.check_output(['git','-C',str(root),*args])
    require(git('rev-parse',c+'^{commit}').decode().strip()==c,'commit mismatch')
    return git('show',c+':'+src)
def write_out(out, files):
    out=pathlib.Path(out); out.mkdir(parents=True,exist_ok=False)
    for name,b in files.items(): (out/name).write_bytes(b)
    for name in files:
        if name.endswith('.js'): subprocess.run(['node','--check',str(out/name)],check=True)
    for name,b in files.items(): require((out/name).read_bytes()==b,'readback mismatch')
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('kind',choices=['sam','mw']);p.add_argument('--repo',required=True);p.add_argument('--commit',required=True);p.add_argument('--source',required=True);p.add_argument('--out',required=True);p.add_argument('--version');p.add_argument('--channel',choices=['test','official'],default='test');p.add_argument('--schema-json',help='path in fixed commit, M02/M03 owned');a=p.parse_args()
    src=read_git(a.repo,a.commit,a.source)
    if a.kind=='sam':
        b=build_sam(src,a.commit);files={'SAM.js':b,'candidate.json':canonical({'buildCommit':a.commit,'bytes':len(b),'sha256':digest(b),'status':'DESKTOP_CANDIDATE_I01_NOT_RUN'})}
    else:
        require(a.schema_json,'M02/M03 schema declaration required'); compat=json.loads(read_git(a.repo,a.commit,a.schema_json));files=build_mw(src,a.commit,a.version,a.channel,compat)
    write_out(a.out,files)
if __name__=='__main__':main()

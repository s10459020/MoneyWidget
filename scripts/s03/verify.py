#!/usr/bin/env python3
"""Anonymous read-only exact release verifier. Input must be an explicitly authorized fixed target; never publishes."""
import argparse, json, re, urllib.request, urllib.parse
from package import REPO, REPO_ID, require, asset, commit, version, schema
HOSTS={'api.github.com','github.com','objects.githubusercontent.com','release-assets.githubusercontent.com'}
BASE='https://api.github.com/repos/'+REPO

def allowed(u):
    a=urllib.parse.urlsplit(u);return a.scheme=='https' and a.netloc in HOSTS and not a.username and not a.password
class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        require(allowed(newurl),'redirect rejected');return super().redirect_request(req,fp,code,msg,headers,newurl)
def fetch(url, accept, limit):
    require(allowed(url),'url rejected');op=urllib.request.build_opener(Redirect());r=op.open(urllib.request.Request(url,headers={'Accept':accept,'User-Agent':'SAM-S03-anonymous-verify'}),timeout=30)
    with r:
        require(r.status==200 and allowed(r.url),'HTTP or redirect');b=r.read(limit+1);require(len(b)<=limit,'size');return b

def verify(t, get=fetch):
    def jsonget(url, maxsize=1048576):return json.loads(get(url,'application/vnd.github+json',maxsize))
    def positive(x):return type(x) is int and 0<x<=2**53-1
    require(t['repository']==REPO and t['repositoryId']==REPO_ID,'repo target'); ch=t['channel'];require(ch in ('official','test'),'channel');v=version(t['version']);c=commit(t['buildCommit']);stem='sam-app-moneywidget-'+ch
    require(t['tag']==stem+'-v'+v and t['prerelease']==(ch=='test'),'tag/channel');require(all(positive(t[k]) for k in ('releaseId','assetId','manifestAssetId')),'exact IDs required')
    repo=jsonget('https://api.github.com/repositories/'+str(REPO_ID));require(repo['id']==REPO_ID and repo['full_name']==REPO and repo['private'] is False,'repo identity')
    r=jsonget(BASE+'/releases/'+str(t['releaseId']));require(r['id']==t['releaseId'] and r['tag_name']==t['tag'] and r['draft'] is False and r['prerelease']==t['prerelease'] and r['target_commitish']==c and bool(r['published_at']),'release mismatch')
    ref=jsonget(BASE+'/git/ref/tags/'+t['tag']);require(ref['ref']=='refs/tags/'+t['tag'] and ref['object']['type']=='commit' and ref['object']['sha']==c,'lightweight tag mismatch')
    def exact(expected,key,filename,maxsize):
        i=t[key];matches=[a for a in r['assets'] if a['name']==filename];require(len(matches)==1,'asset count');a=matches[0];u=BASE+'/releases/assets/'+str(i)
        require(a['id']==i and a['state']=='uploaded' and a['url']==u and a['size']==expected['bytes'] and a['digest']=='sha256:'+expected['sha256'] and 0<a['size']<=maxsize,'metadata mismatch')
        b=get(u,'application/octet-stream',maxsize);require(asset(filename,b)==expected,'bytes/hash mismatch');return b
    m=json.loads(exact(t['manifest'],'manifestAssetId',stem+'.manifest.json',8192));b=exact(t['asset'],'assetId',stem+'.js',131072)
    require(m['schema']=='sam-package-release/v1' and m['component']=='app' and m['packageId']=='moneywidget' and m['channel']==ch and m['version']==v and m['buildCommit']==c and type(m['api']) is int and m['api']==1 and list(m['updaterApi'].items())==[('min',1),('maxExclusive',2)] and m['asset']==t['asset'] and m['compat']['platform']=='scriptable-ios','manifest mismatch')
    d=m['compat']['dataSchema'];schema(d['readMin'],d['readMax'],d['write']);return {'status':'EXACT_ASSETS_VERIFIED','releaseId':r['id'],'assetId':t['assetId'],'manifestAssetId':t['manifestAssetId'],'asset':t['asset'],'manifest':t['manifest']}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('target');a=p.parse_args();print(json.dumps(verify(json.load(open(a.target))),indent=2))

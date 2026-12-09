"""One bounded product Test publication. Run only on explicit develop release workflow.
Never overwrite existing immutable assets, use Official, or modify Pages.
"""
import argparse, hashlib, json, os, pathlib, subprocess, urllib.request, urllib.parse, re
P=pathlib.Path
q=argparse.ArgumentParser();q.add_argument('--repo',required=True);q.add_argument('--commit',required=True);q.add_argument('--dir',required=True,type=P);q.add_argument('--tag',required=True);a=q.parse_args()
repo=a.repo;sha=a.commit;tag=a.tag;d=a.dir
allowed={'s10459020/SAM':(1483096369,{'sam-scriptable-test-v0.4.0':('sam','SAM.js','0.4.0'),'installer-component-test-v1.0.0':('installer','Installer.js','1.0.0')}),'s10459020/MoneyWidget':(1481589629,{'moneywidget-scriptable-test-v1.2.0':('moneywidget','MoneyWidget.js','1.2.0')})}
fixed={'s10459020/SAM':'ba739d8080fdbfb7200d8c0a92fe4cb14d6990ec','s10459020/MoneyWidget':'364939ee22258cf416ff8970c7976e5858ca9a21'}
assert os.environ.get('GITHUB_REPOSITORY')==repo and os.environ.get('GITHUB_REF')=='refs/heads/develop' and fixed[repo]==sha
subprocess.run(['git','merge-base','--is-ancestor',sha,os.environ['GITHUB_SHA']],check=True)
assert subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()==sha
repoid,tags=allowed[repo];ident,name,ver=tags[tag];api='repos/'+repo
m=json.loads((d/'manifest.json').read_bytes());b=(d/name).read_bytes(); h=lambda x:hashlib.sha256(x).hexdigest()
assert m['commit']==sha and m['channel']=='test' and m['version']==ver and m['file']==name and m['bytes']==len(b) and m['sha256']==h(b)
assert (m['schema'],m.get('appId',m.get('componentId')))==(('sam-component-artifact/v1' if ident=='installer' else 'scriptable-script/v1'),ident)
expected={p.name:(p.stat().st_size,h(p.read_bytes())) for p in [d/name,d/'manifest.json']}
def gh(*args):return json.loads(subprocess.check_output(['gh','api',*args],text=True))
r=gh(api);assert (r['id'],r['full_name'],r['private'])==(repoid,repo,False)
# A bounded complete query, not an assumption that absence of a response means absence.
allr=[]
for p in range(1,11):
 page=gh(f'{api}/releases?per_page=100&page={p}');assert isinstance(page,list) and len(page)<=100;allr.extend(page)
 if len(page)<100:break
else:raise RuntimeError('release enumeration incomplete')
rs=[x for x in allr if x['tag_name']==tag];assert len(rs)<=1
# Observe exact ref using git, then API. No force or overwrite.
refline=subprocess.check_output(['git','ls-remote','--tags','origin','refs/tags/'+tag],text=True).strip()
if refline:
 ref=gh(api+'/git/ref/tags/'+tag);assert ref['ref']=='refs/tags/'+tag and ref['object']=={**ref['object'],'type':'commit','sha':sha}
else:
 assert not rs,'release without tag'
 ref=gh('-X','POST',api+'/git/refs','-f','ref=refs/tags/'+tag,'-f','sha='+sha);assert ref['object']['type']=='commit' and ref['object']['sha']==sha
if rs:r=rs[0]
else:r=gh('-X','POST',api+'/releases','-f','tag_name='+tag,'-f','target_commitish='+sha,'-F','draft=true','-F','prerelease=true','-f','name='+ident+' '+ver+' — isolated synthetic Test','-f','body=Local synthetic Test only. Existing data and unknown scripts must not be replaced. Native GUI/Widget and cross-process transaction safety are not yet qualified. No real financial data, Official deployment, iCloud or Widget debit.')
rid=r['id']
def check_meta(r,complete=True):
 assert r['tag_name']==tag and r['target_commitish']==sha and r['prerelease'] is True and r['id']==rid
 assets={x['name']:x for x in r['assets']};assert len(assets)==len(r['assets']) and set(assets)<=set(expected)
 if complete:assert set(assets)==set(expected)
 for n,x in assets.items():
  size,digest=expected[n];assert x['id']>0 and x['size']==size and x['digest']=='sha256:'+digest and x['state']=='uploaded'
  url=x['browser_download_url'];public_url=f'https://github.com/{repo}/releases/download/{tag}/{n}'
  # GitHub drafts have an untagged-* internal download path. Never consume it as public.
  draft_url=bool(re.fullmatch(r'https://github\.com/'+re.escape(repo)+r'/releases/download/untagged-[a-f0-9]+/'+re.escape(n),url))
  assert url==public_url or (r['draft'] is True and draft_url), 'asset download URL identity'
  assert x['url']==f'https://api.github.com/{api}/releases/assets/{x["id"]}'
 return assets
assets=check_meta(r,not r['draft'])
if r['draft']:
 for n in expected:
  if n not in assets:subprocess.run(['gh','release','upload',tag,str(d/n),'--repo',repo],check=True)
 r=gh(api+'/releases/'+str(rid));assert r['draft'];check_meta(r)
 r=gh('-X','PATCH',api+'/releases/'+str(rid),'-F','draft=false','-F','prerelease=true');check_meta(r);assert not r['draft']
print('PUBLISHED',tag,'releaseId',rid,'source',sha,flush=True)
# Independent anonymous readback, no tokens or credential forwarding.
class Redirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,newurl):
  u=urllib.parse.urlparse(newurl)
  if u.scheme!='https' or u.hostname not in ('release-assets.githubusercontent.com','objects.githubusercontent.com'):raise RuntimeError('unexpected redirect')
  return super().redirect_request(req,fp,code,msg,headers,newurl)
opener=urllib.request.build_opener(Redirect())
def get(url,max_bytes,accept='application/json'):
 req=urllib.request.Request(url,headers={'User-Agent':'SAM-R5-Test-release-verification','Accept':accept,'Cache-Control':'no-cache'})
 with opener.open(req,timeout=25) as f:
  assert f.status==200;data=f.read(max_bytes+1);assert 0<len(data)<=max_bytes;return data
public='https://api.github.com/'+api
r=json.loads(get(public+'/releases/'+str(rid),1048576));assert r['draft'] is False and r['published_at'];assets=check_meta(r)
ref=json.loads(get(public+'/git/ref/tags/'+tag,8192));assert ref['ref']=='refs/tags/'+tag and ref['object']['type']=='commit' and ref['object']['sha']==sha
for n,x in assets.items():
 data=get(x['browser_download_url'],expected[n][0],'application/octet-stream');assert (len(data),h(data))==expected[n]
 print('ANON PASS',n,'assetId',x['id'],len(data),h(data),flush=True)
print('ANON VERIFIED',tag,flush=True)

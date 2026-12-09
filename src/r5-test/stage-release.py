from pathlib import Path
import argparse,hashlib,json,subprocess,os,tempfile,sys,re
p=Path(__file__).resolve().parent
q=argparse.ArgumentParser();q.add_argument('--commit',required=True);q.add_argument('--version',required=True);q.add_argument('--out',type=Path,required=True);a=q.parse_args()
assert re.fullmatch('[a-f0-9]{40}',a.commit)
assert re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)',a.version)
assert not a.out.exists()
with tempfile.TemporaryDirectory() as d:
 subprocess.run([sys.executable,str(p/'build-cycle.py')],env={**os.environ,'MW_BUILD_OUT':d},check=True)
 b=(Path(d)/'MoneyWidget.js').read_bytes();assert 0<len(b)<=262144
 a.out.mkdir(parents=True);(a.out/'MoneyWidget.js').write_bytes(b)
 (a.out/'manifest.json').write_text(json.dumps(dict(schema='scriptable-script/v1',appId='moneywidget',file='MoneyWidget.js',channel='test',version=a.version,commit=a.commit,bytes=len(b),sha256=hashlib.sha256(b).hexdigest()),indent=2)+'\n')
print('Staging only; synthetic Test product, no publication')

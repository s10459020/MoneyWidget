#!/usr/bin/env python3
# Deterministic single-file module bundle. No remote writes.
import pathlib, sys
root=pathlib.Path(__file__).resolve().parents[1]
parts=["'use strict';\n// MoneyWidget R2 - M03 candidate, loaded by SAM only.\n(function(outer){\nconst factories={\n"]
for name in ['engine','hash','storage','gui','ui']:
    source=(root/'src'/f'{name}.js').read_text(encoding='utf-8')
    parts.append(f"'./{name}':function(module,exports,require){{\n{source}\n}},\n")
parts.append("};\nconst cache=Object.create(null);\nfunction load(id){if(!Object.prototype.hasOwnProperty.call(factories,id))throw Error('MODULE_UNKNOWN');if(!cache[id]){const m={exports:{}};cache[id]=m;factories[id](m,m.exports,load)}return cache[id].exports}\nconst identity=Object.freeze({component:'app',packageId:'moneywidget',channel:'__APP_CHANNEL__',version:'__APP_VERSION__',buildCommit:'__BUILD_COMMIT__',api:1});\nouter.exports=load('./ui').app(identity,outer.filename);\n})(module);\n")
out=root/'src/r2/moneywidget.template.js'; b=''.join(parts).encode();
if '--check' in sys.argv:
    assert out.read_bytes()==b,'template drift'
else:out.write_bytes(b)

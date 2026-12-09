'use strict';
// Only recognize the platform's three ASCII icon metadata comment lines.
// No arbitrary comment removal, trimming, newline conversion or executable changes.
const ICON=/^\/\/ Variables used by Scriptable\.\r?\n\/\/ These must be at the very top of the file\. Do not edit\.\r?\n\/\/ icon-color: [a-z0-9-]{1,64}; icon-glyph: (?:[a-z0-9-]{1,64}|sf:(?=[a-z0-9.-]{1,96};)[a-z0-9-]+(?:\.[a-z0-9-]+)*);\r?\n(?:\r?\n)?/;
function body(raw){return raw.replace(ICON,'')}
function verify(raw,id,name,hashText){const code=body(raw),prefix='const '+name+'="',marker=prefix+id+'";\n';if(!code.startsWith(marker))throw Error(name.replace('_ENTRY_ID','')+'_EXECUTION_CHANGED:'+(code.startsWith(prefix)?'MARKER_ID':'MARKER_MISSING'));const observed=hashText(prefix+'0'.repeat(64)+'";\n'+code.slice(marker.length));if(observed!==id)throw Error(name.replace('_ENTRY_ID','')+'_EXECUTION_CHANGED:BODY_DIGEST:'+observed.slice(0,12));return code}
module.exports={body,verify};

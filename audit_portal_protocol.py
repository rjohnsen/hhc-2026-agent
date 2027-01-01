#!/usr/bin/env python3
"""Read-only static audit of a recovered Holiday Portal Godot project.

Accept a project folder or ZIP containing .gd/.tscn/.tres/.godot files.
No network requests, no code execution, and no modification of game files.
"""
import argparse
import datetime as dt
import hashlib
import json
import pathlib
import re
import sys
import zipfile

EXTENSIONS={'.gd','.tscn','.tres','.godot','.json'}
MAX_FILE=3_000_000
MAX_TOTAL=60_000_000
CATEGORIES={
 'completion':r'complet(?:e|ed|ion)|victory|win(?:ning)?|level[_-]?exit|exit[_-]?area|finish|success',
 'transport':r'websocket|web_socket|http_request|httpclient|network_client|send[_-]?message|send[_-]?request|rpc\s*\(|put_packet|peer\.send|multiplayer|request[_-]?complete',
 'trust_validation':r'validat|verif|proof|token|nonce|signature|authoriz|session|hash|reject|accepted|denied|checksum',
 'progression':r'save_manager|level[_-]?(?:index|id|num|number|complete|unlock)|unlocked|next[_-]?level|progress(?:ion)?|load[_-]?level|select[_-]?level',
 'boss':r'eyes_incinerated|death_complete|boss_controller|_die_sequence',
}
FUNCTION=re.compile(r'^\s*(?:static\s+)?func\s+([A-Za-z_][\w]*)\s*\(',re.M)
SIGNAL=re.compile(r'^\s*signal\s+([A-Za-z_][\w]*)',re.M)
CONST=re.compile(r'^\s*(?:const|var|@export\s+var)\s+([A-Za-z_][\w]*)\s*(?::[^=]+)?=',re.M)
REQUEST_RE=re.compile(r'\b(?:request|rpc|send|emit_signal|emit|connect|put_packet|post|call_deferred)\s*\(',re.I)
LITERAL_RE=re.compile(r'(?<![\\\w])[\"\']([^\"\'\n]{1,100})[\"\']')

def read_files(source):
 total=0
 if source.is_dir():
  iterable=((p.relative_to(source).as_posix(),p.read_bytes()) for p in sorted(source.rglob('*')) if p.is_file() and p.suffix.lower() in EXTENSIONS and p.stat().st_size<=MAX_FILE)
 elif source.is_file() and zipfile.is_zipfile(source):
  def zfiles():
   with zipfile.ZipFile(source) as z:
    for entry in z.infolist():
     p=pathlib.PurePosixPath(entry.filename.replace('\\','/'))
     if entry.is_dir() or p.suffix.lower() not in EXTENSIONS or entry.file_size>MAX_FILE: continue
     if p.is_absolute() or '..' in p.parts: continue
     yield p.as_posix(),z.read(entry)
  iterable=zfiles()
 else:
  raise ValueError('Specify a recovered project directory or ZIP archive')
 for name,raw in iterable:
  total+=len(raw)
  if total>MAX_TOTAL: raise ValueError('Project exceeds maximum audited source size (60 MB)')
  yield name,raw

def location_for(line,func_positions):
 active=None
 for position,fn in func_positions:
  if position>line: break
  active=fn
 return active

def analyze(source):
 files=[];all_hits=[];errors=[]
 for filename,raw in read_files(source):
  content=raw.decode('utf-8','replace')
  lines=content.splitlines()
  funcs=[(content[:m.start()].count('\n')+1,m.group(1)) for m in FUNCTION.finditer(content)]
  symbols=[{'line':content[:m.start()].count('\n')+1,'name':m.group(1),'type':label} for pattern,label in [(SIGNAL,'signal'),(CONST,'constant')] for m in pattern.finditer(content)]
  matches=[]
  for n,line in enumerate(lines,1):
   matched=[c for c,p in CATEGORIES.items() if re.search(p,line,re.I)]
   if not matched: continue
   # Capture a small context window, keeping source-line references inspectable.
   snippet='\n'.join(f'{i+1:>5} {lines[i][:300]}' for i in range(max(0,n-3),min(len(lines),n+2)))
   score=sum({'completion':4,'transport':4,'trust_validation':3,'progression':3,'boss':1}[x] for x in matched)
   event={'file':filename,'line':n,'function':location_for(n,funcs),'categories':matched,'score':score,'text':line.strip()[:350],'context':snippet}
   matches.append(event);all_hits.append(event)
  if matches or funcs:
   files.append({'path':filename,'sha256':hashlib.sha256(raw).hexdigest(),'functions':[{'line':line,'name':name} for line,name in funcs],'symbols':symbols,'hitCount':len(matches)})
  if len(all_hits)>15000:
   raise ValueError('Too many matches; narrow source scope')
 all_hits.sort(key=lambda x:(-x['score'],x['file'],x['line']))
 top=all_hits[:120]
 scripts=[f for f in files if f['path'].lower().endswith(('network_client.gd','main.gd','game_root.gd','save_manager.gd','boss_controller.gd'))]
 return {
  'generatedAt':dt.datetime.now(dt.timezone.utc).isoformat(),
  'mode':'read-only source audit; no server-side verification',
  'source':str(source),'filesAnalyzed':len(files), 'interestingFiles':scripts,
  'hitCount':len(all_hits),'topHits':top,
  'hypotheses':[
   {'question':'Which client method sends the completion request?','evidenceNeeded':'Completion handler calling network transport and its complete payload'},
   {'question':'What does the server actually validate?','evidenceNeeded':'Server code or controlled server response; client source alone cannot prove acceptance conditions'},
   {'question':'Can Level Select load locked chambers?','evidenceNeeded':'Level selection guards, save state fields, network rejection behaviour'},
   {'question':'What proves objPortal completion?','evidenceNeeded':'Server-reported success plus NPC and objective token'},
  ],'limitations':['Source matching is heuristic; review line contexts','A client-side check is not evidence of missing server-side validation','No game packets are generated or submitted']}

def markdown(report):
 out=['# Holiday Portal — protocol source audit','',f"Source: `{report['source']}`",f"Files with relevant content: {report['filesAnalyzed']}",f"Matches: {report['hitCount']}",'','## Primary scripts']
 for f in report['interestingFiles']:
  out.append(f"- `{f['path']}` — {f['hitCount']} matches, {len(f['functions'])} functions")
 out.extend(['','## High-priority findings'])
 for h in report['topHits'][:60]:
  out.append(f"### `{h['file']}:{h['line']}` — `{h['function'] or '(top-level)'}`")
  out.append('Categories: '+', '.join(h['categories']))
  out.extend(['```gdscript',h['context'],'```',''])
 out.extend(['## Validation questions',''])
 for question in report['hypotheses']:
  out.append(f"- **{question['question']}** {question['evidenceNeeded']}")
 out.append('\n**Warning:** This does not establish whether the server accepts forged progression requests.\n')
 return '\n'.join(out)

def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('source',type=pathlib.Path,help='Recovered project directory or zip')
 parser.add_argument('--out',type=pathlib.Path,default=pathlib.Path('portal-protocol-audit'))
 args=parser.parse_args()
 try: report=analyze(args.source)
 except (ValueError,OSError,zipfile.BadZipFile) as exc:
  parser.error(str(exc))
 args.out.mkdir(parents=True,exist_ok=True)
 j=args.out/'protocol-audit.json';m=args.out/'protocol-audit.md'
 j.write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
 m.write_text(markdown(report),encoding='utf-8')
 print(json.dumps({'status':'completed','filesAnalyzed':report['filesAnalyzed'],'hitCount':report['hitCount'],'interestingScripts':[x['path'] for x in report['interestingFiles']],'json':str(j),'markdown':str(m)},indent=2))

if __name__=='__main__': main()

"use strict";
// CueProof: plain-text SRT and WebVTT review. All timestamps are milliseconds.
function time(s) {
  const m = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(s);
  return m ? ((Number(m[1] || 0)*60 + Number(m[2]))*60 + Number(m[3]))*1000 + Number(m[4]) : NaN;
}
// Strip known caption markup only. A comparison like x<y and z>w is visible text.
// Decode references last, in one pass, so &lt;i&gt; stays text and &amp;lt; displays as &lt;.
function visibleText(row) {
  const timestamp = /<(?:\d{2,}:)?\d{2}:\d{2}\.\d{3}>/g;
  const style = /<\/?(?:b|i|u|s|c|ruby|rt)(?:\.[^\s<>.]+)*\s*>/gi;
  const annotation = /<(?:v|lang)(?:\.[^\s<>.]+)*(?:\s+[^<>]+)?>|<\/(?:v|lang)\s*>/gi;
  const font = /<font(?:\s+[^<>]+)?>|<\/font\s*>/gi;
  const references = {"&amp;":"&", "&lt;":"<", "&gt;":">"};
  return row.replace(timestamp, "").replace(style, "").replace(annotation, "").replace(font, "").trim()
    .replace(/&(?:amp|lt|gt);/g, ref => references[ref]);
}
// A pasted timing row may use WebVTT settings without a WEBVTT header.
function validSuffix(text,vtt) {
  const fields=text.split(/[ \t]+/);
  if(!vtt && fields.length===4 && fields.every(s=>/^[XY][12]:\d+$/.test(s)))
    return new Set(fields.map(s=>s.slice(0,2))).size===4;

  const seen=new Set();
  const percent=s=>/^0*(?:100(?:\.0+)?|\d{1,2}(?:\.\d+)?)%$/.test(s);
  return fields.every(field=>{
    const colon=field.indexOf(":");
    const key=field.slice(0,colon), value=field.slice(colon+1);
    if(colon<1 || !value || seen.has(key)) return false;
    seen.add(key);
    if(key==="region") return !value.includes("-->");
    if(key==="vertical") return /^(rl|lr)$/.test(value);
    if(key==="align") return /^(start|center|end|left|right)$/.test(value);
    if(key==="size") return percent(value);
    const [offset,anchor,...extra]=value.split(",");
    if(extra.length) return false;
    if(key==="line") return (/^-?\d+$/.test(offset) || percent(offset)) &&
      (anchor===undefined || /^(start|center|end)$/.test(anchor));
    if(key==="position") return percent(offset) &&
      (anchor===undefined || /^(line-left|center|line-right)$/.test(anchor));
    return false;
  });
}
function review(source, {width=42, speed=20, lines=2}={}) {
  for (const n of [width,speed,lines]) if (!Number.isFinite(n) || n<=0) throw RangeError("Limits must be positive numbers");
  const issues=[], cues=[];
  const blocks=source.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").split(/(\n(?:[ \t]*\n)+)/);
  const vtt=/^WEBVTT(?:\s|$)/.test(blocks[0]);
  let offset=0;
  for (const block of blocks) {
    const rows=block.split("\n");
    while (rows.length && !rows[0].trim()) rows.shift();
    const line=offset+block.split("\n").length-rows.length+1;
    offset+=block.split("\n").length-1;
    if(!rows.length) continue;
    if(vtt && /^(WEBVTT|NOTE|REGION|STYLE)(\s|$)/.test(rows[0]) && !rows.some(r=>r.includes("-->"))) continue;
    const i=rows.length===1 || rows[0].includes("-->") ? 0 : 1;
    const flag=(code,message)=>issues.push({line:line+i,code,message});
    const match=/^(\S+)\s+-->\s+(\S+)(?:[ \t]+(.+))?$/.exec((rows[i]||"").trim());
    const start=match?time(match[1]):NaN, end=match?time(match[2]):NaN;
    if(!Number.isFinite(start+end)) {flag("TIMING","Expected a start and end timestamp"); continue;}
    if(match[3] && !validSuffix(match[3],vtt)) {flag("TIMING","Unexpected text after the end timestamp");continue;}
    if(end<=start) {flag("DURATION","End must follow start");continue;}
    const body=rows.slice(i+1).map(visibleText).filter(Boolean);
    if(!body.length) flag("EMPTY","No visible caption text");
    if(body.length>lines) flag("LINES",body.length+" lines (limit "+lines+")");
    const count=s=>Array.from(s.normalize("NFC")).length;
    const longest=Math.max(0,...body.map(count));
    if(longest>width) flag("WIDTH",longest+" characters on one line (limit "+width+")");
    const cps=count(body.join(" "))*1000/(end-start);
    if(cps>speed) flag("SPEED",cps.toFixed(1)+" characters/sec (limit "+speed+")");
    if(cues.length && start<cues[cues.length-1].start) flag("ORDER","Starts before the previous cue");
    cues.push({line:line+i,start,end});
  }
  let active;
  for(const cue of cues.slice().sort((a,b)=>a.start-b.start)) {
    if(active && cue.start<active.end) issues.push({line:cue.line,code:"OVERLAP",message:"Overlaps cue on line "+active.line+" by "+Math.min(cue.end-cue.start,active.end-cue.start)+" ms"});
    if(!active || cue.end>active.end) active=cue;
  }
  if(!cues.length && !issues.length) issues.push({line:1,code:"EMPTY",message:"No cues found"});
  return {cues:cues.length,issues:issues.sort((a,b)=>a.line-b.line)};
}
// Map a one-based review line to a selection in the original string, excluding line endings.
function lineRange(source,line) {
  const breaks=/\r\n?|\n/g;
  let start=0;
  for(let i=1;i<line;i++) {
    if(!breaks.exec(source)) return [source.length,source.length];
    start=breaks.lastIndex;
  }
  return [start,breaks.exec(source)?.index??source.length];
}
if(typeof module!=="undefined") {
  module.exports={review,lineRange};
  if(require.main===module) {
    const files=process.argv.slice(2);
    if(files.length===1 && (files[0]==="--help" || files[0]==="-h")) {
      console.log([
        "Usage: node cueproof.js file.srt [more.vtt]",
        "",
        "Review SRT and WebVTT subtitle files, printing one JSON object per readable file.",
        "",
        "Example:",
        "  node cueproof.js intro.srt trailer.vtt",
        "",
        "Exit codes:",
        "  0  all files are clean",
        "  1  findings were reported",
        "  2  usage or file error"
      ].join("\n"));
    } else if(!files.length) {console.error("Usage: node cueproof.js file.srt [more.vtt]");process.exitCode=2;}
    else for(const file of files) try {
      const result=review(require("node:fs").readFileSync(file,"utf8"));
      console.log(JSON.stringify({file,...result}));
      if(result.issues.length && !process.exitCode) process.exitCode=1;
    } catch(e) {console.error(e.message);process.exitCode=2;}
  }
}
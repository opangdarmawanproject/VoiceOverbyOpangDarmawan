// Podcast Duo: parser and local audio assembly. No networking.
const speakerPattern=/^\s*(?:[-+*>•]\s+|\d+[.)]\s+)*\s*(?:#{1,6}\s+)?(?:\*\*|__|\*|_)?\s*(pria|wanita|laki[ -]laki|perempuan|male|female)\s*(?:\*\*|__|\*|_)?\s*[:：]\s*(?:\*\*|__|\*|_)?\s*/i;
const female=/^(wanita|perempuan|female)$/i;
export function cleanText(text){
  return text.replace(/\*\*([^*]+)\*\*/g,'$1').replace(/__([^_]+)__/g,'$1').replace(/(?:^|\s)\*([^*\n]+)\*/g,' $1').replace(/(?:^|\s)_([^_\n]+)_/g,' $1').trim();
}
export function parseDialog(text){
  const turns=[];let current=null;let skipped=0;
  for(const line of text.replace(/\r\n?/g,'\n').split('\n')){
    const m=line.match(speakerPattern);
    if(m){
      current={speaker:female.test(m[1])?'female':'male',text:line.slice(m[0].length).trim()};
      turns.push(current);
    }else if(current){current.text+='\n'+line.trim();}
    else if(line.trim())skipped++;
  }
  return {turns:turns.map(t=>({...t,text:cleanText(t.text)})).filter(t=>t.text),skipped,hasLabels:turns.length>0};
}
export function chunks(text){
  const parts=[];
  for(const para of text.trim().split(/\n+/)){
    let acc='';
    for(const sentence of para.match(/[^.!?]+[.!?]*|[.!?]+/g)||[]){
      for(const word of sentence.trim().split(/\s+/)){
        if(!word)continue;
        if(acc.length+word.length+1>220&&acc){parts.push(acc);acc='';}
        // Avoid unbounded tokens.
        if(word.length>220){if(acc){parts.push(acc);acc='';}for(let i=0;i<word.length;i+=220)parts.push(word.slice(i,i+220));}
        else acc+=(acc?' ':'')+word;
      }
      if(acc.length>=90){parts.push(acc);acc='';}
    }
    if(acc)parts.push(acc);
  }
  return parts;
}
export function parseTarget(value){
  const s=String(value||'').trim();if(!s)return null;
  let seconds;
  if(/^\d+(?:\.\d+)?$/.test(s))seconds=Number(s);
  else if(/^\d{1,3}:[0-5]\d$/.test(s)){const [m,sec]=s.split(':').map(Number);seconds=m*60+sec;}
  else if(/^\d{1,2}:[0-5]\d:[0-5]\d$/.test(s)){const [h,m,sec]=s.split(':').map(Number);seconds=h*3600+m*60+sec;}
  else throw Error('Durasi tidak valid. Gunakan mm:ss, misalnya 02:30, atau detik.');
  if(seconds<1||seconds>1800)throw Error('Durasi target harus 1 detik hingga 30 menit.');
  return seconds;
}
export function levelClip(data,rate,normalize){
  const a=Float32Array.from(data,v=>Number.isFinite(v)?v:0);
  let peak=0,sq=0,n=0;for(const v of a){peak=Math.max(peak,Math.abs(v));if(Math.abs(v)>.015){sq+=v*v;n++;}}
  if(peak<.0001)throw Error('Model menghasilkan suara kosong.');
  // Normalize voiced RMS per segment, with a conservative gain cap and peak ceiling.
  const rms=Math.sqrt(sq/Math.max(1,n));const gain=normalize?Math.min(2.5,.13/Math.max(.001,rms),.91/peak):1;
  const fade=Math.min(Math.floor(a.length/2),Math.round(rate*.006));
  for(let i=0;i<a.length;i++){let envelope=1;if(fade>0)envelope=Math.min(1,i/fade,(a.length-1-i)/fade);a[i]*=gain*envelope;}
  return a;
}
export function assemble(clips,rate,within,between){
  let length=0;const positions=[];
  for(let i=0;i<clips.length;i++){
    if(i)length+=Math.round(rate*(clips[i].speaker===clips[i-1].speaker?within:between));
    positions.push({start:length,end:length+clips[i].data.length,speaker:clips[i].speaker});
    length+=clips[i].data.length;
  }
  const data=new Float32Array(length);
  for(let i=0;i<clips.length;i++)data.set(clips[i].data,positions[i].start);
  return {data,positions};
}
// Waveform-similarity overlap-add time stretch: overlap existing waves rather than
// changing playback sample rate, keeping local pitch approximately unchanged.
export function stretchWSOLA(input,rate,targetLength){
  const source=input.length;
  if(!source||targetLength===source)return input;
  const ratio=targetLength/source;
  if(ratio<.8||ratio>1.25||source<rate*.12)return null;
  const hop=Math.round(rate*.03), win=hop*2, search=Math.round(rate*.012), coarse=Math.max(4,Math.round(rate*.0005)), skip=Math.max(3,Math.round(rate*.00025));
  const out=new Float32Array(targetLength);
  out.set(input.subarray(0,Math.min(win,targetLength)));
  const end=Math.max(0,source-win);
  for(let pos=hop;pos<targetLength;pos+=hop){
    const expected=Math.min(end,Math.round(pos/ratio));
    const lower=Math.max(0,expected-search),upper=Math.min(end,expected+search);
    let best=expected,bestScore=-Infinity;
    const overlap=Math.min(hop,targetLength-pos);
    for(let candidate=lower;candidate<=upper;candidate+=coarse){
      let xy=0,xx=0,yy=0;
      for(let k=0;k<overlap;k+=skip){const x=out[pos+k],y=input[candidate+k]||0;xy+=x*y;xx+=x*x;yy+=y*y;}
      const score=xx*yy>1e-12?xy/Math.sqrt(xx*yy)-.015*Math.abs(candidate-expected)/Math.max(1,search):-.01*Math.abs(candidate-expected)/Math.max(1,search);
      if(score>bestScore){bestScore=score;best=candidate;}
    }
    for(let k=0;k<Math.min(win,targetLength-pos);k++){
      const y=input[best+k]||0;
      if(k<hop){const mix=k/hop;out[pos+k]=out[pos+k]*(1-mix)+y*mix;}
      else out[pos+k]=y;
    }
  }
  const fade=Math.min(Math.round(rate*.01),targetLength);
  for(let i=0;i<fade;i++)out[targetLength-1-i]*=i/Math.max(1,fade);
  return out;
}
export async function synthesizeTurns({engine,turns,voiceFor,speedFor,styleFor,steps,within,between,normalize,target,shouldStop=()=>false,onProgress=()=>{},yieldUI=()=>Promise.resolve()}){
  const tasks=turns.flatMap(t=>chunks(t.text).map(text=>({text,speaker:t.speaker})));
  const rate=engine.sampleRate,clips=[];
  for(let i=0;i<tasks.length;i++){
    if(shouldStop())break;
    const t=tasks[i];
    onProgress(i,tasks.length,t,0,steps);
    const style=await styleFor(voiceFor(t.speaker));
    const result=await engine.call(t.text,'id',style,steps,speedFor(t.speaker),within,(n,total)=>onProgress(i,tasks.length,t,n,total));
    const count=Math.min(result.wav.length,Math.round(result.duration[0]*rate));
    if(!count)throw Error('Model tidak menghasilkan audio.');
    const data=levelClip(result.wav.slice(0,count),rate,normalize);
    clips.push({speaker:t.speaker,data});
    await yieldUI();
  }
  let {data,positions}=assemble(clips,rate,within,between);
  const naturalDuration=data.length/rate,partial=clips.length<tasks.length;
  let targetApplied=false;
  if(target&&data.length&&!partial){
    onProgress(tasks.length,tasks.length,{speaker:'align'},0,1);
    await yieldUI();
    const adjusted=stretchWSOLA(data,rate,Math.round(target*rate));
    if(adjusted){const ratio=adjusted.length/data.length;positions=positions.map(p=>({...p,start:Math.round(p.start*ratio),end:Math.round(p.end*ratio)}));data=adjusted;targetApplied=true;}
  }
  return {data,positions,rate,naturalDuration,partial,targetApplied,completed:clips.length,total:tasks.length};
}

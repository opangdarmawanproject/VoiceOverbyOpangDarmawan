import {loadTextToSpeech,loadVoiceStyle,writeWavFile} from './engine.js';
import {parseDialog,cleanText,parseTarget,synthesizeTurns} from './dialog.js?v=duo-2';
const $=id=>document.getElementById(id);
const test=location.hostname==='localhost' && new URLSearchParams(location.search).has('test');
const BASE=test?'../test-assets':'https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/aafc6e32416a594460b32413efc49d7fe4ce6d46';
const cdn='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
let engine, busy=false, stop=false, samples=null, sr=44100, url=null;
const styles=new Map();let mode="auto",positions=[];
const status=(text,p)=>{$('status').textContent=text;if(p!==undefined)$('progress').value=p;};
const examples={solo:'Nah, pernah nggak sih, kalian kepikiran kenapa memasang karya seni itu nggak sesederhana yang terlihat? Yuk, kita lihat prosesnya bareng-bareng!',tutorial:'Oke, pertama kita ukur posisi karya. Setelah itu, tentukan jenis pengikat yang sesuai dengan material dinding. Jangan lupa, periksa posisi sekali lagi sebelum memasang karya.',duo:'**Wanita:** Nah, memasang karya seni itu cukup pakai bor dan meteran aja, ya?\n\n**Pria:** Belum tentu. Kita perlu memeriksa kondisi karya, beratnya, sistem pengikat, dan material dinding.\n\n**Wanita:** Oh, berarti pengukuran dan keselamatan penting banget?\n\n**Pria:** Betul! Kita juga berkoordinasi dengan kurator agar posisi karya sesuai dengan rancangan pameran.'};
const parsed=()=>parseDialog($('text').value);
const isDuo=()=>mode==='duo'||(mode==='auto'&&parsed().hasLabels);
function refresh(){
 $('count').textContent=$('text').value.length+' karakter';
 for(const e of ['speed','maleSpeed','femaleSpeed','pause','turnPause']) $(e+'Val').textContent=Number($(e).value).toFixed(2)+(e.toLowerCase().includes('pause')?' dtk':'×');
 const duo=isDuo();
 for(const id of ['soloControls','soloSpeed'])$(id).classList.toggle('hidden',duo);
 $('duoControls').classList.toggle('hidden',!duo);
 $('generate').textContent=duo?'Buat Podcast Duo':'Buat voice-over';
 const preview=$('dialogPreview');preview.classList.toggle('hidden',!duo);preview.replaceChildren();
 if(duo){
  const {turns,skipped}=parsed();const males=turns.filter(t=>t.speaker==='male').length;const females=turns.length-males;
  const head=document.createElement('p');head.textContent=turns.length?males+' dialog pria · '+females+' dialog wanita'+(skipped?' · '+skipped+' baris sebelum label diabaikan':''):'Masukkan naskah dengan label Pria: dan Wanita: di awal baris.';preview.append(head);
  for(const t of turns.slice(0,8)){const row=document.createElement('p'),label=document.createElement('strong');label.className=t.speaker;label.textContent=t.speaker==='male'?'Pria: ':'Wanita: ';row.append(label,document.createTextNode(t.text.replace(/\s+/g,' ').slice(0,80)+(t.text.length>80?'…':'')));preview.append(row);}
  if(turns.length>8){const more=document.createElement('p');more.textContent='… dan '+(turns.length-8)+' dialog lain';preview.append(more);}
 }
}
function selectMode(next){mode=next;for(const [id,value] of [['modeAuto','auto'],['modeSolo','solo'],['modeDuo','duo']])$(id).setAttribute('aria-pressed',String(mode===value));refresh();}
$('modeAuto').onclick=()=>selectMode('auto');$('modeSolo').onclick=()=>selectMode('solo');$('modeDuo').onclick=()=>selectMode('duo');
const presets={chat:[.98,.18,.28],podcast:[1.02,.26,.32],documentary:[.91,.36,.40],tutorial:[.96,.3,.36]};
$('preset').onchange=()=>{const p=presets[$('preset').value];if(p){$('speed').value=p[0];$('maleSpeed').value=p[0];$('femaleSpeed').value=Math.min(1.3,p[0]+.04);$('pause').value=p[1];$('turnPause').value=p[2];refresh();}};
for(const e of ['speed','pause','maleSpeed','femaleSpeed','turnPause'])$(e).oninput=()=>{$('preset').value='custom';refresh();};
$('text').oninput=refresh;
$('example').onclick=()=>{$('text').value=examples.solo;selectMode('auto');};
$('tutorial').onclick=()=>{$('text').value=examples.tutorial;selectMode('auto');};
$('duoExample').onclick=()=>{$('text').value=examples.duo;selectMode('duo');};
$('clear').onclick=()=>{$('text').value='';refresh();$('text').focus();};
refresh();
function waveform(){
 const c=$('wave'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);if(!samples)return;
 const count=150,step=samples.length/count;let idx=0;
 for(let i=0;i<count;i++){let peak=0;const start=Math.floor(i*step),end=Math.floor((i+1)*step);for(let j=start;j<end;j++)peak=Math.max(peak,Math.abs(samples[j]));const mid=(start+end)/2;while(idx<positions.length-1&&mid>=positions[idx].end)idx++;const speaker=positions[idx]&&mid>=positions[idx].start&&mid<positions[idx].end?positions[idx].speaker:null;ctx.fillStyle=speaker==='male'?'#9ec8ff':speaker==='female'?'#f2a5d2':'#95b76e';const h=Math.max(2,peak*c.height*.9);ctx.fillRect(i*c.width/count,(c.height-h)/2,Math.max(1,c.width/count-1.6),h);}
}
function output(data,rate,normalize,newPositions=[]){samples=Float32Array.from(data);sr=rate;positions=newPositions;if(normalize){let peak=0;for(const s of samples)peak=Math.max(peak,Math.abs(s));if(peak>0){const gain=Math.min(1.8,.92/peak);for(let i=0;i<samples.length;i++)samples[i]*=gain;}}if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([writeWavFile(samples,sr)],{type:'audio/wav'}));$('player').src=url;$('wav').disabled=false;$('mp3').disabled=false;$('legend').classList.toggle('hidden',!positions.some(p=>p.speaker==='male'||p.speaker==='female'));const seconds=samples.length/sr;$('resultInfo').textContent=Math.floor(seconds/60)+':'+(seconds%60).toFixed(2).padStart(5,'0')+' · '+sr+' Hz · Mono';waveform();}
function dl(blob,ext){const link=document.createElement('a'),uri=URL.createObjectURL(blob);link.href=uri;link.download='Opang-VoiceOver-'+new Date().toISOString().slice(0,10)+'.'+ext;link.click();setTimeout(()=>URL.revokeObjectURL(uri),60000);}
$('wav').onclick=()=>{if(samples)dl(new Blob([writeWavFile(samples,sr)],{type:'audio/wav'}),'wav');};
$('mp3').onclick=async()=>{if(!samples)return;$('mp3').disabled=true;try{if(!globalThis.lamejs)throw Error('Encoder MP3 tidak dimuat. Periksa koneksi.');let data=samples,rate=sr;if(![8000,11025,12000,16000,22050,24000,32000,44100,48000].includes(rate)){const ctx=new OfflineAudioContext(1,Math.ceil(data.length*44100/rate),44100),buf=ctx.createBuffer(1,data.length,rate);buf.copyToChannel(data,0);const source=ctx.createBufferSource();source.buffer=buf;source.connect(ctx.destination);source.start();data=(await ctx.startRendering()).getChannelData(0);rate=44100;}const enc=new lamejs.Mp3Encoder(1,rate,128),out=[];for(let i=0;i<data.length;i+=1152){const pcm=Int16Array.from(data.subarray(i,i+1152),v=>Math.max(-32768,Math.min(32767,v*32767)));const bytes=enc.encodeBuffer(pcm);if(bytes.length)out.push(new Uint8Array(bytes));}const last=enc.flush();if(last.length)out.push(new Uint8Array(last));dl(new Blob(out,{type:'audio/mpeg'}),'mp3');}catch(e){status('Gagal MP3: '+e.message);}finally{$('mp3').disabled=false;}};
$('import').onchange=async()=>{const file=$('import').files[0];if(!file)return;try{const ctx=new AudioContext();try{const b=await ctx.decodeAudioData(await file.arrayBuffer());const mono=new Float32Array(b.length);for(let c=0;c<b.numberOfChannels;c++){const ch=b.getChannelData(c);for(let i=0;i<b.length;i++)mono[i]+=ch[i]/b.numberOfChannels;}output(mono,b.sampleRate,false);status('Audio lokal berhasil diimpor.',100);}finally{await ctx.close();}}catch(e){status('Gagal membaca audio: '+e.message);}};
$('stop').onclick=()=>{stop=true;status('Menghentikan setelah potongan aktif…');};
$('generate').onclick=async()=>{
 if(busy)return;
 const text=$('text').value.trim();if(!text){status('Masukkan naskah terlebih dahulu.',0);$('text').focus();return;}
 const duo=isDuo(),dialog=parsed();let target=null,turns;
 try{
  if(duo){
   if(!dialog.turns.some(t=>t.speaker==='male')||!dialog.turns.some(t=>t.speaker==='female'))throw Error('Podcast Duo memerlukan minimal satu dialog Pria: dan satu dialog Wanita:.');
   turns=dialog.turns;target=parseTarget($('target').value);
  }else turns=[{speaker:'solo',text:dialog.hasLabels?dialog.turns.map(t=>t.text).join('\n'):cleanText(text)}];
  if(!turns.some(t=>t.text.trim()))throw Error('Naskah belum memiliki dialog yang dapat dibaca.');
 }catch(e){status(e.message,0);return;}
 const voice={male:$('maleVoice').value,female:$('femaleVoice').value,solo:$('voice').value};
 const speed={male:+$('maleSpeed').value,female:+$('femaleSpeed').value,solo:+$('speed').value};
 const within=+$('pause').value,between=+$('turnPause').value,normalize=$('normal').checked,steps=+$('steps').value;
 busy=true;stop=false;$('generate').disabled=true;$('stop').classList.remove('hidden');$('import').disabled=true;
 try{
  if(!globalThis.ort)throw Error('Runtime ONNX tidak dimuat. Periksa koneksi dan muat ulang halaman.');
  ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=test?'../test-assets/vendor/':cdn;
  if(!engine){status('Mengunduh model Supertonic (pertama kali dapat memerlukan beberapa menit)…',2);const loaded=await loadTextToSpeech(BASE+'/onnx',{executionProviders:['wasm'],graphOptimizationLevel:'all'},(name,i,n)=>status('Memuat '+name+' ('+i+'/'+n+')…',i*8));engine=loaded.textToSpeech;}
  if(stop){status('Dihentikan.',0);return;}
  const result=await synthesizeTurns({engine,turns,voiceFor:s=>voice[s],speedFor:s=>speed[s],styleFor:async v=>{if(!styles.has(v))styles.set(v,await loadVoiceStyle([BASE+'/voice_styles/'+v+'.json']));return styles.get(v);},steps,within,between,normalize,target,shouldStop:()=>stop,onProgress:(i,total,t,n,steps)=>{if(t.speaker==='align'){status('Menyesuaikan target durasi tanpa resampling nada suara…',96);return;}const who=t.speaker==='male'?'Pria':t.speaker==='female'?'Wanita':'Narator';status(who+' · potongan '+(i+1)+'/'+total+' · langkah '+n+'/'+steps,35+60*(i+n/steps)/total);},yieldUI:()=>new Promise(r=>setTimeout(r,0))});
  if(!result.data.length){status('Dihentikan.',0);return;}
  output(result.data,result.rate,normalize,result.positions);
  let info=result.partial?'Dihentikan. '+result.completed+'/'+result.total+' potongan tersedia.':duo?'Podcast Duo selesai. Audio siap diputar dan diunduh.':'Selesai. Audio siap diputar dan diunduh.';
  if(duo&&target&&!result.partial){info+=result.targetApplied?' Target durasi tercapai ('+target.toFixed(2)+' dtk).':' Durasi natural '+result.naturalDuration.toFixed(2)+' dtk; target di luar batas aman penyesuaian. Sesuaikan naskah atau tempo masing-masing pembicara.';}
  status(info,100);
 }catch(e){console.error(e);status('Gagal: '+e.message+'. Coba Chrome/Edge desktop, muat ulang, atau gunakan ArboTTS.',0);}
 finally{busy=false;$('generate').disabled=false;$('stop').classList.add('hidden');$('import').disabled=false;}
};

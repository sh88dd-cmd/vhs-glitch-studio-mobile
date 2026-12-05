import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vhs-aac-'));
const sandbox={};vm.runInNewContext(fs.readFileSync('video/precise-export.js','utf8'),sandbox);
const E=sandbox.VHSPreciseExport;
const ff=(args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args]);
function probe(file){return JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_packets','-of','json',file],{encoding:'utf8'}));}
function bytes(hex){return Uint8Array.from(Buffer.from(hex,'hex'));}
try{
 const original=path.join(dir,'source.mp4'),out=path.join(dir,'export.mp4');
 ff(['-f','lavfi','-i','testsrc2=size=128x72:rate=30:duration=1','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1','-c:v','libx264','-profile:v','baseline','-pix_fmt','yuv420p','-bf','0','-c:a','aac','-ac','2','-b:a','192k',original]);
 const p=probe(original),file=fs.readFileSync(original);
 const videoStream=p.streams.find(s=>s.codec_type==='video'),audioStream=p.streams.find(s=>s.codec_type==='audio');
 const dataFor=s=>p.packets.filter(x=>x.stream_index===s.index).map(x=>({data:new Uint8Array(file.subarray(Number(x.pos),Number(x.pos)+Number(x.size))),key:x.flags.includes('K')}));
 const extra=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=extradata','-show_data','-of','json',original],{encoding:'utf8'})).streams[0].extradata;
 const hex=extra.trim().split('\n').map(l=>l.split(':')[1].trim().split(/\s{2,}/)[0].replace(/\s/g,'')).join('');
 const legacy=bytes('03808080220000000480808014401400180000000000000000000005808080021190068080800102');
 const cfg=E.aacConfig(legacy);assert.deepEqual(Array.from(cfg),[17,144]);
 const video={kind:'video',width:128,height:72,scale:30000,config:bytes(hex),samples:dataFor(videoStream).map(s=>({...s,duration:1000}))};
 const audio={kind:'audio',scale:48000,config:cfg,samples:dataFor(audioStream).map(s=>({...s,duration:1024}))};
 fs.writeFileSync(out,Buffer.concat(E.muxParts(video,audio).map(x=>Buffer.from(x))));
 const p2=probe(out),s=p2.streams.find(s=>s.codec_type==='audio');assert.equal(s.codec_name,'aac');assert.equal(s.sample_rate,'48000');assert.equal(s.channels,2);
 const pcm=ff(['-i',out,'-map','0:a:0','-f','f32le','pipe:1']);let energy=0,peak=0;for(let i=0;i<pcm.length;i+=4){const x=pcm.readFloatLE(i);energy+=x*x;peak=Math.max(peak,Math.abs(x));}
 const rms=Math.sqrt(energy/(pcm.length/4));assert.ok(rms>.02&&peak>.05,'decoded MP4 must contain the test tone');assert.ok(pcm.length/8/48000>.9);
 console.log('PASS real H264/AAC MP4 round-trip: '+s.sample_rate+' Hz, '+s.channels+' channels, RMS '+rms.toFixed(5)+', peak '+peak.toFixed(5));
}finally{fs.rmSync(dir,{recursive:true,force:true});}

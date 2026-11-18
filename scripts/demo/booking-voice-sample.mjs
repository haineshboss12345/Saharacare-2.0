// Opt-in Google quota use. A synthetic fictional recording for integration QA,
// NOT real-person speech evidence or clinical validation. No app TTS feature.
import env from '@next/env';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
env.loadEnvConfig(process.cwd(),true,{info(){},error(){}});
if(process.argv[2]!=='--synthetic-test-audio')throw Error('Explicit synthetic-test-audio opt-in required.');
const text='म तीस वर्षको वयस्क हुँ। दुई हप्तादेखि दायाँ घुँडामा हल्का दुखाइ छ। दुखाइ हिँड्दा मात्र हुन्छ र बढेको छैन। चोट लागेको छैन। खुट्टा सामान्य चल्छ। ज्वरो र सुन्निएको छैन। म हाडजोर्नीको स्वास्थ्यकर्मीबाट परीक्षण गराउन चाहन्छु।';
const response=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{method:'POST',signal:AbortSignal.timeout(45000),headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY,'Api-Revision':'2026-05-20'},body:JSON.stringify({model:'gemini-3.8-flash-tts',store:false,input:[{type:'user_input',content:[{type:'text',text}]}],response_format:{type:'audio',mime_type:'audio/wav'},generation_config:{speech_config:[{voice:'Kore'}]}})});
if(!response.ok){console.log(JSON.stringify({syntheticTts:'FAILED',status:response.status}));process.exitCode=1;}else{
const data=await response.json();const audio=data.steps?.filter(step=>step.type==='model_output').flatMap(step=>step.content||[]).find(item=>item.type==='audio'&&item.mime_type==='audio/wav');
if(!audio?.data)throw Error('No synthetic WAV returned.');
const directory=await mkdtemp(join(tmpdir(),'saharacare-booking-voice-'));const file=join(directory,'SYNTHETIC-NE.wav');await writeFile(file,Buffer.from(audio.data,'base64'));console.log(JSON.stringify({syntheticTts:'PASS',humanRecording:false,file}));}

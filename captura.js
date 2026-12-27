function capturePhoneKey(p){return p.replace(/\D/g,'').replace(/^(?:0034|34)(?=\d{9}$)/,'');}
function parseCapturas(texts){
 const out={nums:new Set(),addr:'',contacts:[],date:'',time:'',visitConflict:false};
 const visits=[];
 for(const raw of texts){
  const t=raw.normalize('NFC').replace(/\r/g,'');
  for(const m of t.matchAll(/\b(\d{8})\s*(?:\([A-Z]{2,5}\)|[-–]\s*Peritaci[oó]n)/gi))out.nums.add(m[1]);
  const lines=t.split('\n').map(s=>s.trim()).filter(Boolean);
  const header=lines.findIndex(s=>/\b\d{8}\s*\([A-Z]{2,5}\)/i.test(s));
  if(header>=0){let a=[];for(let i=header-1;i>=0&&a.length<3;i--){if(/^(PYME|HOGAR|COMUNIDAD|COMERCIO|RC|INDUSTRIA)\b/i.test(lines[i])||/^\d{1,2}:\d{2}/.test(lines[i]))break;a.unshift(lines[i]);}if(a.length&&!out.addr)out.addr=a.join(' ');}
  const address=t.match(/(?:^|\n)Direcci[oó]n\s*:?\s*([\s\S]*?)(?=C[oó]mo llegar|Fecha\s+pr[oó]xima\s+visita)/i);
  if(address&&/Datos\s+de\s+la\s+visita/i.test(t))out.addr=address[1].replace(/\s+/g,' ').trim();
  let name='', pending=false, last='';
  const add=(n,p)=>{if(!n&&!p)return;const key=capturePhoneKey(p);if(p){const hit=out.contacts.find(c=>capturePhoneKey(c.phone)===key);if(hit){if(!hit.name&&n)hit.name=n;return;}const empty=out.contacts.findIndex(c=>!c.phone&&c.name===n);if(empty>=0)out.contacts.splice(empty,1);}else if(out.contacts.some(c=>c.name===n))return;out.contacts.push({name:n,phone:p});};
  for(let i=0;i<lines.length;i++){
   const line=lines[i];
   if(/^(?:Rol\s+en\s+el\s+encargo|Acciones)\s*:/i.test(line)){if(name)add(name,'');name='';last='';pending=false;continue;}
   const nm=line.match(/^Nombre\s+completo\s*:?\s*(.*)$/i);
   if(nm){if(name)add(name,'');name=nm[1].trim();pending=!name;last='';continue;}
   if(pending){pending=false;if(!/^(?:Tel[eé]fono|Correo|Horario|Direcci[oó]n|Rol|Acciones)/i.test(line)) {name=line;continue;}}
   const ph=line.match(/^Tel[eé]fono\s+(?:principal|secundario)\s*:?\s*(.*)$/i);
   if(ph){if(!name&&last&&!/[:\d]|Facebook|perfil|sugere|Añadir|Prepersa|encargo/i.test(last)&&last.length<100)name=last.replace(/\s*\.$/,'');const candidate=ph[1]||lines[i+1]||'';const m=candidate.match(/^\s*(\+?\d[\d ()-]{7,22})\s*$/);if(m){const p=m[1].replace(/[^+\d]/g,'');if(capturePhoneKey(p).length>=9&&capturePhoneKey(p).length<=15)add(name,p);}last='';continue;}
   last=line;
  }
  if(name)add(name,'');
  for(const m of t.matchAll(/(?:Programaci[oó]n\s+visita|Fecha\s+(?:pr[oó]xima\s+visita|de\s+visita))\s*:?\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})(?:[ \t\n]+(\d{1,2})\s*:\s*(\d{2}))?/gi)){
   const date=`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;const dt=new Date(date+'T00:00:00Z');if(!Number.isFinite(+dt)||dt.toISOString().slice(0,10)!==date)continue;
   const time=m[4]&&+m[4]<24&&+m[5]<60?`${m[4].padStart(2,'0')}:${m[5]}`:'';visits.push({date,time});
  }
 }
 const dates=new Set(visits.map(v=>v.date));const times=new Set(visits.filter(v=>v.time).map(v=>v.time));out.visitConflict=dates.size>1||times.size>1;if(!out.visitConflict&&visits.length){out.date=visits[0].date;out.time=[...times][0]||'';}
 return out;
}
async function importCapturas(el){const form=el.closest('form'),status=form.querySelector('#captureImportStatus'),files=Array.from(el.files);if(!files.length)return;el.disabled=true;let worker;try{let texts=[];if(typeof TextDetector==='function'){const detector=new TextDetector();for(const f of files){const bitmap=await createImageBitmap(f);try{texts.push((await detector.detect(bitmap)).sort((a,b)=>a.boundingBox.y-b.boundingBox.y||a.boundingBox.x-b.boundingBox.x).map(x=>x.rawValue).join('\n'));}finally{bitmap.close();}}}else{if(!window.Tesseract)throw Error('Motor OCR no disponible. Usa la entrada manual.');worker=await Tesseract.createWorker('spa',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',langPath:'https://tessdata.projectnaptha.com/4.0.0',logger:m=>{if(form.isConnected)status.textContent='Reconociendo capturas… '+Math.round((m.progress||0)*100)+' %';}});for(const f of files){if(!form.isConnected)return;const r=await worker.recognize(f);texts.push(r.data.text);}}
 if(!form.isConnected)return;const d=parseCapturas(texts);if(d.nums.size>1)throw Error('Se han detectado distintos expedientes. Selecciona solo capturas del mismo encargo.');const num=[...d.nums][0];const n=form.elements.namedItem('num');if(num&&n.value&&n.value.trim()!==num)throw Error('El número detectado no coincide con el formulario.');if(num&&!n.value)n.value=num;if(d.addr&&!form.elements.namedItem('addr').value)form.elements.namedItem('addr').value=d.addr;const existing=readContacts('newContacts');for(const c of d.contacts)if(!existing.some(x=>c.phone?capturePhoneKey(x.phone)===capturePhoneKey(c.phone):x.name===c.name))existing.push(c);if(d.contacts.length)form.querySelector('#newContacts').innerHTML=existing.map(contactInput).join('');const date=form.querySelector('#visitDate'),time=form.querySelector('#visitTime');if(d.date&&!date.value)date.value=d.date;if(d.time&&!time.value&&date.value===d.date){if(!Array.from(time.options).some(o=>o.value===d.time))time.add(new Option(d.time,d.time));time.value=d.time;}status.textContent='Revisa los datos extraídos antes de crear el expediente. '+(!num?'No se detectó el número. ':'')+(!d.addr?'No se detectó la dirección. ':'')+(!d.contacts.length?'No se detectaron contactos. ':'')+(d.visitConflict?'Fechas u horas contradictorias: introduce la visita manualmente. ':!d.date?'No se detectó la fecha de visita. ':!d.time?'Falta la hora de visita.':'');
 }catch(e){if(form.isConnected)status.textContent='No se pudo importar: '+e.message;}finally{if(worker)await worker.terminate().catch(()=>{});el.value='';el.disabled=false;}}

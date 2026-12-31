const $=i=>document.getElementById(i),P='schlerium/pickland1/',MAX=6;
const load=(k,d)=>JSON.parse(localStorage.getItem(k))??d,save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
let tag=load('tag',Math.floor(1000+Math.random()*9000)),nick=load('nick',''),sound=load('snd',true),done=load('done',[]);
save('tag',tag);
const uid=Math.random().toString(36).slice(2,10),me=()=>nick+'#'+tag;
let screen='menu',hid=null,H=null,S=null,online={},seenState=0,lastFound='';

// geography
const C=WORLD.features.map(f=>{
  const g=f.geometry,polys=(g.type=='Polygon'?[g.coordinates]:g.coordinates);
  polys.forEach(p=>{if(d3.geoArea({type:'Polygon',coordinates:p})>2*Math.PI)p.forEach(r=>r.reverse())});
  const main=polys.map(p=>({type:'Polygon',coordinates:p})).sort((a,b)=>d3.geoArea(b)-d3.geoArea(a))[0];
  return{f,name:f.properties.NAME_LONG,short:f.properties.NAME,cont:f.properties.CONTINENT,mid:d3.geoCentroid(main),pts:polys.flatMap(p=>p[0])};
});
const ALIAS={usa:'united states',us:'united states',uk:'united kingdom',uae:'united arab emirates',drc:'democratic republic of the congo'};
const find=t=>{t=t.trim().toLowerCase();t=ALIAS[t]||t;return C.findIndex(c=>c.name.toLowerCase()==t||c.short.toLowerCase()==t)};
const km=(a,b)=>{let m=9;for(const p of a.pts)for(const q of b.pts){const d=d3.geoDistance(p,q);if(d<m)m=d}return m*6371};
const bearing=(a,b)=>{const r=Math.PI/180,l=(b[0]-a[0])*r,p=a[1]*r,q=b[1]*r;return Math.atan2(Math.sin(l)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(l))};

// network
const net=mqtt.connect('wss://broker.emqx.io:8084/mqtt');
const pub=(t,o)=>net.publish(P+t,JSON.stringify(o));
net.on('connect',()=>{net.subscribe(P+'p/+');if(hid)net.subscribe(P+'r/'+hid+(H?'/u':'/s'))});
net.on('message',(t,m)=>{let o;try{o=JSON.parse(m)}catch(e){return}
  const k=t.slice(P.length).split('/');
  if(k[0]=='p'){online[k[1]]={...o,at:Date.now()};if(screen=='menu')players()}
  else if(k[1]==hid){if(k[2]=='u'&&H)act(o);if(k[2]=='s'&&!H)apply(o)}
});
const send=o=>{o.id=uid;o.n=me();H?act(o):pub('r/'+hid+'/u',o)};

// host logic
let secret=0,used=[];
function newRound(){
  if(used.length>=C.length)used=[];
  do secret=Math.random()*C.length|0;while(used.includes(secret));
  used.push(secret);H.guesses=[];H.found=null;H.round++;H.left=H.timer;
}
function act(o){
  let p=H.players.find(x=>x.id==o.id);
  if(o.t=='leave'){drop(o.id);return sync()}
  if(!p){if(o.t!='ping'||H.started||H.players.length>=MAX)return;H.players.push(p={id:o.id,n:String(o.n).slice(0,20),pts:0});}
  p.seen=Date.now();p.n=String(o.n).slice(0,20);
  if(o.t=='ping')return sync();
  if(o.t=='chat'){H.chat.push(p.n+': '+String(o.x).slice(0,80));H.chat=H.chat.slice(-20)}
  const mine=!H.turnMode||H.players[H.turn]==p,live=H.started&&!H.found&&mine;
  if(o.t=='skip'&&live&&H.turnMode)next();
  if(o.t=='g'&&live&&C[o.c]&&!H.guesses.some(g=>g.id==p.id&&g.c==o.c)){
    const g=C[o.c],s=C[secret],d=o.c==secret?0:km(g,s),hit=o.c==secret;
    const pts=hit?5:d<1000?4:g.cont==s.cont?3:1;
    p.pts+=pts;
    H.guesses.unshift({id:p.id,n:p.n,c:o.c,pts,pct:hit?100:Math.round(Math.max(8,92*(1-d/12000))),brg:bearing(g.mid,s.mid)});
    if(hit){H.found={id:p.id,n:p.n,c:secret};H.left=7}else if(H.turnMode)next();
  }
  sync();
}
const next=()=>H.turn=(H.turn+1)%H.players.length;
function drop(id){const i=H.players.findIndex(p=>p.id==id);if(i<0)return;H.players.splice(i,1);if(i<H.turn)H.turn--;H.turn%=H.players.length||1}
function sync(){pub('r/'+hid+'/s',H);apply(H)}
setInterval(()=>{
  if(H){
    H.players.filter(p=>p.id!=uid&&Date.now()-p.seen>15000).forEach(p=>drop(p.id));
    if(H.started&&H.left>0&&--H.left==0){if(H.found)newRound();else{H.found={id:'',n:'',c:secret};H.left=7}}
    sync();
  }else if(hid){send({t:'ping'});if(Date.now()-seenState>12000){alert('Host left or room unavailable');leave()}}
},1000);
const hello=()=>{if(nick&&net.connected)pub('p/'+uid,{n:me(),open:!!H&&!H.started&&H.players.length<MAX})};
setInterval(()=>{hello();if(screen=='menu')players()},3000);

function apply(s){
  seenState=Date.now();
  if(!s.players.some(p=>p.id==uid)){if(s.started||s.players.length>=MAX){alert('Room is closed');leave()}return}
  S=s;
  if(screen!='game')game();
  const f=s.found,key=f?s.round+':'+f.c:'';
  if(key&&key!=lastFound){
    if(f.id==uid){beep(880);if(!done.includes(C[f.c].name)){done.push(C[f.c].name);save('done',done)}}else beep(330);
    rot=[-C[f.c].mid[0],-C[f.c].mid[1]];
  }
  lastFound=key;update();
}
function beep(f){if(!sound)return;const a=beep.a||(beep.a=new AudioContext()),o=a.createOscillator(),g=a.createGain();o.frequency.value=f;g.gain.value=.15;o.connect(g).connect(a.destination);o.start();o.stop(a.currentTime+.18)}

// screens
const btn=(t,f,c='big')=>`<button class="${c}" onclick="${f}">${t}</button>`;
function page(name,html){screen=name;$('app').innerHTML=html}
function menu(){
  page('menu',`<h1>PICKLAND</h1>${btn('Create Room','create()')}${btn('achievements','achievements()')}${btn('About','about()')}${btn('⚙','settings()','')}
  <details class="box"><summary>Player online <b id="count" style="float:right">00</b></summary><div id="who" style="max-height:25vh;overflow:auto"></div></details>`);players();
}
function players(){
  const l=Object.entries(online).filter(([id,p])=>id!=uid&&Date.now()-p.at<10000);
  $('count').textContent=String(l.length).padStart(2,'0');
  $('who').innerHTML=l.map(([id,p])=>`<div class="row">${esc(p.n)} ${p.open&&/^\w+$/.test(id)?btn('join',`join('${id}')`,''):''}</div>`).join('');
}
const back2=btn('Back','menu()');
function achievements(){page('a',`<h2>Countries found: ${done.length}</h2><div class="box">${done.map(esc).join('<br>')||'Guess a secret country to add it here.'}</div>${back2}`)}
function about(){page('b',`<h2>Pickland</h2><p>Developed by schlerium, for fun.</p><p>Borders: Natural Earth</p>${back2}`)}
function settings(){
  page('s',`<h2>Settings</h2>${btn('Sound: '+(sound?'on':'off'),"sound=!sound;save('snd',sound);settings()")}
  <input id="nm" maxlength="12" value="${esc(nick)}" placeholder="username"> <b>#${tag}</b>${btn('Save','rename()')}${nick?back2:''}`);
}
function rename(){const v=$('nm').value.replace(/[^\w ]/g,'').trim();if(!v)return;nick=v;save('nick',v);hello();menu()}
function create(){
  hid=uid;used=[];
  H={players:[{id:uid,n:me(),pts:0}],started:false,turnMode:false,timer:0,left:0,turn:0,guesses:[],chat:[],round:0,found:null};
  net.subscribe(P+'r/'+hid+'/u');sync();hello();
}
function join(id){hid=id;H=null;S=null;seenState=Date.now();net.subscribe(P+'r/'+id+'/s');send({t:'ping'})}
function leave(){
  if(hid){if(!H)send({t:'leave'});net.unsubscribe([P+'r/'+hid+'/s',P+'r/'+hid+'/u'])}
  hid=H=S=null;lastFound='';menu();
}
window.back=()=>{if(screen=='menu'||!nick)return false;screen=='game'?leave():menu();return true};
function game(){
  page('game',`<div class="row">${btn('✕','leave()','')}<span id="info"></span></div><div id="msg"></div><canvas id="cv"></canvas>
  <div class="row" id="host"></div>
  <div class="row"><input id="gi" placeholder="Guess" autocomplete="off" oninput="suggest()">${btn('▶','guess()','')}<span id="sk">${btn('Skip',"send({t:'skip'})",'')}</span></div>
  <div class="row" id="sg"></div><div class="box list" id="gl"></div><div class="box"><div class="list" id="cl"></div>
  <div class="row"><input id="ci" placeholder="Text" style="flex:1">${btn('▶','chat()','')}</div></div><div class="row" id="pl"></div>`);
  if(H)$('host').innerHTML=`<span id="st">${btn('Start',"H.started=true;newRound();sync();hello()",'')}</span>
  <label><input type="checkbox" onchange="H.turnMode=this.checked;H.turn=0;sync()">Turns</label>
  <select onchange="H.timer=+this.value;if(!H.found)H.left=H.timer;sync()"><option value="0">Freeplay</option><option value="30">30 sec</option><option value="60">60 sec</option><option value="120">120 sec</option></select>`;
  globe();
}
function update(){
  const s=S,f=s.found,t=s.players[s.turn],my=!s.turnMode||t?.id==uid;
  $('info').textContent=(s.turnMode?'Turns: '+(my?'yours':t?.n):'Everyone guesses')+(s.timer&&!f?' | '+s.left+'s':'');
  $('msg').innerHTML=f?`${f.id==uid?'you found it':f.n?esc(f.n)+' found it':'time up'}<small>${esc(C[f.c].name)}, next in ${s.left} sec</small>`:s.started?'':'<small>Waiting for host to start</small>';
  if($('st'))$('st').hidden=s.started;
  $('sk').hidden=!(s.turnMode&&my&&s.started&&!f);
  $('gl').innerHTML='<b>Guesses</b>'+s.guesses.map(g=>`<div>${esc(g.n)}: ${esc(C[g.c].name)} ${g.pct}% (+${g.pts})</div>`).join('');
  $('cl').innerHTML='<b>Chat</b>'+s.chat.map(x=>`<div>${esc(x)}</div>`).reverse().join('');
  $('pl').innerHTML=s.players.map((p,i)=>`<div style="font-size:12px;${s.turnMode&&i==s.turn?'text-decoration:underline':''}"><div style="font-size:24px">👤</div>${esc(p.n)}<br>${p.pts}</div>`).join('');
  draw();
}
function suggest(){const v=$('gi').value.toLowerCase();$('sg').innerHTML=v?C.map((c,i)=>[c,i]).filter(([c])=>c.name.toLowerCase().startsWith(v)).slice(0,4).map(([c,i])=>btn(esc(c.name),`guess(${i})`,'')).join(''):''}
function guess(i){i??=find($('gi').value);if(i<0)return;send({t:'g',c:i});$('gi').value='';$('sg').innerHTML=''}
function chat(){const x=$('ci').value.trim();if(x)send({t:'chat',x});$('ci').value=''}

// globe
let rot=[-15,-5],zoom=1,cv,W,Ht;
function globe(){
  cv=$('cv');W=innerWidth;Ht=Math.min(innerWidth*.9,innerHeight*.45);const r=devicePixelRatio;
  cv.width=W*r;cv.height=Ht*r;cv.style.height=Ht+'px';cv.getContext('2d').scale(r,r);
  const pts=new Map();let gap=0;
  const clamp=z=>Math.min(6,Math.max(.8,z));
  cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,e)};
  cv.onpointerup=cv.onpointercancel=e=>{pts.delete(e.pointerId);gap=0};
  cv.onpointermove=e=>{
    const o=pts.get(e.pointerId);if(!o)return;pts.set(e.pointerId,e);
    if(pts.size==2){const[a,b]=[...pts.values()],d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);if(gap)zoom=clamp(zoom*d/gap);gap=d}
    else{const k=.3/zoom;rot=[rot[0]+(e.clientX-o.clientX)*k,Math.max(-85,Math.min(85,rot[1]-(e.clientY-o.clientY)*k))]}
    draw();
  };
}
let queued=false;
function draw(){if(!queued){queued=true;requestAnimationFrame(paint)}}
function paint(){
  queued=false;if(screen!='game')return;
  const x=cv.getContext('2d'),pr=d3.geoOrthographic().rotate(rot).translate([W/2,Ht/2]).scale(Math.min(W,Ht)*.47*zoom).clipAngle(90).precision(1),path=d3.geoPath(pr,x);
  x.clearRect(0,0,W,Ht);x.lineJoin='round';
  const shape=(o,fill,width)=>{x.beginPath();path(o);if(fill){x.fillStyle=fill;x.fill()}x.lineWidth=width;x.strokeStyle='#000';x.stroke()};
  shape({type:'Sphere'},null,3);
  C.forEach(c=>shape(c.f,null,.7));
  if(!S)return;
  S.guesses.forEach(g=>shape(C[g.c].f,`rgba(90,210,0,${g.pct/100})`,2.5));
  if(S.found)shape(C[S.found.c].f,'#5ad200',3);
  const front=p=>d3.geoDistance(p,[-rot[0],-rot[1]])<1.55;
  if(!S.found)S.guesses.forEach(g=>{
    const a=C[g.c].mid;if(!front(a))return;
    const r=Math.PI/180,p=a[1]*r,d=.05,q=Math.asin(Math.sin(p)*Math.cos(d)+Math.cos(p)*Math.sin(d)*Math.cos(g.brg));
    const l=a[0]*r+Math.atan2(Math.sin(g.brg)*Math.sin(d)*Math.cos(p),Math.cos(d)-Math.sin(p)*Math.sin(q));
    const s=pr(a),e=pr([l/r,q/r]),n=Math.atan2(e[1]-s[1],e[0]-s[0]);
    x.save();x.translate(...s);x.rotate(n);x.beginPath();x.moveTo(6,-2);x.lineTo(18,-2);x.lineTo(18,-7);x.lineTo(28,0);x.lineTo(18,7);x.lineTo(18,2);x.lineTo(6,2);x.closePath();
    x.fillStyle='#f50';x.fill();x.lineWidth=1;x.stroke();x.restore();
  });
}
nick?menu():settings();

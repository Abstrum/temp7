const $=i=>document.getElementById(i),P='schlerium/pickland1/',MAX=6;
const load=(k,d)=>JSON.parse(localStorage.getItem(k))??d,save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
let tag=load('tag',Math.floor(1000+Math.random()*9000)),nick=load('nick',''),sound=load('snd',true),done=load('done',[]);
save('tag',tag);
const uid=Math.random().toString(36).slice(2,10),me=()=>nick+'#'+tag;
let screen='menu',hid=null,H=null,S=null,online={},seenState=0,lastFound='',epSeen=0,shownHost=false,lastChat=null;

// geography
const C=WORLD.features.map(f=>{
  const g=f.geometry,polys=(g.type=='Polygon'?[g.coordinates]:g.coordinates);
  polys.forEach(p=>{if(d3.geoArea({type:'Polygon',coordinates:p})>2*Math.PI)p.forEach(r=>r.reverse())});
  const main=polys.map(p=>({type:'Polygon',coordinates:p})).sort((a,b)=>d3.geoArea(b)-d3.geoArea(a))[0];
  return{f,name:f.properties.NAME_LONG,short:f.properties.NAME,cont:f.properties.CONTINENT,tiny:!!f.properties.TINY,mid:d3.geoCentroid(main),pts:polys.flatMap(p=>p[0])};
});
// forgiving name matching
const ALIAS={USA:['usa','us','america'],GBR:['uk','britain','great britain','england'],ARE:['uae'],KOR:['south korea','s korea'],PRK:['north korea','n korea','dprk'],
  COD:['drc','dr congo','democratic republic of the congo','congo kinshasa'],COG:['republic of the congo','congo brazzaville'],CIV:['ivory coast'],CZE:['czech republic','czechia'],
  MMR:['burma','myanmar'],SWZ:['swaziland','eswatini'],MKD:['macedonia'],TLS:['east timor','timor leste'],NLD:['holland'],TUR:['turkey','turkiye'],CAF:['car'],BIH:['bosnia'],PNG:['png'],RUS:['russia'],LAO:['laos'],VNM:['vietnam'],
  CPV:['cape verde'],FSM:['micronesia'],VAT:['vatican','vatican city','holy see'],STP:['sao tome'],KNA:['st kitts','saint kitts'],LCA:['st lucia','saint lucia'],VCT:['st vincent','saint vincent']};
const norm=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
const SKIP=['of','the','and','republic','rep','democratic','dem','people','peoples','s','state','states','country','island','islands','is'];
const KEYS=C.map(c=>{
  const p=c.f.properties,names=[c.name,c.short,p.ADMIN,p.NAME_EN,...(ALIAS[p.ADM0_A3]||[])].map(norm).filter(Boolean);
  return{full:names.map(n=>n.replace(/ /g,'')),words:[...new Set(names.flatMap(n=>n.split(' ')))].filter(w=>!SKIP.includes(w))};
});
const typo=(a,b)=>{ // true when at most one letter is wrong, missing, extra or swapped
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0;while(i<a.length&&a[i]==b[i])i++;
  const x=a.slice(i),y=b.slice(i);
  return x.slice(1)==y.slice(1)||x.slice(1)==y||x==y.slice(1)||(x[0]==y[1]&&x[1]==y[0]&&x.slice(2)==y.slice(2));
};
const matches=t=>{
  const n=norm(t),j=n.replace(/ /g,'');if(!j)return[];
  const pick=test=>KEYS.map((k,i)=>test(k)?i:-1).filter(i=>i>=0);
  let r=pick(k=>k.full.includes(j));if(r.length)return r;
  const words=n.split(' ').filter(w=>!SKIP.includes(w));
  if(words.length){
    r=pick(k=>words.every(w=>k.words.includes(w)));if(r.length)return r;
    r=pick(k=>words.every(w=>k.words.some(x=>x.startsWith(w)&&w.length>2)));if(r.length)return r;
  }
  if(j.length<5)return[];
  r=pick(k=>k.full.some(f=>typo(j,f)));if(r.length)return r;
  return pick(k=>words.length&&words.every(w=>k.words.some(x=>w.length>4&&typo(w,x))));
};
const km=(a,b)=>{let m=9;for(const p of a.pts)for(const q of b.pts){const d=d3.geoDistance(p,q);if(d<m)m=d}return m*6371};
const bearing=(a,b)=>{const r=Math.PI/180,l=(b[0]-a[0])*r,p=a[1]*r,q=b[1]*r;return Math.atan2(Math.sin(l)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(l))};

// network
const net=mqtt.connect('wss://broker.emqx.io:8084/mqtt',{protocolVersion:5});
const pub=(t,o)=>net.publish(P+t,JSON.stringify(o));
net.on('connect',()=>{seenState=Date.now();net.subscribe(P+'p/+');if(hid){net.subscribe(P+'r/'+hid+'/s');if(H)net.subscribe(P+'r/'+hid+'/u')}});
net.on('message',(t,m)=>{let o;try{o=JSON.parse(m)}catch(e){return}
  const k=t.slice(P.length).split('/');
  if(k[0]=='p'){online[k[1]]={...o,at:Date.now()};if(screen=='menu')players()}
  else if(k[1]==hid){
    if(k[2]=='u'&&H)act(o);
    if(k[2]=='s'){
      // two hosts at once (one was only asleep): the newer one wins
      if(H&&(o.ep>H.ep||(o.ep==H.ep&&o.host<uid)))H=null;
      if(!H)apply(o);
    }
  }
});
const send=o=>{o.id=uid;o.n=me();H?act(o):pub('r/'+hid+'/u',o)};

// host logic
let secret=0,used=[];
function newRound(){
  if(used.length>=C.length)used=[];
  do secret=Math.random()*C.length|0;while(used.includes(secret));
  used.push(secret);H.sec=secret;H.used=used;H.skip=[];H.skipIn=0;H.tries={};H.guesses=[];H.found=null;H.round++;H.left=H.timer;
}
const COL=['#e8343c','#2563eb','#8b3fd1','#f59e0b','#e83e9c','#222'],MODES=[0,30,60,120];
const modeName=t=>t?t+' sec':'Freeplay';
function act(o){
  let p=H.players.find(x=>x.id==o.id);
  if(o.t=='leave'){drop(o.id);return sync()}
  const name=String(o.n).slice(0,20);
  if(!p){if(o.t!='ping'||H.locked)return;
    // same name back with a new id before the old entry timed out
    p=H.players.find(x=>x.n==name&&x.id!=uid&&Date.now()-x.seen>3000);
    if(p){rename_(p.id,o.id);p.id=o.id}
    else{
      const old=H.past[name];
      if((H.started&&!old)||H.players.length>=MAX)return;
      const col=COL.findIndex((c,i)=>!H.players.some(q=>q.col==i));
      H.players.push(p={id:o.id,pts:old?old.pts:0,col});
      if(old){rename_(old.id,o.id);delete H.past[name]}
    }
  }
  p.seen=Date.now();p.n=name;
  if(o.t=='ping')return sync();
  if(o.t=='chat'){H.chat.push({k:++H.cseq,n:p.n,col:p.col,x:String(o.x).slice(0,80)});H.chat=H.chat.slice(-60)}
  if(o.t=='giveup'&&H.started&&!H.found&&!H.skipIn){const i=H.skip.indexOf(p.id);if(i<0)H.skip.push(p.id);else H.skip.splice(i,1)}
  if(o.t=='vote'&&H.votes[o.k]){const v=H.votes[o.k],i=v.indexOf(p.id);if(i<0){v.push(p.id);H.auto=false;H.note=p.n+' voted: automatch is off'}else v.splice(i,1)}
  const mine=!H.turnMode||H.players[H.turn]==p,live=H.started&&!H.found&&mine;
  if(o.t=='skip'&&live&&H.turnMode)next();
  if(o.t=='g'&&live&&C[o.c]&&!H.guesses.some(g=>g.c==o.c)){
    const g=C[o.c],t=C[secret],hit=o.c==secret,d=hit?0:km(g,t);
    const pts=hit?5:d<1000?4:g.cont==t.cont?3:1;
    p.pts+=pts;H.tries[p.id]=(H.tries[p.id]||0)+1;
    H.guesses.unshift({k:++H.seq,id:p.id,n:p.n,col:p.col,c:o.c,pts,pct:hit?100:Math.round(Math.max(8,92*(1-d/12000))),brg:bearing(g.mid,t.mid)});
    if(hit){H.found={id:p.id,n:p.n,c:secret};H.left=7;endRound(p.id)}else if(H.turnMode)next();
  }
  sync();
}
// skip vote: 2 of 2, 2 of 3, more than half above that
function tally(){
  H.skip=H.skip.filter(id=>H.players.some(p=>p.id==id));
  if(H.started&&!H.found&&!H.skipIn&&H.skip.length*2>H.players.length)H.skipIn=5;
  for(const k in H.votes){
    H.votes[k]=H.votes[k].filter(id=>H.players.some(p=>p.id==id));
    if(H.votes[k].length*2<=H.players.length)continue;
    H.votes[k]=[];
    if(k=='turn'){H.turnMode=!H.turnMode;H.turn=0}
    else{H.timer=MODES[(MODES.indexOf(H.timer)+1)%4];if(!H.found)H.left=H.timer}
  }
}
function endRound(w){
  H.skipIn=0;
  const t={};H.players.forEach(p=>t[p.id]=H.tries[p.id]||0);
  H.hist.push({r:H.round,w,t});H.hist=H.hist.slice(-50);
}
const next=()=>H.turn=(H.turn+1)%H.players.length;
// someone who left keeps their points for when they rejoin
function rename_(a,b){
  H.hist.forEach(r=>{if(a in r.t){r.t[b]=r.t[a];delete r.t[a]}if(r.w==a)r.w=b});
  if(a in H.tries){H.tries[b]=H.tries[a];delete H.tries[a]}
}
function drop(id){const i=H.players.findIndex(p=>p.id==id);if(i<0)return;const[g]=H.players.splice(i,1);H.past[g.n]={id:g.id,pts:g.pts};if(i<H.turn)H.turn--;H.turn%=H.players.length||1}
function sync(){tally();pub('r/'+hid+'/s',H);apply(H)}
function timeUp(skip){H.found={id:'',n:'',c:secret,skip};H.left=7;endRound('')}
setInterval(()=>{
  if(H){
    H.players.filter(p=>p.id!=uid&&Date.now()-p.seen>15000).forEach(p=>drop(p.id));
    if(H.skipIn>0&&!H.found&&--H.skipIn==0)timeUp(true);
    else if(H.started&&H.left>0&&--H.left==0){if(H.found){if(H.auto)newRound()}else timeUp(false)}
    sync();
  }else if(hid){
    send({t:'ping'});
    const quiet=Date.now()-seenState;
    // host vanished: players take over in list order, 3 seconds apart
    const line=S?S.players.filter(p=>p.id!=S.host):[],i=line.findIndex(p=>p.id==uid);
    if(i>=0&&net.connected&&quiet>8000+i*3000)become(S,true);
    else if(quiet>(S?30000:12000)){alert('Room unavailable');leave()}
  }
},1000);
function become(s,lost){
  H=JSON.parse(JSON.stringify(s));secret=H.sec;used=H.used||[];
  H.players.forEach(p=>p.seen=Date.now());
  if(lost){const old=H.host;H.host=uid;H.ep++;drop(old);H.note='Host left: you are the host now'}
  else H.note='You are the host now';
  epSeen=H.ep;net.subscribe(P+'r/'+hid+'/u');sync();hello();
}
function handOver(id){
  H.host=id;H.ep++;epSeen=H.ep;pub('r/'+hid+'/s',H);
  const s=H;H=null;net.unsubscribe(P+'r/'+hid+'/u');seenState=Date.now();apply(s);hello();
}
function hostSet(k){
  if(k=='lock')H.locked=!H.locked;
  if(k=='auto'){H.auto=!H.auto;if(H.auto){H.note='';if(H.found&&H.left<=0)newRound()}}
  if(k=='turn'){H.turnMode=!H.turnMode;H.turn=0;H.votes.turn=[]}
  if(k=='time'){H.timer=MODES[(MODES.indexOf(H.timer)+1)%4];H.votes.mode=[];if(H.started&&!H.found)H.left=H.timer}
  sync();hello();
}
const show=(id,on=true)=>{const e=$(id);if(e)e.hidden=!on};
const askLeave=()=>show('lv');
const hello=()=>{
  if(!nick||!net.connected)return;
  const room=!!H&&!H.locked&&H.players.length<MAX;
  pub('p/'+uid,{n:me(),room:H?hid:null,open:room&&!H.started,back:room?Object.keys(H.past):[]});
};
setInterval(()=>{hello();if(screen=='menu')players()},3000);

let lastRound=0,lastSeq=null,hold=false,spin=0;
function apply(s){
  if(s.ep<epSeen)return; // late message from an old host
  epSeen=s.ep;seenState=Date.now();
  if(!s.players.some(p=>p.id==uid)){if(s.locked||(s.started&&!s.past[me()])||s.players.length>=MAX){alert('Room is closed');leave()}return}
  S=s;
  if(s.host==uid&&!H)return become(s,false);
  if(screen!='game'||shownHost!=!!H)game();
  if(lastChat!==null)s.chat.filter(m=>m.k>lastChat).forEach((m,i)=>setTimeout(()=>bubble(m),i*350));
  lastChat=s.cseq;
  if(lastRound&&s.round!=lastRound)wave();
  lastRound=s.round;
  if(lastSeq!==null){
    const fresh=s.guesses.filter(g=>g.k>lastSeq).reverse();
    fresh.forEach((g,i)=>setTimeout(()=>pop(C[g.c].name,COL[g.col]),i*250));
    if(fresh.length)look(C[fresh[fresh.length-1].c]);
  }
  lastSeq=s.seq;
  const f=s.found,key=f?s.round+':'+f.c:'';
  if(key&&key!=lastFound){
    if(f.id==uid){beep(880);if(!done.includes(C[f.c].name)){done.push(C[f.c].name);save('done',done)}}else beep(330);
    look(C[f.c]);
  }
  lastFound=key;update();
}
// chat popup: rises from the bottom right and fades out halfway up
function bubble(m){
  if(screen!='game')return;
  const d=document.createElement('div');d.className='bub';d.innerHTML=who(m.n,m.col)+': '+esc(m.x);
  document.body.appendChild(d);setTimeout(()=>d.remove(),3600);
}
function pop(text,color){
  const box=$('globe');if(!box)return;
  const d=document.createElement('div');d.className='pop t';d.textContent=text;d.style.color=color;
  box.appendChild(d);setTimeout(()=>d.remove(),1600);
}
function look(c){
  cancelAnimationFrame(spin);
  const from=[...rot],dx=((-c.mid[0]-from[0])%360+540)%360-180,dy=-c.mid[1]-from[1],start=performance.now();
  const step=now=>{const t=Math.max(0,Math.min(1,(now-start)/800)),e=t*t*(3-2*t);rot=[from[0]+dx*e,from[1]+dy*e];draw();if(t<1)spin=requestAnimationFrame(step)};
  spin=requestAnimationFrame(step);
}
function wave(){
  const w=$('wave');if(!w)return;
  w.classList.remove('go');void w.offsetWidth;w.classList.add('go');
  hold=true;setTimeout(()=>{hold=false;draw()},900);
}
function beep(f){if(!sound)return;const a=beep.a||(beep.a=new AudioContext()),o=a.createOscillator(),g=a.createGain();o.frequency.value=f;g.gain.value=.15;o.connect(g).connect(a.destination);o.start();o.stop(a.currentTime+.18)}

// screens
const btn=(t,f,c='wide')=>`<button class="btn ${c}" onclick="${f}">${t}</button>`;
function page(name,html){screen=name;$('app').innerHTML=html}
function menu(){
  page('menu',`<h1>PICKLAND</h1>${btn('Create Room','create()')}<button class="btn wide" id="gcb" onclick="gchat()">Global chat</button>${btn('achievements','achievements()')}${btn('About','about()')}${btn('⚙','settings()','')}
  <details class="card"><summary>Player online <b id="count" style="float:right">00</b></summary><div id="who" style="max-height:25vh;overflow:auto"></div></details>`);players();
}
function players(){
  const l=Object.entries(online).filter(([id,p])=>id!=uid&&Date.now()-p.at<10000);
  const can=p=>/^\w+$/.test(p.room)&&(p.open||(p.back||[]).includes(me()));
  $('count').textContent=String(l.length).padStart(2,'0');
  $('who').innerHTML=l.map(([id,p])=>`<div class="row">${esc(p.n)} ${can(p)?btn('join',`join('${p.room}')`,'pri sm'):''}</div>`).join('');
}
const back2=btn('Back','menu()');
function achievements(){page('a',`<h2>Countries found: ${done.length}</h2><div class="card">${done.map(esc).join('<br>')||'Guess a secret country to add it here.'}</div>${back2}`)}
function about(){page('b',`<h2>Pickland</h2><p>Developed by schlerium, for fun.</p><p>Borders: Natural Earth</p>${back2}`)}
function settings(){
  page('s',`<h2>Settings</h2>${btn('Sound: '+(sound?'on':'off'),"sound=!sound;save('snd',sound);settings()")}
  <input type="text" id="nm" maxlength="12" value="${esc(nick)}" placeholder="username"> <b>#${tag}</b>${btn('Save','rename()')}${nick?back2:''}`);
}
function rename(){const v=$('nm').value.replace(/[^\w ]/g,'').trim();if(!v)return;nick=v;save('nick',v);hello();menu()}
function create(){
  hid=uid;used=[];
  H={players:[{id:uid,n:me(),pts:0,col:0}],host:uid,ep:1,locked:false,past:{},cseq:0,skip:[],skipIn:0,sec:0,used:[],auto:true,note:'',started:false,turnMode:false,timer:0,left:0,turn:0,guesses:[],chat:[],round:0,hist:[],tries:{},found:null,seq:0,votes:{turn:[],mode:[]}};
  epSeen=1;net.subscribe([P+'r/'+hid+'/u',P+'r/'+hid+'/s']);sync();hello();
}
function join(id){hid=id;H=null;epSeen=0;S=null;seenState=Date.now();net.subscribe(P+'r/'+id+'/s');send({t:'ping'})}
function leave(){
  if(hid){
    if(!H)send({t:'leave'});
    else if(H.players.length>1){drop(uid);H.host=H.players[0].id;H.ep++;pub('r/'+hid+'/s',H)} // pass the room on
    net.unsubscribe([P+'r/'+hid+'/s',P+'r/'+hid+'/u']);
  }
  hid=H=S=null;lastChat=null;epSeen=0;lastFound='';lastRound=0;lastSeq=null;hold=false;menu();
}
window.back=()=>{
  if(screen=='menu'||!nick)return false;
  if(screen!='game')menu();
  else if(!$('lv').hidden)show('lv',false);
  else if($('cfg')&&!$('cfg').hidden)show('cfg',false);
  else askLeave();
  return true;
};
function game(){
  shownHost=!!H;
  page('game',`<div class="gbar">${btn('Leave','askLeave()','mini')}<span id="info"></span><span class="side">${H?btn('⚙',"show('cfg')",'mini cf'):''}</span></div><div id="msg"></div>
  <div class="row" id="pl"></div>
  <div id="globe"><canvas id="cv"></canvas><div id="wave"></div></div>
  <div class="row" id="host"></div>
  <div id="gw"><div class="row" id="sg"></div>
  <div class="row" id="gr" hidden><input type="text" id="gi" placeholder="Guess" autocomplete="off" oninput="suggest()" onkeydown="if(event.key=='Enter')guess()">${btn('▶','guess()','pri sm')}<span id="sk">${btn('Pass turn',"send({t:'skip'})",'sm')}</span></div></div>
  <div class="row" id="gu"><button class="btn sm" id="gv" onclick="send({t:'giveup'})"></button></div><div id="tl"></div>
  <div class="card list" id="gl"></div><div class="card"><div class="list" id="cl"></div>
  <div class="row"><input type="text" id="ci" placeholder="Text" onkeydown="if(event.key=='Enter')chat()">${btn('▶','chat()','pri sm')}</div></div>
  <div class="row votes">${['turn','mode'].map(k=>`<button class="chip" id="v_${k}" onclick="send({t:'vote',k:'${k}'})"></button>`).join('')}</div>
  <div class="modal" id="lv" hidden><div class="box"><b>Leave this room?</b>${H?`<p>${H.players.length>1?'Someone else will become host.':'You are alone, so the room will close.'}</p>`:''}<div class="row">${btn('Stay',"show('lv',false)",'sm')}${btn('Leave','leave()','pri sm')}</div></div></div>
  ${H?'<div class="modal" id="cfg" hidden><div class="box"><b>Room settings</b><p id="note"></p><div id="opts"></div></div></div>':''}`);
  if(H)$('host').innerHTML=`<span id="st">${btn('Start',"H.started=true;newRound();sync();hello()",'pri')}</span>`;
  globe();
}
const put=(id,h)=>{const e=$(id);if(e.dataset.h!==h){e.dataset.h=h;e.innerHTML=h}};
const who=(n,col)=>`<b style="color:${COL[col]||'#222'}">${esc(n)}</b>`;
let tlOpen=false;
function toggleTl(){tlOpen=!tlOpen;update()}
function timeline(){
  const s=S,box=$('tl'),h=s.hist||[],live=s.started&&!s.found;box.hidden=!s.started;
  const ids=s.players.map(p=>`<i style="background:${COL[p.col]}" title="${esc(p.n)}"></i>`).join('');
  const rows=s.players.map(p=>`<div class="tlr">${h.map(r=>{
    const n=r.t[p.id];if(n===undefined)return'<span class="none"></span>';
    return`<span class="${!r.w?'out':r.w==p.id?'won':'lost'}" title="Round ${r.r}">${n}</span>`}).join('')}${
    live?`<span class="now" title="Round ${s.round}">${(s.tries||{})[p.id]||''}</span>`:''}</div>`).join('');
  // keep the reader's place; follow the newest ball only if they were at the end or a new one appeared
  const old=box.querySelector('.tls'),x=old?old.scrollLeft:0,atEnd=!old||x+old.clientWidth>=old.scrollWidth-8;
  const count=h.length+(live?1:0),grew=box.dataset.n!=count;box.dataset.n=count;
  put('tl',`<button class="tlh" onclick="toggleTl()" aria-expanded="${tlOpen}">Timeline of tries ${tlOpen?'▴':'▾'}</button>`+
    (tlOpen?`<div class="tlw"><div class="tlids">${ids}</div><div class="tls">${rows}</div></div>`:''));
  const sc=box.querySelector('.tls');if(sc)sc.scrollLeft=atEnd||grew?sc.scrollWidth:x;
}
function update(){
  const s=S,f=s.found,t=s.players[s.turn],my=!s.turnMode||t?.id==uid;
  $('info').textContent=(s.turnMode?'Turn: '+(my?'yours':t?.n):'Everyone guesses')+(s.timer&&!f?' · '+s.left+'s':'');
  put('msg',f?`<div class="land">${esc(C[f.c].name)}</div><div class="sub"><span>${f.n?esc(f.n)+' found it':f.skip?'skipped':'time up'}</span> <small>${s.auto?'next in '+s.left+' sec':'waiting for host'}</small></div>`:s.started?'':'<div class="sub"><small>Waiting for host to start</small></div>');
  if($('st'))$('st').hidden=s.started;
  show('gr',s.started);show('sg',s.started);
  if(H){
    document.querySelector('.cf').classList.toggle('alert',!s.auto);
    put('note',esc(s.note));
    const others=s.players.filter(p=>p.id!=uid);
    put('opts',btn('Automatch: '+(s.auto?'on':'off'),"hostSet('auto')")+btn('Turns: '+(s.turnMode?'on':'off'),"hostSet('turn')")+btn('Time: '+modeName(s.timer),"hostSet('time')")+btn('Room: '+(s.locked?'locked':'open'),"hostSet('lock')")+
      (others.length?'<p>Transfer host</p>'+others.filter(p=>/^\w+$/.test(p.id)).map(p=>btn(esc(p.n),`handOver('${p.id}')`,'sm')).join(''):'')+btn('Done',"show('cfg',false)",'pri sm'));
  }
  $('sk').hidden=!(s.turnMode&&my&&s.started&&!f);
  show('gu',s.started&&!f);
  const gv=$('gv');gv.disabled=s.skipIn>0;gv.classList.toggle('pri',s.skip.includes(uid));
  gv.textContent=s.skipIn?'Revealing in '+s.skipIn:`Skip · ${s.skip.length}/${Math.floor(s.players.length/2)+1}`;
  put('gl','<b>Guesses</b>'+s.guesses.map(g=>`<div>${who(g.n,g.col)}: ${esc(C[g.c].name)} ${g.pct}% (+${g.pts})</div>`).join(''));
  put('cl','<b>Chat</b>'+s.chat.map(m=>`<div>${who(m.n,m.col)}: ${esc(m.x)}</div>`).reverse().join(''));
  put('pl',s.players.map((p,i)=>`<div class="av1${s.turnMode&&i==s.turn?' turn':''}"><i style="background:${COL[p.col]}"></i>${who(p.n,p.col)}<br>${p.pts}</div>`).join(''));
  timeline();
  for(const k of ['turn','mode']){
    const v=s.votes[k],b=$('v_'+k);
    b.textContent=(k=='turn'?'Turns '+(s.turnMode?'off':'on'):'Time')+` · vote ${v.length}/${Math.floor(s.players.length/2)+1}`;
    b.classList.toggle('on',v.includes(uid));
  }
  draw();
}
const chips=ids=>$('sg').innerHTML=ids.map(i=>btn(esc(C[i].name),`guess(${i})`,'sm')).join('');
function suggest(){
  const v=norm($('gi').value);if(!v)return chips([]);
  const starts=C.map((c,i)=>i).filter(i=>KEYS[i].full.some(f=>f.startsWith(v.replace(/ /g,''))));
  chips([...new Set([...starts,...matches(v)])].slice(0,5));
}
function guess(i){
  if(i===undefined){
    const all=matches($('gi').value),open=all.filter(x=>!S.guesses.some(g=>g.c==x));
    if(!all.length)return pop('No such country','#0d3b5e');
    if(all.length>1&&open.length>1){chips(open.slice(0,6));return pop('Which one?','#0d3b5e')}
    i=open.length?open[0]:all[0];
  }
  if(S.guesses.some(g=>g.c==i))return pop('Already guessed','#e8683a');
  send({t:'g',c:i});$('gi').value='';$('sg').innerHTML='';
}
function chat(){const x=$('ci').value.trim();if(x)send({t:'chat',x});$('ci').value=''}

// globe
let rot=[-15,-5],zoom=1,cv,W,Ht,tag_=null,tagTimer,pinPos=[];
function globe(){
  cv=$('cv');W=$('globe').clientWidth;Ht=Math.min(W,innerHeight*.45);const r=devicePixelRatio;
  cv.width=W*r;cv.height=Ht*r;cv.style.height=Ht+'px';cv.getContext('2d').scale(r,r);
  const pts=new Map();let gap=0;
  const clamp=z=>Math.min(6,Math.max(.8,z));
  let tap=null;
  cv.onpointerdown=e=>{cancelAnimationFrame(spin);cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,e);
    tap=pts.size==1?{x:e.clientX,y:e.clientY,t:Date.now()}:null}; // a second finger means pinch, not tap
  cv.onpointerup=e=>{pts.delete(e.pointerId);gap=0;
    if(tap&&Date.now()-tap.t<600&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<10){const b=cv.getBoundingClientRect();tapPin(e.clientX-b.left,e.clientY-b.top)}
    tap=null};
  cv.onpointercancel=e=>{pts.delete(e.pointerId);gap=0;tap=null};
  cv.onpointermove=e=>{
    const o=pts.get(e.pointerId);if(!o)return;pts.set(e.pointerId,e);
    if(pts.size==2){const[a,b]=[...pts.values()],d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);if(gap)zoom=clamp(zoom*d/gap);gap=d}
    else{const k=.3/zoom;rot=[rot[0]+(e.clientX-o.clientX)*k,Math.max(-85,Math.min(85,rot[1]-(e.clientY-o.clientY)*k))]}
    draw();
  };
}
// name of the tapped pin: only on this phone, never sent to others
function tapPin(px,py){
  let best=null,d=24;
  pinPos.forEach(p=>{const n=Math.hypot(p.x-px,p.y-py);if(n<d){d=n;best=p}});
  if(!best)return;
  tag_=best.c;clearTimeout(tagTimer);tagTimer=setTimeout(()=>{tag_=null;draw()},1800);draw();
}
let queued=false;
function draw(){if(!queued){queued=true;requestAnimationFrame(paint)}}
function paint(){
  queued=false;if(screen!='game'||hold)return;
  const x=cv.getContext('2d'),pr=d3.geoOrthographic().rotate(rot).translate([W/2,Ht/2]).scale(Math.min(W,Ht)*.47*zoom).clipAngle(90).precision(1),path=d3.geoPath(pr,x);
  x.clearRect(0,0,W,Ht);x.lineJoin='round';
  const shape=(o,fill,width,line='#0d3b5e')=>{x.beginPath();path(o);if(fill){x.fillStyle=fill;x.fill()}x.lineWidth=width;x.strokeStyle=line;x.stroke()};
  shape({type:'Sphere'},'#a9e3fa',3,'#c99c4c');
  C.forEach(c=>shape(c.f,'#fbf0cd',.7,'#8a6a32'));
  if(!S)return;
  S.guesses.forEach(g=>shape(C[g.c].f,`rgba(90,210,0,${g.pct/100})`,2.5));
  if(S.found)shape(C[S.found.c].f,'#5ad200',3);
  const front=p=>d3.geoDistance(p,[-rot[0],-rot[1]])<1.55;
  const dots=()=>S.guesses.forEach(g=>{const m=C[g.c].mid;if(!front(m))return;x.beginPath();x.arc(...pr(m),6,0,7);x.fillStyle=COL[g.col];x.fill();x.lineWidth=2;x.strokeStyle='#fff';x.stroke()});
  if(!S.found)S.guesses.forEach(g=>{
    const a=C[g.c].mid;if(!front(a))return;
    const r=Math.PI/180,p=a[1]*r,d=.05,q=Math.asin(Math.sin(p)*Math.cos(d)+Math.cos(p)*Math.sin(d)*Math.cos(g.brg));
    const l=a[0]*r+Math.atan2(Math.sin(g.brg)*Math.sin(d)*Math.cos(p),Math.cos(d)-Math.sin(p)*Math.sin(q));
    const s=pr(a),e=pr([l/r,q/r]),n=Math.atan2(e[1]-s[1],e[0]-s[0]);
    x.save();x.translate(...s);x.rotate(n);x.beginPath();x.moveTo(9,-2);x.lineTo(18,-2);x.lineTo(18,-7);x.lineTo(28,0);x.lineTo(18,7);x.lineTo(18,2);x.lineTo(9,2);x.closePath();
    x.fillStyle='#f50';x.fill();x.lineWidth=1;x.strokeStyle='#0d3b5e';x.stroke();x.restore();
  });
  // tiny countries are too small to see: always a speck, and a ring once guessed or revealed
  const lit=new Set(S.guesses.map(g=>g.c));if(S.found)lit.add(S.found.c);
  C.forEach((c,i)=>{if(!c.tiny||!front(c.mid))return;const on=lit.has(i);x.beginPath();x.arc(...pr(c.mid),on?11:2,0,7);
    x.lineWidth=on?3:1;x.strokeStyle=on?'#3fa300':'#8a6a32';if(!on){x.fillStyle='#fbf0cd';x.fill()}x.stroke()});
  dots();
  pinPos=S.guesses.filter(g=>front(C[g.c].mid)).map(g=>{const[px,py]=pr(C[g.c].mid);return{c:g.c,x:px,y:py}});
  const t=pinPos.find(p=>p.c===tag_);
  if(t){
    x.font='700 14px '+getComputedStyle(cv).fontFamily;
    const name=C[t.c].name,w=x.measureText(name).width+22,h=28;
    const left=Math.max(4,Math.min(W-w-4,t.x-w/2)),top=t.y-h-14<4?t.y+14:t.y-h-14;
    x.beginPath();x.roundRect(left,top,w,h,14);x.fillStyle='#fbf0cd';x.fill();x.lineWidth=2.5;x.strokeStyle='#c99c4c';x.stroke();
    x.fillStyle='#0d3b5e';x.textAlign='center';x.textBaseline='middle';x.fillText(name,left+w/2,top+h/2+1);
  }
}
nick?menu():settings();

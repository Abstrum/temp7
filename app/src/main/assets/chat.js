// global chat: one retained message per topic, gone after an hour
const LIFE=3600e3,gmsg=new Map(),bridge=window.Native;
let lastSent=0,unread=new Set();
const alive=t=>Date.now()-t<LIFE&&t-Date.now()<300e3;
net.on('connect',()=>net.subscribe(P+'g/+'));
net.on('message',(topic,raw)=>{
  if(!topic.startsWith(P+'g/'))return;
  const id=topic.slice((P+'g/').length),t=+id.split('-')[0];
  let o;try{o=JSON.parse(raw)}catch(e){return}
  if(!alive(t)){net.publish(topic,'',{retain:true});return} // sweep old ones off the server
  if(!o||typeof o.x!='string'||typeof o.n!='string'||gmsg.has(id))return;
  const m={t,n:o.n.slice(0,20),x:o.x.slice(0,200)};gmsg.set(id,m);
  if(gmsg.size>100)gmsg.delete([...gmsg.keys()].sort()[0]);
  const mine=m.n==me(),reading=screen=='gc'&&!document.hidden;
  if(bridge){if(mine||reading)bridge.seen(id);else bridge.alert(id,m.n,m.x)}
  if(!mine&&!reading)unread.add(id);
  gshow();
});
function gshow(){
  for(const[id,m]of gmsg)if(!alive(m.t)){gmsg.delete(id);unread.delete(id)}
  const b=$('gcb');if(b)b.textContent='Global chat'+(unread.size?' ('+unread.size+')':'');
  const box=$('gclist');if(!box)return;
  const h=[...gmsg.values()].sort((a,b)=>a.t-b.t).map(m=>`<div><b style="color:${COL[[...m.n].reduce((a,c)=>a+c.charCodeAt(0),0)%COL.length]}">${esc(m.n)}</b>: ${esc(m.x)} <small>${new Date(m.t).toTimeString().slice(0,5)}</small></div>`).join('')||'<div>No messages in the last hour.</div>';
  if(box.dataset.h!==h){box.dataset.h=h;box.innerHTML=h;box.scrollTop=box.scrollHeight}
}
function gchat(){
  page('gc',`<h2>Global chat</h2><div class="card"><div class="list" id="gclist"></div>
  <div class="row"><input type="text" id="gci" maxlength="200" placeholder="Text" autocomplete="off" onkeydown="if(event.key=='Enter')gsend()">${btn('▶','gsend()','pri sm')}</div></div>
  <p><small>Everyone with the app can read this. Messages vanish after 1 hour.</small></p>${back2}`);
  unread.clear();if(bridge)for(const id of gmsg.keys())bridge.seen(id);
  gshow();
}
function gsend(){
  const x=$('gci').value.trim();
  if(!x||!net.connected||Date.now()-lastSent<2000)return;
  lastSent=Date.now();
  const id=lastSent+'-'+uid+'-'+Math.random().toString(36).slice(2,6);
  if(bridge)bridge.seen(id);
  net.publish(P+'g/'+id,JSON.stringify({n:me(),x}),{retain:true,qos:1,properties:{messageExpiryInterval:LIFE/1000}});
  $('gci').value='';
}
window.openChat=()=>{if(screen=='menu'&&nick)gchat()};
setInterval(gshow,5000);
gshow();

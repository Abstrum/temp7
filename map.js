// India's official boundary (Natural Earth India point of view), same country list as before
const fs=require('fs'),read=f=>JSON.parse(fs.readFileSync(f));
if(process.argv[2]!='check'){
  const keep=new Set(read('base.json').features.map(f=>f.properties.ADM0_A3));
  // the 29 states the low-detail list leaves out
  const SMALL='AND ATG BHR BRB CPV COM DMA GRD KIR LIE MDV MLT MHL MUS FSM MCO NRU PLW KNA LCA VCT WSM SMR STP SYC SGP TON TUV VAT'.split(' ').filter(a=>!keep.has(a));
  const all=read('ind.json').features;
  const slim=f=>{
    const {ADM0_A3,NAME,NAME_LONG,ADMIN,NAME_EN,CONTINENT}=f.properties;
    return{type:'Feature',properties:{ADM0_A3,NAME,NAME_LONG,ADMIN,NAME_EN,CONTINENT},geometry:f.geometry};
  };
  // keep tiny shapes out of mapshaper (it would delete them); just thin their points
  const thin=r=>{const k=Math.ceil(r.length/40);return k<2?r:[...r.filter((p,i)=>i%k==0&&i<r.length-1),r[r.length-1]]};
  const small=all.filter(f=>SMALL.includes(f.properties.ADM0_A3)).map(slim);
  const missing=SMALL.filter(a=>!small.some(f=>f.properties.ADM0_A3==a));
  if(missing.length)throw Error('Small countries missing from map data: '+missing);
  small.forEach(f=>{
    const g=f.geometry,polys=g.type=='Polygon'?[g.coordinates]:g.coordinates;
    f.geometry={type:'MultiPolygon',coordinates:polys.sort((a,b)=>b[0].length-a[0].length).slice(0,20).map(p=>p.map(thin))};
    f.properties.TINY=1;
  });
  fs.writeFileSync('small.json',JSON.stringify(small));
  fs.writeFileSync('picked.json',JSON.stringify({type:'FeatureCollection',features:all.filter(f=>keep.has(f.properties.ADM0_A3)).map(slim)}));
}else{
  const w=read('world.json'),g=w.features.find(f=>f.properties.ADM0_A3=='IND').geometry;
  const polys=g.type=='Polygon'?[g.coordinates]:g.coordinates;
  const inside=([x,y])=>polys.some(([r])=>r.reduce((c,[a,b],i)=>{const[d,e]=r[(i||r.length)-1];return(b>y)!=(e>y)&&x<(d-a)*(y-b)/(e-b)+a?!c:c},false));
  // Gilgit, Aksai Chin, Muzaffarabad side of Kashmir, Arunachal
  for(const p of [[74.3,35.9],[79.3,35.1],[73.8,34.5],[94.5,28]])if(!inside(p))throw Error('India boundary check failed at '+p);
  w.features.push(...read('small.json'));
  fs.writeFileSync('w.js','const WORLD='+JSON.stringify(w));
}

// India's official boundary (Natural Earth India point of view), same country list as before
const fs=require('fs'),read=f=>JSON.parse(fs.readFileSync(f));
if(process.argv[2]!='check'){
  const keep=new Set(read('base.json').features.map(f=>f.properties.ADM0_A3));
  const features=read('ind.json').features.filter(f=>keep.has(f.properties.ADM0_A3)).map(f=>{
    const {ADM0_A3,NAME,NAME_LONG,ADMIN,NAME_EN,CONTINENT}=f.properties;
    return{type:'Feature',properties:{ADM0_A3,NAME,NAME_LONG,ADMIN,NAME_EN,CONTINENT},geometry:f.geometry};
  });
  fs.writeFileSync('picked.json',JSON.stringify({type:'FeatureCollection',features}));
}else{
  const w=read('world.json'),g=w.features.find(f=>f.properties.ADM0_A3=='IND').geometry;
  const polys=g.type=='Polygon'?[g.coordinates]:g.coordinates;
  const inside=([x,y])=>polys.some(([r])=>r.reduce((c,[a,b],i)=>{const[d,e]=r[(i||r.length)-1];return(b>y)!=(e>y)&&x<(d-a)*(y-b)/(e-b)+a?!c:c},false));
  // Gilgit, Aksai Chin, Muzaffarabad side of Kashmir, Arunachal
  for(const p of [[74.3,35.9],[79.3,35.1],[73.8,34.5],[94.5,28]])if(!inside(p))throw Error('India boundary check failed at '+p);
  fs.writeFileSync('w.js','const WORLD='+JSON.stringify(w));
}

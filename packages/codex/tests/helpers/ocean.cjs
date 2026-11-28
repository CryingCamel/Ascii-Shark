const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const root=path.resolve(__dirname,'../..');
function compileOcean(){return esbuild.buildSync({stdin:{contents:fs.readFileSync(path.join(root,'src/ocean.ts'),'utf8')+'\nexport { world, renderer };',resolveDir:path.join(root,'src'),loader:'ts'},bundle:true,platform:'browser',format:'cjs',write:false}).outputFiles[0].text;}
function loadOcean(code,width,height,dpr=1.5){
  let seed=12345;
  const math=Object.create(Math);math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const ctx=new Proxy({}, {get:(obj,key)=>key in obj?obj[key]:(()=>{})});
  const gl=new Proxy({}, {get:(_obj,key)=>/^[A-Z_0-9]+$/.test(String(key))?1:(()=>String(key).startsWith('get')?true:{})});
  const makeCanvas=()=>({width:0,height:0,style:{},getContext:kind=>kind==='2d'?ctx:gl,addEventListener:()=>{}});
  const canvas=makeCanvas(),events={};
  const context={module:{exports:{}},exports:{},Math:math,performance:{now:()=>0},innerWidth:width,innerHeight:height,devicePixelRatio:dpr,
    window:{oceanHost:{report:()=>{},onState:()=>()=>{},onRipple:()=>()=>{}}},document:{hidden:false,querySelector:selector=>selector==='#ocean'?canvas:makeCanvas(),createElement:makeCanvas,addEventListener:()=>{},removeEventListener:()=>{}},
    matchMedia:()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}}),requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},
    addEventListener:(name,fn)=>{events[name]=fn},removeEventListener:()=>{},location:{reload:()=>{}}};
  vm.runInNewContext(code,context);
  return {...context.module.exports,canvas,context,snapshot:()=>context.window.__ocean.snapshot(),resize:(w,h)=>{context.innerWidth=w;context.innerHeight=h;events.resize()}};
}
function simulationState(world){return JSON.parse(JSON.stringify({width:world.width,height:world.height,time:world.time,perception:world.perception,sepX:world.sepX,sepY:world.sepY,foreignSep:world.foreignSep,sharks:world.sharks,fish:world.fish,events:world.events}));}
module.exports={compileOcean,loadOcean,simulationState};

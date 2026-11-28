const {test}=require('node:test');
const assert=require('node:assert/strict');
const {compileOcean,loadOcean}=require('./helpers/ocean.cjs');
const code=compileOcean();
for(const [width,height,dpr,sw,sh] of [[1553,928,1.5,13,19],[960,720,1,8,12],[960,720,2,8,12],[1294,911,1.5,10,15]]){
  test('logical drawing grid is independent of simulation and DPR at '+[width,height,dpr].join('/'),()=>{
    const ocean=loadOcean(code,width,height,dpr),s=ocean.snapshot();
    assert.equal(ocean.renderer.cellWidth,11);assert.equal(ocean.renderer.cellHeight,16);
    assert.equal(ocean.canvas.width,Math.round(width*Math.min(dpr,1.5)));
    assert.equal(ocean.canvas.height,Math.round(height*Math.min(dpr,1.5)));
    assert.equal(s.simulationCell.width,sw);assert.equal(s.simulationCell.height,sh);
    assert.equal(ocean.world.perception,Math.max(sh*3,sw*5.5));
    assert.equal(ocean.world.foreignSep,sw*3);
    const expected=[['hammerhead',1],['classic',.86],['classic',.77],['nurse',.84],['mako',.7]];
    const sharks=ocean.world.sharks.slice().sort((a,b)=>a.id-b.id);
    assert.equal(sharks.length,5);
    const base=Math.min(430,Math.max(170,Math.min(width,height)*.44));
    sharks.forEach((shark,i)=>{assert.equal(shark.kind,expected[i][0]);assert.ok(Math.abs(shark.length-base*expected[i][1])<1e-8)});
    ocean.resize(1553,928);const resized=ocean.snapshot();
    assert.equal(resized.drawingCell.width,11);assert.equal(resized.drawingCell.height,16);
    assert.equal(resized.simulationCell.width,13);assert.equal(resized.simulationCell.height,19);
    assert.ok(Math.abs(Math.max(...ocean.world.sharks.map(s=>s.length))-408.32)<1e-8);
  });
}

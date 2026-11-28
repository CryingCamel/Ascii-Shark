import fs from 'node:fs';
import zlib from 'node:zlib';
const size = 32;
const polygons = [[[3,18],[7,12],[15,9],[25,10],[30,6],[29,16],[31,23],[25,19],[18,22],[10,22]],[[13,11],[17,4],[20,12],[18,24],[14,27],[15,19]]];
function inside(x,y,poly) { let hit=false; for(let i=0,j=poly.length-1;i<poly.length;j=i++) { const a=poly[i],b=poly[j]; if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit; } return hit; }
const rgba=Buffer.alloc(size*(size*4+1));
for(let y=0;y<size;y++)for(let x=0;x<size;x++) { let coverage=0; for(let sy=0;sy<4;sy++)for(let sx=0;sx<4;sx++)if(polygons.some(p=>inside(x+(sx+.5)/4,y+(sy+.5)/4,p)))coverage++; const at=y*(size*4+1)+1+x*4; const eye=(x-7)**2+(y-16)**2<=1; rgba[at]=eye?255:71;rgba[at+1]=eye?255:124;rgba[at+2]=eye?255:146;rgba[at+3]=Math.round(coverage/16*255); }
function crc(buf) { let c=0xffffffff;for(const b of buf){c^=b;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return(c^0xffffffff)>>>0; }
function chunk(type,data){const t=Buffer.from(type);const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);t.copy(b,4);data.copy(b,8);b.writeUInt32BE(crc(Buffer.concat([t,data])),8+data.length);return b;}
const header=Buffer.alloc(13);header.writeUInt32BE(size);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
fs.writeFileSync('app/shark.png',Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(rgba)),chunk('IEND',Buffer.alloc(0))]));

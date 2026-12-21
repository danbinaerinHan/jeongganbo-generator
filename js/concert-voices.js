'use strict';
// Time edits made in the player stretch every voice by the same local ratio.
// Silence is separate from position so a player can count through a rest.
window.yeoneumTracks=function(piece,raw,source){
 if(!source)return null;
 const axis=raw.rows.flat().concat(raw.end);
 const adjusted=piece.cells;
 function mapTime(t){
   let a=0,b=axis.length-1;
   while(b-a>1){
     const mid=(a+b)>>1;
     if(t<axis[mid])b=mid;else a=mid;
   }
   if(t===axis[b])return adjusted[b];
   if(axis[a]===adjusted[a]&&axis[b]===adjusted[b])return t;
   return adjusted[a]+(t-axis[a])/(axis[b]-axis[a])*(adjusted[b]-adjusted[a]);
 }
 return piece.cols.map(({name})=>{
   const track=source[name]||{changes:[],rests:[]};
   const cells=adjusted.slice();
   for(const [i,t] of track.changes)cells[i]=mapTime(t);
   const rests=track.rests.map(pair=>pair.map(mapTime));
   return {name,cells,rests};
 });
};

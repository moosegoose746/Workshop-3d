import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION, ADDITION } from 'three-bvh-csg';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Boolean evaluator for Push/Pull features: no material groups, constrained-Delaunay clipping.
const featureEvaluator = new Evaluator();
featureEvaluator.useGroups = false;
featureEvaluator.useCDTClipping = true;

export function profileToShape(profile){const shape=new THREE.Shape(),points=profile.points||[];if(profile.type==='circle'){const center=points[0],radius=Math.hypot(points[1].x-center.x,points[1].z-center.z);shape.absarc(center.x,-center.z,radius,0,Math.PI*2,false);shape.closePath();return shape}if(points.length<3)throw new Error('A closed sketch profile needs at least three points.');shape.moveTo(points[0].x,-points[0].z);for(let i=1;i<points.length;i++)shape.lineTo(points[i].x,-points[i].z);shape.closePath();for(const hole of profile.holes||[]){if(!Array.isArray(hole)||hole.length<3)continue;const path=new THREE.Path();path.moveTo(hole[0].x,-hole[0].z);for(let i=1;i<hole.length;i++)path.lineTo(hole[i].x,-hole[i].z);path.closePath();shape.holes.push(path)}return shape}
export function createBoardGeometry(d,cuts={left:0,right:0},sketchCuts=[],sketchProfiles=[],features=[]){
 const left=Number(cuts.left)||0,right=Number(cuts.right)||0;
 let geometry;
 if(left===0&&right===0&&!sketchCuts.length)geometry=new THREE.BoxGeometry(d.x,d.y,d.z);
 else{
  const deltaLeft=d.z*Math.tan(THREE.MathUtils.degToRad(left)),deltaRight=d.z*Math.tan(THREE.MathUtils.degToRad(right));
  if(left<0||right<0||left>60||right>60||deltaLeft+deltaRight>=d.x*1.8)throw new Error('Those end angles are too steep for this board length. Reduce the angle or use a longer board.');
  const shape=new THREE.Shape(),z=d.z/2;
  shape.moveTo(-d.x/2-deltaLeft/2,z);shape.lineTo(d.x/2+deltaRight/2,z);shape.lineTo(d.x/2-deltaRight/2,-z);shape.lineTo(-d.x/2+deltaLeft/2,-z);shape.closePath();
  for(const cut of sketchCuts){const path=new THREE.Path(),pts=cut.points||[];if(cut.type==='circle'&&pts.length>=2){const center=pts[0],radius=Math.hypot(pts[1].x-center.x,pts[1].z-center.z);path.absarc(center.x,-center.z,radius,0,Math.PI*2,false)}else if(pts.length>=3){path.moveTo(pts[0].x,-pts[0].z);for(let i=1;i<pts.length;i++)path.lineTo(pts[i].x,-pts[i].z);path.closePath()}shape.holes.push(path)}
  geometry=new THREE.ExtrudeGeometry(shape,{depth:d.y,bevelEnabled:false,steps:1,curveSegments:32});geometry.rotateX(-Math.PI/2);geometry.translate(0,-d.y/2,0);geometry.computeVertexNormals();
 }
 if(!features.length)return geometry;
 const profileMap=new Map(sketchProfiles.map(profile=>[profile.id,profile])),material=new THREE.MeshStandardMaterial(),epsilon=.01;
 geometry.clearGroups();
 let source=new Brush(geometry,material);source.updateMatrixWorld(true);
 try{
  for(const feature of features){
   const depth=feature.box?1:feature.extent==='through-all'?d.y+epsilon*2:Number(feature.distance);
   if(!(depth>0&&Number.isFinite(depth)))throw new Error('Enter a positive Push/Pull distance.');
   const cutterGeometries=[];
   if(feature.box){const b=feature.box,e=epsilon,grow=(lo,hi,lim)=>[lo<=-lim+e?lo-e:lo,hi>=lim-e?hi+e:hi],[x0,x1]=grow(b.min.x,b.max.x,d.x/2),[y0,y1]=grow(b.min.y,b.max.y,d.y/2),[z0,z1]=grow(b.min.z,b.max.z,d.z/2),boxGeometry=new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0);boxGeometry.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);boxGeometry.clearGroups();cutterGeometries.push(boxGeometry)}
   for(const profileId of feature.profileIds||[]){
    const profile=profileMap.get(profileId);if(!profile)throw new Error('A modeling feature refers to a missing sketch profile.');
    const cutterGeometry=new THREE.ExtrudeGeometry(profileToShape(profile),{depth:depth+epsilon*2,bevelEnabled:false,steps:1,curveSegments:48});
    cutterGeometry.rotateX(-Math.PI/2);
    let baseY;
    if(feature.extent==='through-all')baseY=-d.y/2-epsilon;
    else if(feature.operation==='join')baseY=feature.direction>0?d.y/2-epsilon:-d.y/2-depth-epsilon;
    else baseY=feature.direction>0?d.y/2-depth-epsilon:-d.y/2-epsilon;
    cutterGeometry.translate(0,baseY,0);cutterGeometry.computeVertexNormals();cutterGeometry.clearGroups();
    cutterGeometries.push(cutterGeometry);
   }
   if(!cutterGeometries.length)continue;
   let cutterGeometry=cutterGeometries.length===1?cutterGeometries[0]:mergeGeometries(cutterGeometries,false);
   if(!cutterGeometry)throw new Error('Could not combine the patterned cutters into one valid shape.');
   if(cutterGeometries.length>1)cutterGeometries.forEach(geometry=>geometry.dispose());
   cutterGeometry.clearGroups();
   const cutter=new Brush(cutterGeometry,material);cutter.updateMatrixWorld(true);source.updateMatrixWorld(true);
   const result=featureEvaluator.evaluate(source,cutter,feature.operation==='join'?ADDITION:SUBTRACTION);
   source.geometry.dispose();cutter.geometry.dispose();source=result;source.updateMatrixWorld(true);
  }
  source.geometry.computeVertexNormals();source.geometry.computeBoundingBox();source.geometry.computeBoundingSphere();
  material.dispose();return source.geometry;
 }catch(error){source.geometry.dispose();material.dispose();throw error}
}

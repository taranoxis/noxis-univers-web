/* Shared entrance choreography, based on traveled arc length rather
 * than on the distance between spline control points. */
(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory(require("./layout.js"));
  else root.NOXIS.spiralEntry=factory(root.NOXIS.layout);
})(typeof window!=="undefined"?window:this,function(layout){
  'use strict';
  function unit(x){return Math.max(0,Math.min(1,x));}
  function smooth(x){x=unit(x);return x*x*(3-2*x);}
  function plan(items){
    var sorted=items.filter(function(p){return p&&p.orbitCurve;}).sort(function(a,b){return a.orbitS-b.orbitS;});
    if(!sorted.length)return null;
    var c=sorted[0].orbitCurve, marks={}, duration=0;
    sorted.forEach(function(p,i){
      var distance=c.length-p.orbitS;
      var delay=.24+i*.057;
      var travel=1.28+1.15*(distance/c.length);
      marks[p.id]={delay:delay,travel:travel};
      duration=Math.max(duration,delay+travel);
    });
    return {curve:c,marks:marks,duration:duration};
  }
  function frame(plan,item,time){
    var mark=plan.marks[item.id];
    if(!mark||!item.orbitCurve)return null;
    var u=unit((time-mark.delay)/mark.travel);
    // Slow at the core and ease into the resting orbit, with no stops
    // mid-curve. Arc-length sampling keeps speed independent of knots.
    var q=smooth(u);
    var c=item.orbitCurve;
    var s=u>=1?item.orbitS:c.length-(c.length-item.orbitS)*q;
    var pos=layout.pointOnSpiral(c,s);
    return { X:pos.X,Y:pos.Y,s:s,scale:.001+.999*smooth(u/.86),settled:u>=1 };
  }
  return {plan:plan,frame:frame};
});

/* Tone and terrain direction keyed by known worlds; catalog and originals
 * stay unchanged. Applied once per baked texture, never per rendered frame. */
(function(){
  "use strict";
  var N=window.NOXIS;
  var finishes={
    "track-01":{keep:true}, // Lava veins already identify the title track.
    "track-02":{tones:["#392033","#ad6636","#ffcf87"],mix:.76}, // Amber gas and copper
    "track-03":{tones:["#252751","#697cb5","#e2e8ff"],mix:.87,craters:6,ice:true},
    "track-04":{tones:["#16112e","#563493","#c986d9"],mix:.78,lights:[169,137,255],groups:4},
    "track-05":{tones:["#14234e","#456cb1","#efb96e"],mix:.63,lights:[255,205,127],groups:6},
    "track-06":{tones:["#0c2747","#2c6785","#90cad4"],mix:.74,lights:[255,184,100],groups:7},
    "track-07":{tones:["#321b28","#855343","#e1a476"],mix:.87,craters:12},
    "track-08":{tones:["#10556a","#42b6cd","#d6fff5"],mix:.82,ice:true},
    "track-09":{tones:["#372314","#95602d","#ecc076"],mix:.76,lights:[255,201,97],groups:4},
    "track-10":{tones:["#301724","#9a4733","#dd9572"],mix:.83,lights:[237,105,63],groups:6},
    "track-11":{tones:["#252c50","#515a94","#abb8e0"],mix:.80},
    "track-12":{tones:["#123836","#4c8270","#cea9b0"],mix:.72},
    "track-13":{tones:["#32252b","#8c6558","#d2ac8f"],mix:.80,craters:14},
    "track-14":{tones:["#121c27","#394450","#81909e"],mix:.84,craters:8},
    "track-15":{tones:["#172547","#3e5a89","#a2b9d1"],mix:.83}
  };
  function unit(v){return Math.max(0,Math.min(1,v));}
  function rgb(hex){var n=parseInt(hex.slice(1),16);return [(n>>16)&255,(n>>8)&255,n&255];}
  function rgba(rgb,a){return "rgba("+rgb.join(",")+","+a+")";}
  function luma(d,i){return (d[i]*.28+d[i+1]*.58+d[i+2]*.14)|0;}

  // Preserve the geographic luminance of the base map. The palette rides
  // on the texture, not on a flat painted sphere.
  function grade(ctx,w,h,spec){
    var id;
    try{id=ctx.getImageData(0,0,w,h);}catch(e){return false;}
    var d=id.data,hist=new Uint32Array(256),n=0;
    for(var i=0;i<d.length;i+=16){hist[luma(d,i)]++;n++;}
    function quantile(q){
      var count=0;
      for(var i=0;i<256;i++){count+=hist[i];if(count>=n*q)return i;}
      return 255;
    }
    var lo=quantile(.09),hi=quantile(.92),span=Math.max(42,hi-lo);
    var colors=spec.tones.map(rgb);var lut=new Array(256);
    for(i=0;i<256;i++){
      var v=unit(.12+.76*(i-lo)/span),a=v<.55?0:1;
      var k=a===0?v/.55:(v-.55)/.45;
      lut[i]=[0,1,2].map(function(c){return colors[a][c]+(colors[a+1][c]-colors[a][c])*k;});
    }
    for(i=0;i<d.length;i+=4){
      var col=lut[luma(d,i)];
      d[i]+=(col[0]-d[i])*spec.mix;
      d[i+1]+=(col[1]-d[i+1])*spec.mix;
      d[i+2]+=(col[2]-d[i+2])*spec.mix;
    }
    ctx.putImageData(id,0,0);
    return true;
  }
  function crater(ctx,x,y,r,spec,rng){
    var rock=rgb(spec.tones[0]),lip=rgb(spec.tones[2]);
    ctx.save();ctx.translate(x,y);
    ctx.scale(1.17,.92);
    ctx.rotate((rng()-.5)*.8);
    var g=ctx.createRadialGradient(-r*.035,r*.075,r*.04,0,0,r);
    g.addColorStop(0,rgba(rock,.50));
    g.addColorStop(.59,rgba(rock,.43));
    g.addColorStop(.71,rgba(rock,.14));
    g.addColorStop(.82,rgba(lip,spec.ice?.25:.41));
    g.addColorStop(.92,rgba(lip,.13));
    g.addColorStop(1,rgba(lip,0));
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
    // Offset an illuminated rim arc from its darker opposing wall.
    ctx.strokeStyle=rgba(lip,spec.ice?.21:.35);ctx.lineWidth=Math.max(.65,r*.11);
    ctx.beginPath();ctx.arc(0,0,r*.78,Math.PI*.89,Math.PI*1.89);ctx.stroke();
    ctx.strokeStyle=rgba(rock,.28);ctx.lineWidth=Math.max(.6,r*.08);
    ctx.beginPath();ctx.arc(0,0,r*.74,-Math.PI*.06,Math.PI*.87);ctx.stroke();
    ctx.restore();
  }
  function wrap(x,w,r,draw){
    draw(x);
    if(x<r)draw(x+w);
    if(x>w-r)draw(x-w);
  }
  function glow(ctx,x,y,r,rgb,strength){
    var g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,"rgba(255,244,206,"+strength+")");
    g.addColorStop(.27,rgba(rgb,.72*strength));
    g.addColorStop(.53,rgba(rgb,.24*strength));
    g.addColorStop(1,rgba(rgb,0));
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  // One primary glacial rift, rather than a fine mesh of cracks.
  // The strokes are baked onto the sphere and rotate with its surface.
  function glacialRift(tex,ctx,w,h) {
    var lightMap=document.createElement("canvas");
    lightMap.width=w;lightMap.height=h;
    var lm=lightMap.getContext("2d");
    lm.fillStyle="#000";lm.fillRect(0,0,w,h);
    var cut=[[.105,.075],[.061,.174],[.076,.218],[.027,.294],[.051,.373],
      [-.012,.439],[.002,.506],[-.070,.595],[-.054,.653],[-.100,.721],
      [-.083,.785],[-.142,.922]];
    var fork=[[-.012,.439],[.057,.487],[.092,.471],[.148,.568],[.169,.634]];
    function stroke(c,points,cx,opts){
      var sx=opts.shift||0;
      c.beginPath();
      points.forEach(function(q,i){
        var x=(cx+q[0]+sx)*w,y=q[1]*h;
        if(i)c.lineTo(x,y);else c.moveTo(x,y);
      });
      c.lineJoin="bevel";c.lineCap="round";
      c.strokeStyle=opts.color;c.lineWidth=opts.width*w;c.stroke();
    }
    function c(color,width,shift){return {color:color,width:width,shift:shift};}
    // An offset ice lip, a deep shadow and then a brighter narrow floor.
    stroke(ctx,cut,.269,c("rgba(198,250,247,.58)",.047,.008));
    stroke(ctx,cut,.269,c("rgba(2,27,42,.95)",.043,0));
    stroke(ctx,cut,.269,c("#177a8c",.027,0));
    stroke(ctx,cut,.269,c("#56e2dc",.013,-.002));
    stroke(ctx,cut,.269,c("rgba(195,255,242,.85)",.0035,-.002));
    stroke(ctx,fork,.269,c("rgba(8,41,53,.8)",.024));
    stroke(ctx,fork,.269,c("rgba(72,194,192,.87)",.008));
    stroke(lm,cut,.269,c("rgba(27,139,145,.65)",.024));
    stroke(lm,cut,.269,c("rgba(84,237,224,.8)",.007));
    stroke(lm,fork,.269,c("rgba(40,166,172,.68)",.005));
    // A quieter continuation on the far hemisphere stays visible on rotation.
    stroke(ctx,cut,.755,c("rgba(6,39,55,.7)",.023));
    stroke(ctx,cut,.755,c("rgba(80,204,205,.7)",.008));
    stroke(lm,cut,.755,c("rgba(75,203,208,.64)",.005));
    tex.emissive=lightMap;
    tex.surfaceLights=true;
  }

  var phases={};
  function edgePhase(size){
    var d=Math.max(80,Math.min(224,size|0));
    if(phases[d])return phases[d];
    var c=document.createElement("canvas");c.width=c.height=d;
    var ctx=c.getContext("2d"),im=ctx.createImageData(d,d),data=im.data;
    function smooth(a,b,n){var t=unit((n-a)/(b-a));return t*t*(3-2*t);}
    for(var y=0;y<d;y++)for(var x=0;x<d;x++){
      var nx=(2*x+1)/d-1,ny=(2*y+1)/d-1;
      var r2=nx*nx+ny*ny;if(r2>=1)continue;
      var z=Math.sqrt(1-r2);
      var ray=-.79*nx-.28*ny-.45*z;
      var veil=.035*Math.cos(ny*14+nx*3.2)+.019*Math.sin(ny*39-nx*4.4);
      var sun=smooth(-.035,.42,ray+veil);
      var edge=Math.pow(1-z,2.4)*smooth(-.02,.52,ray);
      var shade=.78*(1-sun),steam=.70*sun+.13*edge;
      var a=unit(shade+steam),i=(y*d+x)*4;
      data[i]=(13*shade+178*steam)/a;
      data[i+1]=(23*shade+208*steam)/a;
      data[i+2]=(44*shade+234*steam)/a;
      data[i+3]=255*a;
    }
    ctx.putImageData(im,0,0);
    // Keep only a handful of sizes as the planets zoom or window resizes.
    if(Object.keys(phases).length>=8)phases={};
    phases[d]=c;return c;
  }

  function finish(tex,track){
    var spec=finishes[track.id], map=tex.map;
    if(!spec||spec.keep||!map||!map.getContext)return tex;
    var w=map.width,h=map.height,ctx=map.getContext("2d");
    if(!w||!h||!grade(ctx,w,h,spec))return tex;
    var rng=N.makeRng("planet-finish-"+track.planet.seed);
    if(spec.craters){
      for(var i=0;i<spec.craters;i++){
        var x=rng()*w,y=(.18+.64*rng())*h,r=(.015+.027*rng())*w;
        wrap(x,w,r*1.3,function(px){crater(ctx,px,y,r,spec,rng);});
      }
    }
    if(spec.lights){
      var emission=document.createElement("canvas");
      emission.width=w; emission.height=h;
      var light=emission.getContext("2d");
      light.fillStyle="#000";light.fillRect(0,0,w,h);
      if(tex.emissive)light.drawImage(tex.emissive,0,0,w,h);
      ctx.save();ctx.globalCompositeOperation="screen";
      light.globalCompositeOperation="screen";
      for(var k=0;k<spec.groups;k++){
        var u=((k+.22+rng()*.56)/spec.groups)*w,v=(.28+.47*rng())*h;
        for(var j=0;j<4+(k%3);j++){
          var x0=(u+(rng()-.5)*w*.095+w)%w,y0=v+(rng()-.5)*h*.15;
          var rad=(j===0?.016:.007+.004*rng())*w;
          wrap(x0,w,rad,function(px){
            glow(ctx,px,y0,rad,spec.lights,j===0?.84:.62);
            glow(light,px,y0,rad,spec.lights,j===0?.96:.63);
          });
        }
      }
      ctx.restore();
      tex.emissive=emission;
      tex.surfaceLights=true;
    }
    if(track.id==="track-08")glacialRift(tex,ctx,w,h);
    return tex;
  }
  N.planetFinishes={apply:finish,edgePhase:edgePhase};
})();

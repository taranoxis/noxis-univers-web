"use strict";
const $=id=>document.getElementById(id);
const tracks=window.NOXIS_TRACKS;
const coords=[[36.6,42],[41.4,40.5],[47.1,39.7],[54.5,39.4],[62.7,37.9],[70.4,35.9],[82.4,34.2],[91.7,47.9],[60.8,53.8]];
const a=$("audio"),butterfly=$("butterfly"),g=$("gates"),list=$("tracks");
let selected=0,flight=null,old=[38,69],seeking=false;
const fmt=t=>Number.isFinite(t)?Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0"):"–:–";
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
function fly(i,animate=true){
 const p=coords[i],dest=[p[0],p[1]-2.9],from=flight?currentPosition():old;if(flight){flight.cancel();flight=null}
 butterfly.classList.remove("rest");
 butterfly.style.left=dest[0]+"%";butterfly.style.top=dest[1]+"%";
 if(!animate||reduced.matches){old=dest;butterfly.classList.add("rest");return}
 const dx=dest[0]-from[0],dy=dest[1]-from[1],distance=Math.hypot(dx,dy);let frames=[];
 for(let k=0;k<=24;k++){let t=k/24,e=t*t*(3-2*t),wave=Math.sin(Math.PI*t);frames.push({left:(from[0]+dx*e+Math.sin(t*4*Math.PI)*wave*1.3)+"%",top:(from[1]+dy*e-wave*Math.min(11,3+distance*.21)+Math.sin(t*6*Math.PI)*wave*1.3)+"%",transform:"translate(-50%,-70%) rotate("+Math.sin(t*4*Math.PI)*wave*14+"deg)",offset:t})}
 let thisFlight=butterfly.animate(frames,{duration:Math.min(2300,800+distance*23),easing:"linear"});flight=thisFlight;old=dest;
 thisFlight.finished.then(()=>{if(flight===thisFlight){flight=null;butterfly.classList.add("rest")}}).catch(()=>{});
}
function currentPosition(){let b=butterfly.getBoundingClientRect(),s=$("scene").getBoundingClientRect();return [(b.left+b.width*.5-s.left)/s.width*100,(b.top+b.height*.7-s.top)/s.height*100]}
tracks.forEach((t,i)=>{
 let gate=document.createElement("button");gate.className="gate";gate.style.left=coords[i][0]+"%";gate.style.top=coords[i][1]+"%";gate.setAttribute("aria-label",t.title);gate.innerHTML="<span></span><i class='tip'></i>";gate.querySelector("span").textContent=i===8?"♡":i+1;gate.querySelector(".tip").textContent=t.title;gate.addEventListener("click",()=>select(i,true));g.append(gate);
 let btn=document.createElement("button");btn.innerHTML="<span class='num'></span><span></span><small></small>";btn.children[0].textContent=i===8?"♡":String(i+1).padStart(2,"0");btn.children[1].textContent=t.title;btn.children[2].textContent=t.duration;btn.addEventListener("click",()=>{select(i,true);if(!isMobile.matches)showList(false)});list.append(btn)
});
function select(i,play=false,animate=true){
 if(i<0||i>=tracks.length)return;
 const t=tracks[i];selected=i;a.pause();$("error").hidden=true;a.src=t.src;a.load();
 $("trackname").textContent=t.title;$("subtitle").textContent=(i===8?"BONUS · DEDICAȚIE":"MELODIA "+String(i+1).padStart(2,"0")+" / 08")+" · Tara Noxis";
 $("cover").src=t.cover;$("cover").alt="Coperta "+t.title;$("duration").textContent=t.duration;$("current").textContent="0:00";$("seek").value=0;
 [...g.children].forEach((el,j)=>{el.classList.toggle("active",i===j);el.setAttribute("aria-current",String(i===j))});[...list.children].forEach((el,j)=>el.classList.toggle("active",i===j));
 fly(i,animate);if(play)playAudio()
}
async function playAudio(){try{await a.play()}catch(e){if(e.name!=="AbortError"){$("error").textContent="Redarea nu a pornit. Încearcă din nou."; $("error").hidden=false}}}
function playUI(){$("play").textContent=a.paused?"𝄞":"Ⅱ";$("play").setAttribute("aria-label",a.paused?"Redă":"Pauză")}
a.addEventListener("play",playUI);a.addEventListener("pause",playUI);a.addEventListener("loadedmetadata",()=>{$("duration").textContent=fmt(a.duration)});
a.addEventListener("timeupdate",()=>{if(!seeking&&Number.isFinite(a.duration)&&a.duration>0)$("seek").value=Math.round(a.currentTime/a.duration*1000);$("current").textContent=fmt(a.currentTime)});
a.addEventListener("ended",()=>{if(selected<tracks.length-1)select(selected+1,true);else playUI()});
a.addEventListener("error",()=>{if(a.src){$("error").textContent="Melodia nu poate fi încărcată."; $("error").hidden=false}});
$("play").onclick=()=>a.paused?playAudio():a.pause();
$("prev").onclick=()=>select(Math.max(0,selected-1),true);$("next").onclick=()=>select(Math.min(tracks.length-1,selected+1),true);
$("seek").addEventListener("input",()=>{seeking=true;if(Number.isFinite(a.duration)){$("current").textContent=fmt(a.duration*$("seek").value/1000);a.currentTime=a.duration*$("seek").value/1000}});
$("seek").addEventListener("change",()=>seeking=false);
$("lyrics").onclick=()=>{$("lyricTitle").textContent=tracks[selected].title;$("lyricText").textContent=tracks[selected].lyrics;$("dialog").showModal()};
const isMobile=matchMedia("(max-width:700px)");
function showList(open){$("tracklist").hidden=!open;$("toggle").setAttribute("aria-expanded",String(open))}
function layout(){let host=isMobile.matches?$("sanctuary"):$("scene");host.append($("player"),$("tracklist"));if(isMobile.matches){host.append(document.querySelector(".notice"))}showList(isMobile.matches)}
layout();isMobile.addEventListener("change",layout);
$("toggle").onclick=()=>showList($("tracklist").hidden);
function enter(){$("entrance").hidden=true;$("sanctuary").hidden=false;select(selected,false,false);}
$("enter").onclick=enter;$("enterText").onclick=enter;
$("back").onclick=()=>{a.pause();$("sanctuary").hidden=true;$("entrance").hidden=false;$("enter").focus({preventScroll:true})};



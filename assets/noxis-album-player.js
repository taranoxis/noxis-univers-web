(function(){
  "use strict";
  function mount(audio, options = {}) {
    if (!audio || audio.classList.contains('noxis-media-enhanced')) return;
    const ro=options.ro===true;
    const make=(tag,cls,label)=>{
      const node=document.createElement(tag);
      if(cls) node.className=cls;
      if(label) node.setAttribute('aria-label',label);
      return node;
    };
    const bar=make('div','noxis-media-bar');
    const play=options.button||make('button','noxis-clef');
    play.type='button';
    const seek=make('input','noxis-seek',ro?'Poziția redării':'Playback position');
    const volume=make('input','noxis-volume',ro?'Volum':'Volume');
    const mute=make('button','noxis-mute');
    mute.type='button';
    const time=make('span','noxis-time');
    seek.type=volume.type='range'; seek.min=volume.min='0';
    seek.max='0'; seek.step='.1'; seek.disabled=true;
    volume.max='1'; volume.step='.01';
    bar.append(play);
    bar.append(seek,time,mute,volume);
    audio.insertAdjacentElement('afterend',bar);
    const fmt=n=>!Number.isFinite(n)?'–:–':Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
    function sync(){
      const playing=!audio.paused&&!audio.ended;
      play.textContent=playing?'Ⅱ':'𝄞';
      const action=playing?(ro?'Pauză':'Pause'):(ro?'Redă':'Play');
      play.setAttribute('aria-label',action);play.title=action;
      const duration=audio.duration;
      seek.disabled=!Number.isFinite(duration)||duration<=0;
      seek.max=seek.disabled?'0':String(duration);
      seek.value=String(audio.currentTime||0);
      time.textContent=fmt(audio.currentTime)+' / '+fmt(duration);
      mute.textContent=audio.muted?'🔇':'♪';
      mute.setAttribute('aria-label',ro?'Sunet pornit/oprit':'Mute or unmute');
      mute.setAttribute('aria-pressed',String(audio.muted));
      volume.value=String(audio.muted?0:audio.volume);
    }
    play.addEventListener('click',()=>{
      if(audio.paused||audio.ended) audio.play().catch(error=>{
        if(error.name!=='AbortError') console.warn('Playback did not start.',error);
      });
      else audio.pause();
    });
    seek.addEventListener('input',()=>{if(!seek.disabled)audio.currentTime=Number(seek.value);});
    volume.addEventListener('input',()=>{audio.muted=false;audio.volume=Number(volume.value);});
    mute.addEventListener('click',()=>{audio.muted=!audio.muted;});
    for(const ev of ['play','pause','ended','loadedmetadata','durationchange','emptied','timeupdate','volumechange']) audio.addEventListener(ev,sync);
    sync();
    audio.classList.add('noxis-media-enhanced');
  }
  window.NoxisAlbumPlayer={mount};
}());

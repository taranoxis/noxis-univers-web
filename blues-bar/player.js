const order = [
    "Dim Light, Empty Glass",
    "Leave",
    "Chains of the Soul",
    "After Midnight",
    "Black Days, White Nights",
    "Stone of the Tides",
    "By the Shore of My Thought",
    "Identity Unlearned",
    "Where the Violins Cry",
    "MUTE",
    "A FLOWER WITHOUT A NAME"
];

songs.sort((a,b) => {
    const rank = s => {
        const n = order.findIndex(
            t => t.toLowerCase() === s.title.toLowerCase()
        );
        return n < 0 ? 999 : n;
    };
    return rank(a) - rank(b);
});

const panel = document.createElement("section");
panel.className = "music-panel";
panel.hidden = true;

panel.innerHTML = `
<h1>AFTER MIDNIGHT</h1>
<div class="subtitle">Tales from the NOXIS Blues Bar</div>

<div class="music-content">
    <div>
        <img class="album-cover" id="cover" alt="Cover">
        <div class="now-playing" id="nowPlaying"></div>
    </div>
    <div class="song-list" id="songList"></div>
</div>

<audio id="audio" controls preload="metadata"
       controlsList="nodownload"></audio>

<div class="controls">
    <button id="previous">Previous</button>
    <button id="play" class="noxis-clef" type="button" aria-label="Play">𝄞</button>
    <button id="next">Next</button>
    <button id="closePlayer">Back to Bar</button>
</div>
`;

document.body.appendChild(panel);

const audio = document.getElementById("audio");
const cover = document.getElementById("cover");
const list = document.getElementById("songList");
let current = 0;
let timer;

songs.forEach((song, i) => {
    const button = document.createElement("button");
    button.textContent =
        String(i + 1).padStart(2, "0") + " — " + song.title;
    button.onclick = () => selectSong(i, true);
    list.appendChild(button);
});

function selectSong(i, autoplay = false) {
    current = (i + songs.length) % songs.length;
    const song = songs[current];

    audio.src = song.audio;
    cover.src = song.cover;

    document.getElementById("nowPlaying").textContent =
        song.title + " — Tara Noxis";

    [...list.children].forEach((button, n) =>
        button.classList.toggle("active", n === current)
    );

    if (autoplay) {
        audio.play().catch(console.warn);
    }
}

function closePlayer() {
    clearTimeout(timer);
    panel.hidden = true;
    document.body.classList.remove("zoom");
}

document.querySelector(".jukebox").onclick = () => {
    document.body.classList.add("zoom");
    clearTimeout(timer);
    timer = setTimeout(() => {
        panel.hidden = false;
    }, 1800);
};

document.querySelector(".back").onclick = closePlayer;
document.getElementById("closePlayer").onclick = closePlayer;

document.getElementById("previous").onclick =
    () => selectSong(current - 1, true);

document.getElementById("next").onclick =
    () => selectSong(current + 1, true);

if (window.NoxisAlbumPlayer) {
    NoxisAlbumPlayer.mount(audio, {button: document.getElementById("play")});
} else {
    document.getElementById("play").onclick = () => {
    if (audio.paused) audio.play().catch(console.warn);
    else audio.pause();
};
}

audio.addEventListener("ended", () =>
    selectSong(current + 1, true)
);

selectSong(0);

// NOXIS — Electronic Display

const display = document.createElement("div");
display.className = "jukebox-display";

display.innerHTML = `
    <div class="display-title">NOXIS — AFTER MIDNIGHT</div>
    <div class="equalizer"></div>
`;

document.querySelector(".scene").appendChild(display);

const displayTitle = display.querySelector(".display-title");
const equalizer = display.querySelector(".equalizer");

for (let i = 0; i < 28; i++) {
    const bar = document.createElement("span");
    bar.style.animationDelay = `${-(i % 7) * .13}s`;
    bar.style.animationDuration = `${.3 + (i % 5) * .15}s`;
    equalizer.appendChild(bar);
}

function updateDisplay() {
    display.classList.toggle("playing", !audio.paused);

    displayTitle.textContent = audio.paused
        ? "NOXIS — AFTER MIDNIGHT"
        : String(current + 1).padStart(2, "0")
          + " · " + songs[current].title.toUpperCase();
}

audio.addEventListener("play", updateDisplay);
audio.addEventListener("pause", updateDisplay);
audio.addEventListener("playing", updateDisplay);
audio.addEventListener("ended", updateDisplay);

updateDisplay();


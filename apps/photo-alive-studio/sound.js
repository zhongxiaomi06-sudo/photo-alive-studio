const KEY = "photo-alive-studio.sound";
function readMuted(){try{return localStorage.getItem(KEY)==="off";}catch{return false;}}
function saveMuted(){try{localStorage.setItem(KEY,muted?"off":"on");}catch{}}
let ctx, gain, muted = readMuted();
function unlock() {
  if (muted) return;
  try {
    ctx ||= new AudioContext();
    if (!gain) {
      gain = ctx.createGain(); gain.gain.value = 0.018; gain.connect(ctx.destination);
      [146.8, 220].forEach((frequency, index) => { const o = ctx.createOscillator(); o.type = index ? "sine" : "triangle"; o.frequency.value = frequency; o.connect(gain); o.start(); });
    }
    void ctx.resume();
  } catch {}
}
function toggle() { muted = !muted; saveMuted(); if (gain) gain.gain.value = muted ? 0 : 0.018; if (!muted) unlock(); sync(); }
function sync() { const button=document.getElementById("ambientSound"); if(!button)return; button.textContent=muted?"Sound off":"Sound on"; button.setAttribute("aria-pressed",String(!muted)); button.setAttribute("aria-label",muted?"Play photo score":"Mute photo score"); }
addEventListener("pointerdown", unlock, { once: true });
window.eazoI18n.ready.then(() => { sync(); document.getElementById("ambientSound")?.addEventListener("click", toggle); });

// Persistent settings and progress via localStorage.
const KEY = 'hys.settings.v1';
const PKEY = 'hys.progress.v1';
const defaults = {
  master: 0.8,
  music: 0.6,
  sfx: 0.9,
  quality: 'high', // low | medium | high | ultra
  fov: 75,
  sensitivity: 1.0,
  invertY: false,
  bloom: true,
  shadows: true,
  showFps: false,
};
function load(key, def) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return Object.assign({}, def, v || {});
  } catch (e) {
    return Object.assign({}, def);
  }
}
export const Settings = load(KEY, defaults);
export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(Settings));
  } catch (e) {}
}
const progressDefaults = {
  cash: 120,
  hellYeah: 0, // reputation score
  achievements: {},
  stats: { beers: 0, burgers: 0, wins: 0, fights: 0, stunts: 0, distance: 0, dinosFed: 0 },
  playTime: 0,
};
export const Progress = load(PKEY, progressDefaults);
Progress.stats = Object.assign({}, progressDefaults.stats, Progress.stats || {});
Progress.achievements = Progress.achievements || {};
export function saveProgress() {
  try {
    localStorage.setItem(PKEY, JSON.stringify(Progress));
  } catch (e) {}
}
export function resetProgress() {
  Object.assign(Progress, JSON.parse(JSON.stringify(progressDefaults)));
  saveProgress();
}

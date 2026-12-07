import { bus, midiName } from './core/events';
import { InputController } from './core/input';
import { MIN_BASE, MAX_BASE, MAX_MIDI, KEYBOARD_MAP } from './core/keyboardMap';
import { AudioEngine } from './core/audio';
import { AppFlow, type FlowSnapshot } from './core/flow';
import { FlatPiano } from './views/flatPiano';
import { FlatFallingNotes } from './views/flatFallingNotes';
import { ViewTransition, type Presentation } from './ui/viewTransition';
import { SongPlayer } from './core/songPlayer';
import { RhythmGame } from './core/rhythmGame';
import { NoteBar } from './views/noteBar';
import { KeyBindings3D } from './views/keyBindings3d';
import { parseMidi } from './core/midiImport';
import type { LibraryEntry, SongData } from './core/songTypes';
import { normalizeCameraFocus, type CameraFocusMode, type CameraFocusSettings } from './views/cameraFocus';
import { lightingFromPreset, normalizeLighting, type StageLightingSettings } from './scene/lighting';
import { normalizeReverbMode, type ReverbMode } from './core/reverb';
import { normalizeSceneTheme, themeForLightingPreset, type SceneThemeId } from './scene/themes';
import { PerformanceRecorder } from './core/performanceRecorder';
import { ThemeSwitcher } from './ui/themeSwitcher';
import { MobileExperience } from './ui/mobileExperience';

const get = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function setBilingualText(element: Element, zh: string, en: string): void {
  element.textContent = zh;
  element.classList.add('bilingual-text');
  element.setAttribute('data-en', en);
}

function clearBilingualText(element: Element): void {
  element.classList.remove('bilingual-text');
  element.removeAttribute('data-en');
}

for (const element of document.querySelectorAll('[data-en]')) {
  element.classList.add('bilingual-text');
}

function setBilingualAria(element: Element, zh: string, en: string): void {
  element.setAttribute('aria-label', `${zh} / ${en}`);
}

const input = new InputController(bus);
const audio = new AudioEngine(bus);
const flow = new AppFlow(bus);
const piano = new FlatPiano(get('piano'), bus, {
  press: (id, midi) => input.press(id, midi, 'mouse'),
  release: id => input.release(id),
});
const flatFallingNotes = new FlatFallingNotes(
  get<HTMLCanvasElement>('flat-note-layer'),
  midi => piano.keyRect(midi),
  bus,
  () => audio.currentTime,
);
const songPlayer = new SongPlayer(bus, () => audio.currentTime);
const rhythmGame = new RhythmGame(bus, () => songPlayer.snapshot().time);
const rhythmLoop = (): void => {
  rhythmGame.update(songPlayer.snapshot().time);
  requestAnimationFrame(rhythmLoop);
};
requestAnimationFrame(rhythmLoop);
const recorder = new PerformanceRecorder(bus);
const recorderLoop = (): void => {
  recorder.update(performance.now() / 1000);
  requestAnimationFrame(recorderLoop);
};
requestAnimationFrame(recorderLoop);
const noteBar = new NoteBar(get<HTMLCanvasElement>('note-bar'), document.querySelector<HTMLElement>('.note-bar-wrap')!);
input.connect();

const stage = get('instrument-stage');
const cinematicDebug = get('cinematic-debug');
const cinematicBlackout = get('cinematic-blackout');
const sceneHost = get('scene-host');
const menuPanel = get('menu-panel');
const playHud = get('play-hud');
const settingsDialog = get<HTMLDialogElement>('settings-dialog');
const cameraDialog = get<HTMLDialogElement>('camera-dialog');
const creditsDialog = get<HTMLDialogElement>('credits-dialog');
const guideDialog = get<HTMLDialogElement>('guide-dialog');
const guideTabs = [...guideDialog.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const quickTips = get('quick-tips');
const quickTipsPanel = get<HTMLElement>('quick-tips-panel');
const quickTipsToggle = get<HTMLButtonElement>('quick-tips-toggle');
const moreToggle = get<HTMLButtonElement>('more-toggle');
const moreMenu = get('more-menu');
// 旧版 WebView 不支持 popover：那时用 class 开关菜单，避免菜单常驻遮挡画面。
const popoverSupported = 'popover' in HTMLElement.prototype;
if (!popoverSupported) document.documentElement.classList.add('no-popover');
const isMoreMenuOpen = (): boolean =>
  popoverSupported ? moreMenu.matches(':popover-open') : moreMenu.classList.contains('is-open');
function closeMoreMenu(): void {
  if (popoverSupported) {
    moreMenu.hidePopover();
    return;
  }
  moreMenu.classList.remove('is-open');
  moreToggle.setAttribute('aria-expanded', 'false');
}
const dialogs = [settingsDialog, cameraDialog, creditsDialog, guideDialog];
const hasOpenDialog = (): boolean => dialogs.some(dialog => dialog.open);
const backdropPointerStarts = new WeakMap<HTMLDialogElement, boolean>();
const isBackdropPoint = (dialog: HTMLDialogElement, event: MouseEvent): boolean => {
  const rect = dialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
};
function closeDialog(dialog: HTMLDialogElement): void {
  if (!dialog.open || dialog.classList.contains('is-closing')) return;
  dialog.classList.add('is-closing');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || getComputedStyle(dialog).animationName === 'none') dialog.close();
}
for (const dialog of dialogs) {
  dialog.addEventListener('pointerdown', event => {
    event.stopPropagation();
    backdropPointerStarts.set(dialog, event.target === dialog && isBackdropPoint(dialog, event));
  });
  dialog.addEventListener('click', event => {
    event.stopPropagation();
    if (event.target !== dialog || !backdropPointerStarts.get(dialog) || !isBackdropPoint(dialog, event)) return;
    closeDialog(dialog);
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeDialog(dialog);
  });
  dialog.addEventListener('animationend', event => {
    if (event.animationName === 'guide-dialog-out') dialog.close();
  });
  dialog.addEventListener('close', () => dialog.classList.remove('is-closing'));
}
const restoreRoomInput = (): void => {
  if (isRoom() && !hasOpenDialog() && recorder.snapshot().phase !== 'replaying') bus.emit('inputEnabled', true);
};
let presentation: Presentation = '3d';
let scene: import('./views/scene3d').Scene3D | undefined;
let keyBindings: KeyBindings3D | undefined;
let lastPhase: FlowSnapshot['phase'] | undefined;
let wasSceneError = false;
let sceneCameraRequest = 1000;
let labelsOn = (() => {
  try { return localStorage.getItem('piano.keyBindings') !== '0'; } catch { return true; }
})();
let cameraControlsOn = true;
let cinematicCameraOn = (() => {
  try { return localStorage.getItem('piano.cinematicCamera') !== '0'; } catch { return true; }
})();
let cameraFocus = (() => {
  try { return normalizeCameraFocus(JSON.parse(localStorage.getItem('piano.cameraFocus') ?? 'null')); }
  catch { return normalizeCameraFocus(null); }
})();
let lighting = (() => {
  try { return normalizeLighting(JSON.parse(localStorage.getItem('piano.lighting') ?? 'null')); }
  catch { return normalizeLighting(null); }
})();
let sceneTheme: SceneThemeId = (() => {
  try {
    const stored = localStorage.getItem('piano.sceneTheme');
    return stored ? normalizeSceneTheme(stored) : themeForLightingPreset(lighting.preset);
  } catch { return themeForLightingPreset(lighting.preset); }
})();
let reverbMode = (() => {
  try { return normalizeReverbMode(localStorage.getItem('piano.reverb')); }
  catch { return normalizeReverbMode(null); }
})();
let sceneQuality: 'auto' | 'high' | 'medium' | 'low' = (() => {
  try {
    const stored = localStorage.getItem('piano.sceneQuality');
    return stored === 'high' || stored === 'medium' || stored === 'low' || stored === 'auto' ? stored : 'auto';
  } catch { return 'auto'; }
})();
let cinematicInterrupted = false;
let presentationBusy = false;
let bgmOn = true;
let cameraRefresh = 0;
let inputBeforeReplay = true;
let lastRecordingPhase = recorder.snapshot().phase;
let soundEnabled = true;
let lastAudibleVolume = 0.72;
let hudTimer: ReturnType<typeof setTimeout> | undefined;
let octaveTimer: ReturnType<typeof setTimeout> | undefined;
let menuTimer: ReturnType<typeof setTimeout> | undefined;
let menuRevealTimer: ReturnType<typeof setTimeout> | undefined;
let firstHintRead = false;
let firstHintSeen = false;
function updateLoadingProgress(progress: number): void {
  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  get('loading-progress-fill').style.width = `${percent}%`;
  get('loading-percent').textContent = `${percent}%`;
  get('loading-progress').setAttribute('aria-valuenow', String(percent));
}
const themeSwitcher = new ThemeSwitcher(get('theme-switcher'), theme => setSceneTheme(theme));
function syncThemeSwitcherVisibility(state: FlowSnapshot = flow.snapshot()): void {
  const visible = (state.phase === 'menu' || state.phase === 'room')
    && (state.phase !== 'menu' || menuPanel.classList.contains('is-visible'))
    && state.view === '3d' && state.scene === 'ready' && presentation === '3d' && !presentationBusy;
  themeSwitcher.setVisible(visible);
}
function readFirstHint(): boolean {
  if (firstHintRead) return firstHintSeen;
  firstHintRead = true;
  try { firstHintSeen = localStorage.getItem('piano.firstHintSeen') === '1'; } catch { /* 隐私模式下仍显示提示 */ }
  return firstHintSeen;
}
function dismissFirstHint(): void {
  get('piano-hint').hidden = true;
  dismissOnboarding();
  if (firstHintSeen) return;
  firstHintSeen = true;
  try { localStorage.setItem('piano.firstHintSeen', '1'); } catch { /* 存储不可用不影响演奏 */ }
}
let onboardingRead = false;
let onboardingSeen = false;
let onboardingTimer: ReturnType<typeof setTimeout> | undefined;
const onboardingDismissed = new Set<string>();
function persistOnboarding(): void {
  if (!onboardingPlayDismissed() || !onboardingCameraDismissed() || onboardingSeen) return;
  onboardingSeen = true;
  try { localStorage.setItem('piano.onboardingSeen', '1'); } catch { /* 隐私模式下不影响演奏 */ }
}
function onboardingPlayDismissed(): boolean { return onboardingSeen || onboardingDismissed.has('play'); }
function onboardingCameraDismissed(): boolean { return onboardingSeen || onboardingDismissed.has('camera'); }
function dismissOnboarding(id?: 'play' | 'camera'): void {
  if (id) onboardingDismissed.add(id); else { onboardingDismissed.add('play'); onboardingDismissed.add('camera'); }
  get('onboarding-play').hidden = onboardingPlayDismissed();
  get('onboarding-camera').hidden = onboardingCameraDismissed();
  if (onboardingPlayDismissed() && onboardingCameraDismissed()) get('onboarding-layer').hidden = true;
  persistOnboarding();
}
function positionOnboarding(): void {
  if (get('onboarding-layer').hidden) return;
  const anchor = get('camera-toggle').getBoundingClientRect();
  const tip = get('onboarding-camera');
  const left = Math.max(16, Math.min(anchor.right - tip.offsetWidth, window.innerWidth - tip.offsetWidth - 16));
  const below = anchor.bottom + 12;
  tip.style.left = `${left}px`;
  tip.style.top = `${below + tip.offsetHeight < window.innerHeight - 16 ? below : Math.max(16, anchor.top - tip.offsetHeight - 12)}px`;
}
function syncOnboarding(state: FlowSnapshot = flow.snapshot()): void {
  if (!onboardingRead) {
    onboardingRead = true;
    try { onboardingSeen = localStorage.getItem('piano.onboardingSeen') === '1'; } catch { /* 隐私模式下仍显示提示 */ }
  }
  const eligible = state.phase === 'room' && state.mode === 'free' && state.view === '3d'
    && state.scene === 'ready' && presentation === '3d' && !onboardingSeen && !presentationBusy;
  const layer = get('onboarding-layer');
  if (!eligible) {
    layer.hidden = true;
    if (onboardingTimer) { clearTimeout(onboardingTimer); onboardingTimer = undefined; }
    return;
  }
  get('onboarding-play').hidden = onboardingPlayDismissed();
  get('onboarding-camera').hidden = onboardingCameraDismissed();
  layer.hidden = onboardingPlayDismissed() && onboardingCameraDismissed();
  layer.classList.toggle('is-visible', !layer.hidden);
  if (!layer.hidden && !onboardingTimer) {
    positionOnboarding();
    onboardingTimer = setTimeout(() => { onboardingTimer = undefined; dismissOnboarding(); }, 14000);
  }
}
window.addEventListener('resize', positionOnboarding);
get('camera-toggle').addEventListener('click', () => dismissOnboarding('camera'));
const fallbackEntries: LibraryEntry[] = import.meta.env.MODE === 'public' ? [] : [
  { id: 'hai-kuo-tian-kong', title: '海阔天空（钢琴版）', artist: 'Beyond', arranger: '待填写', file: 'songs/hai-kuo-tian-kong.mid', builtin: true, initialBpm: 87 },
  { id: 'fa-ru-xue', title: '发如雪（钢琴版）', artist: '周杰伦', arranger: '待填写', file: 'songs/fa-ru-xue.mid', builtin: true, initialBpm: 100 },
  { id: 'one-last-kiss', title: 'One Last Kiss（钢琴版）', artist: '宇多田ヒカル', arranger: 'Animenz', file: 'songs/one-last-kiss.mid', builtin: true, initialBpm: 100 },
];
const songTitleEn: Record<string, string> = import.meta.env.MODE === 'public' ? {} : {
  'fa-ru-xue': 'White Snow (Piano Version)',
  'one-last-kiss': 'One Last Kiss (Piano Version)',
  'hai-kuo-tian-kong': 'Boundless Oceans, Vast Skies (Piano Version)',
};
const difficultyEn: Record<SongData['difficulty'], string> = {
  '简单': 'Easy', '中等': 'Medium', '较难': 'Hard', '待定': 'Unrated',
};
function setSongTitle(element: Element, id: string, title: string): void {
  const translated = songTitleEn[id];
  if (translated) setBilingualText(element, title, translated);
  else {
    element.textContent = title;
    clearBilingualText(element);
  }
}
const songCache = new Map<string, SongData>();
const localSongRecency: string[] = [];
const MAX_LOCAL_SONGS = 8;
const missingSongs = new Set<string>();
let libraryEntries: LibraryEntry[] = [];
let libraryLoaded = false;
let libraryLoading = false;
let scoreState: 'library' | 'study' = 'library';
let selectedSong: SongData | undefined;
let importNotice = '';
let importNoticeEn = '';

const isRoom = (): boolean => flow.snapshot().phase === 'room';
const isScoreMode = (): boolean => flow.snapshot().mode === 'score';

function rememberSong(song: SongData): void {
  songCache.delete(song.id);
  songCache.set(song.id, song);
  const recencyIndex = localSongRecency.indexOf(song.id);
  if (recencyIndex >= 0) localSongRecency.splice(recencyIndex, 1);
  localSongRecency.push(song.id);
  while (localSongRecency.length > MAX_LOCAL_SONGS) {
    const index = localSongRecency.findIndex(candidate => candidate !== selectedSong?.id && candidate !== song.id);
    const [id] = localSongRecency.splice(index >= 0 ? index : 0, 1);
    songCache.delete(id);
    missingSongs.delete(id);
    libraryEntries = libraryEntries.filter(entry => entry.id !== id);
    if (selectedSong?.id === id) {
      songPlayer.stop();
    rhythmGame.stop();
      selectedSong = undefined;
      noteBar.clear();
    }
  }
}

function syncCameraFocusControls(): void {
  get<HTMLSelectElement>('camera-focus-mode').value = cameraFocus.mode;
  get('camera-focus-manual').hidden = cameraFocus.mode !== 'manual';
  get<HTMLInputElement>('camera-focus-distance').value = cameraFocus.focusDistance.toFixed(1);
  get<HTMLInputElement>('camera-focus-blur').value = cameraFocus.blur.toFixed(2);
  get('camera-focus-distance-value').textContent = `${cameraFocus.focusDistance.toFixed(1)} m`;
  get('camera-focus-blur-value').textContent = `${Math.round(cameraFocus.blur * 100)}%`;
}

function setCameraFocus(next: CameraFocusSettings, persist = true): void {
  cameraFocus = normalizeCameraFocus(next);
  bus.emit('cameraFocus', cameraFocus);
  syncCameraFocusControls();
  if (persist) {
    try { localStorage.setItem('piano.cameraFocus', JSON.stringify(cameraFocus)); } catch { /* 当前会话仍可使用 */ }
  }
}

function syncLightingControls(): void {
  themeSwitcher.setActive(sceneTheme);
  get<HTMLSelectElement>('scene-theme').value = sceneTheme;
  get<HTMLSelectElement>('lighting-preset').value = lighting.preset;
  get<HTMLInputElement>('lighting-color').value = lighting.color;
  get<HTMLInputElement>('lighting-intensity').value = lighting.intensity.toFixed(2);
  get<HTMLInputElement>('lighting-beam').value = lighting.beamWidth.toFixed(0);
  get('lighting-intensity-value').textContent = `${Math.round(lighting.intensity * 100)}%`;
  get('lighting-beam-value').textContent = `${Math.round(lighting.beamWidth)}°`;
}

function setLighting(next: StageLightingSettings, persist = true): void {
  lighting = normalizeLighting(next);
  if (lighting.preset !== 'custom') {
    sceneTheme = themeForLightingPreset(lighting.preset);
    bus.emit('sceneTheme', sceneTheme);
    try { localStorage.setItem('piano.sceneTheme', sceneTheme); } catch { /* 当前会话仍可使用 */ }
  }
  bus.emit('lightingSettings', lighting);
  syncLightingControls();
  if (persist) {
    try { localStorage.setItem('piano.lighting', JSON.stringify(lighting)); } catch { /* 当前会话仍可使用 */ }
  }
}

function setSceneTheme(id: SceneThemeId, persist = true): void {
  sceneTheme = normalizeSceneTheme(id);
  const preset = sceneTheme === 'sunset' ? 'sunset' : sceneTheme === 'cyberpunk' ? 'cyberpunk' : 'studio';
  setLighting(lightingFromPreset(preset), persist);
  bus.emit('sceneTheme', sceneTheme);
  syncLightingControls();
  if (persist) {
    try { localStorage.setItem('piano.sceneTheme', sceneTheme); } catch { /* 当前会话仍可使用 */ }
  }
}

function syncReverbControls(): void {
  get<HTMLSelectElement>('reverb-mode').value = reverbMode;
}

function setReverbMode(mode: ReverbMode, persist = true): void {
  reverbMode = normalizeReverbMode(mode);
  bus.emit('reverb', reverbMode);
  syncReverbControls();
  if (persist) {
    try { localStorage.setItem('piano.reverb', reverbMode); } catch { /* 当前会话仍可使用 */ }
  }
}

function syncRecordingControls(state = recorder.snapshot()): void {
  const button = get<HTMLButtonElement>('record-toggle');
  const replayButton = get<HTMLButtonElement>('replay-toggle');
  button.classList.toggle('is-recording', state.phase === 'recording');
  button.setAttribute('aria-pressed', String(state.phase === 'recording'));
  replayButton.hidden = state.phase !== 'idle' || state.eventCount === 0;
  if (state.phase === 'recording') {
    setBilingualText(get('record-label'), '停止并回放', 'Stop & replay');
    setBilingualAria(button, '停止录制并回放', 'Stop recording and replay');
    setBilingualText(get('record-status'), `录制中 · ${state.noteCount} 个音符`, `Recording · ${state.noteCount} notes`);
  } else if (state.phase === 'replaying') {
    setBilingualText(get('record-label'), '停止回放', 'Stop replay');
    setBilingualAria(button, '停止电影回放', 'Stop cinematic replay');
    setBilingualText(get('record-status'), `电影回放 ${state.elapsed.toFixed(1)} / ${state.duration.toFixed(1)} 秒`, `Cinematic replay ${state.elapsed.toFixed(1)} / ${state.duration.toFixed(1)} s`);
  } else if (state.eventCount) {
    setBilingualText(get('record-label'), '重新录制', 'Record again');
    setBilingualAria(button, '开始新的演奏录制', 'Start a new performance recording');
    setBilingualText(get('record-status'), `${state.noteCount} 个音符 · ${state.duration.toFixed(1)} 秒`, `${state.noteCount} notes · ${state.duration.toFixed(1)} s`);
  } else {
    setBilingualText(get('record-label'), '录制', 'Record');
    setBilingualAria(button, '录制演奏', 'Record performance');
    setBilingualText(get('record-status'), '录制你的演奏，停止后自动生成电影回放。', 'Record your performance. Stopping starts a cinematic replay.');
  }
}

function prepareCinematicReplay(): void {
  cinematicInterrupted = false;
  if (presentation !== '3d') displayView('3d');
  bus.emit('cameraMove', { preset: 'play', duration: 600, id: ++sceneCameraRequest });
  syncCinematicCamera();
}

bus.on('recordingState', state => {
  syncRecordingControls(state);
  if (state.phase === lastRecordingPhase) return;
  if (state.phase === 'replaying') {
    inputBeforeReplay = input.snapshot().enabled;
    bus.emit('inputEnabled', false);
    prepareCinematicReplay();
  } else if (lastRecordingPhase === 'replaying') {
    bus.emit('inputEnabled', inputBeforeReplay);
  }
  lastRecordingPhase = state.phase;
  syncCinematicCamera();
});

function syncCinematicCamera(): void {
  const state = flow.snapshot();
  const playerState = songPlayer.snapshot().state;
  const demo = state.phase === 'room' && state.mode === 'score' && state.scene === 'ready'
    && scoreState === 'study' && (playerState === 'playing' || playerState === 'paused');
  const replaying = recorder.snapshot().phase === 'replaying';
  const active = (cinematicCameraOn || replaying) && !cinematicInterrupted && (replaying || demo) && presentation === '3d'
    && !presentationBusy;
  bus.emit('cinematicCamera', { active, paused: replaying ? false : playerState === 'paused' });
}

for (const dialog of dialogs) dialog.addEventListener('toggle', syncCinematicCamera);
bus.on('cinematicTakeover', () => {
  cinematicInterrupted = true;
  syncCinematicCamera();
});
bus.on('cameraSettled', syncCinematicCamera);
bus.on('cinematicState', state => {
  cinematicDebug.hidden = !state.active;
  cinematicDebug.textContent = `G${state.group} / S${state.shot + 1}`;
  cinematicBlackout.classList.toggle('is-active', state.blackout);
});

function setScoreCollapsed(collapsed: boolean): void {
  const study = get('score-study');
  const panel = get('score-panel');
  const toggle = get<HTMLButtonElement>('score-fold-toggle');
  study.classList.toggle('is-collapsed', collapsed);
  panel.inert = collapsed;
  panel.setAttribute('aria-hidden', String(collapsed));
  toggle.setAttribute('aria-expanded', String(!collapsed));
  setBilingualAria(toggle, collapsed ? '展开音符条面板' : '收起音符条面板', collapsed ? 'Expand note bar panel' : 'Collapse note bar panel');
  toggle.classList.toggle('is-collapsed', collapsed);
  syncScoreScrollbar();
}

function syncScoreScrollbar(): void {
  const panel = get('score-panel');
  const track = get('score-scroll-track');
  const thumb = get('score-scroll-thumb');
  const range = panel.scrollHeight - panel.clientHeight;
  const visible = range > 1 && !get('score-study').classList.contains('is-collapsed');
  track.classList.toggle('is-visible', visible);
  if (!visible) return;
  const ratio = panel.clientHeight / panel.scrollHeight;
  thumb.style.height = `${Math.max(24, Math.round(panel.clientHeight * ratio))}px`;
  thumb.style.transform = `translateY(${Math.round(panel.scrollTop * ratio)}px)`;
}

get('score-panel').addEventListener('scroll', syncScoreScrollbar, { passive: true });
window.addEventListener('resize', syncScoreScrollbar);
new ResizeObserver(syncScoreScrollbar).observe(get('score-panel'));

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const installButton = get<HTMLButtonElement>('install-button');
let installPrompt: BeforeInstallPromptEvent | null = null;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event as BeforeInstallPromptEvent;
  installButton.hidden = false;
});
installButton.addEventListener('click', async () => {
  const pending = installPrompt;
  if (!pending) return;
  installPrompt = null;
  installButton.hidden = true;
  await pending.prompt();
  await pending.userChoice;
});
window.addEventListener('appinstalled', () => { installButton.hidden = true; });

get('score-fold-toggle').addEventListener('click', () => {
  setScoreCollapsed(!get('score-study').classList.contains('is-collapsed'));
});

window.addEventListener('resize', () => {
  if (matchMedia('(max-width: 560px)').matches && isScoreMode() && songPlayer.following) setScoreCollapsed(true);
});

function focusPresentation(): void {
  if (!isRoom() || hasOpenDialog()) return;
  (presentation === '3d' ? sceneHost.querySelector('canvas') ?? sceneHost : get('piano')).focus({ preventScroll: true });
}

function focusFlow(): void {
  if (hasOpenDialog() || isMoreMenuOpen()) return;
  const phase = flow.snapshot().phase;
  if (phase === 'room') focusPresentation();
  else if (phase === 'menu') requestAnimationFrame(() => get('mode-free').focus({ preventScroll: true }));
  else if (phase === 'intro') get('start-button').focus({ preventScroll: true });
  else if (phase === 'loading') get('model-load-message').focus({ preventScroll: true });
  else get('intro-audio-message').focus({ preventScroll: true });
}

const mobileExperience = new MobileExperience(
  get('orientation-gate'),
  document.querySelector<HTMLElement>('.orientation-card')!,
  get('experience'),
  bus,
  () => songPlayer.pause(),
  () => { restoreRoomInput(); focusFlow(); },
);

function setMenuVisible(visible: boolean): void {
  if (menuTimer) { clearTimeout(menuTimer); menuTimer = undefined; }
  menuPanel.classList.toggle('is-visible', visible);
  syncThemeSwitcherVisibility();
  if (visible) {
    // Let CSS paint the fade-in before moving focus into the menu.
    menuTimer = setTimeout(() => { if (flow.snapshot().phase === 'menu') get('mode-free').focus({ preventScroll: true }); }, 40);
  }
}

function clearHudTimer(): void {
  if (hudTimer) { clearTimeout(hudTimer); hudTimer = undefined; }
  playHud.classList.remove('is-visible');
}

function showHud(): void {
  if (!isRoom()) return;
  clearHudTimer();
  playHud.classList.add('is-visible');
  hudTimer = setTimeout(() => {
    hudTimer = undefined;
    if (isRoom() && !playHud.matches(':hover') && !playHud.contains(document.activeElement)) {
      playHud.classList.remove('is-visible');
    } else showHud();
  }, 3000);
}

function scheduleHud(): void { showHud(); }

function isCurtainOpen(): boolean {
  if (flow.snapshot().scene === 'error') return true;
  const curtain = scene?.snapshot().curtain;
  return Boolean(curtain && curtain.progress === 1 && curtain.cloth.u === 1 && curtain.clothRight.u === 1);
}

function revealMenuWhenOpen(): void {
  if (menuRevealTimer) { clearTimeout(menuRevealTimer); menuRevealTimer = undefined; }
  if (flow.snapshot().phase !== 'menu') return;
  if (isCurtainOpen()) {
    setMenuVisible(true);
    focusFlow();
  } else {
    menuRevealTimer = setTimeout(revealMenuWhenOpen, 100);
  }
}

window.addEventListener('pointermove', event => {
  if (isRoom() && !(event.target as Element).closest?.('.piano')) showHud();
});
window.addEventListener('pointerdown', () => { if (isRoom()) showHud(); }, true);
window.addEventListener('focusin', () => { if (isRoom()) showHud(); });
window.addEventListener('keydown', event => {
  if (mobileExperience.blocked) return;
  if (flow.snapshot().phase === 'intro' && !hasOpenDialog() && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && event.code !== 'Tab') {
    event.preventDefault();
    startOpening();
  }
  if (event.code === 'Escape') {
    if (closeQuickTips()) {
      event.preventDefault();
      focusPresentation();
      return;
    }
    if (!popoverSupported && isMoreMenuOpen()) {
      event.preventDefault();
      closeMoreMenu();
      focusFlow();
      return;
    }
    showHud();
    if (!hasOpenDialog() && !isMoreMenuOpen()) bus.emit('panic', undefined);
  }
});

function displayView(view: Presentation): void {
  presentation = view;
  const inRoom = isRoom();
  const flat = inRoom && view === 'flat';
  stage.classList.toggle('is-flat', flat);
  document.body.classList.toggle('is-flat', flat);
  get('piano').hidden = !flat;
  flatFallingNotes.setVisible(flat);
  get('view-3d').setAttribute('aria-pressed', String(view === '3d'));
  get('view-flat').setAttribute('aria-pressed', String(view === 'flat'));
  get('camera-toggle').hidden = !inRoom || view !== '3d' || flow.snapshot().scene !== 'ready';
  get('view-3d').toggleAttribute('disabled', flow.snapshot().scene !== 'ready');
  bus.emit('sceneVisible', inRoom ? view === '3d' : flow.snapshot().scene !== 'error');
  syncThemeSwitcherVisibility();
  syncCinematicCamera();
}

const transition = new ViewTransition(bus, {
  prepare(_from, to) {
    stage.classList.add('stage-transition');
    stage.dataset.transition = to === 'flat' ? 'to-flat' : 'to-3d';
    stage.style.setProperty('--fade', '0');
    get('piano').hidden = false;
    sceneHost.style.pointerEvents = 'none';
    get('piano').style.pointerEvents = 'none';
    get('transition-label').hidden = false;
  },
  fade(progress) {
    stage.style.setProperty('--fade', String(progress));
  },
  finish(view) {
    stage.classList.remove('stage-transition');
    delete stage.dataset.transition;
    stage.style.removeProperty('--fade');
    sceneHost.style.removeProperty('pointer-events');
    get('piano').style.removeProperty('pointer-events');
    get('transition-label').hidden = true;
    displayView(view);
  },
  status(busy, step) {
    presentationBusy = busy;
    syncThemeSwitcherVisibility();
    bus.emit('presentationBusy', busy);
    syncCinematicCamera();
    stage.setAttribute('aria-busy', String(busy));
    if (step === 'camera') setBilingualText(get('transition-label'), '镜头推移中…', 'Moving camera…');
    else setBilingualText(get('transition-label'), '呈现切换中…', 'Switching view…');
    get<HTMLButtonElement>('view-flat').disabled = busy;
    get<HTMLButtonElement>('view-3d').disabled = busy || flow.snapshot().scene !== 'ready';
    focusPresentation();
  },
}, () => flow.snapshot().scene === 'ready');

bus.on('view', view => {
  displayView(view);
  if (isRoom()) flow.setRoomView(view);
  focusPresentation();
});

async function switchView(view: Presentation): Promise<void> {
  if (!isRoom()) return;
  try {
    await transition.switchTo(view);
  } catch {
    setBilingualText(get('piano-hint'), '无法切换到 3D 视角，仍可使用平面钢琴。', 'Couldn’t switch to the 3D view. The flat piano is still available.');
    transition.immediate('flat');
  }
}

get('view-flat').addEventListener('click', () => { void switchView('flat'); });
get('view-3d').addEventListener('click', () => { void switchView('3d'); });
get('mode-free').addEventListener('click', () => {
  scoreState = 'library';
  songPlayer.stop();
    rhythmGame.stop();
  noteBar.clear();
  flow.openFree();
});
get('return-menu').addEventListener('click', () => flow.returnMenu());
get('mode-score').addEventListener('click', () => {
  if (!flow.openScore()) return;
  scoreState = 'library';
  selectedSong = undefined;
  importNotice = '';
  importNoticeEn = '';
  get('score-study').hidden = true;
  get('score-library').hidden = false;
  void loadLibrary();
});

const syncSound = (): void => {
  const button = get<HTMLButtonElement>('sound-toggle');
  if (soundEnabled) setBilingualText(button, '声音', 'Sound');
  else setBilingualText(button, '静音', 'Muted');
  button.setAttribute('aria-pressed', String(soundEnabled));
  bus.emit('volume', soundEnabled ? lastAudibleVolume : 0);
};
get('sound-toggle').addEventListener('click', () => { soundEnabled = !soundEnabled; syncSound(); });
const syncBgm = (): void => {
  const button = get<HTMLButtonElement>('bgm-toggle');
  if (bgmOn) setBilingualText(button, '背景音乐 开', 'Music on');
  else setBilingualText(button, '背景音乐 关', 'Music off');
  button.setAttribute('aria-pressed', String(bgmOn));
};
get('bgm-toggle').addEventListener('click', () => {
  bgmOn = !bgmOn;
  syncBgm();
  bus.emit('bgm', bgmOn);
  closeMoreMenu();
  focusPresentation();
});
get('sustain-toggle').addEventListener('click', () => {
  input.setSustain(!input.snapshot().sustain);
  closeMoreMenu();
  focusPresentation();
});

moreToggle.addEventListener('toggle', () => {
  moreToggle.setAttribute('aria-expanded', String(isMoreMenuOpen()));
  if (isMoreMenuOpen()) closeQuickTips();
  syncCinematicCamera();
});
if (!popoverSupported) {
  moreToggle.addEventListener('click', () => {
    const open = !moreMenu.classList.contains('is-open');
    moreMenu.classList.toggle('is-open', open);
    moreToggle.setAttribute('aria-expanded', String(open));
    if (open) closeQuickTips();
    syncCinematicCamera();
  });
  document.addEventListener('click', event => {
    if (!isMoreMenuOpen()) return;
    const target = event.target as Node;
    if (moreMenu.contains(target) || moreToggle.contains(target)) return;
    closeMoreMenu();
  });
}
get('more-close').addEventListener('click', () => {
  closeMoreMenu();
  focusFlow();
});
get('settings-toggle').addEventListener('click', () => {
  closeMoreMenu();
  closeQuickTips();
  if (!settingsDialog.open) {
    if (isRoom()) { bus.emit('panic', undefined); bus.emit('inputEnabled', false); }
    settingsDialog.showModal();
    syncCinematicCamera();
    get('settings-close').focus({ preventScroll: true });
  }
});
get('settings-close').addEventListener('click', () => closeDialog(settingsDialog));
settingsDialog.addEventListener('close', () => {
  restoreRoomInput();
  syncCinematicCamera();
  if (isRoom()) focusPresentation(); else moreToggle.focus({ preventScroll: true });
});

function refreshCameraPanel(): void {
  if (!cameraDialog.open) { cameraRefresh = 0; return; }
  const snapshot = scene?.snapshot();
  if (snapshot) {
    const format = (value: number) => value.toFixed(2);
    const position = snapshot.cameraPosition;
    const target = snapshot.cameraTarget;
    get('camera-readout').textContent = `Position: ${position.map(format).join(' / ')}\nTarget: ${target.map(format).join(' / ')}`;
    for (const axis of ['x', 'y', 'z'] as const) {
      const index = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      for (const prefix of ['camera', 'camera-target'] as const) {
        const id = `${prefix}-${axis}`;
        const slider = get<HTMLInputElement>(id);
        const value = (prefix === 'camera' ? position : target)[index];
        if (document.activeElement !== slider) slider.value = String(value);
        get<HTMLOutputElement>(`${id}-value`).value = format(value);
      }
    }
  }
  cameraRefresh = requestAnimationFrame(refreshCameraPanel);
}

get('camera-toggle').addEventListener('click', () => {
  if (cameraDialog.open || !isRoom()) return;
  closeQuickTips();
  bus.emit('panic', undefined);
  bus.emit('inputEnabled', false);
  bus.emit('cinematicTakeover', undefined);
  cameraDialog.showModal();
  syncCinematicCamera();
  get('camera-close').focus({ preventScroll: true });
  refreshCameraPanel();
});
get('camera-close').addEventListener('click', () => closeDialog(cameraDialog));
cameraDialog.addEventListener('close', () => {
  if (cameraRefresh) cancelAnimationFrame(cameraRefresh);
  cameraRefresh = 0;
  restoreRoomInput();
  syncCinematicCamera();
  if (isRoom()) focusPresentation(); else moreToggle.focus({ preventScroll: true });
});
get<HTMLInputElement>('camera-controls-toggle').addEventListener('change', event => {
  cameraControlsOn = (event.target as HTMLInputElement).checked;
  bus.emit('cameraControls', cameraControlsOn);
  if (cameraControlsOn) setBilingualText(get('camera-status'), '视角控制已开启。', 'Camera controls are enabled.');
  else setBilingualText(get('camera-status'), '视角已锁定，仍可点击琴键弹奏。', 'Camera locked. You can still click piano keys to play.');
});
for (const axis of ['x', 'y', 'z'] as const) {
  get<HTMLInputElement>(`camera-${axis}`).addEventListener('input', event => {
    scene?.setCameraAxis(axis, Number((event.target as HTMLInputElement).value));
  });
  get<HTMLInputElement>(`camera-target-${axis}`).addEventListener('input', event => {
    scene?.setCameraTargetAxis(axis, Number((event.target as HTMLInputElement).value));
  });
}
get('camera-reset').addEventListener('click', () => {
  bus.emit('cinematicTakeover', undefined);
  scene?.clearCustomCamera();
  bus.emit('cameraMove', { preset: 'play', duration: 900, id: ++sceneCameraRequest });
  setBilingualText(get('camera-status'), '正在恢复默认视角；自定义视角已清除。', 'Restoring the default camera; the custom view has been cleared.');
});

get<HTMLInputElement>('cinematic-camera-toggle').checked = cinematicCameraOn;
get<HTMLInputElement>('cinematic-camera-toggle').addEventListener('change', event => {
  cinematicCameraOn = (event.target as HTMLInputElement).checked;
  cinematicInterrupted = false;
  try { localStorage.setItem('piano.cinematicCamera', cinematicCameraOn ? '1' : '0'); } catch { /* 当前会话仍可使用 */ }
  syncCinematicCamera();
});
get<HTMLSelectElement>('camera-focus-mode').addEventListener('change', event => {
  setCameraFocus({ ...cameraFocus, mode: (event.target as HTMLSelectElement).value as CameraFocusMode });
});
get<HTMLInputElement>('camera-focus-distance').addEventListener('input', event => {
  setCameraFocus({ ...cameraFocus, focusDistance: Number((event.target as HTMLInputElement).value) });
});
get<HTMLInputElement>('camera-focus-blur').addEventListener('input', event => {
  setCameraFocus({ ...cameraFocus, blur: Number((event.target as HTMLInputElement).value) });
});
syncCameraFocusControls();

get<HTMLSelectElement>('scene-theme').addEventListener('change', event => {
  setSceneTheme((event.target as HTMLSelectElement).value as SceneThemeId);
});
get<HTMLSelectElement>('lighting-preset').addEventListener('change', event => {
  const value = (event.target as HTMLSelectElement).value;
  if (value !== 'custom') setLighting(lightingFromPreset(value as Parameters<typeof lightingFromPreset>[0]));
  else setLighting({ ...lighting, preset: 'custom' });
});
for (const [id, key] of [['lighting-color', 'color'], ['lighting-intensity', 'intensity'], ['lighting-beam', 'beamWidth']] as const) {
  get<HTMLInputElement>(id).addEventListener('input', event => {
    const value = (event.target as HTMLInputElement).value;
    setLighting({ ...lighting, preset: 'custom', [key]: key === 'color' ? value : Number(value) });
  });
}
syncLightingControls();

get<HTMLButtonElement>('record-toggle').addEventListener('click', () => {
  if (!isRoom()) return;
  const phase = recorder.snapshot().phase;
  if (phase === 'recording') recorder.stopRecording();
  else if (phase === 'replaying') recorder.stopReplay();
  else recorder.startRecording();
  focusPresentation();
});
get<HTMLButtonElement>('replay-toggle').addEventListener('click', () => {
  if (!isRoom()) return;
  recorder.replay();
  focusPresentation();
});
syncRecordingControls();

get<HTMLInputElement>('volume').addEventListener('input', event => {
  const volume = Number((event.target as HTMLInputElement).value);
  lastAudibleVolume = volume;
  soundEnabled = volume > 0;
  syncSound();
});
get<HTMLSelectElement>('reverb-mode').addEventListener('change', event => {
  setReverbMode((event.target as HTMLSelectElement).value as ReverbMode);
});
syncReverbControls();
bus.emit('reverb', reverbMode);

get<HTMLSelectElement>('scene-quality').addEventListener('change', event => {
  sceneQuality = (event.target as HTMLSelectElement).value as typeof sceneQuality;
  try { localStorage.setItem('piano.sceneQuality', sceneQuality); } catch { /* 当前会话仍可使用 */ }
  bus.emit('quality', sceneQuality);
  focusPresentation();
});

bus.on('qualityState', state => {
  const select = get<HTMLSelectElement>('scene-quality');
  const auto = select.querySelector<HTMLOptionElement>('option[value="auto"]');
  const label = state.quality === 'high' ? '高' : state.quality === 'medium' ? '中' : '低';
  const labelEn = state.quality === 'high' ? 'High' : state.quality === 'medium' ? 'Medium' : 'Low';
  if (auto) auto.textContent = state.mode === 'auto'
    ? `自动（${label}） / Auto (${labelEn})`
    : '自动 / Auto';
  select.value = state.mode === 'auto' ? 'auto' : state.quality;
});

function setLabels(visible: boolean, persist = true): void {
  labelsOn = visible;
  const button = get<HTMLButtonElement>('labels-toggle');
  button.setAttribute('aria-pressed', String(labelsOn));
  if (labelsOn) setBilingualText(button, '键位标签 开', 'Key labels on');
  else setBilingualText(button, '键位标签 关', 'Key labels off');
  get<HTMLInputElement>('key-bindings-toggle').checked = labelsOn;
  bus.emit('labels', labelsOn);
  if (persist) {
    try { localStorage.setItem('piano.keyBindings', labelsOn ? '1' : '0'); } catch {}
  }
}

get('labels-toggle').addEventListener('click', () => {
  setLabels(!labelsOn);
  closeMoreMenu();
  focusPresentation();
});
get<HTMLInputElement>('key-bindings-toggle').addEventListener('change', event => {
  setLabels((event.target as HTMLInputElement).checked);
});
setLabels(labelsOn, false);
get('octave-down').addEventListener('click', () => {
  bus.emit('octave', input.snapshot().baseMidi - 12);
  focusPresentation();
});
get('octave-up').addEventListener('click', () => {
  bus.emit('octave', input.snapshot().baseMidi + 12);
  focusPresentation();
});

function startOpening(): void {
  if (mobileExperience.blocked) return;
  mobileExperience.requestFullscreen();
  if (flow.enter()) {
    // 同一次用户手势里恢复 AudioContext，不 await、不延时。
    bus.emit('curtain', { open: true, duration: 6400 });
    bus.emit('camera', 'orbit');
    void audio.initialize().catch(() => { /* 可见失败由 audioStatus 处理 */ });
  }
}
get('start-button').addEventListener('click', startOpening);

get('credits-open').addEventListener('click', () => {
  closeMoreMenu();
  closeQuickTips();
  bus.emit('panic', undefined);
  bus.emit('inputEnabled', false);
  creditsDialog.showModal();
  get('credits-close').focus({ preventScroll: true });
});
get('credits-close').addEventListener('click', () => closeDialog(creditsDialog));
creditsDialog.addEventListener('close', () => {
  restoreRoomInput();
  focusFlow();
});

function selectGuideTab(tab: HTMLButtonElement, focus = false): void {
  for (const item of guideTabs) {
    const selected = item === tab;
    item.setAttribute('aria-selected', String(selected));
    item.tabIndex = selected ? 0 : -1;
    get(item.getAttribute('aria-controls')!).hidden = !selected;
  }
  if (focus) tab.focus({ preventScroll: true });
}

for (const tab of guideTabs) {
  tab.addEventListener('click', () => selectGuideTab(tab));
  tab.addEventListener('keydown', event => {
    const index = guideTabs.indexOf(tab);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % guideTabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + guideTabs.length) % guideTabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = guideTabs.length - 1;
    else return;
    event.preventDefault();
    selectGuideTab(guideTabs[next], true);
  });
}

function closeQuickTips(): boolean {
  if (!quickTips.classList.contains('is-open')) return false;
  quickTips.classList.remove('is-open');
  quickTipsPanel.setAttribute('aria-hidden', 'true');
  quickTipsPanel.inert = true;
  quickTipsToggle.setAttribute('aria-expanded', 'false');
  setBilingualAria(quickTipsToggle, '快捷提示', 'Quick tips');
  return true;
}

function setQuickTipsOpen(open: boolean): void {
  if (!open) { closeQuickTips(); return; }
  if (!isRoom() || hasOpenDialog() || isMoreMenuOpen() || stage.getAttribute('aria-busy') === 'true') return;
  quickTips.classList.add('is-open');
  quickTipsPanel.setAttribute('aria-hidden', 'false');
  quickTipsPanel.inert = false;
  quickTipsToggle.setAttribute('aria-expanded', 'true');
  setBilingualAria(quickTipsToggle, '收起快捷提示', 'Hide quick tips');
}

quickTipsToggle.addEventListener('click', () => {
  const open = !quickTips.classList.contains('is-open');
  setQuickTipsOpen(open);
  if (!open) focusPresentation();
});
get('quick-tips-close').addEventListener('click', () => {
  closeQuickTips();
  focusPresentation();
});
window.addEventListener('pointerdown', event => {
  if (!quickTips.contains(event.target as Node)) closeQuickTips();
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) closeQuickTips(); });
bus.on('presentationBusy', busy => { if (busy) closeQuickTips(); });

let guideTrigger = get<HTMLButtonElement>('guide-open');
function openGuide(event: MouseEvent): void {
  guideTrigger = event.currentTarget as HTMLButtonElement;
  closeQuickTips();
  bus.emit('panic', undefined);
  if (isRoom()) bus.emit('inputEnabled', false);
  guideDialog.showModal();
  get('guide-close').focus({ preventScroll: true });
}
get('guide-open').addEventListener('click', openGuide);
get('guide-menu-open').addEventListener('click', openGuide);
get('guide-close').addEventListener('click', () => closeDialog(guideDialog));
guideDialog.addEventListener('close', () => {
  restoreRoomInput();
  guideTrigger.focus({ preventScroll: true });
});

bus.on('sceneStatus', status => {
  updateLoadingProgress(status.progress);
  if (status.status === 'ready') {
    setBilingualText(get('model-load-message'), '舞台已就绪', 'Stage ready');
    const phase = flow.snapshot().phase;
    if ((phase === 'audio-loading' || phase === 'menu') && scene?.snapshot().curtain.target === 0) {
      bus.emit('curtain', { open: true, duration: 6400 });
      bus.emit('camera', 'orbit');
      if (phase === 'menu') revealMenuWhenOpen();
    }
  } else if (status.status === 'loading') setBilingualText(get('model-load-message'), '舞台载入中', 'Loading stage');
});

bus.on('noteOn', ({ source }) => {
  if (source !== 'autoplay' && isRoom()) dismissFirstHint();
});

let displayedBase = input.snapshot().baseMidi;
bus.on('state', state => {
  if (state.baseMidi !== displayedBase) {
    displayedBase = state.baseMidi;
    showHud();
    playHud.classList.add('octave-changing');
    if (octaveTimer) clearTimeout(octaveTimer);
    octaveTimer = setTimeout(() => {
      octaveTimer = undefined;
      playHud.classList.remove('octave-changing');
    }, 2000);
  }
  get('octave-display').textContent = `${midiName(state.baseMidi)}–${midiName(Math.min(state.baseMidi + 28, MAX_MIDI))}`;
  get<HTMLButtonElement>('octave-down').disabled = state.baseMidi === MIN_BASE;
  get<HTMLButtonElement>('octave-up').disabled = state.baseMidi === MAX_BASE;
  const sustainToggle = get<HTMLButtonElement>('sustain-toggle');
  sustainToggle.disabled = !isRoom();
  sustainToggle.setAttribute('aria-pressed', String(state.sustain));
  if (state.sustain) setBilingualText(sustainToggle, '延音 开', 'Sustain on');
  else setBilingualText(sustainToggle, '延音', 'Sustain');
});

const durationLabel = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

function renderLibrary(): void {
  const list = get('song-list');
  list.replaceChildren();
  if (!libraryEntries.length) {
    const empty = document.createElement('p');
    empty.className = 'library-note';
    setBilingualText(empty, '还没有乐曲。导入 MIDI 文件即可开始。', 'No songs yet. Import a MIDI file to get started.');
    list.append(empty);
    return;
  }
  for (const entry of libraryEntries) {
    const song = songCache.get(entry.id);
    const missing = !song && missingSongs.has(entry.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'song-entry';
    if (selectedSong?.id === entry.id) button.classList.add('is-selected');
    if (missing) button.classList.add('is-missing');
    const title = document.createElement('span');
    title.className = 'song-title';
    setSongTitle(title, entry.id, entry.title);
    const credit = document.createElement('span');
    credit.className = 'song-credit';
    const creditZh = `${entry.artist}${entry.arranger ? ` · ${entry.arranger}` : ''}`;
    const creditEn = entry.artist === '本地导入'
      ? 'Local import'
      : `${entry.artist}${entry.arranger ? ` · ${entry.arranger === '待填写' ? 'Arranger unknown' : entry.arranger}` : ''}`;
    setBilingualText(credit, creditZh, creditEn);
    const meta = document.createElement('span');
    meta.className = 'song-meta';
    if (song) meta.textContent = `${song.difficulty} / ${difficultyEn[song.difficulty]} · ${durationLabel(song.duration)}`;
    else if (missing) setBilingualText(meta, '这首乐曲暂不可用，请导入 MIDI 文件', 'This song is unavailable. Import a MIDI file instead.');
    else setBilingualText(meta, '载入中', 'Loading');
    meta.hidden = Boolean(song);
    button.append(title, credit, meta);
    button.addEventListener('click', () => {
      if (missing) { get<HTMLInputElement>('midi-input').click(); return; }
      void selectEntry(entry);
    });
    list.append(button);
  }
}

async function loadEntry(entry: LibraryEntry): Promise<SongData | undefined> {
  const cached = songCache.get(entry.id);
  if (cached) {
    if (entry.file === 'local') rememberSong(cached);
    return cached;
  }
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}${entry.file}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const parsed = parseMidi(await response.arrayBuffer(), {
      id: entry.id, title: entry.title, artist: entry.artist, arranger: entry.arranger, file: entry.file,
      builtin: entry.builtin, initialBpm: entry.initialBpm,
    });
    songCache.set(entry.id, parsed.song);
    missingSongs.delete(entry.id);
    renderLibrary();
    return parsed.song;
  } catch {
    missingSongs.add(entry.id);
    renderLibrary();
    return undefined;
  }
}

async function loadLibrary(): Promise<void> {
  if (libraryLoaded || libraryLoading) return;
  libraryLoading = true;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}songs/library.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    libraryEntries = await response.json() as LibraryEntry[];
  } catch {
    libraryEntries = [...fallbackEntries];
  } finally {
    libraryLoaded = true;
    libraryLoading = false;
  }
  renderLibrary();
  for (const entry of libraryEntries) void loadEntry(entry);
}

function tempoBounds(bpm: number): [number, number] {
  const min = Math.ceil(bpm * 0.5 - 1e-6);
  return [min, Math.max(min, Math.floor(bpm * 1.5 + 1e-6))];
}

function syncTempoControls(bpm: number): void {
  if (!selectedSong) return;
  const slider = get<HTMLInputElement>('score-bpm-slider');
  const [min, max] = tempoBounds(selectedSong.bpm);
  const value = Math.max(min, Math.min(max, Math.round(bpm)));
  slider.min = String(min);
  slider.max = String(max);
  slider.value = String(value);
  slider.style.setProperty('--tempo-progress', `${max === min ? 0 : (value - min) / (max - min) * 100}%`);
  slider.setAttribute('aria-valuetext', `${value} BPM`);
  get('score-bpm').textContent = String(value);
  get<HTMLButtonElement>('score-bpm-down').disabled = value <= min;
  get<HTMLButtonElement>('score-bpm-up').disabled = value >= max;
}

function setTempoBpm(bpm: number): void {
  if (!selectedSong) return;
  const [min, max] = tempoBounds(selectedSong.bpm);
  const value = Math.max(min, Math.min(max, Math.round(bpm)));
  songPlayer.setBpm(value);
  syncTempoControls(value);
}

function updateScoreMeta(song: SongData): void {
  setSongTitle(get('score-title'), song.id, song.title);
  syncTempoControls(song.bpm);
  if (importNotice) setBilingualText(get('score-hint'), importNotice, importNoticeEn);
  else setBilingualText(get('score-hint'), '听完示范后，选择「跟弹」，在下落时弹奏青绿色音符。', 'Listen to the demo, then select Follow and play the teal notes as they fall.');
}

async function selectEntry(entry: LibraryEntry): Promise<void> {
  const song = await loadEntry(entry);
  if (!song || !isRoom() || !isScoreMode()) return;
  selectedSong = song;
  scoreState = 'study';
  cinematicInterrupted = false;
  get('score-library').hidden = true;
  get('score-study').hidden = false;
  setScoreCollapsed(false);
  get('score-complete').hidden = true;
  get('play-status').hidden = false;
  setBilingualText(get('follow-toggle'), '跟弹', 'Follow');
  get('follow-toggle').setAttribute('aria-pressed', 'false');
  songPlayer.load(song);
  songPlayer.setBpm(song.bpm);
  updateScoreMeta(song);
  noteBar.render(song);
  syncScoreScrollbar();
  renderLibrary();
  songPlayer.play();
}

function showLibrary(): void {
  scoreState = 'library';
  selectedSong = undefined;
  importNotice = '';
  importNoticeEn = '';
  songPlayer.stop();
    rhythmGame.stop();
  noteBar.clear();
  get('score-study').hidden = true;
  get('score-complete').hidden = true;
  get('score-library').hidden = false;
  renderLibrary();
  const first = get('song-list').querySelector<HTMLButtonElement>('.song-entry');
  first?.focus({ preventScroll: true });
}

function hideScorePanels(): void {
  scoreState = 'library';
  selectedSong = undefined;
  importNotice = '';
  importNoticeEn = '';
  songPlayer.stop();
    rhythmGame.stop();
  noteBar.clear();
  get('score-library').hidden = true;
  get('score-study').hidden = true;
  get('score-complete').hidden = true;
}

get('import-midi').addEventListener('click', () => get<HTMLInputElement>('midi-input').click());
get<HTMLInputElement>('midi-input').addEventListener('change', event => {
  const inputElement = event.target as HTMLInputElement;
  const file = inputElement.files?.[0];
  inputElement.value = '';
  if (!file) return;
  void (async () => {
    try {
      const id = `local-${crypto.randomUUID()}`;
      const title = file.name.replace(/\.midi?$/i, '');
      const parsed = parseMidi(await file.arrayBuffer(), { id, title, artist: '本地导入', file: 'local' });
      importNotice = parsed.outOfRange ? `已忽略 ${parsed.outOfRange} 个 C1–C8 之外的音符。` : '';
      importNoticeEn = parsed.outOfRange ? `Ignored ${parsed.outOfRange} notes outside C1–C8.` : '';
      const entry: LibraryEntry = { id, title, artist: '本地导入', file: 'local' };
      libraryEntries.unshift(entry);
      rememberSong(parsed.song);
      renderLibrary();
      await selectEntry(entry);
    } catch {
      setBilingualText(get('menu-message'), '无法读取这个 MIDI 文件，请选择其他 .mid 或 .midi 文件。', 'Couldn’t read this MIDI file. Please choose another .mid or .midi file.');
    }
  })();
});
get('back-library').addEventListener('click', showLibrary);
get('score-back-library').addEventListener('click', showLibrary);
get('score-view-note').addEventListener('click', () => {
  get('score-view-note').setAttribute('aria-pressed', 'true');
});
get<HTMLInputElement>('score-bpm-slider').addEventListener('input', event => {
  setTempoBpm(Number((event.target as HTMLInputElement).value));
});
get('score-bpm-down').addEventListener('click', () => {
  setTempoBpm(Number(get<HTMLInputElement>('score-bpm-slider').value) - 1);
});
get('score-bpm-up').addEventListener('click', () => {
  setTempoBpm(Number(get<HTMLInputElement>('score-bpm-slider').value) + 1);
});
function startFollow(): void {
  if (!selectedSong) return;
  rhythmGame.start(selectedSong);
  songPlayer.startFollow();
  get('score-complete').hidden = true;
}
get('prev-measure').addEventListener('click', () => { songPlayer.seekMeasure(-1); focusPresentation(); });
get('next-measure').addEventListener('click', () => { songPlayer.seekMeasure(1); focusPresentation(); });
get('play-toggle').addEventListener('click', () => {
  if (!selectedSong) return;
  if (songPlayer.playing) songPlayer.pause();
  else if (songPlayer.following && songPlayer.snapshot().state === 'complete') startFollow();
  else songPlayer.play();
  focusPresentation();
});
get('follow-toggle').addEventListener('click', () => {
  if (!selectedSong) return;
  if (songPlayer.following) {
    songPlayer.stop();
    rhythmGame.stop();
    songPlayer.play();
    get('follow-toggle').setAttribute('aria-pressed', 'false');
    cinematicInterrupted = false;
    syncCinematicCamera();
  } else {
    songPlayer.stop();
    rhythmGame.stop();
    startFollow();
    if (matchMedia('(max-width: 560px)').matches) setScoreCollapsed(true);
    get('follow-toggle').setAttribute('aria-pressed', 'true');
  }
  get('score-complete').hidden = true;
  focusPresentation();
});
get('score-replay').addEventListener('click', () => {
  get('score-complete').hidden = true;
  if (!selectedSong) return;
  cinematicInterrupted = false;
  syncCinematicCamera();
  if (lastCompleteMode === 'follow') startFollow();
  else songPlayer.play();
  focusPresentation();
});
let lastCompleteMode: 'demo' | 'follow' = 'demo';

bus.on('rhythmSnapshot', snapshot => {
  get('rhythm-hud').hidden = !snapshot.active || !songPlayer.following;
  get('rhythm-combo').textContent = snapshot.combo > 0 ? `Combo × ${snapshot.combo}` : '';
});
bus.on('rhythmJudge', event => {
  const label = get('rhythm-judge');
  label.textContent = event.result;
  label.classList.toggle('is-miss', event.result === 'Miss');
  label.classList.remove('is-visible');
  void label.offsetWidth;
  label.classList.add('is-visible');
});
bus.on('transport', event => {
  syncCinematicCamera();
  if (!selectedSong || !isScoreMode()) return;
  const seconds = event.beat * (60 / selectedSong.bpm);
  noteBar.update(seconds);
  if (event.state === 'pause') {
    setBilingualText(get('score-status'), '已暂停', 'Paused');
  } else if (songPlayer.following) {
    setBilingualText(get('score-status'), '跟弹', 'Follow');
    setBilingualText(get('score-hint'), '跟随示范节奏，在下落时弹奏青绿色音符；可以稍提前。', 'Play the teal notes as they fall, in time with the demo. You may play slightly early.');
    setBilingualText(get('follow-toggle'), '重新示范', 'Replay demo');
  } else if (event.state === 'play') {
    setBilingualText(get('score-status'), '示范', 'Demo');
    if (importNotice) setBilingualText(get('score-hint'), importNotice, importNoticeEn);
    else setBilingualText(get('score-hint'), '听完示范后，选择「跟弹」，在下落时弹奏青绿色音符。', 'Listen to the demo, then select Follow and play the teal notes as they fall.');
    setBilingualText(get('follow-toggle'), '跟弹', 'Follow');
  } else {
    setBilingualText(get('score-status'), '示范结束', 'Demo complete');
  }
  get('play-toggle').textContent = event.state === 'play' ? '❚❚' : '▶';
  get('play-toggle').setAttribute('aria-pressed', String(event.state === 'play'));
  get('follow-toggle').setAttribute('aria-pressed', String(songPlayer.following));
  setBilingualAria(get('play-toggle'), songPlayer.following
    ? (event.state === 'play' ? '暂停跟弹播放' : '继续跟弹播放')
    : (event.state === 'play' ? '暂停示范播放' : '播放示范'),
  songPlayer.following
    ? (event.state === 'play' ? 'Pause Follow' : 'Resume Follow')
    : (event.state === 'play' ? 'Pause demo playback' : 'Play demo'));
});

bus.on('songLoaded', song => {
  setSongTitle(get('score-title'), song.id, song.title);
  syncTempoControls(song.bpm);
});

bus.on('songComplete', ({ mode }) => {
  cinematicInterrupted = false;
  syncCinematicCamera();
  lastCompleteMode = mode;
  if (mode === 'follow') {
    rhythmGame.finish();
    const result = rhythmGame.snapshot();
    setBilingualText(get('score-status'), '完成', 'Complete');
    setBilingualText(get('score-hint'), '完成。可以再来一次，或回到曲库。', 'Complete. Play again or return to the library.');
    get('result-grade').textContent = result.grade;
    get('result-accuracy').textContent = `${result.accuracy.toFixed(1)}%`;
    get('result-max-combo').textContent = String(result.maxCombo);
    get('score-complete').hidden = false;
    get('score-replay').focus({ preventScroll: true });
    setBilingualText(get('follow-toggle'), '再来一次', 'Play again');
  } else {
    setBilingualText(get('score-status'), '示范结束', 'Demo complete');
    setBilingualText(get('score-hint'), '听完示范后，选择「跟弹」，在下落时弹奏青绿色音符。', 'Listen to the demo, then select Follow and play the teal notes as they fall.');
    get('play-toggle').textContent = '▶';
  }
});

function renderFlow(state: FlowSnapshot): void {
  document.body.dataset.flow = state.phase;
  syncThemeSwitcherVisibility(state);
  syncOnboarding(state);
  const inRoom = state.phase === 'room';
  const inScore = inRoom && state.mode === 'score';
  audio.setBackgroundMusic(bgmOn, true);
  get('camera-toggle').hidden = !inRoom || state.view !== '3d' || state.scene !== 'ready';
  if (inScore) setBilingualText(get('mode-title'), '识谱听曲', 'Music Study');
  else setBilingualText(get('mode-title'), '自由弹奏', 'Free Play');
  get('score-library').hidden = !inScore || scoreState !== 'library';
  get('score-study').hidden = !inScore || scoreState !== 'study';
  if (!inScore) {
    get('score-complete').hidden = true;
    get('play-status').hidden = false;
    if (inRoom) hideScorePanels();
  } else {
    get('play-status').hidden = scoreState === 'library';
    if (scoreState === 'library') void loadLibrary();
  }
  get('loading-panel').hidden = state.phase !== 'loading' && state.scene !== 'loading';
  sceneHost.classList.toggle('is-loading', state.scene !== 'ready');
  sceneHost.setAttribute('aria-hidden', String(state.scene !== 'ready'));
  updateLoadingProgress(state.modelProgress);
  get('intro-panel').hidden = !['intro', 'audio-loading', 'audio-error'].includes(state.phase);
  get('start-wrap').hidden = !['intro', 'audio-loading', 'audio-error'].includes(state.phase);
  get('opening-fallback').hidden = state.scene !== 'error';
  if (state.sceneError) setBilingualText(get('opening-fallback'), '3D 舞台无法载入，仍可进入平面钢琴继续弹奏。', 'The 3D stage couldn’t load. The flat piano is still available.');
  get('return-menu').hidden = !inRoom;
  get('view-switch').hidden = !inRoom;
  get<HTMLButtonElement>('view-3d').disabled = state.scene !== 'ready';
  if (state.scene === 'ready') setBilingualText(get('model-load-message'), '舞台已就绪', 'Stage ready');
  else setBilingualText(get('model-load-message'), '舞台载入中', 'Loading stage');
  setMenuVisible(state.phase === 'menu' && isCurtainOpen());
  get('menu-message').textContent = '';
  clearBilingualText(get('menu-message'));
  const start = get<HTMLButtonElement>('start-button');
  start.disabled = state.phase !== 'intro';
  if (state.phase === 'audio-loading') setBilingualText(start, '采样载入中', 'Loading samples');
  else if (state.phase === 'audio-error') setBilingualText(start, '采样加载失败', 'Couldn’t load samples');
  else setBilingualText(start, '点击或按任意键进入', 'Click or press any key to enter');
  if (state.phase === 'audio-error') setBilingualText(get('intro-audio-message'), '钢琴采样加载失败，播放已停止；请刷新页面重试。', 'Couldn’t load the piano samples. Playback has stopped; please reload to try again.');
  else if (state.phase === 'audio-loading') setBilingualText(get('intro-audio-message'), '正在解码真实钢琴采样', 'Decoding real piano samples');
  else setBilingualText(get('intro-audio-message'), '点击进入以启用声音', 'Click to enable sound');
  get('intro-panel').setAttribute('aria-busy', String(state.phase === 'audio-loading'));
  bus.emit('lighting', 1);
  bus.emit('homePresenting', state.phase !== 'room');
  syncCinematicCamera();

  if (state.scene === 'error' && !wasSceneError) {
    wasSceneError = true;
    transition.immediate('flat');
    displayView('flat');
    bus.emit('sceneVisible', false);
    keyBindings?.dispose();
    scene?.dispose();
  }

  if (lastPhase === state.phase) return;
  const previous = lastPhase;
  lastPhase = state.phase;
  if (inRoom) {
    clearHudTimer();
    playHud.dataset.ready = 'true';
    bus.emit('inputEnabled', true);
    bus.emit('curtain', { open: true, duration: 6400 });
    bus.emit('spotlightFocus', { focused: true, duration: 1200 });
    bus.emit('cameraMove', { preset: 'play', duration: 1800, id: ++sceneCameraRequest });
    const target: Presentation = state.scene === 'ready' ? state.view : 'flat';
    transition.immediate(target);
    if (state.scene !== 'ready') displayView('flat');
    if (state.mode === 'score') {
      scoreState = 'library';
      songPlayer.stop();
    rhythmGame.stop();
      noteBar.clear();
      get('score-study').hidden = true;
      get('score-complete').hidden = true;
      get('score-library').hidden = false;
      get('play-status').hidden = true;
      void loadLibrary();
    } else {
      hideScorePanels();
      get('play-status').hidden = false;
    }
    get('piano-hint').hidden = state.mode !== 'free' || readFirstHint() || !onboardingSeen;
    scheduleHud();
    focusPresentation();
  } else {
    closeQuickTips();
    if (cameraDialog.open) cameraDialog.close();
    if (menuRevealTimer) { clearTimeout(menuRevealTimer); menuRevealTimer = undefined; }
    playHud.dataset.ready = 'false';
    clearHudTimer();
    hideScorePanels();
    if (recorder.snapshot().phase !== 'idle') recorder.cancel(true);
    bus.emit('inputEnabled', false);
    if (state.phase === 'loading') {
      transition.immediate('flat');
      bus.emit('sceneVisible', state.scene !== 'error');
      bus.emit('curtain', { open: false, duration: 0 });
      bus.emit('camera', 'menu');
    } else if (state.phase === 'intro') {
      bus.emit('sceneVisible', state.scene !== 'error');
      bus.emit('curtain', { open: false, duration: 0 });
      bus.emit('camera', 'menu');
      bus.emit('spotlightFocus', { focused: false, duration: 0 });
    } else if (state.phase === 'audio-loading') {
      bus.emit('curtain', { open: true, duration: 6400 });
      bus.emit('camera', 'orbit');
    } else if (state.phase === 'audio-error') {
      // 保留开场错误信息；不进入菜单。
    } else if (state.phase === 'menu') {
      transition.immediate('3d');
      bus.emit('sceneVisible', state.scene !== 'error');
      if (previous === 'audio-loading') {
        bus.emit('camera', 'orbit');
        revealMenuWhenOpen();
      } else {
        bus.emit('curtain', { open: true, duration: 0 });
        bus.emit('spotlightFocus', { focused: false, duration: 1200 });
        bus.emit('cameraMove', { preset: 'menu', duration: 1400, id: ++sceneCameraRequest });
        setMenuVisible(true);
        focusFlow();
      }
    }
    if (state.phase === 'audio-loading' || state.phase === 'audio-error') {
      get('intro-audio-message').focus({ preventScroll: true });
    }
  }
}

flow.onChange(renderFlow);
bus.emit('state', input.snapshot());
syncSound();
syncBgm();

// Read-only local diagnostics are removed from production builds.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('qa')) {
  let lastQaMidi: number | undefined;
  Object.defineProperty(window, '__pianoQA', { value: {
    snapshot: () => ({ input: input.snapshot(), audio: audio.snapshot(), mappingCount: KEYBOARD_MAP.length,
      presentation, flow: flow.snapshot(), transition: transition.snapshot(), scene: scene?.snapshot(),
      mobile: { blocked: mobileExperience.blocked, mobile: mobileExperience.mobile, fullscreen: Boolean(document.fullscreenElement), fullscreenSupported: document.fullscreenEnabled },
      onboarding: { seen: onboardingSeen, playVisible: !get('onboarding-play').hidden, cameraVisible: !get('onboarding-camera').hidden },
      keyLabels: keyBindings?.snapshot(), player: songPlayer.snapshot(), rhythm: rhythmGame.snapshot(), flatNotes: flatFallingNotes.snapshot(), recording: recorder.snapshot(), cinematic: { enabled: cinematicCameraOn, interrupted: cinematicInterrupted } }),
    setSustain: (value: boolean) => input.setSustain(value),
    pressNote: (midi: number) => { lastQaMidi = midi; input.press(`qa:${midi}`, midi, 'keyboard'); },
    releaseNote: (midi = lastQaMidi) => { if (midi !== undefined) input.release(`qa:${midi}`); },
    nextHold: () => {
      const time = songPlayer.snapshot().time;
      const note = songPlayer.current?.notes.find(item => item.time > time && item.duration >= 0.45);
      return note ? { midi: note.midi, time: note.time, duration: note.duration } : null;
    },
    upcomingNotes: (count = 16) => {
      const time = songPlayer.snapshot().time;
      return songPlayer.current?.notes.filter(item => item.time >= time - 0.18).slice(0, count)
        .map(item => ({ midi: item.midi, time: item.time, duration: item.duration })) ?? [];
    },
    seekFollow: (seconds: number) => songPlayer.seekTo(seconds),
    tapNote: (midi = 60) => {
      const event = { midi, velocity: 0.8, source: 'keyboard' as const, time: performance.now() };
      audio.noteOn(event);
      setTimeout(() => audio.noteOff(event), 100);
    },
    dismissOnboarding: () => dismissOnboarding(),
    sustainPedalScreen: () => scene?.sustainPedalScreen(),
    sustainPedalLabelScreen: () => scene?.sustainPedalLabelScreen(),
    keyScreen: (midi: number) => scene?.keyScreen(midi),
    keyLabelScreen: (midi: number) => scene?.keyLabelScreen(midi),
    flatKeyRect: (midi: number) => piano.keyRect(midi),
    modelComposition: () => scene?.modelComposition(),
    cinematicClearance: () => scene?.cinematicClearance(),
    benchClearance: () => scene?.benchClearance(),
    modelGeometry: () => scene?.modelGeometry(),
    diagnostics: () => scene?.diagnostics(),
    auditOrbitClearance: (samples?: number) => scene?.auditOrbitClearance(samples),
    setPostEffect: (effect: 'ao' | 'bloom' | 'grade' | 'smaa' | 'dof', enabled: boolean) => scene?.setPostEffect(effect, enabled),
    setQuality: (quality: 'high' | 'medium' | 'low') => bus.emit('quality', quality),
    setStageLightLevel: (level: number) => bus.emit('lighting', level),
    setCameraFocus: (settings: CameraFocusSettings) => setCameraFocus(settings),
    setLighting: (settings: StageLightingSettings) => setLighting(settings),
    setSceneTheme: (theme: SceneThemeId) => setSceneTheme(theme),
    setCamera: (preset: string) => bus.emit('camera', preset as 'menu' | 'play' | 'top' | 'orbit'),
    setCameraAxis: (axis: 'x' | 'y' | 'z', value: number) => scene?.setCameraAxis(axis, value),
    setCameraTargetAxis: (axis: 'x' | 'y' | 'z', value: number) => scene?.setCameraTargetAxis(axis, value),
    seekCinematic: (seconds: number) => scene?.seekCinematic(seconds),
  } });
}

// The real model is loaded before Enter; all audio decoding remains behind the explicit gesture.
void (async () => {
  try {
    const { Scene3D } = await import('./views/scene3d');
    scene = new Scene3D(sceneHost, bus, {
      press: (id, midi) => input.press(id, midi, 'mouse'),
      release: id => input.release(id),
      sustain: (id, down) => input.setSustainSource(id, down),
      now: () => audio.currentTime,
    });
    bus.emit('cameraFocus', cameraFocus);
    bus.emit('lightingSettings', lighting);
    bus.emit('sceneTheme', sceneTheme);
    bus.emit('quality', sceneQuality);
    keyBindings = new KeyBindings3D(
      sceneHost,
      bus,
      midi => scene?.keyLabelScreen(midi) ?? null,
      () => scene?.sustainPedalLabelScreen() ?? null,
    );
    bus.emit('labels', labelsOn);
    bus.emit('camera', 'menu');
    bus.emit('lighting', 1);
    bus.emit('state', input.snapshot());
    await scene.load();
  } catch (error) {
    keyBindings?.dispose();
    scene?.dispose();
    bus.emit('sceneStatus', { status: 'error', progress: 0, error: `${error instanceof Error ? error.message : String(error)}。3D 暂不可用，仍可进入平面琴房。` });
  }
})();

import type { SongData, SongNote } from './songTypes';
import type { CameraFocusSettings } from '../views/cameraFocus';
import type { StageLightingSettings } from '../scene/lighting';
import type { SceneThemeId } from '../scene/themes';
import type { ReverbMode } from './reverb';

export type NoteSource = 'keyboard' | 'mouse' | 'midi' | 'autoplay';
export type RecordingPhase = 'idle' | 'recording' | 'replaying';
export interface RecordingState { phase: RecordingPhase; eventCount: number; noteCount: number; duration: number; elapsed: number }
export type RhythmGrade = 'S' | 'A' | 'B' | 'C';
export interface RhythmSnapshot {
  active: boolean;
  combo: number;
  maxCombo: number;
  accuracy: number;
  grade: RhythmGrade;
  perfect: number;
  miss: number;
  judged: number;
}
export interface RhythmJudge {
  index: number;
  midi: number;
  result: 'Perfect' | 'Miss';
  phase: 'head' | 'hold';
  errorMs: number;
}
export interface NoteEvent { midi: number; velocity: number; source: NoteSource; time: number; audioTime?: number }
export interface ScoreTimeline { song: SongData; notes: SongNote[]; mode: 'demo' | 'follow'; origin: number; offset: number; speed: number; active: boolean; revision: number }
export interface PianoState {
  baseMidi: number;
  active: number[];
  sustain: boolean;
  enabled: boolean;
}
export interface Events {
  noteOn: NoteEvent;
  noteAttack: NoteEvent;
  noteOff: NoteEvent;
  noteCut: NoteEvent;
  sustain: boolean;
  panic: undefined;
  expect: number[];
  judge: { midi: number; correct: boolean };
  rhythmSnapshot: RhythmSnapshot;
  rhythmJudge: RhythmJudge;
  transport: { state: 'play' | 'pause' | 'stop'; beat: number };
  songLoaded: { id: string; title: string; bpm: number };
  songComplete: { mode: 'demo' | 'follow' };
  scoreTimeline: ScoreTimeline;
  state: PianoState;
  inputEnabled: boolean;
  octave: number;
  labels: boolean;
  volume: number;
  reverb: ReverbMode;
  view: 'flat' | '3d';
  camera: 'orbit' | 'menu' | 'play' | 'top';
  cameraMove: { preset: 'menu' | 'play' | 'top'; duration: number; id: number };
  cameraSettled: { id: number };
  cameraCancel: { id: number };
  cameraCancelled: { id: number };
  cameraControls: boolean;
  cinematicCamera: { active: boolean; paused: boolean };
  cameraFocus: CameraFocusSettings;
  cinematicState: { active: boolean; paused: boolean; phase: string; group: number; shot: number; blackout: boolean };
  cinematicTakeover: undefined;
  bgm: boolean;
  motion: boolean;
  sceneVisible: boolean;
  presentationBusy: boolean;
  homePresenting: boolean;
  lighting: number;
  lightingSettings: StageLightingSettings;
  sceneTheme: SceneThemeId;
  recordingState: RecordingState;
  quality: 'auto' | 'high' | 'medium' | 'low';
  qualityState: { mode: 'auto' | 'manual'; quality: 'high' | 'medium' | 'low'; averageFrameMs?: number; frames: number };
  curtain: { open: boolean; duration: number };
  spotlightFocus: { focused: boolean; duration: number };
  chair: boolean;
  sceneStatus: { status: 'loading' | 'ready' | 'error'; progress: number; error?: string };
  audioStatus: { status: 'idle' | 'loading' | 'ready' | 'error'; loaded: number; total: number; error?: string };
}
export class EventBus {
  private listeners = new Map<keyof Events, Set<(payload: never) => void>>();
  on<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): () => void {
    let handlers = this.listeners.get(event);
    if (!handlers) { handlers = new Set(); this.listeners.set(event, handlers); }
    handlers.add(handler as (payload: never) => void);
    return () => handlers.delete(handler as (payload: never) => void);
  }
  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    this.listeners.get(event)?.forEach(handler => handler(payload as never));
  }
}
export const bus = new EventBus();
export const midiName = (midi: number): string =>
  ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][midi % 12] + (Math.floor(midi / 12) - 1);

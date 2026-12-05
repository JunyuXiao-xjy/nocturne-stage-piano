export type SongDifficulty = '简单' | '中等' | '较难' | '待定';

export interface SongNote {
  midi: number;
  /** 从曲首开始的秒数，1× 速度。 */
  time: number;
  /** 秒数，1× 速度。 */
  duration: number;
  velocity: number;
}

export interface SongData {
  id: string;
  title: string;
  artist: string;
  arranger?: string;
  file?: string;
  builtin?: boolean;
  bpm: number;
  timeSignature: [number, number];
  duration: number;
  notes: SongNote[];
  difficulty: SongDifficulty;
}

export interface LibraryEntry {
  id: string;
  title: string;
  artist: string;
  arranger?: string;
  file: string;
  builtin?: boolean;
  initialBpm?: number;
}

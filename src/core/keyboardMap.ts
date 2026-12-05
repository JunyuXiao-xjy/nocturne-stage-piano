export const MIN_MIDI = 24;
export const MAX_MIDI = 108;
export const MIN_BASE = MIN_MIDI;
export const MAX_BASE = 96;

export interface KeyboardMapping {
  code: string;
  offset: number;
  row: 0 | 1;
  label: string;
}

export const KEYBOARD_MAP: KeyboardMapping[] = [
  { code: 'KeyZ', offset: 0, row: 0, label: 'Z' },
  { code: 'KeyS', offset: 1, row: 0, label: 'S' },
  { code: 'KeyX', offset: 2, row: 0, label: 'X' },
  { code: 'KeyD', offset: 3, row: 0, label: 'D' },
  { code: 'KeyC', offset: 4, row: 0, label: 'C' },
  { code: 'KeyV', offset: 5, row: 0, label: 'V' },
  { code: 'KeyG', offset: 6, row: 0, label: 'G' },
  { code: 'KeyB', offset: 7, row: 0, label: 'B' },
  { code: 'KeyH', offset: 8, row: 0, label: 'H' },
  { code: 'KeyN', offset: 9, row: 0, label: 'N' },
  { code: 'KeyJ', offset: 10, row: 0, label: 'J' },
  { code: 'KeyM', offset: 11, row: 0, label: 'M' },
  { code: 'Comma', offset: 12, row: 0, label: ',' },
  { code: 'KeyL', offset: 13, row: 0, label: 'L' },
  { code: 'Period', offset: 14, row: 0, label: '.' },
  { code: 'Semicolon', offset: 15, row: 0, label: ';' },
  { code: 'Slash', offset: 16, row: 0, label: '/' },
  { code: 'KeyQ', offset: 0, row: 1, label: 'Q' },
  { code: 'Digit2', offset: 1, row: 1, label: '2' },
  { code: 'KeyW', offset: 2, row: 1, label: 'W' },
  { code: 'Digit3', offset: 3, row: 1, label: '3' },
  { code: 'KeyE', offset: 4, row: 1, label: 'E' },
  { code: 'KeyR', offset: 5, row: 1, label: 'R' },
  { code: 'Digit5', offset: 6, row: 1, label: '5' },
  { code: 'KeyT', offset: 7, row: 1, label: 'T' },
  { code: 'Digit6', offset: 8, row: 1, label: '6' },
  { code: 'KeyY', offset: 9, row: 1, label: 'Y' },
  { code: 'Digit7', offset: 10, row: 1, label: '7' },
  { code: 'KeyU', offset: 11, row: 1, label: 'U' },
  { code: 'KeyI', offset: 12, row: 1, label: 'I' },
  { code: 'Digit9', offset: 13, row: 1, label: '9' },
  { code: 'KeyO', offset: 14, row: 1, label: 'O' },
  { code: 'Digit0', offset: 15, row: 1, label: '0' },
  { code: 'KeyP', offset: 16, row: 1, label: 'P' },
];

export function labelsForMidi(midi: number, baseMidi: number): string[] {
  return KEYBOARD_MAP
    .filter(key => baseMidi + key.row * 12 + key.offset === midi)
    .map(key => key.label);
}

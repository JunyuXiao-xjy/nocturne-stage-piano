export const sampleMap: Record<string, string> = { A0: 'A0.mp3', C8: 'C8.mp3' };
for (let octave = 1; octave <= 7; octave++) {
  for (const [note, fileNote] of [['C', 'C'], ['D#', 'Ds'], ['F#', 'Fs'], ['A', 'A']]) {
    sampleMap[note + octave] = `${fileNote}${octave}.mp3`;
  }
}

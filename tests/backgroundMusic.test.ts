import { describe, expect, it } from 'vitest';
import { BGM_TRACK_URLS } from '../src/core/backgroundMusic';

describe('scene BGM URLs', () => {
  it('maps every scene to a distinct local audio file', () => {
    expect(BGM_TRACK_URLS).toEqual({
      classical: 'audio/bgm/clair-de-lune.mp3',
      sunset: 'audio/bgm/sunset-mozart-k331.mp3',
      cyberpunk: 'audio/bgm/cyberpunk-electronic-synth.mp3',
    });
    expect(new Set(Object.values(BGM_TRACK_URLS)).size).toBe(3);
    expect(Object.values(BGM_TRACK_URLS).every(url => /^audio\/bgm\/[a-z0-9-]+\.(wav|mp3)$/.test(url))).toBe(true);
  });
});

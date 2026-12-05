// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus, type NoteEvent, type PianoState } from '../src/core/events';
import { InputController } from '../src/core/input';
import { KEYBOARD_MAP, labelsForMidi, MAX_BASE, MIN_BASE } from '../src/core/keyboardMap';

function keyEvent(code: string, overrides: Record<string, unknown> = {}): KeyboardEvent {
  return {
    code,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    preventDefault: vi.fn(),
    ...overrides,
  } as unknown as KeyboardEvent;
}

function setup(enabled = true) {
  const bus = new EventBus();
  const input = new InputController(bus);
  const noteOn: NoteEvent[] = [];
  const noteOff: NoteEvent[] = [];
  const sustain: boolean[] = [];
  const states: PianoState[] = [];
  bus.on('noteOn', note => noteOn.push(note));
  bus.on('noteOff', note => noteOff.push(note));
  bus.on('sustain', value => sustain.push(value));
  bus.on('state', state => states.push(state));
  if (enabled) input.setEnabled(true);
  return { bus, input, noteOn, noteOff, sustain, states };
}

afterEach(() => vi.unstubAllGlobals());

describe('双排键盘映射', () => {
  it('逐项保留两排的指定物理键、标签和 0..16 偏移', () => {
    const lowerCodes = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM', 'Comma', 'KeyL', 'Period', 'Semicolon', 'Slash'];
    const upperCodes = ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU', 'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'];
    const lowerLabels = ['Z', 'S', 'X', 'D', 'C', 'V', 'G', 'B', 'H', 'N', 'J', 'M', ',', 'L', '.', ';', '/'];
    const upperLabels = ['Q', '2', 'W', '3', 'E', 'R', '5', 'T', '6', 'Y', '7', 'U', 'I', '9', 'O', '0', 'P'];
    expect(KEYBOARD_MAP).toEqual([
      ...lowerCodes.map((code, offset) => ({ code, offset, row: 0, label: lowerLabels[offset] })),
      ...upperCodes.map((code, offset) => ({ code, offset, row: 1, label: upperLabels[offset] })),
    ]);
  });

  it('重叠区域返回所有标签，上排比下排高十二个半音', () => {
    expect(labelsForMidi(48, 48)).toEqual(['Z']);
    expect(labelsForMidi(60, 48)).toEqual([',', 'Q']);
    expect(labelsForMidi(61, 48)).toEqual(['L', '2']);
    expect(labelsForMidi(62, 48)).toEqual(['.', 'W']);
    expect(labelsForMidi(63, 48)).toEqual([';', '3']);
    expect(labelsForMidi(64, 48)).toEqual(['/', 'E']);
    expect(labelsForMidi(76, 48)).toEqual(['P']);
    expect(labelsForMidi(47, 48)).toEqual([]);
    expect(labelsForMidi(77, 48)).toEqual([]);
    expect(MIN_BASE).toBe(24);
    expect(MAX_BASE).toBe(96);
    expect(labelsForMidi(108, MAX_BASE)).toEqual([',', 'Q']);
  });
});

describe('输入控制器', () => {
  it('默认基音为 48，输入关闭且无活动音或延音', () => {
    const { input, noteOn, states } = setup(false);
    expect(input.snapshot()).toEqual({ baseMidi: 48, active: [], sustain: false, enabled: false });
    for (const code of ['KeyZ', 'ArrowRight', 'Space']) {
      const event = keyEvent(code);
      input.handleKeyDown(event);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    input.press('pointer:1', 60, 'mouse');
    expect(noteOn).toEqual([]);
    expect(states).toEqual([]);
  });

  it.each(KEYBOARD_MAP)('物理键 $code 发出正确音高并在松开时结束', key => {
    const { input, noteOn, noteOff } = setup();
    const down = keyEvent(key.code);
    const up = keyEvent(key.code);
    input.handleKeyDown(down);
    const midi = 48 + key.row * 12 + key.offset;
    expect(noteOn).toHaveLength(1);
    expect(noteOn[0]).toMatchObject({ midi, velocity: 0.8, source: 'keyboard' });
    expect(Number.isFinite(noteOn[0].time)).toBe(true);
    expect(input.snapshot().active).toEqual([midi]);
    input.handleKeyUp(up);
    expect(noteOff).toHaveLength(1);
    expect(noteOff[0]).toMatchObject({ midi, velocity: 0.8, source: 'keyboard' });
    expect(Number.isFinite(noteOff[0].time)).toBe(true);
    expect(input.snapshot().active).toEqual([]);
    expect(down.preventDefault).toHaveBeenCalledOnce();
    expect(up.preventDefault).toHaveBeenCalledOnce();
  });

  it('两枚重叠物理键只产生一次 noteOn，最后持有者松开才产生 noteOff', () => {
    const { input, noteOn, noteOff } = setup();
    input.handleKeyDown(keyEvent('Comma'));
    input.handleKeyDown(keyEvent('KeyQ'));
    expect(noteOn.map(note => note.midi)).toEqual([60]);
    input.handleKeyUp(keyEvent('Comma'));
    expect(noteOff).toEqual([]);
    expect(input.snapshot().active).toEqual([60]);
    input.handleKeyUp(keyEvent('KeyQ'));
    expect(noteOff.map(note => note.midi)).toEqual([60]);
  });

  it('键盘与多个指针共享音高，按持有者聚合并保留来源和力度', () => {
    const { input, noteOn, noteOff } = setup();
    input.handleKeyDown(keyEvent('KeyZ'));
    input.press('pointer:1', 48, 'mouse', 0.4);
    input.press('pointer:2', 48, 'mouse', 0.6);
    expect(noteOn).toHaveLength(1);
    input.handleKeyUp(keyEvent('KeyZ'));
    input.release('pointer:1');
    expect(noteOff).toEqual([]);
    input.release('pointer:2');
    expect(noteOff).toHaveLength(1);
    expect(noteOff[0]).toMatchObject({ midi: 48, source: 'mouse', velocity: 0.6 });
    expect(input.snapshot().active).toEqual([]);
  });

  it('同一个持有者不能重复触发或被改写，释放未知持有者无副作用', () => {
    const { input, noteOn, noteOff, states } = setup();
    input.press('pointer:1', 60, 'mouse');
    input.press('pointer:1', 72, 'mouse');
    input.release('unknown');
    expect(noteOn.map(note => note.midi)).toEqual([60]);
    expect(states).toHaveLength(2);
    input.release('pointer:1');
    input.release('pointer:1');
    expect(noteOff.map(note => note.midi)).toEqual([60]);
  });

  it('按住音符时切换八度不改写原 MIDI，新的重叠键仍共享持有计数', () => {
    const { bus, input, noteOn, noteOff } = setup();
    input.handleKeyDown(keyEvent('KeyZ'));
    bus.emit('octave', 36);
    input.handleKeyDown(keyEvent('KeyQ'));
    expect(input.snapshot()).toMatchObject({ baseMidi: 36, active: [48] });
    expect(noteOn.map(note => note.midi)).toEqual([48]);
    input.handleKeyUp(keyEvent('KeyZ'));
    expect(noteOff).toEqual([]);
    input.handleKeyUp(keyEvent('KeyQ'));
    expect(noteOff.map(note => note.midi)).toEqual([48]);
    input.handleKeyDown(keyEvent('KeyZ'));
    expect(noteOn.map(note => note.midi)).toEqual([48, 36]);
  });

  it('重复键事件完全忽略，非 repeat 的重复按下也不会重复发声', () => {
    const { input, noteOn } = setup();
    const firstRepeat = keyEvent('KeyZ', { repeat: true });
    input.handleKeyDown(firstRepeat);
    expect(firstRepeat.preventDefault).not.toHaveBeenCalled();
    expect(noteOn).toEqual([]);
    input.handleKeyDown(keyEvent('KeyZ'));
    input.handleKeyDown(keyEvent('KeyZ'));
    for (const code of ['KeyZ', 'ArrowRight', 'Space']) {
      const repeated = keyEvent(code, { repeat: true });
      input.handleKeyDown(repeated);
      expect(repeated.preventDefault).not.toHaveBeenCalled();
    }
    expect(noteOn).toHaveLength(1);
    expect(input.snapshot()).toMatchObject({ baseMidi: 48, sustain: false });
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'])('%s 组合键透传，包括八度和延音键', modifier => {
    const { input, noteOn } = setup();
    for (const code of ['KeyZ', 'ArrowRight', 'Space']) {
      const event = keyEvent(code, { [modifier]: true });
      input.handleKeyDown(event);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(noteOn).toEqual([]);
    expect(input.snapshot()).toMatchObject({ baseMidi: 48, sustain: false });
  });

  it('Shift 不阻止使用物理键码演奏，未映射键不会被拦截', () => {
    const { input, noteOn } = setup();
    input.handleKeyDown(keyEvent('KeyZ', { shiftKey: true }));
    expect(noteOn.map(note => note.midi)).toEqual([48]);
    const unknown = keyEvent('Escape');
    input.handleKeyDown(unknown);
    input.handleKeyUp(unknown);
    expect(unknown.preventDefault).not.toHaveBeenCalled();
  });

  it.each(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'BUTTON'])('不拦截 %s 控件，但已持有键的 keyup 必须释放', tagName => {
    const { input, noteOn, noteOff } = setup();
    const target = { tagName };
    for (const code of ['KeyZ', 'ArrowRight', 'Space']) {
      const event = keyEvent(code, { target });
      input.handleKeyDown(event);
      input.handleKeyUp(event);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(noteOn).toEqual([]);
    input.handleKeyDown(keyEvent('KeyZ'));
    const up = keyEvent('KeyZ', { target, ctrlKey: true });
    input.handleKeyUp(up);
    expect(noteOff.map(note => note.midi)).toEqual([48]);
    expect(up.preventDefault).toHaveBeenCalledOnce();
  });

  it('可编辑元素与按钮内部子元素不被拦截', () => {
    const { input, noteOn } = setup();
    for (const target of [
      { tagName: 'DIV', isContentEditable: true },
      { tagName: 'SPAN', closest: () => ({ tagName: 'BUTTON' }) },
    ]) {
      const event = keyEvent('KeyZ', { target });
      input.handleKeyDown(event);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(noteOn).toEqual([]);
  });

  it('左右箭头以十二半音移动，并限制在 C1..C7', () => {
    const { input } = setup();
    for (let i = 0; i < 5; i++) {
      const left = keyEvent('ArrowLeft');
      input.handleKeyDown(left);
      expect(left.preventDefault).toHaveBeenCalledOnce();
    }
    expect(input.snapshot().baseMidi).toBe(24);
    for (const midi of [36, 48, 60, 72, 84, 96, 96]) {
      input.handleKeyDown(keyEvent('ArrowRight'));
      expect(input.snapshot().baseMidi).toBe(midi);
    }
    input.handleKeyDown(keyEvent('KeyQ'));
    expect(input.snapshot().active).toEqual([108]);
    const beyondC8 = keyEvent('KeyP');
    input.handleKeyDown(beyondC8);
    expect(input.snapshot().active).toEqual([108]);
    expect(beyondC8.preventDefault).toHaveBeenCalledOnce();
    input.handleKeyUp(beyondC8);
    expect(beyondC8.preventDefault).toHaveBeenCalledTimes(2);
  });

  it.each([[21, 24], [24, 24], [40, 36], [47, 48], [55, 60], [61, 60], [70, 72], [84, 84], [108, 96]])('基音 %i 钳制到最近的 C 对齐值 %i', (midi, expected) => {
    const { input } = setup();
    input.setBaseMidi(midi);
    expect(input.snapshot().baseMidi).toBe(expected);
  });

  it('无效基音不污染状态，直接输入支持完整 C1..C8 范围并拒绝 A0..B0', () => {
    const { input, noteOn } = setup();
    for (const midi of [NaN, Infinity, -Infinity]) input.setBaseMidi(midi);
    expect(input.snapshot().baseMidi).toBe(48);
    for (const midi of [20, 21, 22, 23, 109, 60.5, NaN, Infinity]) input.press(`bad:${midi}`, midi, 'midi');
    input.press('lowest', 24, 'midi');
    input.press('high', 108, 'autoplay');
    expect(noteOn.map(note => note.midi)).toEqual([24, 108]);
  });

  it('Space 按住延音、松开关闭；焦点或修饰键改变不导致踏板卡住', () => {
    const { input, sustain, noteOff } = setup();
    input.handleKeyDown(keyEvent('Space'));
    input.handleKeyDown(keyEvent('Space'));
    expect(sustain).toEqual([true]);
    expect(input.snapshot().sustain).toBe(true);
    input.handleKeyDown(keyEvent('KeyZ'));
    input.handleKeyUp(keyEvent('KeyZ'));
    expect(noteOff.map(note => note.midi)).toEqual([48]);
    expect(input.snapshot()).toMatchObject({ active: [], sustain: true });
    const up = keyEvent('Space', { target: { tagName: 'INPUT' }, altKey: true });
    input.handleKeyUp(up);
    expect(sustain).toEqual([true, false]);
    expect(input.snapshot().sustain).toBe(false);
    expect(up.preventDefault).toHaveBeenCalledOnce();
  });

  it('Space 与鼠标踏板按来源聚合，任一来源释放不会取消另一来源', () => {
    const { input, sustain } = setup();
    input.handleKeyDown(keyEvent('Space'));
    input.setSustainSource('scene:7', true);
    input.handleKeyUp(keyEvent('Space'));
    expect(sustain).toEqual([true]);
    expect(input.snapshot().sustain).toBe(true);
    input.setSustainSource('scene:7', false);
    expect(sustain).toEqual([true, false]);
    expect(input.snapshot().sustain).toBe(false);

    input.handleKeyDown(keyEvent('Space'));
    input.setSustainSource('scene:8', true);
    input.releaseAll();
    input.setSustainSource('scene:8', false);
    input.handleKeyUp(keyEvent('Space'));
    expect(sustain).toEqual([true, false, true, false]);
    expect(input.snapshot().sustain).toBe(false);
  });

  it('releaseAll 每个 MIDI 只释放一次，而且延音已关闭时仍发出 false', () => {
    const { bus, input, noteOff, sustain } = setup();
    const panic = vi.fn();
    bus.on('panic', panic);
    input.press('a', 60, 'mouse');
    input.press('b', 60, 'mouse');
    input.press('c', 48, 'midi');
    input.handleKeyDown(keyEvent('Space'));
    input.releaseAll();
    expect(noteOff.map(note => note.midi).sort((a, b) => a - b)).toEqual([48, 60]);
    expect(input.snapshot()).toMatchObject({ active: [], sustain: false, enabled: true });
    input.releaseAll();
    expect(noteOff).toHaveLength(2);
    expect(sustain).toEqual([true, false, false]);
    expect(panic).not.toHaveBeenCalled();
  });

  it('panic 清空持有与延音，同时让音频订阅者清除待发声任务且不递归', () => {
    const { bus, input, noteOff, sustain } = setup();
    const pendingAudio = new Set<number>();
    const audioPanic = vi.fn(() => pendingAudio.clear());
    bus.on('noteOn', note => pendingAudio.add(note.midi));
    bus.on('panic', audioPanic);
    input.handleKeyDown(keyEvent('KeyZ'));
    input.press('pointer:1', 48, 'mouse');
    input.handleKeyDown(keyEvent('Space'));
    expect(pendingAudio.size).toBe(1);
    bus.emit('panic', undefined);
    expect(audioPanic).toHaveBeenCalledOnce();
    expect(pendingAudio.size).toBe(0);
    expect(noteOff.map(note => note.midi)).toEqual([48]);
    expect(input.snapshot()).toMatchObject({ active: [], sustain: false });
    input.handleKeyUp(keyEvent('KeyZ'));
    expect(noteOff).toHaveLength(1);
    bus.emit('panic', undefined);
    expect(audioPanic).toHaveBeenCalledTimes(2);
    expect(sustain).toEqual([true, false, false]);
  });

  it('总线关闭输入时释放音符和延音，之后的 keyup 不重复释放', () => {
    const { bus, input, noteOn, noteOff, sustain, states } = setup(false);
    bus.emit('inputEnabled', true);
    input.handleKeyDown(keyEvent('KeyZ'));
    input.handleKeyDown(keyEvent('Space'));
    bus.emit('inputEnabled', false);
    expect(input.snapshot()).toEqual({ baseMidi: 48, active: [], sustain: false, enabled: false });
    expect(states.at(-1)).toEqual(input.snapshot());
    expect(noteOff.map(note => note.midi)).toEqual([48]);
    expect(sustain).toEqual([true, false]);
    input.handleKeyUp(keyEvent('KeyZ', { target: { tagName: 'BUTTON' } }));
    input.press('new', 60, 'mouse');
    expect(noteOn).toHaveLength(1);
    expect(noteOff).toHaveLength(1);
  });

  it('state 覆盖每次变更，active 数值排序且快照不泄露内部状态', () => {
    const { input, states } = setup();
    input.setEnabled(true);
    input.setBaseMidi(48);
    expect(states).toHaveLength(1);
    input.press('high', 100, 'mouse');
    input.press('low', 36, 'midi');
    input.press('middle', 60, 'autoplay');
    expect(states.at(-1)?.active).toEqual([36, 60, 100]);
    const snapshot = input.snapshot();
    snapshot.active.push(108);
    snapshot.baseMidi = 72;
    expect(input.snapshot()).toMatchObject({ baseMidi: 48, active: [36, 60, 100] });
    expect(states[1].active).toEqual([100]);
    input.release('middle');
    expect(states.at(-1)?.active).toEqual([36, 100]);
    input.setBaseMidi(60);
    expect(states.at(-1)?.baseMidi).toBe(60);
    input.handleKeyDown(keyEvent('Space'));
    expect(states.at(-1)?.sustain).toBe(true);
    input.releaseAll();
    expect(states.at(-1)).toEqual(input.snapshot());
  });
});

describe('可选 DOM 连接', () => {
  it('无 DOM 时可连接，cleanup 幂等且解绑总线，重新连接恢复订阅', () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('document', undefined);
    const { bus, input, noteOff } = setup();
    const panic = vi.fn();
    bus.on('panic', panic);
    const cleanup = input.connect();
    expect(input.connect()).toBe(cleanup);
    input.press('a', 60, 'mouse');
    cleanup();
    cleanup();
    expect(noteOff.map(note => note.midi)).toEqual([60]);
    expect(panic).toHaveBeenCalledOnce();
    bus.emit('octave', 72);
    expect(input.snapshot().baseMidi).toBe(48);
    const reconnectCleanup = input.connect();
    bus.emit('octave', 72);
    expect(input.snapshot().baseMidi).toBe(72);
    reconnectCleanup();
  });

  it('用原生 EventTarget 验证 DOM 键盘、blur 与 hidden，无需 jsdom', () => {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    const { bus, input, noteOff, sustain } = setup();
    const audioPanic = vi.fn();
    bus.on('panic', audioPanic);
    const cleanup = input.connect();
    const down = Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyZ' });
    win.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(input.snapshot().active).toEqual([48]);
    win.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyZ' }));
    expect(noteOff.map(note => note.midi)).toEqual([48]);
    input.handleKeyDown(keyEvent('KeyQ'));
    input.handleKeyDown(keyEvent('Space'));
    win.dispatchEvent(new Event('blur'));
    expect(audioPanic).toHaveBeenCalledOnce();
    expect(input.snapshot()).toMatchObject({ active: [], sustain: false });
    input.press('pointer:1', 72, 'mouse');
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(input.snapshot().active).toEqual([72]);
    expect(audioPanic).toHaveBeenCalledOnce();
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(audioPanic).toHaveBeenCalledTimes(2);
    expect(input.snapshot()).toMatchObject({ active: [], sustain: false });
    expect(sustain).toEqual([true, false, false]);
    input.press('pointer:2', 76, 'mouse');
    cleanup();
    expect(input.snapshot().active).toEqual([]);
    expect(audioPanic).toHaveBeenCalledTimes(3);
    win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyZ' }));
    win.dispatchEvent(new Event('blur'));
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(input.snapshot().active).toEqual([]);
    expect(audioPanic).toHaveBeenCalledTimes(3);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CINEMATIC_BLACKOUT_MS,
  CINEMATIC_DURATION,
  CINEMATIC_GROUP_CUTS,
  CINEMATIC_GROUP_NAMES,
  CINEMATIC_RESTORE_MS,
  CINEMATIC_SHOTS,
  CinematicCameraController,
  type CinematicVector,
} from '../src/views/cinematicCamera';

const restore = { eye: [0.27, 3.3, 4.4] as CinematicVector, target: [0.27, 1.25, 0.28] as CinematicVector, fov: 40 };
const controllers: CinematicCameraController[] = [];
const makeController = () => {
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.01, 100);
  camera.position.fromArray(restore.eye);
  const controller = new CinematicCameraController(camera);
  controller.start(restore, restore.target);
  controllers.push(controller);
  return { camera, controller };
};
const advance = (controller: CinematicCameraController, seconds: number) => {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) controller.update(1 / 60);
};

beforeEach(() => { vi.spyOn(console, 'info').mockImplementation(() => undefined); });

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
  vi.restoreAllMocks();
});

describe('长短错落的十机位分镜', () => {
  it('严格使用四组镜长、切点与 64.8 秒循环', () => {
    expect(CINEMATIC_SHOTS).toHaveLength(10);
    expect(new Set(CINEMATIC_SHOTS.map(shot => shot.id)).size).toBe(10);
    expect(new Set(CINEMATIC_SHOTS.map(shot => shot.eye.join(','))).size).toBe(10);
    expect(CINEMATIC_GROUP_NAMES).toEqual(['开场与氛围', '细节与机械', '宏大与律动', '收尾与情绪']);
    expect(CINEMATIC_SHOTS.map(shot => shot.group)).toEqual([1, 1, 2, 2, 2, 3, 3, 3, 4, 4]);
    expect(CINEMATIC_SHOTS.map(shot => shot.duration)).toEqual([9, 3.5, 3, 6, 4, 10, 7, 4, 8, 10]);
    expect(CINEMATIC_GROUP_CUTS).toEqual([[0, 9], [12.6, 15.6, 21.6], [25.7, 35.7, 42.7], [46.8, 54.8]]);
    expect(CINEMATIC_DURATION).toBe(64.8);
    expect(CINEMATIC_BLACKOUT_MS).toBe(100);
  });

  it('中远景占多数，长镜头舒缓、短镜头干净利落', () => {
    expect(CINEMATIC_SHOTS.filter(shot => shot.fov >= 40)).toHaveLength(8);
    expect(CINEMATIC_SHOTS.filter(shot => shot.duration >= 6)).toHaveLength(6);
    expect(CINEMATIC_SHOTS.filter(shot => shot.duration <= 4)).toHaveLength(4);
    for (const shot of CINEMATIC_SHOTS) {
      expect(['power2.inOut', 'sine.inOut']).toContain(shot.ease);
      expect(shot.moveDuration).toBeGreaterThanOrEqual(2.7);
      expect(shot.moveDuration).toBeLessThanOrEqual(shot.duration);
      if (!shot.breath) expect(shot.eye).not.toEqual(shot.endEye);
    }
    expect(CINEMATIC_SHOTS[1].moveDuration / CINEMATIC_SHOTS[1].duration).toBeGreaterThan(0.85);
    expect(CINEMATIC_SHOTS[5].moveDuration / CINEMATIC_SHOTS[5].duration).toBeGreaterThan(0.9);
  });

  it('打印十组可调坐标、45°环绕与末镜呼吸参数', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const { controller } = makeController();
    expect(info).toHaveBeenCalledOnce();
    const table = info.mock.calls[0][1] as {
      position: number[]; lookAt: number[]; dof: { focusDistance: number; aperture: number; maxBlur: number };
      endDof: { focusDistance: number; aperture: number; maxBlur: number }; orbitDegrees?: number; breath?: { amplitude: number; frequency: number };
    }[];
    expect(table).toHaveLength(10);
    expect(table.map(item => item.position)).toEqual(CINEMATIC_SHOTS.map(shot => shot.eye));
    expect(table.map(item => item.lookAt)).toEqual(CINEMATIC_SHOTS.map(shot => shot.target));
    expect(table.map(item => item.dof)).toEqual(CINEMATIC_SHOTS.map(shot => ({ focusDistance: shot.focusDistance, aperture: shot.aperture, maxBlur: shot.maxBlur })));
    expect(table[1].endDof.focusDistance).toBe(CINEMATIC_SHOTS[1].endFocusDistance);
    expect(table[4].endDof.focusDistance).toBe(CINEMATIC_SHOTS[4].endFocusDistance);
    expect(table[6].orbitDegrees).toBeCloseTo(45, 6);
    expect(table[9].breath).toEqual({ amplitude: 0.015, frequency: 0.18 });
    expect(controller.snapshot().cameraCount).toBe(1);
  });
});

describe('十镜独立景深', () => {
  it('每镜都有合法对焦距离、光圈和最大模糊参数', () => {
    for (const shot of CINEMATIC_SHOTS) {
      expect(Number.isFinite(shot.focusDistance)).toBe(true);
      expect(shot.focusDistance).toBeGreaterThan(0);
      expect(shot.aperture).toBeGreaterThanOrEqual(0);
      expect(shot.maxBlur).toBeGreaterThanOrEqual(0);
      expect(shot.maxBlur).toBeLessThanOrEqual(0.02);
    }
    expect(CINEMATIC_SHOTS[0].aperture).toBeLessThan(0.0001);
    expect(CINEMATIC_SHOTS[5].aperture).toBeLessThan(0.0001);
    expect(CINEMATIC_SHOTS[2].aperture).toBeGreaterThan(CINEMATIC_SHOTS[0].aperture * 100);
    expect(CINEMATIC_SHOTS[7].maxBlur).toBeGreaterThan(CINEMATIC_SHOTS[6].maxBlur);
    expect(CINEMATIC_SHOTS[9].endAperture).toBeLessThan(CINEMATIC_SHOTS[9].aperture!);
  });

  it('硬切时同步切换三项景深，不在镜间混合', () => {
    const { controller } = makeController();
    for (const shot of CINEMATIC_SHOTS) {
      const groupShots = CINEMATIC_SHOTS.filter(item => item.group === shot.group);
      controller.seek(CINEMATIC_GROUP_CUTS[shot.group - 1][groupShots.indexOf(shot)]);
      expect(controller.snapshot().dof).toEqual({ focusDistance: shot.focusDistance, aperture: shot.aperture, maxBlur: shot.maxBlur });
    }
  });

  it('仅第九镜启用运动模糊，硬切到其他镜头时立即关闭', () => {
    const { controller } = makeController();
    expect(CINEMATIC_SHOTS.filter(shot => (shot.motionBlur ?? 0) > 0).map(shot => shot.id)).toEqual(['stage-right-drift']);
    controller.seek(46.8);
    expect(controller.snapshot().motionBlur).toBe(2.2);
    controller.seek(54.8);
    expect(controller.snapshot().motionBlur).toBe(0);
    controller.seek(64.8);
    expect(controller.snapshot().motionBlur).toBe(0);
  });

  it('第二镜随侧面平移从琴头非线性跟焦到琴尾', () => {
    const { controller } = makeController();
    const shot = CINEMATIC_SHOTS[1];
    controller.seek(9);
    const start = controller.snapshot().dof;
    controller.seek(10.5);
    const middle = controller.snapshot().dof;
    controller.seek(12);
    const end = controller.snapshot().dof;
    const eased = -(Math.cos(Math.PI * 0.5) - 1) / 2;
    expect(middle.focusDistance).toBeCloseTo(THREE.MathUtils.lerp(shot.focusDistance, shot.endFocusDistance!, eased), 5);
    expect(middle.focusDistance).toBeLessThan(start.focusDistance);
    expect(middle.focusDistance).toBeGreaterThan(end.focusDistance);
    expect(end.focusDistance).toBe(shot.endFocusDistance);
    expect(end.aperture).toBe(shot.aperture);
  });

  it('第五镜在拉远过程中把焦点从谱架平滑转移到键盘', () => {
    const { controller } = makeController();
    const shot = CINEMATIC_SHOTS[4];
    controller.seek(21.6);
    const rack = controller.snapshot().dof.focusDistance;
    controller.seek(23.4);
    const middle = controller.snapshot().dof.focusDistance;
    controller.seek(25.2);
    const keys = controller.snapshot().dof.focusDistance;
    expect(rack).toBe(shot.focusDistance);
    expect(middle).toBeCloseTo((rack + keys) / 2, 5);
    expect(keys).toBe(shot.endFocusDistance);
    expect(keys - rack).toBeGreaterThan(0.5);
  });

  it('暂停、跳转和循环保持景深确定性，末镜柔和收束', () => {
    const { controller } = makeController();
    controller.seek(57);
    const middle = controller.snapshot().dof;
    expect(middle.aperture).toBeLessThan(CINEMATIC_SHOTS[9].aperture);
    expect(middle.aperture).toBeGreaterThan(CINEMATIC_SHOTS[9].endAperture!);
    controller.setPaused(true);
    const paused = controller.snapshot();
    advance(controller, 1);
    expect(controller.snapshot().dof).toEqual(paused.dof);
    controller.seek(64.7);
    const tail = controller.snapshot().dof;
    controller.seek(64.8);
    expect(controller.snapshot().dof).toEqual({ focusDistance: CINEMATIC_SHOTS[0].focusDistance, aperture: CINEMATIC_SHOTS[0].aperture, maxBlur: CINEMATIC_SHOTS[0].maxBlur });
    controller.seek(64.7);
    expect(controller.snapshot().dof).toEqual(tail);
  });
});

describe('GSAP 硬切与镜内运动', () => {
  it('首镜立即落位，长镜头使用 sine.inOut 平滑下移推近', () => {
    const { camera, controller } = makeController();
    expect(controller.snapshot()).toMatchObject({ active: true, phase: 'hold', shot: 0, group: 1, cameraCount: 1 });
    expect(camera.position.toArray()).toEqual(CINEMATIC_SHOTS[0].eye);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const aim = new THREE.Vector3().fromArray(CINEMATIC_SHOTS[0].target).sub(camera.position).normalize();
    expect(forward.dot(aim)).toBeCloseTo(1, 6);
    controller.seek(0.7);
    const ratio = 0.7 / CINEMATIC_SHOTS[0].moveDuration;
    const eased = -(Math.cos(Math.PI * ratio) - 1) / 2;
    const expected = THREE.MathUtils.lerp(CINEMATIC_SHOTS[0].eye[0], CINEMATIC_SHOTS[0].endEye[0], eased);
    expect(camera.position.x).toBeCloseTo(expected, 5);
    expect(camera.position.x).toBeGreaterThan(THREE.MathUtils.lerp(CINEMATIC_SHOTS[0].eye[0], CINEMATIC_SHOTS[0].endEye[0], ratio * 2));
  });

  it('同组切镜直接跳到新坐标，不保留上一镜终点', () => {
    const { camera, controller } = makeController();
    controller.seek(8.999);
    const before = camera.position.toArray();
    controller.seek(9);
    expect(controller.snapshot()).toMatchObject({ shot: 1, group: 1, shotId: 'stage-side-pan', phase: 'hold' });
    expect(camera.position.toArray()).toEqual(CINEMATIC_SHOTS[1].eye);
    expect(camera.position.toArray()).not.toEqual(before);
    expect(camera.position.distanceTo(new THREE.Vector3().fromArray(CINEMATIC_SHOTS[0].endEye))).toBeGreaterThan(1);
    controller.seek(12.6);
    expect(camera.position.toArray()).toEqual(CINEMATIC_SHOTS[2].eye);
  });

  it('组尾黑场 0.1 秒，下一组从硬切首镜开始', () => {
    const { controller } = makeController();
    controller.seek(12.39);
    expect(controller.snapshot()).toMatchObject({ shot: 1, group: 1, phase: 'hold', blackout: false });
    controller.seek(12.4);
    expect(controller.snapshot()).toMatchObject({ shot: 1, group: 1, phase: 'blackout', blackout: true });
    controller.seek(12.5);
    expect(controller.snapshot().blackout).toBe(true);
    controller.seek(12.6);
    expect(controller.snapshot()).toMatchObject({ shot: 2, group: 2, phase: 'hold', blackout: false });
    expect(controller.progress).toBeCloseTo(0);
  });

  it('十秒贴地长镜保持钢琴目标并向琴键方向缓慢推进', () => {
    const { controller } = makeController();
    controller.seek(30.3);
    const value = controller.snapshot();
    expect(value).toMatchObject({ shot: 5, group: 3, shotId: 'stage-low-flight' });
    expect(value.eye[1]).toBeCloseTo((0.58 + 1.05) / 2, 5);
    expect(value.eye[2]).toBeCloseTo((10.8 + 6.4) / 2, 5);
    expect(value.target).toEqual([0, 1.4, -0.9]);
    controller.seek(34.9);
    expect(controller.snapshot().eye[2]).toBeCloseTo(6.4, 5);
  });

  it('左前环绕是半径 5 米的真实圆弧且恰好 45°', () => {
    const { controller } = makeController();
    controller.seek(35.7);
    const start = controller.snapshot();
    controller.seek(39);
    const middle = controller.snapshot();
    controller.seek(42.3);
    const end = controller.snapshot();
    for (const value of [start, middle, end]) {
      expect(Math.hypot(value.eye[0], value.eye[2])).toBeCloseTo(5, 5);
      expect(value.target).toEqual([0, 1.72, 0]);
    }
    const angle = (value: typeof start) => Math.atan2(value.eye[0], value.eye[2]);
    expect(angle(start) - angle(middle)).toBeCloseTo(Math.PI / 8, 5);
    expect(angle(start) - angle(end)).toBeCloseTo(Math.PI / 4, 5);
    expect(end.eye[0]).toBeCloseTo(-5, 5);
    expect(end.eye[2]).toBeCloseTo(0, 5);
  });

  it('末镜只保留 ±1.5cm 的 Y 轴正弦呼吸，不产生平移', () => {
    const { controller } = makeController();
    const frequency = CINEMATIC_SHOTS[9].breath!.frequency;
    controller.seek(54.8);
    const base = controller.snapshot();
    expect(base.eye).toEqual(CINEMATIC_SHOTS[9].eye);
    controller.seek(54.8 + 1 / (4 * frequency));
    expect(controller.snapshot().eye[1]).toBeCloseTo(base.eye[1] + 0.015, 6);
    controller.seek(54.8 + 3 / (4 * frequency));
    expect(controller.snapshot().eye[1]).toBeCloseTo(base.eye[1] - 0.015, 6);
    controller.seek(59);
    const later = controller.snapshot();
    expect(later.eye[0]).toBe(base.eye[0]);
    expect(later.eye[2]).toBe(base.eye[2]);
    expect(later.target).toEqual(base.target);
    expect(later.fov).toBe(base.fov);
  });

  it('暂停冻结时间线和呼吸，续播从原位置继续', () => {
    const { camera, controller } = makeController();
    controller.seek(57);
    controller.setPaused(true);
    const paused = controller.snapshot();
    advance(controller, 3);
    expect(controller.snapshot()).toEqual(paused);
    expect(camera.position.toArray()).toEqual(paused.eye);
    controller.setPaused(false);
    advance(controller, 0.5);
    expect(controller.snapshot().elapsedMs).toBeGreaterThan(paused.elapsedMs);
  });

  it('遍历十镜并循环，末镜保持构图直到黑场', () => {
    const { controller } = makeController();
    const visited = new Set<number>();
    for (let i = 0; i < 4000; i++) {
      controller.update(1 / 60);
      visited.add(controller.shot);
    }
    expect([...visited].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    controller.seek(63.7);
    const held = controller.snapshot();
    advance(controller, 0.2);
    const later = controller.snapshot();
    expect(later.eye[0]).toBe(held.eye[0]);
    expect(later.eye[2]).toBe(held.eye[2]);
    expect(later.target).toEqual(held.target);
    expect(Math.abs(later.eye[1] - held.eye[1])).toBeLessThanOrEqual(0.03);
    controller.seek(64.7);
    expect(controller.snapshot()).toMatchObject({ shot: 9, phase: 'blackout' });
    controller.seek(64.8);
    expect(controller.snapshot()).toMatchObject({ shot: 0, group: 1, phase: 'hold', timelineTime: 0 });
  });
});

describe('接管与资源生命周期', () => {
  it('接管后使用 GSAP 恢复保存视角，不把机位持久化', () => {
    const { camera, controller } = makeController();
    controller.seek(40.2);
    controller.stop();
    expect(controller.snapshot()).toMatchObject({ active: false, running: true, phase: 'restoring', shot: -1 });
    advance(controller, CINEMATIC_RESTORE_MS / 1000 + 0.05);
    expect(controller.snapshot()).toMatchObject({ active: false, running: false, phase: 'idle' });
    expect(camera.position.toArray()).toEqual(restore.eye);
    expect(controller.snapshot().target).toEqual(restore.target);
    expect(camera.fov).toBe(restore.fov);
    controller.stop();
    advance(controller, 1);
    expect(camera.position.toArray()).toEqual(restore.eye);
  });

  it('滑块接管可立即恢复，dispose 清理时间线', () => {
    const { camera, controller } = makeController();
    advance(controller, 1);
    controller.stop(true, true);
    expect(camera.position.toArray()).toEqual(restore.eye);
    expect(controller.snapshot()).toMatchObject({ active: false, running: false, phase: 'idle' });
    controller.start(restore, restore.target);
    controller.dispose();
    expect(controller.snapshot()).toMatchObject({ active: false, running: false, phase: 'idle' });
    advance(controller, 2);
    expect(controller.snapshot().elapsedMs).toBe(0);
  });
});

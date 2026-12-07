/**
 * 程序化音效 / 音乐模块（纯 Web Audio API 合成，无 npm 依赖、无外部音频文件）。
 * 模块加载时不创建 AudioContext，必须在用户手势里调用 unlock()；
 * 未解锁或浏览器不支持时，所有方法静默 no-op，绝不抛异常。
 */

/** 音效名。 */
export type SfxName =
  | 'step' | 'step_run'          // 脚步 / 跑步脚步（更重更短）
  | 'cough' | 'lighter'          // 被烟呛到的咳嗽 / 打火机“咔”+ 火苗
  | 'puff' | 'shutter' | 'focus' // 吐烟 / 拍照“咔嚓” / 对焦“嘀”
  | 'pickup' | 'ui_click' | 'ui_hover' // 拾取证物 / 菜单点击 / 菜单悬停
  | 'alert' | 'deny' | 'gasp'    // 烟人警觉 / 嘴硬下滑音 / 群众惊呼
  | 'whoosh' | 'hit_light' | 'hit_heavy' // 挥拳风声 / 轻击 / 重击
  | 'hit_final' | 'slowmo_in' | 'slowmo_out' // 终结一击 / 进入、退出慢镜头
  | 'shockwave' | 'cheer' | 'clap' // 冲击波 / 群众叫好 / 单次拍手
  | 'fail' | 'success' | 'stamp' // 失败下行三音 / 成功上行琶音 / 盖章“咚”
  | 'phone' | 'whistle' | 'rage'; // 手机提示 / 假装吹口哨 / 怒气蓄满的上升嗡鸣

/** 背景音乐模式。 */
export type MusicMode = 'menu' | 'explore' | 'tension' | 'confront' | 'execution' | 'result' | 'off';

export interface AudioApi {
  /** 在用户手势里调用，创建/恢复 AudioContext。重复调用安全。 */
  unlock(): void;
  /** 主音量 0..1；music 0..1（省略则不改）。 */
  setVolume(master: number, music?: number): void;
  /** 播放音效。opts.volume 0..1（默认 1），opts.pitch 倍率（默认 1），opts.pos 世界坐标 {x,z} 用于声像与距离衰减。 */
  play(name: SfxName, opts?: { volume?: number; pitch?: number; pos?: { x: number; z: number } }): void;
  /** 切换背景音乐模式（带 0.4s 左右交叉淡入淡出）。 */
  setMusic(mode: MusicMode): void;
  /** 设置听者位置与朝向（弧度，0 表示面朝 +Z），用于声像计算。 */
  setListener(x: number, z: number, yaw: number): void;
  /** 慢镜头时间倍率（1=正常，0.05~1）。 */
  setTimeScale(scale: number): void;
  /** 暂停/恢复全部声音（游戏暂停时用）。 */
  setPaused(paused: boolean): void;
  /** 立即停止所有声音与音乐（切关卡时用）。 */
  stopAll(): void;
  /** 当前 AudioContext 状态：'uninitialized' | 'running' | 'suspended' | 'closed' | 'unsupported'。 */
  getState(): string;
}

/* ------------------------------------------------------------------ 常量 */

const MAX_VOICES = 24;        // 同时发声的音效 voice 上限，超出丢弃最旧的
const NOISE_SECONDS = 2;      // 共享白噪声缓冲长度
const FADE = 0.4;             // 音乐模式交叉淡入淡出时长
const EPS = 0.0001;           // 指数斜坡不能给 0，用它代替
const NEAR = 8;               // 8 米内不衰减
const FAR = 40;               // 40 米外几乎听不见
const CUTOFF_HI = 18000;      // 正常时间倍率下的主低通截止
const CUTOFF_LO = 500;        // 最慢时间倍率下的主低通截止
const TICK_MS = 25;           // 音序器轮询间隔
const LOOKAHEAD = 0.12;       // 音序器提前调度的时间窗（秒）
/** 不做随机音高的音效（提示音、界面音保持音准）。 */
const TONAL: ReadonlySet<SfxName> = new Set<SfxName>(['focus', 'pickup', 'ui_click', 'ui_hover', 'fail', 'success', 'phone', 'slowmo_in', 'slowmo_out']);

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const rnd = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
const hz = (v: number): number => clamp(v, 20, 20000);
/** 时间倍率 → 主低通截止频率（对数插值：0.05→500Hz，1→18000Hz）。 */
const cutoffFor = (scale: number): number => CUTOFF_LO * Math.pow(CUTOFF_HI / CUTOFF_LO, (clamp(scale, 0.05, 1) - 0.05) / 0.95);

/* ------------------------------------------------------------------ 内部类型 */
/** 一个带包络的发声单元（振荡器或噪声）。 */
interface VoiceOpts {
  at?: number;        // 相对当前时刻的延迟（秒）
  dur: number;        // 总时长（秒）
  gain?: number;      // 峰值增益
  attack?: number;    // 起音时间（秒）
  noise?: boolean;    // 使用共享噪声缓冲（否则为振荡器）
  wave?: OscillatorType;
  freq?: number;      // 起始频率（受 play 的 pitch 影响）
  freqEnd?: number;   // 结束频率（指数滑变）
  filter?: BiquadFilterType;
  cutoff?: number;    // 滤波器起始截止
  cutoffEnd?: number; // 滤波器结束截止
  q?: number;
  dest?: AudioNode;   // 输出目标；省略则接到本次 play 的总线
  music?: boolean;    // 音乐 voice：不计入音效上限
}

/** 一次 play() 的输出总线（音量 + 声像），其下所有 voice 结束后断开。 */
interface Bus { node: AudioNode; count: number }

interface Voice {
  src: AudioScheduledSourceNode;
  nodes: AudioNode[];
  sfx: boolean;
  bus: Bus | null;
  dest: AudioNode;    // 实际输出目标，用于淡出后清理旧模式 voice
  done: boolean;
}

/** 一个音乐模式的步进定义（16 分音符为一拍）。 */
interface ModeDef {
  bpm: number;
  len: number;
  step: (i: number, at: number, dest: AudioNode) => void;
}

/* ------------------------------------------------------------------ 工厂 */

export function createAudio(): AudioApi {
  let ctx: AudioContext | null = null;
  let unsupported = false;
  let masterGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let slowLp: BiquadFilterNode | null = null;
  let noiseBuf: AudioBuffer | null = null;

  let masterVol = 0.8;
  let musicVol = 0.45;   // 音乐整体偏低，不盖过音效
  let paused = false;
  let timeScale = 1;
  let lx = 0;
  let lz = 0;
  let lyaw = 0;
  const voices: Voice[] = [];
  let sfxCount = 0;
  let sfxBus: Bus | null = null;   // 当前 play() 的总线
  let pitch = 1;                   // 当前 play() 的音高倍率
  let mode: MusicMode = 'off';
  let modeGain: GainNode | null = null;
  let timer: number | null = null;
  let stepIndex = 0;
  let nextTime = 0;

  /** 吞掉所有异常：音频失败绝不能影响游戏主循环。 */
  const safe = (fn: () => void): void => {
    try { fn(); } catch { /* 静默 */ }
  };

  /* ---------------------------------------------------------- voice 管理 */

  const release = (v: Voice): void => {
    if (v.done) return;
    v.done = true;
    for (const n of v.nodes) safe(() => n.disconnect());
    const i = voices.indexOf(v);
    if (i >= 0) voices.splice(i, 1);
    if (v.sfx) sfxCount--;
    if (v.bus && --v.bus.count <= 0) safe(() => v.bus?.node.disconnect());
  };

  const kill = (v: Voice): void => {
    v.src.onended = null;
    safe(() => v.src.stop());
    release(v);
  };

  const killAll = (): void => {
    for (const v of voices.slice()) kill(v);
    sfxCount = 0;
  };

  /** 创建一个带包络的振荡器/噪声 voice，播完后自动断开并清理。 */
  const voice = (o: VoiceOpts): void => {
    if (!ctx || !noiseBuf) return;
    const dest = o.dest ?? sfxBus?.node;
    if (!dest) return;
    const c = ctx;
    const t0 = c.currentTime + (o.at ?? 0) + 0.005;
    const dur = Math.max(0.02, o.dur);
    const peak = Math.max(0.0005, o.gain ?? 0.25);
    const atk = clamp(o.attack ?? 0.004, 0.001, dur * 0.5);
    const nodes: AudioNode[] = [];

    let src: AudioScheduledSourceNode;
    if (o.noise) {
      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      n.loop = true;
      n.start(t0, Math.random() * (NOISE_SECONDS - 0.2)); // 随机偏移，避免每次同一段噪声
      src = n;
    } else {
      const osc = c.createOscillator();
      osc.type = o.wave ?? 'sine';
      osc.frequency.setValueAtTime(hz((o.freq ?? 440) * pitch), t0);
      if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(hz(o.freqEnd * pitch), t0 + dur);
      osc.start(t0);
      src = osc;
    }
    nodes.push(src);

    let head: AudioNode = src;
    if (o.filter) {
      const f = c.createBiquadFilter();
      f.type = o.filter;
      f.Q.value = o.q ?? 0.7;
      f.frequency.setValueAtTime(hz((o.cutoff ?? 1000) * pitch), t0);
      if (o.cutoffEnd) f.frequency.exponentialRampToValueAtTime(hz(o.cutoffEnd * pitch), t0 + dur);
      head.connect(f);
      head = f;
      nodes.push(f);
    }

    const g = c.createGain();
    g.gain.setValueAtTime(EPS, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(EPS, t0 + dur);
    head.connect(g);
    g.connect(dest);
    nodes.push(g);

    src.stop(t0 + dur + 0.03);

    const bus = o.dest ? null : sfxBus;
    if (bus) bus.count++;
    const v: Voice = { src, nodes, sfx: !o.music, bus, dest, done: false };
    voices.push(v);
    src.onended = (): void => release(v);

    // 超出上限时丢弃最旧的音效 voice
    if (!o.music && sfxCount >= MAX_VOICES) {
      const oldest = voices.find((x) => x.sfx && x !== v);
      if (oldest) kill(oldest);
    }
    if (!o.music) sfxCount++;
  };

    /* ---------------------------------------------------------- 音效定义 */

  const clapGrain = (at: number, gain: number): void => {
    voice({ noise: true, filter: 'bandpass', cutoff: rnd(1300, 2100), q: 1.4, at, dur: 0.055, gain });
    voice({ noise: true, filter: 'highpass', cutoff: 4200, at, dur: 0.02, gain: gain * 0.5 });
  };

  const SFX: Record<SfxName, () => void> = {
    step() {
      voice({ noise: true, filter: 'bandpass', cutoff: 190, q: 1.2, dur: 0.07, gain: 0.32 });
      voice({ freq: 95, freqEnd: 58, dur: 0.06, gain: 0.16 });
    },
    step_run() {
      voice({ noise: true, filter: 'lowpass', cutoff: 900, dur: 0.05, gain: 0.34 });
      voice({ freq: 115, freqEnd: 52, dur: 0.055, gain: 0.24 });
    },    cough() {
      voice({ noise: true, filter: 'bandpass', cutoff: 950, q: 2.2, dur: 0.09, gain: 0.34 });
      voice({ noise: true, filter: 'bandpass', cutoff: 760, q: 2.2, at: 0.17, dur: 0.13, gain: 0.28 });
      voice({ wave: 'square', freq: 190, freqEnd: 120, dur: 0.07, gain: 0.05 });
    },
    lighter() {
      voice({ noise: true, filter: 'highpass', cutoff: 4200, dur: 0.02, gain: 0.4 });
      voice({ wave: 'square', freq: 2500, freqEnd: 2100, dur: 0.03, gain: 0.07 });
      voice({ noise: true, filter: 'bandpass', cutoff: 1300, cutoffEnd: 600, at: 0.04, dur: 0.2, attack: 0.02, gain: 0.16 });
    },
    puff() { voice({ noise: true, filter: 'lowpass', cutoff: 1300, cutoffEnd: 300, dur: 0.55, attack: 0.09, gain: 0.2 }); },
    shutter() {
      voice({ noise: true, filter: 'highpass', cutoff: 3200, dur: 0.02, gain: 0.42 });
      voice({ noise: true, filter: 'bandpass', cutoff: 1900, q: 1.5, at: 0.07, dur: 0.05, gain: 0.3 });
    },
    focus() {
      voice({ freq: 1400, dur: 0.06, gain: 0.12 });
      voice({ freq: 1900, at: 0.07, dur: 0.09, gain: 0.12 });
    },
    pickup() {
      voice({ wave: 'triangle', freq: 660, dur: 0.1, gain: 0.18 });
      voice({ wave: 'triangle', freq: 990, at: 0.085, dur: 0.16, gain: 0.18 });
    },
    ui_click() { voice({ wave: 'triangle', freq: 520, freqEnd: 440, dur: 0.05, gain: 0.2 }); },
    ui_hover() { voice({ freq: 880, dur: 0.035, gain: 0.08 }); },
    alert() {
      voice({ wave: 'square', freq: 620, freqEnd: 880, dur: 0.09, gain: 0.13 });
      voice({ wave: 'square', freq: 930, at: 0.09, dur: 0.13, gain: 0.13 });
    },
    deny() {
      voice({ wave: 'sawtooth', freq: 430, freqEnd: 140, dur: 0.34, gain: 0.15 });
      voice({ freq: 300, freqEnd: 100, dur: 0.34, gain: 0.12 });
    },
    gasp() {
      voice({ noise: true, filter: 'bandpass', cutoff: 700, cutoffEnd: 1600, q: 1.2, dur: 0.38, attack: 0.07, gain: 0.24 });
      voice({ freq: 300, freqEnd: 540, dur: 0.3, attack: 0.05, gain: 0.06 });
    },
    whoosh() { voice({ noise: true, filter: 'bandpass', cutoff: 320, cutoffEnd: 2300, q: 1.1, dur: 0.24, attack: 0.09, gain: 0.32 }); },
    hit_light() {
      voice({ noise: true, filter: 'lowpass', cutoff: 2600, dur: 0.06, gain: 0.42 });
      voice({ freq: 200, freqEnd: 90, dur: 0.08, gain: 0.36 });
    },
    hit_heavy() {
      voice({ freq: 125, freqEnd: 40, dur: 0.24, gain: 0.62 });
      voice({ noise: true, filter: 'lowpass', cutoff: 1900, cutoffEnd: 400, dur: 0.15, gain: 0.46 });
    },
    hit_final() {
      voice({ freq: 92, freqEnd: 28, dur: 0.65, gain: 0.85 });
      voice({ noise: true, filter: 'highpass', cutoff: 2600, dur: 0.05, gain: 0.5 });
      voice({ noise: true, filter: 'lowpass', cutoff: 4200, cutoffEnd: 300, dur: 0.42, gain: 0.5 });
      // 短混响感：一段慢起音的带通噪声尾巴
      voice({ noise: true, filter: 'bandpass', cutoff: 520, q: 0.8, at: 0.08, dur: 0.95, attack: 0.06, gain: 0.13 });
    },
    slowmo_in() {
      voice({ wave: 'sawtooth', freq: 220, freqEnd: 40, filter: 'lowpass', cutoff: 900, cutoffEnd: 180, dur: 0.62, gain: 0.24 });
      voice({ freq: 880, freqEnd: 110, dur: 0.62, gain: 0.12 });
    },
    slowmo_out() {
      voice({ freq: 110, freqEnd: 660, dur: 0.42, attack: 0.03, gain: 0.15 });
      voice({ noise: true, filter: 'bandpass', cutoff: 300, cutoffEnd: 2600, dur: 0.36, attack: 0.12, gain: 0.13 });
    },
    shockwave() {
      voice({ freq: 72, freqEnd: 25, dur: 0.95, gain: 0.72 });
      voice({ noise: true, filter: 'lowpass', cutoff: 320, cutoffEnd: 80, dur: 1.15, attack: 0.05, gain: 0.42 });
      voice({ noise: true, filter: 'bandpass', cutoff: 820, cutoffEnd: 200, dur: 0.7, attack: 0.04, gain: 0.16 });
    },
    cheer() {
      for (const f of [620, 900, 1320, 1850]) {
        voice({ noise: true, filter: 'bandpass', cutoff: f, cutoffEnd: f * 1.25, q: 1.6, dur: 1.25, attack: 0.16, gain: 0.1 });
      }
      for (let i = 0; i < 10; i++) clapGrain(rnd(0.05, 1.05), rnd(0.08, 0.15));
    },
    clap() { clapGrain(0, 0.36); },
    fail() {
      voice({ wave: 'triangle', freq: 392, dur: 0.2, gain: 0.2 });
      voice({ wave: 'triangle', freq: 311, at: 0.17, dur: 0.2, gain: 0.2 });
      voice({ wave: 'triangle', freq: 233, at: 0.34, dur: 0.45, gain: 0.22 });
    },
    success() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i, a) => {
        voice({ wave: 'triangle', freq: f, at: i * 0.09, dur: i === a.length - 1 ? 0.45 : 0.16, gain: 0.2 });
      });
    },
    stamp() {
      voice({ freq: 140, freqEnd: 45, dur: 0.26, gain: 0.72 });
      voice({ noise: true, filter: 'lowpass', cutoff: 620, dur: 0.08, gain: 0.4 });
    },
    phone() {
      voice({ freq: 1318.5, dur: 0.08, gain: 0.14 });
      voice({ freq: 1568, at: 0.1, dur: 0.14, gain: 0.14 });
    },
    whistle() {
      voice({ freq: 1400, freqEnd: 1900, dur: 0.18, attack: 0.02, gain: 0.12 });
      voice({ freq: 1900, freqEnd: 1300, at: 0.2, dur: 0.28, attack: 0.01, gain: 0.12 });
    },
    rage() {
      voice({ wave: 'sawtooth', freq: 60, freqEnd: 180, filter: 'lowpass', cutoff: 400, cutoffEnd: 1900, dur: 0.95, attack: 0.5, gain: 0.22 });
      voice({ freq: 120, freqEnd: 360, dur: 0.95, attack: 0.5, gain: 0.12 });
    },
  };

  /* ---------------------------------------------------------- 音乐定义 */

  const CHORDS = [[110, 164.8, 220], [87.3, 130.8, 174.6], [130.8, 196, 261.6], [98, 146.8, 196]];
  const MELODY = [659.3, 880, 587.3, 784, 523.3, 987.8, 659.3, 784];
  const WALK_BASS = [55, 55, 65.4, 49];
  const FIGHT_BASS = [55, 55, 65.4, 55, 55, 73.4, 65.4, 49];
  const RESULT_ARP = [523.3, 659.3, 784, 1046.5, 880, 784, 659.3, 587.3];

  const MODES: Record<Exclude<MusicMode, 'off'>, ModeDef> = {
    // 舒缓铺底 + 稀疏音符
    menu: {
      bpm: 72,
      len: 32,
      step: (i, at, d) => {
        if (i % 8 === 0) {
          for (const f of CHORDS[Math.floor(i / 8) % CHORDS.length]) {
            voice({ music: true, dest: d, wave: 'triangle', freq: f, at, dur: 3.4, attack: 0.9, gain: 0.05 });
          }
        }
        if (i % 4 === 2) {
          voice({ music: true, dest: d, freq: MELODY[(i >> 2) % MELODY.length], at, dur: 0.9, attack: 0.02, gain: 0.045 });
        }
      },
    },
    // 很轻的走路节奏：踩镲 + 贝斯
    explore: {
      bpm: 92,
      len: 16,
      step: (i, at, d) => {
        if (i % 2 === 0) {
          voice({ music: true, dest: d, noise: true, filter: 'highpass', cutoff: 7000, at, dur: 0.03, gain: 0.035 });
        }
        if (i === 0 || i === 6 || i === 8 || i === 14) {
          voice({ music: true, dest: d, freq: WALK_BASS[(i >> 1) % WALK_BASS.length], at, dur: 0.3, gain: 0.11 });
        }
        if (i === 4 || i === 12) {
          voice({ music: true, dest: d, noise: true, filter: 'bandpass', cutoff: 1800, at, dur: 0.05, gain: 0.03 });
        }
      },
    },
    // 节奏加快 + 不协和音
    tension: {
      bpm: 132,
      len: 16,
      step: (i, at, d) => {
        voice({ music: true, dest: d, noise: true, filter: 'highpass', cutoff: 8000, at, dur: 0.025, gain: i % 2 ? 0.02 : 0.035 });
        if (i % 2 === 0) {
          voice({ music: true, dest: d, wave: 'sawtooth', freq: i % 8 === 6 ? 58.3 : 55, filter: 'lowpass', cutoff: 420, at, dur: 0.16, gain: 0.1 });
        }
        if (i === 4 || i === 12) {
          // 小二度 + 三全音的刺耳短音
          voice({ music: true, dest: d, wave: 'square', freq: 311.1, at, dur: 0.22, gain: 0.03 });
          voice({ music: true, dest: d, wave: 'square', freq: 440, at, dur: 0.22, gain: 0.03 });
        }
        if (i === 0) voice({ music: true, dest: d, freq: 55, at, dur: 0.6, gain: 0.09 });
      },
    },
    // 鼓点 + 紧张贝斯律动
    confront: {
      bpm: 148,
      len: 16,
      step: (i, at, d) => {
        if (i % 4 === 0) voice({ music: true, dest: d, freq: 150, freqEnd: 45, at, dur: 0.14, gain: 0.3 });
        if (i % 8 === 4) voice({ music: true, dest: d, noise: true, filter: 'bandpass', cutoff: 1900, at, dur: 0.09, gain: 0.14 });
        if (i % 2 === 1) voice({ music: true, dest: d, noise: true, filter: 'highpass', cutoff: 7500, at, dur: 0.025, gain: 0.03 });
        if (i % 2 === 0) {
          voice({ music: true, dest: d, wave: 'sawtooth', freq: FIGHT_BASS[i >> 1], filter: 'lowpass', cutoff: 520, at, dur: 0.13, gain: 0.11 });
        }
      },
    },
    // 几乎静音：只留低频持续音与缓慢心跳
    execution: {
      bpm: 48,
      len: 8,
      step: (i, at, d) => {
        if (i === 0) {
          voice({ music: true, dest: d, freq: 41.2, at, dur: 4.6, attack: 1.2, gain: 0.07 });
          voice({ music: true, dest: d, freq: 61.7, at, dur: 4.6, attack: 1.2, gain: 0.03 });
        }
        if (i === 0 || i === 2) {
          voice({ music: true, dest: d, freq: 62, freqEnd: 36, at, dur: 0.22, gain: i === 0 ? 0.2 : 0.14 });
        }
      },
    },
    // 明亮短小的循环
    result: {
      bpm: 112,
      len: 16,
      step: (i, at, d) => {
        voice({ music: true, dest: d, wave: 'triangle', freq: RESULT_ARP[(i * 3) % RESULT_ARP.length], at, dur: 0.22, gain: 0.07 });
        if (i % 4 === 0) voice({ music: true, dest: d, freq: i % 8 === 0 ? 130.8 : 174.6, at, dur: 0.5, gain: 0.09 });
        if (i % 4 === 2) {
          voice({ music: true, dest: d, noise: true, filter: 'highpass', cutoff: 7000, at, dur: 0.03, gain: 0.03 });
        }
      },
    },
  };

  /* ---------------------------------------------------------- 音乐调度 */

  /** 轮询式音序器：用 setInterval + AudioContext 时间提前调度，不依赖页面可见性。 */
  const tick = (): void => {
    if (!ctx || paused || ctx.state !== 'running' || !modeGain || mode === 'off') return;
    safe(() => {
      const c = ctx as AudioContext;
      const dest = modeGain as GainNode;
      const def = MODES[mode as Exclude<MusicMode, 'off'>];
      const now = c.currentTime;
      // 暂停 / 切模式后时间线可能落后，重新对齐
      if (nextTime < now) nextTime = now + 0.03;
      // 慢镜头时音乐略微降速
      const speed = 0.55 + 0.45 * clamp(timeScale, 0.05, 1);
      const stepDur = 60 / def.bpm / 4 / speed;
      pitch = 1;
      while (nextTime < now + LOOKAHEAD) {
        def.step(stepIndex % def.len, nextTime - now, dest);
        stepIndex++;
        nextTime += stepDur;
      }
    });
  };

  /** 交叉淡入淡出：旧模式增益在 FADE 内降到 0，新模式从 0 升到 1。 */
  const applyMode = (): void => {
    if (!ctx || !musicGain) return;
    const now = ctx.currentTime;
    const old = modeGain;
    if (old) {
      old.gain.cancelScheduledValues(now);
      old.gain.setValueAtTime(Math.max(EPS, old.gain.value), now);
      old.gain.linearRampToValueAtTime(0, now + FADE);
      // 等淡出结束再断开，期间旧 voice 仍从旧总线发声
      window.setTimeout(() => {
        for (const v of voices.slice()) if (v.dest === old) kill(v);
        safe(() => old.disconnect());
      }, FADE * 1000 + 60);
    }
    modeGain = null;
    if (mode === 'off') return;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(1, now + FADE);
    g.connect(musicGain);
    modeGain = g;
    stepIndex = 0;
    nextTime = now + 0.05;
    tick();
  };

  /* ---------------------------------------------------------- 输出链与 API */

  /** 建图：masterGain → 慢镜头低通 → 压缩器 → 输出；音乐与音效分别汇入 masterGain。 */
  const build = (c: AudioContext): void => {
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    comp.connect(c.destination);

    slowLp = c.createBiquadFilter();
    slowLp.type = 'lowpass';
    slowLp.Q.value = 0.5;
    slowLp.frequency.value = cutoffFor(timeScale);
    slowLp.connect(comp);

    masterGain = c.createGain();
    masterGain.gain.value = masterVol;
    masterGain.connect(slowLp);

    musicGain = c.createGain();
    musicGain.gain.value = musicVol;
    musicGain.connect(masterGain);

    sfxGain = c.createGain();
    sfxGain.gain.value = 0.9;
    sfxGain.connect(masterGain);

    // 共享白噪声缓冲，全模块复用一条
    const len = Math.floor(c.sampleRate * NOISE_SECONDS);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
  };

  const api: AudioApi = {
    unlock(): void {
      if (unsupported) return;
      safe(() => {
        if (!ctx) {
          const g = window as unknown as Record<string, unknown>;
          const AC = g['AudioContext'] ?? g['webkitAudioContext'];
          if (typeof AC !== 'function') {
            unsupported = true;
            return;
          }
          const c = new (AC as new () => AudioContext)();
          ctx = c;
          build(c);
        }
        if (ctx && !paused && ctx.state === 'suspended') void ctx.resume();
        if (timer === null) timer = window.setInterval(tick, TICK_MS);
      });
    },

    setVolume(master: number, music?: number): void {
      safe(() => {
        masterVol = clamp(Number.isFinite(master) ? master : masterVol, 0, 1);
        if (music !== undefined && Number.isFinite(music)) musicVol = clamp(music, 0, 1);
        if (!ctx) return;
        const now = ctx.currentTime;
        masterGain?.gain.setTargetAtTime(masterVol, now, 0.02);
        musicGain?.gain.setTargetAtTime(musicVol, now, 0.02);
      });
    },

    play(name: SfxName, opts?: { volume?: number; pitch?: number; pos?: { x: number; z: number } }): void {
      safe(() => {
        if (!ctx || !sfxGain || paused || ctx.state !== 'running') return;
        const fn = SFX[name];
        if (!fn) return;

        // 音量与距离衰减
        let vol = clamp(opts?.volume ?? 1, 0, 1);
        let pan = 0;
        if (opts?.pos) {
          const dx = opts.pos.x - lx;
          const dz = opts.pos.z - lz;
          const dist = Math.hypot(dx, dz);
          if (dist > FAR) return; // 40 米外几乎听不见，直接跳过
          if (dist > NEAR) {
            const k = 1 - (dist - NEAR) / (FAR - NEAR);
            vol *= k * k;
          }
          // 听者朝向：yaw=0 面朝 +Z，右侧为 -X
          const right = -Math.cos(lyaw) * dx + Math.sin(lyaw) * dz;
          pan = clamp((right / Math.max(dist, 1)) * 0.85, -1, 1);
        }
        if (vol < 0.002) return;

        const base = clamp(opts?.pitch ?? 1, 0.25, 4);
        pitch = TONAL.has(name) ? base : base * rnd(0.94, 1.06);

        const g = ctx.createGain();
        g.gain.value = vol;
        let out: AudioNode = g;
        if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
          const p = ctx.createStereoPanner();
          p.pan.value = pan;
          g.connect(p);
          out = p;
        }
        out.connect(sfxGain);
        sfxBus = { node: g, count: 0 };
        try {
          fn();
        } finally {
          sfxBus = null;
          pitch = 1;
        }
      });
    },

    setMusic(next: MusicMode): void {
      safe(() => {
        if (mode === next) return;
        mode = next;
        if (ctx) applyMode();
      });
    },

    setListener(x: number, z: number, yaw: number): void {
      if (Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(yaw)) {
        lx = x;
        lz = z;
        lyaw = yaw;
      }
    },

    setTimeScale(scale: number): void {
      safe(() => {
        if (!Number.isFinite(scale)) return;
        timeScale = clamp(scale, 0.05, 1);
        if (!ctx || !slowLp) return;
        const now = ctx.currentTime;
        // 用指数斜坡平滑升降截止频率
        slowLp.frequency.cancelScheduledValues(now);
        slowLp.frequency.setValueAtTime(Math.max(20, slowLp.frequency.value), now);
        slowLp.frequency.exponentialRampToValueAtTime(cutoffFor(timeScale), now + 0.18);
      });
    },

    setPaused(p: boolean): void {
      safe(() => {
        if (paused === p) return;
        paused = p;
        if (!ctx) return;
        if (p) {
          void ctx.suspend();
        } else {
          void ctx.resume().then(() => {
            if (ctx) nextTime = ctx.currentTime + 0.05;
          });
        }
      });
    },

    stopAll(): void {
      safe(() => {
        killAll();
        mode = 'off';
        if (ctx && modeGain) {
          const now = ctx.currentTime;
          modeGain.gain.cancelScheduledValues(now);
          modeGain.gain.setValueAtTime(0, now);
          safe(() => modeGain?.disconnect());
        }
        modeGain = null;
        stepIndex = 0;
        nextTime = 0;
        if (ctx && slowLp) {
          const now = ctx.currentTime;
          slowLp.frequency.cancelScheduledValues(now);
          slowLp.frequency.setValueAtTime(cutoffFor(timeScale), now);
        }
      });
    },

    getState(): string {
      if (unsupported) return 'unsupported';
      if (!ctx) return 'uninitialized';
      return ctx.state;
    },
  };

  return api;
}

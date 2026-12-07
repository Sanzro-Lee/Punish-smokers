/**
 * 5 个关卡的数据。
 *
 * 约定（与 levelTypes.ts 一致）：单位米，地面 y=0，场地中心在原点，
 * x ∈ [-bounds.w/2, bounds.w/2]，z ∈ [-bounds.d/2, bounds.d/2]；
 * yaw=0 朝 +Z，x=sin(yaw)，z=cos(yaw)。
 *
 * 本文件不依赖 props.ts：自检用下面内置的 DEFAULT_SIZES 尺寸表。
 */
import type { HideSpotDef, LevelDef, PropDef, PropKind, SpotDef } from "./levelTypes";

/** levelTypes.ts 中 PropKind 的全部取值（编译期 + 运行期双重保证不漏、不多） */
const ALL_KINDS: PropKind[] = [
  "wall",
  "glass_wall",
  "pillar",
  "bench",
  "bin",
  "planter",
  "plant",
  "vending",
  "sign",
  "lamp",
  "fence",
  "rail",
  "shelter",
  "bus",
  "stop_sign",
  "tree",
  "shop_front",
  "awning",
  "parked_car",
  "bike",
  "hydrant",
  "mailbox",
  "bollard",
  "dumpster",
  "manhole",
  "crosswalk",
  "desk",
  "office_chair",
  "cubicle",
  "cabinet",
  "printer",
  "water_cooler",
  "whiteboard",
  "sofa",
  "coffee_table",
  "door",
  "ceiling_light",
  "platform_canopy",
  "train",
  "platform_bench",
  "ticket_machine",
  "departure_board",
  "station_clock",
  "luggage",
  "track",
  "vending_station",
  "table_round",
  "table_long",
  "dining_chair",
  "booth",
  "counter",
  "bar_stool",
  "menu_board",
  "pendant_lamp",
  "kitchen_door",
  "high_chair",
  "partition",
  "service_cart",
];

interface Size {
  w: number;
  d: number;
  h: number;
  solid: boolean;
  blocksSight: boolean;
  /** 圆形占地半径；省略为矩形 */
  radius?: number;
}

/** 内置默认尺寸表（自检用，不与 props.ts 共享） */
const DEFAULT_SIZES: Record<PropKind, Size> = {
  wall: { w: 4, d: 0.2, h: 3, solid: true, blocksSight: true },
  glass_wall: { w: 4, d: 0.1, h: 3, solid: true, blocksSight: false },
  pillar: { w: 0.6, d: 0.6, h: 3.5, solid: true, blocksSight: true, radius: 0.3 },
  bench: { w: 1.8, d: 0.6, h: 0.9, solid: true, blocksSight: false },
  bin: { w: 0.6, d: 0.6, h: 0.9, solid: true, blocksSight: false, radius: 0.3 },
  planter: { w: 1.2, d: 0.5, h: 0.6, solid: true, blocksSight: false },
  plant: { w: 0.6, d: 0.6, h: 1.2, solid: true, blocksSight: false, radius: 0.3 },
  vending: { w: 1, d: 0.8, h: 1.9, solid: true, blocksSight: true },
  sign: { w: 0.6, d: 0.15, h: 2.4, solid: true, blocksSight: false },
  lamp: { w: 0.3, d: 0.3, h: 4, solid: true, blocksSight: false, radius: 0.15 },
  fence: { w: 2, d: 0.1, h: 1.1, solid: true, blocksSight: false },
  rail: { w: 2, d: 0.1, h: 1.1, solid: true, blocksSight: false },
  shelter: { w: 4.5, d: 1.6, h: 2.6, solid: true, blocksSight: true },
  bus: { w: 10, d: 2.6, h: 3, solid: true, blocksSight: true },
  stop_sign: { w: 0.5, d: 0.5, h: 2.6, solid: true, blocksSight: false, radius: 0.25 },
  tree: { w: 0.5, d: 0.5, h: 5, solid: true, blocksSight: false, radius: 0.25 },
  shop_front: { w: 5, d: 0.4, h: 4, solid: true, blocksSight: true },
  awning: { w: 4.5, d: 1.2, h: 0.3, solid: false, blocksSight: false },
  parked_car: { w: 4.2, d: 1.8, h: 1.5, solid: true, blocksSight: true },
  bike: { w: 1.7, d: 0.6, h: 1.0, solid: true, blocksSight: false },
  hydrant: { w: 0.4, d: 0.4, h: 0.8, solid: true, blocksSight: false, radius: 0.2 },
  mailbox: { w: 0.5, d: 0.5, h: 1.2, solid: true, blocksSight: false },
  bollard: { w: 0.24, d: 0.24, h: 0.9, solid: true, blocksSight: false, radius: 0.12 },
  dumpster: { w: 1.8, d: 1.1, h: 1.3, solid: true, blocksSight: true },
  manhole: { w: 0.8, d: 0.8, h: 0.02, solid: false, blocksSight: false, radius: 0.4 },
  crosswalk: { w: 4, d: 3, h: 0.02, solid: false, blocksSight: false },
  desk: { w: 1.4, d: 0.7, h: 0.75, solid: true, blocksSight: false },
  office_chair: { w: 0.6, d: 0.6, h: 1.0, solid: true, blocksSight: false },
  cubicle: { w: 1.4, d: 0.1, h: 1.4, solid: true, blocksSight: false },
  cabinet: { w: 0.9, d: 0.45, h: 1.3, solid: true, blocksSight: false },
  printer: { w: 0.7, d: 0.6, h: 1.1, solid: true, blocksSight: false },
  water_cooler: { w: 0.4, d: 0.4, h: 1.3, solid: true, blocksSight: false },
  whiteboard: { w: 2.4, d: 0.1, h: 1.2, solid: true, blocksSight: false },
  sofa: { w: 1.8, d: 0.8, h: 0.8, solid: true, blocksSight: false },
  coffee_table: { w: 1.0, d: 0.6, h: 0.45, solid: true, blocksSight: false },
  door: { w: 1.0, d: 0.1, h: 2.1, solid: false, blocksSight: false },
  ceiling_light: { w: 1.2, d: 0.3, h: 0.1, solid: false, blocksSight: false },
  platform_canopy: { w: 8, d: 3.5, h: 3.5, solid: false, blocksSight: false },
  train: { w: 20, d: 3, h: 3.6, solid: true, blocksSight: true },
  platform_bench: { w: 2.4, d: 0.6, h: 0.9, solid: true, blocksSight: false },
  ticket_machine: { w: 0.8, d: 0.6, h: 1.8, solid: true, blocksSight: true },
  departure_board: { w: 2.0, d: 0.2, h: 2.6, solid: false, blocksSight: false },
  station_clock: { w: 0.4, d: 0.4, h: 3, solid: true, blocksSight: false, radius: 0.2 },
  luggage: { w: 0.5, d: 0.35, h: 0.8, solid: true, blocksSight: false },
  track: { w: 34, d: 3, h: 0.3, solid: false, blocksSight: false },
  vending_station: { w: 2.0, d: 1.2, h: 2.4, solid: true, blocksSight: true },
  table_round: { w: 1.1, d: 1.1, h: 0.75, solid: true, blocksSight: false, radius: 0.55 },
  table_long: { w: 2.4, d: 0.9, h: 0.75, solid: true, blocksSight: false },
  dining_chair: { w: 0.5, d: 0.5, h: 0.9, solid: true, blocksSight: false },
  booth: { w: 1.6, d: 1.2, h: 1.1, solid: true, blocksSight: false },
  counter: { w: 4, d: 0.7, h: 1.1, solid: true, blocksSight: false },
  bar_stool: { w: 0.4, d: 0.4, h: 0.75, solid: true, blocksSight: false, radius: 0.2 },
  menu_board: { w: 1.2, d: 0.1, h: 0.8, solid: false, blocksSight: false },
  pendant_lamp: { w: 0.4, d: 0.4, h: 0.5, solid: false, blocksSight: false, radius: 0.2 },
  kitchen_door: { w: 1.0, d: 0.1, h: 2.1, solid: false, blocksSight: false },
  high_chair: { w: 0.5, d: 0.5, h: 1.0, solid: true, blocksSight: false },
  partition: { w: 2, d: 0.1, h: 1.8, solid: true, blocksSight: true },
  service_cart: { w: 0.9, d: 0.5, h: 0.9, solid: true, blocksSight: false },
};

/** 点到道具占地的距离（在占地内为 0） */
function distToProp(p: PropDef, x: number, z: number): number {
  const s = DEFAULT_SIZES[p.kind];
  const w = p.w ?? s.w;
  const d = p.d ?? s.d;
  const r = s.radius;
  if (r !== undefined) return Math.max(0, Math.hypot(x - p.x, z - p.z) - r);
  const rot = p.rot ?? 0;
  const dx = x - p.x;
  const dz = z - p.z;
  const sn = Math.sin(rot);
  const cs = Math.cos(rot);
  const lx = dx * cs - dz * sn;
  const lz = dx * sn + dz * cs;
  const ox = Math.max(0, Math.abs(lx) - w / 2);
  const oz = Math.max(0, Math.abs(lz) - d / 2);
  return Math.hypot(ox, oz);
}

function isSolid(p: PropDef): boolean {
  return DEFAULT_SIZES[p.kind].solid;
}

const H = Math.PI / 2;

/* ------------------------------------------------------------------ */
/* 1. 公交车站                                                          */
/* ------------------------------------------------------------------ */
const BUS_STOP: LevelDef = {
  id: "bus_stop",
  name: "下一班公交",
  subtitle: "公交车站",
  blurb: "晴天的公交站，等车的人里总有人憋不住要点一根。",
  briefing:
    "站台上挤满了等车的人，其中一个正躲在角落里吞云吐雾。公交车一进站他就会掐烟走人，所以你只有四十五秒。绕到他背后，悄悄举起手机。",
  theme: "bus_stop_day",
  difficulty: 1,
  bounds: { w: 26, d: 12 },
  props: [
    // 店铺立面（z 负方向边界）；每间宽 5 米，间距 5 米，首尾相接不重叠
    { kind: "shop_front", x: -10, z: -5.8, w: 5, color: "#c96f4a", variant: 0 },
    { kind: "shop_front", x: -5, z: -5.8, w: 5, color: "#5d7f8f", variant: 1 },
    { kind: "shop_front", x: 0, z: -5.8, w: 5, color: "#b9895a", variant: 2 },
    { kind: "shop_front", x: 5, z: -5.8, w: 5, color: "#8a6f9c", variant: 3 },
    { kind: "shop_front", x: 10, z: -5.8, w: 5, color: "#6d8a5e", variant: 0 },
    { kind: "awning", x: -7.5, z: -5.0, color: "#c0392b" },
    { kind: "awning", x: 0, z: -5.0, color: "#2f6f8f" },
    { kind: "awning", x: 7.5, z: -5.0, color: "#d49a2a" },
    // 靠人行道外侧（车道一侧）的设施
    { kind: "shelter", x: -2, z: 0.5 },
    { kind: "stop_sign", x: 1.5, z: 1.0 },
    { kind: "bin", x: 2.6, z: 1.0 },
    { kind: "bench", x: -8.2, z: 0.9, rot: Math.PI },
    { kind: "bench", x: 6.0, z: 0.9, rot: Math.PI },
    { kind: "vending", x: 8.3, z: 0.9, rot: Math.PI },
    { kind: "tree", x: -10.5, z: 1.0, variant: 0 },
    { kind: "tree", x: -5.8, z: 1.0, variant: 1 },
    { kind: "tree", x: 4.0, z: 1.0, variant: 2 },
    { kind: "tree", x: 9.5, z: 1.0, variant: 0 },
    { kind: "lamp", x: -11.5, z: 1.1 },
    { kind: "lamp", x: 11.5, z: 1.1 },
    // 人行道里侧的小物件
    { kind: "bike", x: -9, z: -4.9, variant: 0 },
    { kind: "hydrant", x: -2.5, z: -5.1 },
    { kind: "mailbox", x: 3.5, z: -5.1 },
    { kind: "manhole", x: 0, z: -2.6 },
    // 车道（不可进入）与护栏
    { kind: "rail", x: -12, z: 1.5 },
    { kind: "rail", x: -10, z: 1.5 },
    { kind: "rail", x: -8, z: 1.5 },
    { kind: "rail", x: -6, z: 1.5 },
    { kind: "rail", x: -4, z: 1.5 },
    { kind: "rail", x: -2, z: 1.5 },
    { kind: "rail", x: 0, z: 1.5 },
    { kind: "rail", x: 2, z: 1.5 },
    { kind: "rail", x: 4, z: 1.5 },
    { kind: "rail", x: 6, z: 1.5 },
    { kind: "rail", x: 8, z: 1.5 },
    { kind: "rail", x: 10, z: 1.5 },
    { kind: "rail", x: 12, z: 1.5 },
    { kind: "parked_car", x: -8, z: 3.4, color: "#3b5f8a" },
    { kind: "crosswalk", x: 11, z: 3.5 },
    { kind: "bus", x: 3.5, z: 3.4, color: "#d94f3d" },
  ],
  playerStart: { x: -11.5, z: -2, yaw: H },
  exits: [
    { x: 12.2, z: -1.0, yaw: H, label: "人行道尽头" },
    { x: 12.2, z: -4.0, yaw: H, label: "店铺后巷" },
  ],
  crowdSpots: [
    { x: -9.8, z: -1.8, yaw: 0.3 },
    { x: -8.5, z: -3.6, yaw: 1.2 },
    { x: -7.0, z: -1.2, yaw: 0 },
    { x: -5.5, z: -3.0, yaw: 2.4 },
    { x: -4.0, z: -1.0, yaw: 0.5 },
    { x: -2.5, z: -3.4, yaw: 1.0 },
    { x: -1.0, z: -1.2, yaw: 3.0 },
    { x: 0.5, z: -3.0, yaw: 0.2 },
    { x: 2.0, z: -1.0, yaw: 1.6 },
    { x: 3.5, z: -3.5, yaw: 2.0 },
    { x: 5.0, z: -1.5, yaw: 0.1 },
    { x: 6.5, z: -3.2, yaw: 4.0 },
    { x: 8.0, z: -1.5, yaw: 1.1 },
    { x: 9.5, z: -3.4, yaw: 0.6 },
    { x: 11.0, z: -1.8, yaw: 2.6 },
    { x: -10.4, z: -4.2, yaw: 0.9 },
  ],
  hideSpots: [
    { x: -11.8, z: -4.9, yaw: Math.PI, cover: 0.6 },
    { x: -6.5, z: -4.9, yaw: Math.PI, cover: 0.7 },
    { x: -0.5, z: -4.9, yaw: Math.PI, cover: 0.5 },
    { x: 5.5, z: -4.9, yaw: Math.PI, cover: 0.6 },
    { x: 10.5, z: -4.9, yaw: Math.PI, cover: 0.7 },
    { x: 4.0, z: 0.1, yaw: 0, cover: 0.8 },
    { x: 8.3, z: -0.1, yaw: 0, cover: 0.9 },
    { x: -11.0, z: 0.4, yaw: 0, cover: 0.8 },
  ],
  smokers: 1,
  bystanders: 7,
  cigarettesPerSmoker: 2,
  smokerSharpness: 0.8,
  event: { name: "公交进站", seconds: 45, text: "公交车进站了，烟人准备溜走！" },
  tips: ["别盯着烟人看，他会警觉", "绕到背后再举手机", "公交车进站前必须抓到他"],
};

/* ------------------------------------------------------------------ */
/* 2. 办公室                                                            */
/* ------------------------------------------------------------------ */
const OFFICE: LevelDef = {
  id: "office",
  name: "带薪抽烟",
  subtitle: "办公室",
  blurb: "开放式办公室里，总有人借着茶水间和消防通道的掩护来一口。",
  briefing:
    "两名烟人混在工位之间，一个躲在文件柜后面，一个守在消防通道口。领导随时会来巡视，他们一装模作样你就没机会了。六十秒，找好角度，稳住手。",
  theme: "office",
  difficulty: 2,
  bounds: { w: 22, d: 16 },
  props: [
    // 四周墙体（落在 bounds 边界上；侧墙缩短避免与前后墙在转角重叠）
    { kind: "wall", x: 0, z: -8, w: 22 },
    { kind: "wall", x: 0, z: 8, w: 22 },
    { kind: "wall", x: -11, z: 0, w: 15.7, rot: H },
    { kind: "wall", x: 11, z: 0, w: 15.7, rot: H },
    { kind: "door", x: 10.95, z: -1.0, rot: H },
    { kind: "door", x: -10.95, z: 3.0, rot: H },
    // 工位：两排背靠背，共 8 组。
    // cubicle 自带桌面与显示器（是一个完整工位），所以不再另外叠放 desk，避免穿插。
    { kind: "cubicle", x: -6.5, z: -3.0 },
    { kind: "cubicle", x: -4.5, z: -3.0 },
    { kind: "cubicle", x: -2.5, z: -3.0 },
    { kind: "cubicle", x: -0.5, z: -3.0 },
    { kind: "cubicle", x: -6.5, z: -4.7, rot: Math.PI },
    { kind: "cubicle", x: -4.5, z: -4.7, rot: Math.PI },
    { kind: "cubicle", x: -2.5, z: -4.7, rot: Math.PI },
    { kind: "cubicle", x: -0.5, z: -4.7, rot: Math.PI },
    { kind: "office_chair", x: -6.5, z: -1.7 },
    { kind: "office_chair", x: -4.5, z: -1.7 },
    { kind: "office_chair", x: -2.5, z: -1.7 },
    { kind: "office_chair", x: -0.5, z: -1.7 },
    { kind: "office_chair", x: -6.5, z: -6.0, rot: Math.PI },
    { kind: "office_chair", x: -4.5, z: -6.0, rot: Math.PI },
    { kind: "office_chair", x: -2.5, z: -6.0, rot: Math.PI },
    { kind: "office_chair", x: -0.5, z: -6.0, rot: Math.PI },
    // 文件柜、打印机、白板（靠 z 负方向墙）
    { kind: "cabinet", x: -9.5, z: -7.65 },
    { kind: "cabinet", x: -8.5, z: -7.65, variant: 1 },
    { kind: "cabinet", x: -7.5, z: -7.65, variant: 2 },
    { kind: "cabinet", x: -6.5, z: -7.65, variant: 0 },
    { kind: "printer", x: -5.2, z: -7.55 },
    { kind: "whiteboard", x: -2.0, z: -7.8 },
    // 茶水间一角（z 正方向、x 负方向）
    { kind: "sofa", x: -9.2, z: 7.4, rot: Math.PI },
    { kind: "coffee_table", x: -9.2, z: 6.2 },
    { kind: "water_cooler", x: -7.9, z: 7.5 },
    // 会议室（玻璃隔断；两段错开，避免转角重叠）
    { kind: "glass_wall", x: 6, z: 3, w: 4 },
    { kind: "glass_wall", x: 4.2, z: 5.4, w: 4.6, rot: H },
    { kind: "table_long", x: 7.5, z: 5.5, rot: H },
    { kind: "office_chair", x: 6.4, z: 4.8, rot: H },
    { kind: "office_chair", x: 6.4, z: 6.2, rot: H },
    { kind: "office_chair", x: 8.6, z: 4.8, rot: -H },
    { kind: "office_chair", x: 8.6, z: 6.2, rot: -H },
    // 绿植、垃圾桶
    { kind: "plant", x: -10.4, z: -7.3 },
    { kind: "plant", x: 10.4, z: -7.3 },
    { kind: "plant", x: -7.0, z: 7.3 },
    { kind: "plant", x: 3.2, z: 7.3 },
    { kind: "bin", x: -8.0, z: -3.0 },
    { kind: "bin", x: -7.4, z: 5.2 },
    // 吊顶灯（纯装饰；h = 主题天花板高度，灯盘贴顶）
    { kind: "ceiling_light", x: -6, z: -4, h: 3.2 },
    { kind: "ceiling_light", x: 0, z: -4, h: 3.2 },
    { kind: "ceiling_light", x: 6, z: -4, h: 3.2 },
    { kind: "ceiling_light", x: -6, z: 0, h: 3.2 },
    { kind: "ceiling_light", x: 0, z: 0, h: 3.2 },
    { kind: "ceiling_light", x: 6, z: 0, h: 3.2 },
    { kind: "ceiling_light", x: -6, z: 4, h: 3.2 },
    { kind: "ceiling_light", x: 0, z: 4, h: 3.2 },
    { kind: "ceiling_light", x: 6, z: 4, h: 3.2 },
  ],
  playerStart: { x: -9.5, z: 3.5, yaw: H },
  exits: [
    { x: 10.3, z: -1.0, yaw: H, label: "办公室大门" },
    { x: 10.3, z: -6.0, yaw: H, label: "消防通道" },
    { x: -10.3, z: -6.0, yaw: -H, label: "货梯口" },
  ],
  crowdSpots: [
    { x: -9.5, z: 0.5, yaw: 0.4 },
    { x: -8.5, z: -2.0, yaw: 1.3 },
    { x: -9.5, z: -4.0, yaw: 2.0 },
    { x: -5.7, z: -0.3, yaw: 0 },
    { x: -2.5, z: -0.4, yaw: 3.1 },
    { x: 0.5, z: -2.0, yaw: 1.0 },
    { x: 2.5, z: -0.5, yaw: 4.0 },
    { x: 3.8, z: -6.8, yaw: 0.2 },
    { x: -3.5, z: -7.0, yaw: 2.6 },
    { x: -8.0, z: -5.5, yaw: 1.1 },
    { x: 2.0, z: -6.0, yaw: 0.7 },
    { x: 6.0, z: -6.5, yaw: 2.2 },
    { x: 9.5, z: -4.0, yaw: 5.0 },
    { x: 6.0, z: 0.5, yaw: 0.9 },
    { x: 2.5, z: 2.0, yaw: 1.8 },
    { x: -3.0, z: 1.5, yaw: 0.5 },
    { x: -6.0, z: 2.5, yaw: 3.6 },
    { x: 8.5, z: 1.5, yaw: 2.9 },
  ],
  hideSpots: [
    { x: -10.4, z: -1.5, yaw: -H, cover: 0.7 },
    { x: -5.2, z: -6.6, yaw: Math.PI, cover: 0.6 },
    { x: -10.4, z: 2.0, yaw: -H, cover: 0.8 },
    { x: 10.4, z: -3.0, yaw: H, cover: 0.7 },
    { x: 2.0, z: 7.3, yaw: 0, cover: 0.6 },
    { x: 7.5, z: -7.3, yaw: Math.PI, cover: 0.5 },
    { x: -2.0, z: -7.2, yaw: Math.PI, cover: 0.5 },
  ],
  smokers: 2,
  bystanders: 9,
  cigarettesPerSmoker: 2,
  smokerSharpness: 1.0,
  event: { name: "领导巡视", seconds: 60, text: "领导来巡视了，烟人会装模作样地回工位！" },
  tips: ["玻璃隔断挡不住视线，但能挡住人", "从工位之间的过道绕过去", "领导巡视前把证据拍到手"],
};

/* ------------------------------------------------------------------ */
/* 3. 火车站台                                                          */
/* ------------------------------------------------------------------ */
const STATION_PLATFORM: LevelDef = {
  id: "station_platform",
  name: "站台上的烟",
  subtitle: "火车站台",
  blurb: "傍晚的站台，列车进站前的最后一口，谁也舍不得掐。",
  briefing:
    "两名烟人躲在柱子后面，等着列车进站好混进人群里溜走。站台上人声嘈杂，烟雾散得快，但只要你绕到柱子背后，就没有人能替他打掩护。",
  theme: "station_platform",
  difficulty: 3,
  bounds: { w: 34, d: 9 },
  props: [
    // 轨道（z 正方向，不可进入）与护栏
    { kind: "track", x: 0, z: 3.3 },
    { kind: "rail", x: -16, z: 1.6 },
    { kind: "rail", x: -14, z: 1.6 },
    { kind: "rail", x: -12, z: 1.6 },
    { kind: "rail", x: -10, z: 1.6 },
    { kind: "rail", x: -8, z: 1.6 },
    { kind: "rail", x: -6, z: 1.6 },
    { kind: "rail", x: -4, z: 1.6 },
    { kind: "rail", x: -2, z: 1.6 },
    { kind: "rail", x: 0, z: 1.6 },
    { kind: "rail", x: 2, z: 1.6 },
    { kind: "rail", x: 4, z: 1.6 },
    { kind: "rail", x: 6, z: 1.6 },
    { kind: "rail", x: 8, z: 1.6 },
    { kind: "rail", x: 10, z: 1.6 },
    { kind: "rail", x: 12, z: 1.6 },
    { kind: "rail", x: 14, z: 1.6 },
    { kind: "rail", x: 16, z: 1.6 },
    { kind: "train", x: 3, z: 3.4, color: "#2f5d8a" },
    // 站台雨棚（顶棚+立柱，沿 x 方向）
    { kind: "platform_canopy", x: -10, z: -1.6 },
    { kind: "platform_canopy", x: 0, z: -1.6 },
    { kind: "platform_canopy", x: 10, z: -1.6 },
    // 立柱
    { kind: "pillar", x: -12, z: -1.6 },
    { kind: "pillar", x: -6, z: -1.6 },
    { kind: "pillar", x: 0, z: -1.6 },
    { kind: "pillar", x: 6, z: -1.6 },
    { kind: "pillar", x: 12, z: -1.6 },
    // 候车椅
    { kind: "platform_bench", x: -9, z: -0.6, rot: Math.PI },
    { kind: "platform_bench", x: -3, z: -0.6, rot: Math.PI },
    { kind: "platform_bench", x: 3, z: -0.6, rot: Math.PI },
    { kind: "platform_bench", x: 9, z: -0.6, rot: Math.PI },
    // 售票机、信息屏、钟、售货亭（靠 z 负方向侧墙）
    { kind: "ticket_machine", x: -14.5, z: -4.0 },
    { kind: "ticket_machine", x: -13.3, z: -4.0, variant: 1 },
    { kind: "departure_board", x: -4, z: -4.2 },
    { kind: "departure_board", x: 8, z: -4.2 },
    { kind: "station_clock", x: 2, z: -4.0 },
    { kind: "vending_station", x: 13.5, z: -3.8 },
    { kind: "luggage", x: -7.2, z: -3.9, variant: 0 },
    { kind: "luggage", x: 4.6, z: -3.9, variant: 1 },
    { kind: "luggage", x: 10.8, z: -3.9, variant: 2 },
    { kind: "bin", x: -11.0, z: -3.9 },
    { kind: "sign", x: -1.5, z: -3.9 },
    { kind: "lamp", x: -15.5, z: -3.9 },
    { kind: "lamp", x: 15.5, z: -3.9 },
  ],
  playerStart: { x: -16.0, z: -0.8, yaw: H },
  exits: [
    { x: 16.2, z: -1.0, yaw: H, label: "站台出口" },
    { x: 16.2, z: -3.0, yaw: H, label: "出站地下通道" },
  ],
  crowdSpots: [
    { x: -13.2, z: -1.5, yaw: 0.5 },
    { x: -10.4, z: -1.5, yaw: 1.4 },
    { x: -7.6, z: -1.5, yaw: 0 },
    { x: -4.6, z: -1.5, yaw: 2.2 },
    { x: -1.6, z: -1.5, yaw: 0.8 },
    { x: 1.6, z: -1.5, yaw: 3.3 },
    { x: 4.6, z: -1.5, yaw: 1.1 },
    { x: 7.6, z: -1.5, yaw: 0.2 },
    { x: 10.4, z: -1.5, yaw: 2.7 },
    { x: 13.6, z: -1.3, yaw: 4.1 },
    { x: -10.2, z: -3.9, yaw: 0.6 },
    { x: -4.5, z: -3.9, yaw: 1.9 },
    { x: 0.8, z: -3.9, yaw: 0.3 },
    { x: 3.5, z: -3.9, yaw: 2.4 },
    { x: 7.5, z: -3.9, yaw: 5.2 },
    { x: 15.0, z: -3.2, yaw: 0.9 },
  ],
  hideSpots: [
    { x: -12.0, z: -2.6, yaw: 0, cover: 0.8 },
    { x: -6.0, z: -2.6, yaw: 0, cover: 0.8 },
    { x: 6.0, z: -2.6, yaw: 0, cover: 0.8 },
    { x: 12.0, z: -2.6, yaw: 0, cover: 0.8 },
    { x: -15.2, z: -3.1, yaw: Math.PI, cover: 0.6 },
    { x: 13.5, z: -2.6, yaw: Math.PI, cover: 0.7 },
    { x: 0.0, z: -2.6, yaw: 0, cover: 0.9 },
  ],
  smokers: 2,
  bystanders: 11,
  cigarettesPerSmoker: 2,
  smokerSharpness: 1.2,
  event: { name: "列车进站", seconds: 60, text: "列车进站，烟雾混进了人群，烟人要溜了!" },
  tips: ["柱子是烟人最好的掩护，也是你的", "列车进站后人群会挡住你的镜头", "别站在黄线边上等车"],
};

/* ------------------------------------------------------------------ */
/* 4. 餐厅                                                              */
/* ------------------------------------------------------------------ */
const RESTAURANT: LevelDef = {
  id: "restaurant",
  name: "饭后一支烟",
  subtitle: "餐厅",
  blurb: "暖灯下的餐厅，饭局刚散，有人的手已经摸向了烟盒。",
  briefing:
    "三名烟人分散在卡座、屏风后和后厨门口，各自等着服务员走远。服务员开始巡场的那一刻，他们会把烟掐得干干净净。七十秒，从他们的视线盲区里找机会。",
  theme: "restaurant",
  difficulty: 4,
  bounds: { w: 20, d: 14 },
  props: [
    // 四周墙体（侧墙缩短，避免与前后墙在转角重叠）
    { kind: "wall", x: 0, z: -7, w: 20 },
    { kind: "wall", x: 0, z: 7, w: 20 },
    { kind: "wall", x: -10, z: 0, w: 13.7, rot: H },
    { kind: "wall", x: 10, z: 0, w: 13.7, rot: H },
    { kind: "door", x: 9.95, z: 0.5, rot: H },
    { kind: "kitchen_door", x: -9.95, z: 5.0, rot: H },
    // 圆桌 4 张（每张 2~4 把椅子）
    { kind: "table_round", x: -6.5, z: -4.0 },
    { kind: "dining_chair", x: -6.5, z: -4.95, rot: 0 },
    { kind: "dining_chair", x: -6.5, z: -3.05, rot: Math.PI },
    { kind: "dining_chair", x: -7.45, z: -4.0, rot: H },
    { kind: "table_round", x: -2.5, z: -4.0 },
    { kind: "dining_chair", x: -2.5, z: -4.95, rot: 0 },
    { kind: "dining_chair", x: -2.5, z: -3.05, rot: Math.PI },
    { kind: "dining_chair", x: -3.45, z: -4.0, rot: H },
    { kind: "dining_chair", x: -1.55, z: -4.0, rot: -H },
    { kind: "table_round", x: -6.5, z: 1.5 },
    { kind: "dining_chair", x: -6.5, z: 0.55, rot: 0 },
    { kind: "dining_chair", x: -6.5, z: 2.45, rot: Math.PI },
    { kind: "dining_chair", x: -5.55, z: 1.5, rot: -H },
    { kind: "table_round", x: 5.5, z: 1.5 },
    { kind: "dining_chair", x: 5.5, z: 0.55, rot: 0 },
    { kind: "dining_chair", x: 5.5, z: 2.45, rot: Math.PI },
    { kind: "dining_chair", x: 4.55, z: 1.5, rot: H },
    { kind: "dining_chair", x: 6.45, z: 1.5, rot: -H },
    // 长桌 2 张
    { kind: "table_long", x: 1.5, z: -4.0 },
    { kind: "dining_chair", x: 0.6, z: -4.9, rot: 0 },
    { kind: "dining_chair", x: 1.5, z: -4.9, rot: 0 },
    { kind: "dining_chair", x: 2.4, z: -4.9, rot: 0 },
    { kind: "dining_chair", x: 0.6, z: -3.1, rot: Math.PI },
    { kind: "dining_chair", x: 1.5, z: -3.1, rot: Math.PI },
    { kind: "dining_chair", x: 2.4, z: -3.1, rot: Math.PI },
    { kind: "table_long", x: 7.0, z: -4.0 },
    { kind: "dining_chair", x: 6.1, z: -4.9, rot: 0 },
    { kind: "dining_chair", x: 7.0, z: -4.9, rot: 0 },
    { kind: "dining_chair", x: 7.9, z: -4.9, rot: 0 },
    { kind: "dining_chair", x: 6.1, z: -3.1, rot: Math.PI },
    { kind: "dining_chair", x: 7.0, z: -3.1, rot: Math.PI },
    { kind: "dining_chair", x: 7.9, z: -3.1, rot: Math.PI },
    // 卡座 3 组（靠 z 负方向墙；离墙留 0.15 米间隙，避免嵌墙）
    { kind: "booth", x: -9.0, z: -6.0 },
    { kind: "booth", x: -4.5, z: -6.0, variant: 1 },
    { kind: "booth", x: 4.5, z: -6.0, variant: 2 },
    // 吧台 + 吧台凳（靠 z 正方向墙）
    { kind: "counter", x: -2.0, z: 6.4 },
    { kind: "bar_stool", x: -3.4, z: 5.6 },
    { kind: "bar_stool", x: -2.6, z: 5.6 },
    { kind: "bar_stool", x: -1.8, z: 5.6 },
    { kind: "bar_stool", x: -1.0, z: 5.6 },
    { kind: "bar_stool", x: -0.2, z: 5.6 },
    // 菜单灯箱（贴墙装饰；离墙面留 0.09 米间隙，避免嵌墙）
    { kind: "menu_board", x: -5.0, z: 6.7 },
    { kind: "menu_board", x: 2.0, z: 6.7 },
    // 屏风
    { kind: "partition", x: -4.0, z: -1.0, rot: H },
    { kind: "partition", x: 2.0, z: -1.0 },
    { kind: "partition", x: 8.5, z: 4.5, rot: H },
    // 绿植、儿童椅、餐车、垃圾桶
    { kind: "plant", x: -9.3, z: 6.3 },
    { kind: "plant", x: 9.3, z: 6.3 },
    { kind: "plant", x: -9.3, z: -1.5 },
    { kind: "plant", x: 9.3, z: -1.5 },
    { kind: "high_chair", x: 4.2, z: 0.6 },
    { kind: "service_cart", x: -1.0, z: 3.5 },
    { kind: "bin", x: 9.3, z: -6.3 },
    // 吊灯（纯装饰；h = 主题天花板高度，灯体贴顶、吊线自然下垂）
    { kind: "pendant_lamp", x: -6.5, z: -4.0, h: 3.4 },
    { kind: "pendant_lamp", x: -2.5, z: -4.0, h: 3.4 },
    { kind: "pendant_lamp", x: 1.5, z: -4.0, h: 3.4 },
    { kind: "pendant_lamp", x: 7.0, z: -4.0, h: 3.4 },
    { kind: "pendant_lamp", x: -6.5, z: 1.5, h: 3.4 },
    { kind: "pendant_lamp", x: 5.5, z: 1.5, h: 3.4 },
  ],
  playerStart: { x: -8.5, z: 2.6, yaw: H },
  exits: [
    { x: 9.3, z: 0.5, yaw: H, label: "餐厅正门" },
    { x: 9.3, z: -5.0, yaw: H, label: "商场侧门" },
  ],
  crowdSpots: [
    { x: -8.5, z: 0.6, yaw: 0.3 },
    { x: -8.2, z: -2.6, yaw: 1.5 },
    { x: -6.2, z: -1.9, yaw: 2.2 },
    { x: -4.5, z: -2.6, yaw: 0.4 },
    { x: -4.5, z: -4.8, yaw: 3.0 },
    { x: -1.0, z: -1.6, yaw: 0.9 },
    { x: -1.0, z: -5.4, yaw: 2.5 },
    { x: -4.5, z: 1.5, yaw: 1.2 },
    { x: -1.5, z: 0.6, yaw: 0.2 },
    { x: 2.0, z: 0.2, yaw: 3.4 },
    { x: 2.5, z: -2.4, yaw: 1.7 },
    { x: 5.0, z: -2.2, yaw: 0.6 },
    { x: 8.5, z: -2.0, yaw: 0.1 },
    { x: 8.0, z: 1.5, yaw: 4.2 },
    { x: 3.0, z: 4.5, yaw: 1.0 },
    { x: -5.5, z: 5.0, yaw: 2.0 },
    { x: 6.5, z: 5.5, yaw: 0.7 },
  ],
  hideSpots: [
    { x: -4.7, z: -1.0, yaw: -H, cover: 0.8 },
    { x: 3.6, z: -1.0, yaw: H, cover: 0.7 },
    { x: 9.2, z: 5.2, yaw: H, cover: 0.8 },
    { x: -9.3, z: 4.4, yaw: -H, cover: 0.7 },
    { x: 9.3, z: 3.0, yaw: H, cover: 0.6 },
    { x: -9.3, z: -3.4, yaw: -H, cover: 0.6 },
    { x: 9.3, z: -3.4, yaw: H, cover: 0.6 },
    { x: 2.2, z: 6.3, yaw: 0, cover: 0.5 },
  ],
  smokers: 3,
  bystanders: 11,
  cigarettesPerSmoker: 2,
  smokerSharpness: 1.35,
  event: { name: "服务员巡场", seconds: 70, text: "服务员开始巡场，烟人赶紧掐灭了烟!" },
  tips: ["屏风和卡座背后是最好的偷拍位", "服务员巡场时烟人收敛，别硬拍", "餐桌挡不住烟，但能挡住人"],
};

/* ------------------------------------------------------------------ */
/* 5. 夜归人                                                            */
/* ------------------------------------------------------------------ */
const SIDEWALK_NIGHT: LevelDef = {
  id: "sidewalk_night",
  name: "夜归人",
  subtitle: "后巷与街角",
  blurb: "深夜的后巷和街角小广场，霓虹照不到的地方，总有几点火光在闪。",
  briefing:
    "这一关不是一条长街，而是一片后巷围着的街角小广场。三名烟人分散在巷口、垃圾箱和小广场的暗处，每人足足要抽三支。末班公交一到，他们就会从巷子两头溜走。八十秒，这是最难的一场。",
  theme: "sidewalk_night",
  difficulty: 5,
  // 纵深格局（近方形），与第 1 关的长条人行道完全不同
  bounds: { w: 24, d: 22 },
  props: [
    // ---- 北侧一排店铺（霓虹配色），中间留一个巷口 ----
    // 每间宽 5 米、间距 5 米，首尾相接不重叠；靠巷口的两间收窄到 4.4 米，给墙垛让位
    { kind: "shop_front", x: -9.5, z: -10.8, w: 5, color: "#ff3d81", variant: 0 },
    { kind: "shop_front", x: -4.2, z: -10.8, w: 4.4, color: "#31c9ff", variant: 1 },
    { kind: "shop_front", x: 4.2, z: -10.8, w: 4.4, color: "#ffd23d", variant: 2 },
    { kind: "shop_front", x: 9.5, z: -10.8, w: 5, color: "#9d6bff", variant: 3 },
    { kind: "awning", x: -6.5, z: -10.0, color: "#ff3d81" },
    { kind: "awning", x: 6.5, z: -10.0, color: "#31c9ff" },
    // 巷口两边的墙垛（与店铺留 0.3 米间隙，不重叠）
    { kind: "wall", x: -1.2, z: -10.6, w: 0.6, d: 0.6, h: 3 },
    { kind: "wall", x: 1.2, z: -10.6, w: 0.6, d: 0.6, h: 3 },
    // ---- 西侧：后巷（两面墙夹出一条窄道）----
    { kind: "wall", x: -11.2, z: -6, w: 0.4, d: 5, h: 3.4 },
    { kind: "wall", x: -7.6, z: -6, w: 0.4, d: 5, h: 3.4 },
    { kind: "dumpster", x: -9.4, z: -7.6, rot: Math.PI / 2 },
    { kind: "bin", x: -8.6, z: -3.8 },
    // ---- 东侧：另一条后巷 + 垃圾箱 ----
    { kind: "wall", x: 11.2, z: -6, w: 0.4, d: 5, h: 3.4 },
    { kind: "wall", x: 7.6, z: -6, w: 0.4, d: 5, h: 3.4 },
    { kind: "dumpster", x: 9.4, z: -7.6, rot: -Math.PI / 2 },
    { kind: "vending", x: 8.6, z: -3.9, rot: -Math.PI / 2 },
    // ---- 中央街角小广场：花箱围出一圈，中间是树 ----
    { kind: "tree", x: 0, z: 0.5, variant: 1 },
    { kind: "planter", x: -3.2, z: -1.8, w: 2.2, d: 0.7 },
    { kind: "planter", x: 3.2, z: -1.8, w: 2.2, d: 0.7 },
    { kind: "planter", x: -3.2, z: 2.8, w: 2.2, d: 0.7 },
    { kind: "planter", x: 3.2, z: 2.8, w: 2.2, d: 0.7 },
    { kind: "bench", x: -3.2, z: 0.5, rot: Math.PI / 2 },
    { kind: "bench", x: 3.2, z: 0.5, rot: -Math.PI / 2 },
    { kind: "lamp", x: -1.8, z: -3.2 },
    { kind: "lamp", x: 1.8, z: 3.6 },
    // ---- 南侧：马路一侧（不可进入），用护栏与路桩隔开 ----
    { kind: "rail", x: -10, z: 10.4 },
    { kind: "rail", x: -8, z: 10.4 },
    { kind: "rail", x: -6, z: 10.4 },
    { kind: "rail", x: -4, z: 10.4 },
    { kind: "rail", x: -2, z: 10.4 },
    { kind: "rail", x: 2, z: 10.4 },
    { kind: "rail", x: 4, z: 10.4 },
    { kind: "rail", x: 6, z: 10.4 },
    { kind: "rail", x: 8, z: 10.4 },
    { kind: "rail", x: 10, z: 10.4 },
    { kind: "bollard", x: 0, z: 10.4 },
    { kind: "crosswalk", x: 0, z: 9.2 },
    // ---- 零散街景 ----
    { kind: "bike", x: -5.5, z: -8.6, variant: 0 },
    { kind: "bike", x: -4.6, z: -8.6, variant: 1 },
    { kind: "mailbox", x: 5.6, z: -9.2 },
    { kind: "hydrant", x: -5.8, z: 6.2 },
    { kind: "sign", x: 5.8, z: 6.2 },
    { kind: "manhole", x: -6.5, z: 3.5 },
    { kind: "manhole", x: 6.5, z: -2.5 },
  ],
  playerStart: { x: 0, z: 8.6, yaw: Math.PI },
  exits: [
    { x: -9.4, z: -9.4, yaw: Math.PI, label: "西侧后巷" },
    { x: 9.4, z: -9.4, yaw: Math.PI, label: "东侧后巷" },
    { x: 0, z: -10.0, yaw: Math.PI, label: "北侧巷口" },
  ],
  crowdSpots: [
    { x: -1.5, z: 6.5, yaw: 0.2 },
    { x: 1.5, z: 6.5, yaw: -0.2 },
    { x: -5.5, z: 4.5, yaw: 1.2 },
    { x: 5.5, z: 4.5, yaw: -1.2 },
    { x: -6.5, z: 0.5, yaw: 0.6 },
    { x: 6.5, z: 0.5, yaw: -0.6 },
    { x: -1.8, z: 1.5, yaw: 2.2 },
    { x: 1.8, z: 1.5, yaw: -2.2 },
    { x: -1.8, z: -4.5, yaw: 0.4 },
    { x: 1.8, z: -4.5, yaw: -0.4 },
    { x: -5.5, z: -6.2, yaw: 1.0 },
    { x: 5.5, z: -6.2, yaw: -1.0 },
    { x: 0, z: -7.5, yaw: 0 },
    { x: -4.5, z: 7.5, yaw: 3.0 },
    { x: 4.5, z: 7.5, yaw: 3.2 },
    { x: -9.5, z: 5.5, yaw: 1.5 },
    { x: 9.5, z: 5.5, yaw: -1.5 },
    { x: 0, z: 4.2, yaw: 3.1 },
  ],
  hideSpots: [
    // 西侧后巷深处（垃圾箱旁）
    { x: -9.4, z: -5.9, yaw: Math.PI, cover: 0.9 },
    // 东侧后巷深处（垃圾箱旁）
    { x: 9.4, z: -5.9, yaw: Math.PI, cover: 0.9 },
    // 北侧巷口墙垛后
    { x: -1.4, z: -9.6, yaw: Math.PI, cover: 0.7 },
    { x: 1.4, z: -9.6, yaw: Math.PI, cover: 0.7 },
    // 小广场花箱背后
    { x: -3.2, z: -2.6, yaw: 0, cover: 0.6 },
    { x: 3.2, z: 3.6, yaw: Math.PI, cover: 0.6 },
    // 东南角护栏旁
    { x: 6.5, z: 9.2, yaw: 0, cover: 0.5 },
  ],
  smokers: 3,
  bystanders: 12,
  cigarettesPerSmoker: 3,
  smokerSharpness: 1.5,
  event: { name: "末班公交", seconds: 80, text: "末班公交要来了，烟人抽完最后一支就溜!" },
  tips: ["后巷深处最暗，烟人最爱躲那儿", "烟人会换位置，别跟丢", "末班公交前把三支都拍到"],
};

/** 5 个关卡，顺序即难度顺序 */
export const LEVELS: LevelDef[] = [BUS_STOP, OFFICE, STATION_PLATFORM, RESTAURANT, SIDEWALK_NIGHT];

interface NamedSpot {
  tag: string;
  s: SpotDef;
}

/**
 * 自检：返回问题描述列表（空数组 = 全部通过）。
 */
export function validateLevels(levels: LevelDef[] = LEVELS): string[] {
  const out: string[] = [];
  const kindSet = new Set<string>(ALL_KINDS);
  if (Object.keys(DEFAULT_SIZES).length !== ALL_KINDS.length) {
    out.push(`[sizes] 尺寸表条目数 ${Object.keys(DEFAULT_SIZES).length} != ALL_KINDS ${ALL_KINDS.length}`);
  }
  for (const k of ALL_KINDS) {
    if (!(k in DEFAULT_SIZES)) out.push(`[sizes] 缺少 ${k} 的默认尺寸`);
  }

  for (const lv of levels) {
    const tag = `[${lv.id}]`;
    if (!(lv.bounds.w > 0) || !(lv.bounds.d > 0)) out.push(`${tag} bounds 尺寸必须为正`);

    for (const p of lv.props) {
      if (!kindSet.has(p.kind)) out.push(`${tag} 未知 PropKind: ${String(p.kind)}`);
    }

    const spots: NamedSpot[] = [{ tag: "playerStart", s: lv.playerStart }];
    lv.exits.forEach((e, i) => spots.push({ tag: `exit#${i}`, s: e }));
    lv.crowdSpots.forEach((c, i) => spots.push({ tag: `crowd#${i}`, s: c }));
    lv.hideSpots.forEach((h, i) => spots.push({ tag: `hide#${i}`, s: h }));

    const hw = lv.bounds.w / 2;
    const hd = lv.bounds.d / 2;
    for (const { tag: st, s } of spots) {
      const isExit = st.startsWith("exit");
      const edge = isExit ? 0.6 : 0.3;
      if (Math.abs(s.x) > hw - edge || Math.abs(s.z) > hd - edge) {
        out.push(`${tag} ${st}(${s.x},${s.z}) 超出 bounds 或离边界不足 ${edge} 米`);
      }
      for (const p of lv.props) {
        if (!isSolid(p)) continue;
        const d = distToProp(p, s.x, s.z);
        if (d < 0.45) {
          out.push(`${tag} ${st}(${s.x},${s.z}) 距 ${p.kind}@(${p.x},${p.z}) 仅 ${d.toFixed(2)} 米（需 ≥0.45）`);
        }
      }
    }

    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i];
        const b = spots[j];
        const d = Math.hypot(a.s.x - b.s.x, a.s.z - b.s.z);
        if (d < 1.2) {
          out.push(`${tag} ${a.tag}(${a.s.x},${a.s.z}) 与 ${b.tag}(${b.s.x},${b.s.z}) 仅 ${d.toFixed(2)} 米（需 ≥1.2）`);
        }
      }
    }

    if (lv.hideSpots.length < lv.smokers * 2) {
      out.push(`${tag} hideSpots ${lv.hideSpots.length} < smokers×2 = ${lv.smokers * 2}`);
    }
    if (lv.exits.length < 2) out.push(`${tag} exits ${lv.exits.length} < 2`);
    if (lv.crowdSpots.length < 12) out.push(`${tag} crowdSpots ${lv.crowdSpots.length} < 12`);

    lv.hideSpots.forEach((h: HideSpotDef, i: number) => {
      let best = Infinity;
      let bestKind = "";
      for (const p of lv.props) {
        if (!isSolid(p)) continue;
        const d = distToProp(p, h.x, h.z);
        if (d < best) {
          best = d;
          bestKind = p.kind;
        }
      }
      if (best > 1.2) {
        out.push(`${tag} hide#${i}(${h.x},${h.z}) 距最近遮挡物 ${best.toFixed(2)} 米（需 ≤1.2），最近的是 ${bestKind || "无"}`);
      }
      if (h.cover < 0.4 || h.cover > 0.9) out.push(`${tag} hide#${i} cover ${h.cover} 超出 0.4~0.9`);
    });
  }
  return out;
}


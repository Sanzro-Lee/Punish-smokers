/**
 * 关卡数据契约。
 * 约定：单位为米；Y 向上；地面 y=0；关卡平面中心在原点；
 * 角色面朝方向用 yaw 表示（yaw=0 朝 +Z，yaw 增大向 +X 方向转，即 x=sin(yaw), z=cos(yaw)）。
 */

export interface Vec2 {
  x: number;
  z: number;
}

/** 场景主题：决定天空、雾、灯光、地面材质 */
export type LevelTheme =
  | 'bus_stop_day' // 白天街道公交站
  | 'office' // 室内办公室（白天，窗外阳光）
  | 'station_platform' // 傍晚火车站台
  | 'restaurant' // 室内餐厅（暖色灯光）
  | 'sidewalk_night'; // 夜晚马路人行道

export type PropKind =
  // 通用
  | 'wall' // 实体墙
  | 'glass_wall' // 玻璃隔断（挡人不挡视线）
  | 'pillar' // 柱子
  | 'bench' // 长椅（可坐）
  | 'bin' // 垃圾桶
  | 'planter' // 花箱
  | 'plant' // 盆栽
  | 'vending' // 自动售货机
  | 'sign' // 指示牌/广告牌（立柱）
  | 'lamp' // 路灯/立灯
  | 'fence' // 栏杆（矮）
  | 'rail' // 护栏
  // 公交站
  | 'shelter' // 公交候车亭（顶棚+背板+侧板）
  | 'bus' // 公交车（占位，停在车道上）
  | 'stop_sign' // 站牌
  | 'tree' // 行道树
  | 'shop_front' // 临街店铺立面（装饰墙）
  | 'awning' // 雨棚
  | 'parked_car' // 路边停的车
  | 'bike' // 共享单车
  | 'hydrant' // 消防栓
  | 'mailbox' // 邮筒
  | 'bollard' // 路桩
  | 'dumpster' // 垃圾箱
  | 'manhole' // 井盖（纯装饰，不挡路）
  | 'crosswalk' // 斑马线（纯装饰）
  // 办公室
  | 'desk' // 办公桌（带显示器）
  | 'office_chair' // 办公椅
  | 'cubicle' // 隔断工位（半高隔板）
  | 'cabinet' // 文件柜
  | 'printer' // 打印机
  | 'water_cooler' // 饮水机
  | 'whiteboard' // 白板
  | 'sofa' // 沙发
  | 'coffee_table' // 茶几
  | 'door' // 门（装饰，嵌在墙上）
  | 'ceiling_light' // 吊顶灯（装饰，不挡路）
  // 火车站台
  | 'platform_canopy' // 站台雨棚（顶棚+立柱）
  | 'train' // 列车车厢（停靠在轨道上）
  | 'platform_bench' // 站台候车椅
  | 'ticket_machine' // 自动售票机
  | 'departure_board' // 车次信息屏
  | 'station_clock' // 站台钟
  | 'luggage' // 行李箱
  | 'track' // 轨道与道床（纯装饰，不可进入）
  | 'vending_station' // 站台售货亭
  // 餐厅
  | 'table_round' // 圆桌
  | 'table_long' // 长桌
  | 'dining_chair' // 餐椅
  | 'booth' // 卡座
  | 'counter' // 吧台/收银台
  | 'bar_stool' // 吧台凳
  | 'menu_board' // 菜单灯箱
  | 'pendant_lamp' // 吊灯（装饰）
  | 'kitchen_door' // 后厨门（装饰）
  | 'high_chair' // 儿童椅
  | 'partition' // 餐厅隔断屏风
  | 'service_cart'; // 餐车

export interface PropDef {
  kind: PropKind;
  x: number;
  z: number;
  /** 绕 Y 轴旋转（弧度）。只建议用 0 / ±π/2 / π / 任意角度（碰撞按有向包围盒处理） */
  rot?: number;
  /** 尺寸覆盖（米）。省略则用该 kind 的默认尺寸 */
  w?: number;
  d?: number;
  h?: number;
  /** 主色覆盖（CSS 颜色字符串） */
  color?: string;
  /** 变体序号（0..3），给同一种道具做外观变化 */
  variant?: number;
}

export interface SpotDef {
  x: number;
  z: number;
  /** 站立朝向 */
  yaw: number;
}

/** 烟人的隐蔽抽烟点：通常背对人群、靠墙或靠柱 */
export interface HideSpotDef extends SpotDef {
  /** 隐蔽度 0..1：越高越难被玩家正面看到（烟人会面朝 yaw 方向抽） */
  cover: number;
}

/** 事件描述：倒计时归零时发生的事（例如公交车进站，烟人会趁机溜走） */
export interface ArrivalEvent {
  /** 事件名，显示在倒计时旁 */
  name: string;
  /** 倒计时秒数 */
  seconds: number;
  /** 事件发生时的提示语 */
  text: string;
}

export interface LevelDef {
  id: string;
  /** 关卡名 */
  name: string;
  /** 副标题（地点） */
  subtitle: string;
  /** 一句话简介（菜单用） */
  blurb: string;
  /** 开场简报（2~3 句） */
  briefing: string;
  theme: LevelTheme;
  /** 难度 1..5 */
  difficulty: number;

  /** 可行走区域尺寸（米），以原点为中心。超出即视为墙 */
  bounds: { w: number; d: number };
  /** 道具。是否挡路/挡视线由 kind 的默认规则决定，可用 collides 覆盖 */
  props: PropDef[];
  /** 覆盖某类道具是否产生碰撞体（不填用默认） */
  noCollide?: PropKind[];
  /** 覆盖某类道具是否挡视线（玻璃默认不挡） */
  blocksSight?: PropKind[];

  /** 玩家出生点与朝向 */
  playerStart: SpotDef;
  /** 出口：烟人抽完会从这里离开；至少 1 个 */
  exits: (SpotDef & { label: string })[];
  /** 路人驻足点：路人会在这些点之间走动/停留 */
  crowdSpots: SpotDef[];
  /** 烟人候选抽烟点 */
  hideSpots: HideSpotDef[];

  /** 本关烟人数量 */
  smokers: number;
  /** 本关无辜路人数量（男女混合） */
  bystanders: number;
  /** 每名烟人抽完几支就溜 */
  cigarettesPerSmoker: number;
  /** 烟人警觉速度倍率（越高越难偷拍） */
  smokerSharpness: number;

  event: ArrivalEvent;
  /** 开场提示（3~4 条短句） */
  tips: string[];
}

/** 碰撞体：有向包围盒（2D 平面内） */
export interface Collider {
  x: number;
  z: number;
  /** 半宽（局部 X） */
  hw: number;
  /** 半深（局部 Z） */
  hd: number;
  /** 旋转角 */
  rot: number;
  /** 高度（米），用于视线判定：低于眼睛高度的不挡视线 */
  h: number;
  /** 是否挡视线 */
  blocksSight: boolean;
  /** 是否挡路 */
  solid: boolean;
  /** 来源道具序号 */
  propIndex: number;
}

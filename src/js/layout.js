// World layout: every landmark, house and track feature lives here so the
// exploration map, the sled run and the finale agree on where things are.
const face = (dx, dz) => Math.atan2(dx, dz);
const toward = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

export const WORLD = { R: 150, PLAY_R: 127 };
export const SQUARE = { x: 0, z: 20, r: 9.5 };
export const TREE = { x: 0, z: 20 };
export const LAKE = { x: -62, z: 30, r: 21, y: -0.32 };
export const ICE_GRID = { cx: -62, cz: 30, n: 7, cell: 2.5 };
export const TOWER = { x: 24, z: -110, rot: toward(24, -110, 0, -60) };
export const POST = { x: -50, z: -110, rot: toward(-50, -110, -30, -95) };
export const BAKERY = { x: 26, z: 21, rot: face(-1, 0) };
export const WINDMILL = { x: 86, z: -16, rot: toward(86, -16, 0, 20) };
export const CABINET = { x: -15.5, z: 8.5, rot: toward(-15.5, 8.5, 0, 20) };
export const SPAWN = { x: -3, z: 0, heading: Math.PI * 0.02 };

export const TRACK_HALF = 4.2;
// Sled-run course: from the post office on the ridge, switchbacks down the hill,
// down the main street, around the great tree, round the frozen lake, back to the square.
export const TRACK_POINTS = [
  [-38, -106], [-14, -103], [14, -99], [40, -94], [62, -88], [76, -79], [72, -69],
  [50, -66], [22, -68], [-6, -71], [-30, -72], [-50, -67], [-60, -57], [-52, -47],
  [-32, -45], [-12, -44], [-3, -36], [0, -22], [0, -8], [2, 3], [10, 10], [13.5, 20],
  [9.5, 30], [0, 33.5], [-11, 31], [-24, 25], [-40, 14], [-58, 4], [-78, 9], [-89, 24],
  [-88, 42], [-74, 55], [-54, 58], [-38, 50], [-28, 41], [-19, 34],
];

const H = (o) => Object.assign({ w: 7, d: 6, h: 4.2, rh: 3.2 }, o);
export const HOUSES = [
  // hill road
  H({ id: 'h12', name: '松针家', x: 40, z: -108, rot: face(0, 1), w: 7.5, d: 6, h: 4, roof: 'snow', body: 0, door: 'red', deliver: true }),
  H({ id: 'h13', name: '白桦家', x: 30, z: -55, rot: face(0, -1), w: 6.6, d: 6, h: 4.6, roof: 'pink', body: 1, door: 'mint', deliver: true }),
  H({ id: 'h14', name: '榛子家', x: -26, z: -85, rot: face(0, 1), w: 7.8, d: 6.4, h: 3.8, roof: 'choc', body: 2, door: 'red', deliver: true }),
  H({ id: 'h15', name: '糖枫家', x: -34, z: -33, rot: face(0, -1), w: 6.8, d: 6, h: 4.4, roof: 'mint', body: 0, door: 'red', deliver: true }),
  // main street
  H({ id: 'h1', name: '肉桂家', x: 12.5, z: -33, rot: face(-1, 0), w: 7, d: 6.4, h: 5.6, rh: 3.4, roof: 'pink', body: 1, door: 'mint', deliver: true, tall: true }),
  H({ id: 'h2', name: '薄荷家', x: -12.5, z: -27, rot: face(1, 0), w: 7.6, d: 6, h: 4, roof: 'snow', body: 0, door: 'red', deliver: true }),
  H({ id: 'h3', name: '蜂蜜家', x: 12.5, z: -19, rot: face(-1, 0), w: 6.4, d: 6, h: 4.4, roof: 'choc', body: 2, door: 'red', deliver: true }),
  H({ id: 'h4', name: '杏仁家', x: -12.5, z: -12, rot: face(1, 0), w: 7, d: 6.2, h: 5.2, roof: 'mint', body: 1, door: 'mint', deliver: true, tall: true }),
  H({ id: 'h5', name: '可可家', x: 12.5, z: -5, rot: face(-1, 0), w: 7.4, d: 6, h: 4.2, roof: 'snow', body: 0, door: 'red', deliver: true }),
  H({ id: 'h6', name: '枫糖家', x: -13, z: 1.5, rot: face(1, 0), w: 6.6, d: 6, h: 4.6, roof: 'pink', body: 2, door: 'red', deliver: true }),
  // around the square
  H({ id: 'h7', name: '奶油家', x: 25, z: 39, rot: toward(25, 39, 0, 20), w: 7.4, d: 6.2, h: 4.4, roof: 'mint', body: 1, door: 'red', deliver: true }),
  H({ id: 'h8', name: '姜糖家', x: -19, z: 45, rot: toward(-19, 45, 0, 20), w: 7, d: 6, h: 4.8, roof: 'choc', body: 0, door: 'mint', deliver: true }),
  // lake road
  H({ id: 'h9', name: '雪梨家', x: -64, z: -9, rot: face(0, 1), w: 7.2, d: 6, h: 4.2, roof: 'pink', body: 2, door: 'red', deliver: true }),
  H({ id: 'h10', name: '松果家', x: -103, z: 30, rot: face(1, 0), w: 6.8, d: 6.2, h: 4.6, roof: 'snow', body: 1, door: 'mint', deliver: true }),
  H({ id: 'h11', name: '红莓家', x: -58, z: 71, rot: face(0, -1), w: 7.6, d: 6, h: 4, roof: 'mint', body: 0, door: 'red', deliver: true }),
  // quiet lanes (not on the course)
  H({ id: 'e1', name: '糖霜小屋', x: 46, z: 9, rot: face(-1, 0), w: 6.4, d: 5.8, h: 4, roof: 'choc', body: 1, door: 'red' }),
  H({ id: 'e2', name: '雪球小屋', x: 50, z: 31, rot: face(-1, 0), w: 7, d: 6, h: 4.6, roof: 'pink', body: 2, door: 'mint', tall: true }),
  H({ id: 'e3', name: '星光小屋', x: 38, z: 54, rot: toward(38, 54, 0, 20), w: 6.6, d: 6, h: 4.2, roof: 'snow', body: 0, door: 'red' }),
  H({ id: 'e4', name: '炉火小屋', x: -36, z: -6, rot: toward(-36, -6, 0, 20), w: 6.6, d: 5.8, h: 4.2, roof: 'mint', body: 1, door: 'red' }),
  H({ id: 'e5', name: '铃兰小屋', x: 60, z: -40, rot: toward(60, -40, 0, 0), w: 6.4, d: 5.8, h: 4, roof: 'snow', body: 2, door: 'mint' }),
];

// Small silhouette houses on the far rim give the skyline depth.
export const FAR_HOUSES = (() => {
  const out = [];
  const angles = [200, 212, 226, 238, 252, 262, 276, 290, 302, 318, 330, 344, 8, 22, 160, 172];
  angles.forEach((deg, i) => {
    const a = (deg * Math.PI) / 180, r = 112 + (i % 3) * 5;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    out.push({ id: 'f' + i, x, z, rot: toward(x, z, 0, 0), s: 0.7 + (i % 4) * 0.08, roof: ['snow', 'pink', 'mint', 'choc'][i % 4] });
  });
  return out;
})();

export const RAMPS = [
  { at: [44, -93], u: 0 },
  { at: [26, -68], u: 0 },
  { at: [-40, -70], u: 0.5 },
  { at: [-24, -45], u: -0.5 },
  { at: [-72, 7], u: 0 },
];
export const SNOWMEN = [
  { at: [64, -87], u: 2.2 },
  { at: [6, -70], u: -2.2 },
  { at: [-58, -58], u: 0.6 },
  { at: [0, -16], u: 2.4 },
  { at: [-66, 5], u: -2.2 },
  { at: [-89, 36], u: 2.0 },
];
export const GATES = [
  { at: [-22, -104] }, { at: [72, -73] }, { at: [-16, -71.5] }, { at: [-56, -52] },
  { at: [-1, -30] }, { at: [6, 31.5] }, { at: [-84, 16] }, { at: [-46, 55] },
];

export const NPCS = [
  { id: 'mayor', name: '姜伯伯', role: '村长', x: -9, z: 9, rot: toward(-9, 9, -3, 0), scarf: '#d8433f' },
  { id: 'baker', name: '糖霜婆婆', role: '面包师', x: 20.5, z: 24.5, rot: toward(20.5, 24.5, 10, 20), scarf: '#f08aa6', apron: true },
  { id: 'post', name: '阿饼', role: '邮差', x: -43, z: -101, rot: toward(-43, -101, -30, -90), scarf: '#3e7fc1', hat: 'cap' },
  { id: 'keeper', name: '丁爷爷', role: '守钟人', x: 18, z: -101, rot: toward(18, -101, 0, -80), scarf: '#7a5bd0', beard: true },
  { id: 'kid', name: '小栗', role: '冰湖小孩', x: -43, z: 36, rot: toward(-43, 36, -30, 30), scarf: '#2f9e74', hat: 'bobble' },
];

export const POIS = [
  { id: 'tree', label: '圣诞大树', x: 0, z: 20, r: 10, verb: '交出愿望之灯' },
  { id: 'cabinet', label: '降临日历柜', x: -15.5, z: 8.5, r: 5.5, verb: '打开日历' },
  { id: 'cookie', label: '糖霜工坊', x: 19.5, z: 21, r: 6.5, verb: '进入面包房', game: true, npc: 'baker' },
  { id: 'sledrun', label: '雪橇速递', x: -40, z: -103, r: 7.5, verb: '开始速递', game: true, npc: 'post' },
  { id: 'ice', label: '冰湖灯谜', x: -44, z: 32, r: 7, verb: '去冰面上', game: true, npc: 'kid' },
  { id: 'bells', label: '钟楼合奏', x: 21, z: -100, r: 7, verb: '登上钟楼', game: true, npc: 'keeper' },
];

export const GAME_INFO = {
  sledrun: { name: '雪橇速递', place: '山顶邮局', who: '邮差阿饼', light: '速递之灯', blurb: '驾雪橇冲下山坡，接住礼物，掐准时机投进烟囱。' },
  ice: { name: '冰湖灯谜', place: '冰湖', who: '小栗', light: '冰湖之灯', blurb: '灯笼在冰面上一滑到底，想清楚再推。' },
  cookie: { name: '糖霜工坊', place: '面包房', who: '糖霜婆婆', light: '糖霜之灯', blurb: '亲手挤糖霜、刷彩釉，做一块属于你的饼干。' },
  bells: { name: '钟楼合奏', place: '钟楼', who: '丁爷爷', light: '钟声之灯', blurb: '跟着雪花敲钟，再谱一段零点的钟声。' },
};

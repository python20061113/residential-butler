import { basename, dirname, relative, resolve, sep } from 'node:path';

const groups = [
  ['sysvault', '地下室', '系统与程序书墙', /(?:windows|program files|programdata|appdata|winsxs|system32|syswow64|node_modules|__pycache__|site-packages)/i],
  ['store', '地下室', '冷备书墙与收纳箱', /(?:xboxgames|wegameapps|saved games|steam|gamesave|backup|备份|归档|archive|虚拟机|baidunetdisk|kugou|i4tools|gptsovits|crossdevice)/i],
  ['lounge', '玄关', '鞋柜', /(?:^|[\\/])(?:desktop|downloads?|桌面|下载)$/i],
  ['utility', '家务间', '设备柜', /(?:network watch|工具|驱动)/i],
  ['gallery', '展示厅', '玻璃相册柜', /(?:pictures?|videos?|music|photos?|gallery|相册|图片|照片|摄影|视频|音乐|cloudmusic|gamevideos)/i],
  ['study', '书房', '文件书柜', /(?:documents?|文档|合同|工作|项目|论文|报告|简历)/i],
];

export const rooms = [
  ['lounge', '玄关', '鞋柜'], ['study', '书房', '文件书柜'],
  ['gallery', '展示厅', '玻璃相册柜'], ['utility', '家务间', '设备柜'],
  ['store', '地下室', '冷备书墙与收纳箱'],
  ['sysvault', '地下室', '系统与程序书墙'],
  ['archive', '地下室', '综合档案壁柜'],
];

export function location(path, root, isDirectory) {
  const parts = relative(root, isDirectory ? path : dirname(path)).split(sep).filter(Boolean);
  const match = parts.map((part, depth) => ({ part, depth, group: groups.find(item => item[3].test(part)) }))
    .filter(item => item.group).at(-1);
  const [key, room, cabinet] = match?.group ?? rooms.at(-1);
  const base = match?.depth ?? 0;
  const boxes = parts.slice(base);
  const drive = resolve(root).replace(/[\\/]$/, '');
  const trail = [room, cabinet, `${drive || '/'} 抽屉`, ...boxes];
  return { key, room, cabinet, trail: trail.join(' / '), name: basename(path) || drive };
}

export const schema = `
  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL, is_folder INTEGER NOT NULL,
    room_key TEXT NOT NULL, room TEXT NOT NULL, cabinet TEXT NOT NULL, trail TEXT NOT NULL, ext TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS entries_folder ON entries(is_folder, id);
  CREATE INDEX IF NOT EXISTS entries_room ON entries(room_key, is_folder, id);
`;

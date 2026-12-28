import { dirname } from 'node:path';
import { furnishings } from './web/furnishings.js';

export const MAPPING_VERSION = 3;

const CONTAINER_ROOT_RE = /^(?:[A-Z]:\\?|[A-Z]:\\Users|[A-Z]:\\Users\\[^\\]+|[A-Z]:\\(?:Windows|Program Files(?: \(x86\))?|ProgramData|XboxGames|WeGameApps)|[A-Z]:\\Users\\[^\\]+\\(?:AppData(?:\\(?:Local|Roaming|LocalLow))?|CrossDevice))$/i;

export function isContainerRoot(path) {
  return CONTAINER_ROOT_RE.test(String(path || '').replace(/[\\/]+$/, '').replace(/^[A-Z]:$/i, m => m + '\\'));
}

const SYS_VAULT_RE = /(?:^|[\\/])(?:Windows|Program Files(?: \(x86\))?|ProgramData|AppData|Recovery|PerfLogs|Config\.Msi|inetpub|eSupport|Drcom|WinSxS|System32|SysWOW64|node_modules|__pycache__|site-packages|Temp|Tmp|Cache|Caches|Logs)(?:[\\/]|$)/i;
const COLD_STORE_RE = /(?:^|[\\/])(?:XboxGames|WeGameApps|Saved Games|Steam|GameSave|Backup|备份|归档|Archive|虚拟机[^\\/]*|BaiduNetdisk[^\\/]*|KuGou|i4Tools[^\\/]*|GPTSoVITS[^\\/]*|mod\.io|ansel|CrossDevice|预测数据|BTC_simulation[^\\/]*)(?:[\\/]|$)/i;
const DOT_CONFIG_RE = /(?:^|[\\/])\.[^\\/]+(?:[\\/]|$)/;

export function furnitureKey(path, oldKey, ext = '') {
  if (SYS_VAULT_RE.test(path)) return 'sysvault';
  if (COLD_STORE_RE.test(path)) return 'store';
  if (DOT_CONFIG_RE.test(path)) return 'archive';
  const name = path.split(/[\\/]/).at(-1) || '';
  const area = ext ? dirname(path) : path;
  if (/食谱|烹饪|菜谱|冷藏|冰箱|grocery|groceries|meal prep|fridge/i.test(area + '/' + name)) return 'fridge';
  if (/厨具|厨房|家用|账单|kitchen|household|bills?/i.test(area)) return 'pantry';
  if (/衣帽|穿搭|服装|wardrobe|closet|linen|fashion/i.test(area)) return 'linen';
  if (/日记|个人笔记|journal|diary|私人|随笔|typora笔记|bedroom/i.test(area)) return 'night';
  if (/快捷|常用|待办|todo|frequent|Favorites|Links/i.test(area)) return 'coffee';
  if (/(?:^|[\\/])(?:Desktop|Downloads?|桌面|下载)(?:[\\/]|$)/i.test(area)) return 'lounge';
  if (/(?:^|[\\/])(?:Network Watch|工具|驱动)(?:[\\/]|$)/i.test(area)) return 'utility';
  if (/(?:^|[\\/])(?:Pictures?|Videos?|Music|Photos?|Gallery|相册|图片|照片|摄影|视频|音乐|CloudMusic|GameVideos|[^\\/]*照片[^\\/]*|[^\\/]*视频[^\\/]*)(?:[\\/]|$)/i.test(area)) return 'gallery';
  if (/(?:^|[\\/])(?:Documents?|文档|合同|工作|项目|论文|报告|简历|[^\\/]*项目)(?:[\\/]|$)/i.test(area)) return 'study';
  return 'archive';
}

export function place(row) {
  const key = furnitureKey(row.path, row.room_key, row.ext);
  const area = furnishings[key] || furnishings.archive;
  const tail = (row.trail || '').split(' / ').slice(2).join(' / ');
  return { ...row, furniture: key, room: area.room, cabinet: area.name,
    trail: [area.floor === 2 ? '二楼' : area.floor === 1 ? '一楼' : '地下室', area.room === '地下室' ? '' : area.room, area.name, tail].filter(Boolean).join(' / ') };
}

import type { PresetPhotoKey } from '../types/wish';

export interface PresetArtOption {
  key: PresetPhotoKey;
  label: string;
  subtitle: string;
}

export const PRESET_ART_OPTIONS: PresetArtOption[] = [
  { key: 'winter-alley', label: '绒雪小巷与红缆车', subtitle: '暖窗灯火与雪帽邮筒' },
  { key: 'felt-snowman', label: '红围巾毛毡小雪人', subtitle: '门阶旁捧信的小旅伴' },
  { key: 'glowing-mushroom', label: '冰晶发光灵菇林', subtitle: '金色涟漪与晶莹水滴' },
  { key: 'lantern-elf', label: '菇伞下的提灯小精灵', subtitle: '秘境深处的温暖守候' },
  { key: 'candy-pine', label: '棉花糖珍珠彩松', subtitle: '马卡龙绒球与复古街灯' },
  { key: 'wishing-tree', label: '粉蓝渐变许愿巨树', subtitle: '星尘盘绕的圣诞夜广场' },
];

export function getPresetIllustrationUrl(key: string): string {
  const id = key.replace(/^preset:\/\//, '');
  const preset = PRESET_ART_OPTIONS.find(item => item.key === id) ?? PRESET_ART_OPTIONS[0];
  return `/postcards/${preset.key}.jpg`;
}

export function resolveWishPhotoUrl(photoUrl: string): string {
  if (!photoUrl || photoUrl.startsWith('preset://')) {
    return getPresetIllustrationUrl(photoUrl || 'preset://winter-alley');
  }
  return photoUrl;
}

export async function compressPhotoToDataUrl(
  file: File,
  maxSide = 820,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取所选图片'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式暂不支持'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('浏览器画布初始化失败'));
          return;
        }
        ctx.fillStyle = '#fffaf5';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

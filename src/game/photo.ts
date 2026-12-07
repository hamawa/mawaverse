// 단체 사진 (2026-12-07, v83): 게임 캔버스를 그대로 찍는다. 위쪽 버튼·채팅창 같은 것은 캔버스 밖(DOM)이라 사진에 들어가지 않는다.
// 서버로 가는 것이 없다. 계산은 shared/photo.ts
import { el } from '../shared/util';
import { modal, toast } from './ui';
import { photoFileName, photoSize, photoStamp, stampFont } from '../shared/photo';

// 게임 캔버스를 사진 한 장으로: 그대로 옮기고 오른쪽 아래에 날짜를 넣는다 (상자 없이 테두리 글자)
export function shootPhoto(src: HTMLCanvasElement, serverMs: number): HTMLCanvasElement {
  const { w, h } = photoSize(src.width, src.height);
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const c = out.getContext('2d')!;
  c.imageSmoothingEnabled = w !== src.width; // 줄일 때만 부드럽게 (그대로 옮길 때는 픽셀 그대로)
  c.imageSmoothingQuality = 'high';
  c.drawImage(src, 0, 0, w, h);
  const f = stampFont(h), pad = Math.round(f * 0.8), text = photoStamp(serverMs);
  c.font = `bold ${f}px sans-serif`; c.textAlign = 'right'; c.textBaseline = 'alphabetic';
  c.lineJoin = 'round'; c.lineWidth = Math.max(3, Math.round(f / 4)); c.strokeStyle = 'rgba(0,0,0,0.7)';
  c.strokeText(text, w - pad, h - pad);
  c.fillStyle = '#ffffff'; c.fillText(text, w - pad, h - pad);
  return out;
}

// 찰칵: 화면이 잠깐 하얗게 번쩍인다
export function photoFlash(): void {
  const f = el('div', { style: 'position:fixed;inset:0;background:#fff;opacity:0.85;z-index:60;pointer-events:none;transition:opacity 0.35s ease-out' });
  document.body.append(f);
  requestAnimationFrame(() => { f.style.opacity = '0'; });
  window.setTimeout(() => f.remove(), 500);
}

// 찍은 사진 보기: 저장(파일로 내려받기) · 공유(폰의 공유 창. 되는 기기에서만: 사진첩 저장·다른 앱으로 보내기)
export async function showPhoto(shot: HTMLCanvasElement, serverMs: number): Promise<void> {
  const blob = await new Promise<Blob | null>((res) => shot.toBlob((b) => res(b), 'image/png'));
  if (!blob) { toast('사진을 만들지 못했습니다.', true); return; }
  const name = photoFileName(serverMs), url = URL.createObjectURL(blob);
  let file: File | null = null;
  try { file = new File([blob], name, { type: 'image/png' }); } catch { file = null; }
  const canShare = !!file && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const img = el('img', { src: url, alt: '찍은 사진', style: 'display:block;max-width:100%;max-height:58vh;margin:0 auto;border-radius:6px' });
  const tip = el('div', { class: 'muted', style: 'font-size:12px;margin-top:6px;text-align:center', text: canShare ? '공유를 누르면 사진첩에 저장하거나 다른 앱으로 보낼 수 있어요.' : '저장을 누르면 사진 파일을 내려받아요.' });
  const save = (): void => { const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); };
  const share = async (): Promise<void> => { try { await navigator.share({ files: [file!] }); } catch { /* 공유 창을 닫았다 */ } };
  modal('📷 찍은 사진', el('div', {}, [img, tip]), [
    ...(canShare ? [{ label: '공유', primary: true, keep: true, onClick: share }] : []),
    { label: '저장', primary: !canShare, keep: true, onClick: save },
    { label: '닫기', onClick: () => {} },
  ], true, () => URL.revokeObjectURL(url));
}

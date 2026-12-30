// 설정 창 (2026-12-21, v101, 저장소 주인 요청: "시스템 설정을 따로 만들고 싶어"). 내 메뉴의 "⚙ 설정".
// 내 메뉴에 흩어져 있던 설정들(소리 · 낮밤 효과 · 화면 꺼짐 방지 · 내기 신청 받지 않기 · 비밀번호 변경 · 회원 탈퇴 · 로그아웃)을 옮겨 오고,
// 화면 밝기 · 채팅창 바탕 색과 투명도 · 몰컴 모드(PC)를 더했다. 저장은 전부 이 브라우저에만 한다 (prefs.ts 머리말).
// 창은 한 번 그려 두고 값이 바뀐 단추의 글만 고친다: 통째로 다시 그리면 끌고 있던 막대가 손에서 떨어진다.
import { el } from '../shared/util';
import { modal, withCloseX } from './ui';
import { prefs, setPrefs, BRIGHT_MIN, BRIGHT_MAX, CHAT_COLORS, MINIMAP_MODES, NAMES_MODES } from './prefs';
import { sfx, soundOn, soundPrefs, setVolume } from './audio';
import { hushMega, hushVoices } from './voice';
import { wakeLockSupported, wakeLockOn, setWakeLock } from './wakelock';

export interface SettingsHost {
  mobile: boolean;
  dayOff(): boolean; setDayOff(off: boolean): void;       // 낮밤 효과 끄기
  toggleSound(): boolean;                                   // 소리를 켜고 끈 뒤 지금 켜져 있는지 돌려준다 (위쪽 소리 버튼도 같이 바뀐다)
  duelOff(): boolean; setDuelOff(off: boolean): void;      // 내기 신청 받지 않기
  logout(): void; changePassword(): void; withdraw(): void; // 계정: 로그아웃 · 비밀번호 변경 · 회원 탈퇴 (창을 닫고 저마다의 확인 창으로 넘어간다)
  setStealth?: (on: boolean) => void;                       // 몰컴 모드 (PC 에서만 넘긴다)
  toast(msg: string, err?: boolean): void;
}

let opened: { close: () => void } | null = null;
export function openSettings(h: SettingsHost): void {
  if (opened) return;
  const body = el('div', { class: 'settings' });
  const section = (title: string): HTMLElement => { const s = el('div', { class: 'set-sec' }, [el('h4', { text: title })]); body.append(s); return s; };
  const row = (label: string, control: Node, note?: string): HTMLElement =>
    el('div', { class: 'set-row' }, [el('div', { class: 'set-label' }, note ? [el('div', { text: label }), el('div', { class: 'muted', text: note })] : [el('div', { text: label })]), control]);
  // 켜고 끄는 단추: 켜져 있으면 초록
  const toggle = (get: () => boolean, set: (on: boolean) => void | Promise<void>): HTMLButtonElement => {
    const b = el('button', { class: 'btn small set-toggle' });
    const paint = (): void => { const on = get(); b.textContent = on ? '켜짐' : '꺼짐'; b.classList.toggle('primary', on); };
    b.onclick = async () => { b.disabled = true; try { await set(!get()); } finally { b.disabled = false; paint(); } };
    paint();
    return b;
  };
  // 막대: 끄는 동안 바로 반영한다
  const slider = (min: number, max: number, value: number, unit: string, onInput: (v: number) => void, onDone?: () => void): HTMLElement => {
    const input = el('input', { type: 'range', min: String(min), max: String(max), value: String(value) });
    const val = el('span', { class: 'muted set-val', text: `${value}${unit}` });
    input.oninput = () => { val.textContent = `${input.value}${unit}`; onInput(Number(input.value)); };
    input.onchange = () => onDone?.();
    return el('div', { class: 'set-slider' }, [input, val]);
  };
  const p = prefs();

  // ── 화면
  const screen = section('화면');
  screen.append(row('화면 밝기', slider(BRIGHT_MIN, BRIGHT_MAX, p.bright, '%', (v) => { setPrefs({ bright: v }); }), '유튜브 영상은 그대로예요.'));
  screen.append(row('낮밤 효과', toggle(() => !h.dayOff(), (on) => { h.setDayOff(!on); }), '끄면 언제나 낮처럼 보이고 비·눈도 그리지 않아요.'));
  // 이름표 (2026-12-30): 넷 중 하나. 설명은 고른 것에 따라 바뀐다
  const names = el('div', { class: 'set-swatches' }), nameRow = row('이름표', names, ' ');
  const paintNames = (): void => {
    for (const b of Array.from(names.children) as HTMLElement[]) b.classList.toggle('primary', b.dataset.id === prefs().names);
    nameRow.querySelector<HTMLElement>('.muted')!.textContent = NAMES_MODES.find((m) => m.id === prefs().names)!.note;
  };
  for (const m of NAMES_MODES) {
    const b = el('button', { class: 'btn small', text: m.name });
    b.dataset.id = m.id;
    b.onclick = () => { setPrefs({ names: m.id }); paintNames(); };
    names.append(b);
  }
  paintNames();
  screen.append(nameRow);
  // 미니맵 (2026-12-29): 셋 중 하나
  const mini = el('div', { class: 'set-swatches' });
  const miniRow = row(h.mobile ? '미니맵' : '미니맵 (M)', mini, '끌어서 옮길 수 있어요.');
  const back = el('button', { class: 'btn small', text: '제자리로', title: '끌어 옮긴 미니맵을 처음 자리로' });
  // 옮겼으면 설명 대신 "제자리로" 단추를 보인다 (폰에서 둘 다 두면 설명이 두 줄로 접혀 창이 넘친다)
  const paintMini = (): void => {
    for (const b of Array.from(mini.children) as HTMLElement[]) b.classList.toggle('primary', b.dataset.id === prefs().minimap);
    const moved = !!prefs().minimapAt;
    back.style.display = moved ? '' : 'none'; miniRow.querySelector<HTMLElement>('.muted')!.style.display = moved ? 'none' : '';
  };
  for (const m of MINIMAP_MODES) {
    const b = el('button', { class: 'btn small', text: m.name });
    b.dataset.id = m.id;
    b.onclick = () => { setPrefs({ minimap: m.id }); paintMini(); };
    mini.append(b);
  }
  back.onclick = () => { setPrefs({ minimapAt: null }); paintMini(); };
  mini.append(back);
  paintMini();
  screen.append(miniRow);
  if (wakeLockSupported()) {
    screen.append(row('화면 꺼짐 방지', toggle(() => wakeLockOn(), async (on) => {
      const ok = await setWakeLock(on);
      if (on && !ok) h.toast('화면 꺼짐 방지를 켜지 못했어요. 기기가 배터리 절약 중일 수 있어요.', true);
    }), '화면이 꺼지지 않아요. (배터리를 더 써요)'));
  }
  if (h.setStealth) {
    const b = el('button', { class: 'btn small', text: '켜기' });
    b.onclick = () => { opened?.close(); h.setStealth?.(true); };
    screen.append(row('몰컴 모드', b, '채팅창과 낚시 상태만 남겨요. 마와폰이 있으면 시세도 보여요.'));
  }

  // ── 소리 (2026-11-18 의 소리 설정 창을 옮겨 왔다)
  const sound = section('소리');
  sound.append(row('소리', toggle(() => soundOn(), () => { h.toggleSound(); })));
  const sp = soundPrefs();
  sound.append(row('배경음악', slider(0, 100, Math.round(sp.music * 100), '', (v) => setVolume('music', v / 100))));
  sound.append(row('효과음', slider(0, 100, Math.round(sp.sfx * 100), '', (v) => setVolume('sfx', v / 100), () => sfx('catch', { k: 2 }))));
  // 목소리 (2026-12-23): 목소리 팩의 채팅 소리와 확성기. 게임 소리가 켜져 있을 때 듣지 않을 것을 고른다
  sound.append(row('채팅 목소리', toggle(() => prefs().voice, (on) => { setPrefs({ voice: on }); if (!on) hushVoices(); }), '목소리 팩을 쓰는 사람의 채팅 소리예요.'));
  sound.append(row('확성기 소리', toggle(() => prefs().mega, (on) => { setPrefs({ mega: on }); if (!on) hushMega(); }), '꺼도 글은 보여요.'));

  // ── 채팅창
  const chat = section('채팅창');
  const swatches = el('div', { class: 'set-swatches' });
  const paintSw = (): void => { for (const b of Array.from(swatches.children) as HTMLElement[]) b.classList.toggle('on', b.dataset.id === prefs().chatColor); };
  for (const c of CHAT_COLORS) {
    const b = el('button', { class: 'set-swatch', title: c.name, text: c.name, style: `background: rgb(${c.rgb.join(', ')})` });
    b.dataset.id = c.id;
    b.onclick = () => { setPrefs({ chatColor: c.id }); paintSw(); };
    swatches.append(b);
  }
  paintSw();
  chat.append(row('바탕 색', swatches));
  chat.append(row('투명도', slider(0, 100, p.chatClear, '%', (v) => { setPrefs({ chatClear: v }); }), '100% 면 바탕이 안 보여요.'));

  // ── 놀이
  const play = section('놀이');
  play.append(row('내기 신청 받기', toggle(() => !h.duelOff(), (on) => { h.setDuelOff(!on); }), '끄면 주사위 대결·낚시 내기 신청이 오지 않아요.'));

  // ── 계정
  const acct = section('계정');
  const lo = el('button', { class: 'btn small', text: '⏻ 로그아웃' });
  lo.onclick = () => { opened?.close(); h.logout(); };
  const pw = el('button', { class: 'btn small', text: '비밀번호 변경' });
  pw.onclick = () => { opened?.close(); h.changePassword(); };
  const out = el('button', { class: 'btn small danger', text: '회원 탈퇴' });
  out.onclick = () => { opened?.close(); h.withdraw(); };
  acct.append(el('div', { class: 'set-btns' }, [lo, pw, out]));
  body.append(el('div', { class: 'muted set-note', text: '화면·소리·채팅창 설정은 이 기기에만 저장돼요.' }));

  const m = modal('⚙ 설정', body, [], false, () => { opened = null; }); // 아래의 닫기 단추는 두지 않는다 (오른쪽 위 ✕ · Esc · 바깥 누르기): 폰(402×714)에서 스크롤 없이 들어가게
  withCloseX(m);
  opened = m;
}

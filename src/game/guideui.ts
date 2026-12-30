// "궁금해요" 창 (2026-12-30, v119. 질문과 찾기는 shared/guide.ts): ❔ 도움말과 첫걸음을 끝낸 창에서 열린다.
//  - 낱말을 치면 바로 찾고, 비워 두면 갈래별로 보여 준다. 답에는 "채팅으로 알려 주기"가 있다: 바로 보내지 않고 입력칸에 채워 준다 (누구에게 가는지 보고 고쳐서 보낼 수 있게).
import { el } from '../shared/util';
import { GUIDE, GUIDE_CATS, guideSay, searchGuide, type GuideCat, type GuideCtx, type GuideEntry } from '../shared/guide';
import { modal, withCloseX } from './ui';

export interface GuideHost { ctx: GuideCtx; say(text: string): void } // say: 채팅 입력칸에 채운다

let opened: { close: () => void } | null = null;
// 찾은 낱말에 노란 칠
function marked(text: string, words: string[]): (Node | string)[] {
  const ws = words.filter((w) => w && text.toLowerCase().includes(w.toLowerCase())).sort((a, b) => b.length - a.length);
  if (!ws.length) return [text];
  const re = new RegExp(`(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((p, i) => (i % 2 ? el('mark', { text: p }) : p));
}

export function openGuide(h: GuideHost, query = ''): void {
  if (opened) return;
  const input = el('input', { type: 'text', placeholder: '낱말로 찾아요 (예: 각성, 미끼, 펫)', maxlength: '30', autocomplete: 'off' });
  input.value = query;
  const cats = el('div', { class: 'cats' }), list = el('div', { class: 'list' });
  let cat: GuideCat = 'new', open: string | null = null; // open: 펼친 질문. null 이면 찾은 것의 첫째
  const card = (e: GuideEntry, on: boolean, words: string[]): HTMLElement => {
    const head = el('button', { class: 'hd' }, [el('span', {}, marked(e.q, words)), el('i', { text: on ? '▴' : '▾' })]);
    head.onclick = () => { open = on ? '' : e.id; draw(); };
    const box = el('div', { class: `q${on ? ' on' : ''}` }, [head]);
    if (on) {
      const say = el('button', { class: 'btn small', text: '💬 채팅으로 알려 주기' });
      say.onclick = () => { m.close(); h.say(guideSay(e, h.ctx)); };
      box.append(el('p', {}, marked(e.a(h.ctx), words)), say);
    }
    return box;
  };
  const draw = (): void => {
    const text = input.value.trim(), found = text ? searchGuide(text, h.ctx) : GUIDE.filter((e) => e.cat === cat), words = text.split(/\s+/);
    const at = open ?? (text ? found[0]?.id : '');
    cats.replaceChildren(...GUIDE_CATS.map((c) => { const b = el('button', { class: !text && c.id === cat ? 'on' : '', text: c.name }); b.onclick = () => { cat = c.id; input.value = ''; open = null; draw(); list.scrollTop = 0; }; return b; }));
    list.replaceChildren(...(found.length ? found.slice(0, 12).map((e) => card(e, e.id === at, words)) : [el('div', { class: 'muted none', text: '찾지 못했어요. 다른 낱말로 찾아보거나, 채팅으로 물어보세요. 다들 알려 줄 거예요.' })]));
  };
  input.oninput = () => { open = null; draw(); list.scrollTop = 0; };
  const m = modal('❔ 궁금해요', el('div', { class: 'faq' }, [input, cats, list, el('div', { class: 'muted foot', text: h.ctx.touch ? '채팅칸에 ?미끼 처럼 쳐도 답이 나와요 (나에게만 보여요).' : '채팅창에 ?미끼 처럼 쳐도 답이 나와요 (나에게만 보여요).' })]), [], false, () => { opened = null; });
  m.root.classList.add('faq-box');
  withCloseX(m);
  opened = m;
  draw();
  if (!h.ctx.touch) input.focus(); // 폰에서는 키보드가 화면을 덮으니 누를 때 뜨게 둔다
}

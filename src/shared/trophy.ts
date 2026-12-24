// 집 벽의 박제 (물고기는 2026-11-17, 곤충은 2026-12-24 저장소 주인 요청: "곤충은 집에 박제가 안되더라고? 곤충류도 되게 해줘").
// homes/{uid}/tr/{자리} = { id, s: 내 최대 크기, b?: 1 }. b 가 있으면 곤충이다: 도감이 다르고(fish/book · bug/book) 크기의 단위도 다르다(cm · mm).
//  id 만으로 가르지 않는 까닭: 물고기 목록은 관리자가 고칠 수 있어서 곤충과 같은 id 가 생길 수 있다. 규칙도 이 표시를 보고 어느 도감에서 찾을지 정한다 (homes/$uid/tr. 손으로 넣은 줄)
// 걸 수 있는 것은 둘이 같다: 내 도감에 있는 전설·신화이고, 꽝이 아니고, 크기가 있는 것 (수상한 낚시터의 따지러 온 신화는 크기가 없어 못 건다)
import { RARITY_NAME, type BookEntry, type CollDef } from './collection';
import { fishById, fmtSize } from './fish';
import { pondFishById } from './pond';
import { bugColl, fmtBugSize } from './bugs';
import { TROPHY_MIN_RARITY, type Trophy } from './home';

export type TrophyKind = 'fish' | 'bug';
const defOf = (kind: TrophyKind, id: string): CollDef | undefined => (kind === 'bug' ? bugColl.byId(id) : fishById(id) ?? pondFishById(id));
const fmtOf = (kind: TrophyKind, n: number): string => (kind === 'bug' ? fmtBugSize(n) : fmtSize(n));

// 걸려 있는 것을 보여 줄 그림과 글 (비어 있거나 모르는 종이면 null)
export function trophyView(t: Trophy | null | undefined): { icon: string; name: string; size: string } | null {
  const kind: TrophyKind = t?.b ? 'bug' : 'fish', f = t ? defOf(kind, t.id) : undefined;
  return t && f ? { icon: f.icon, name: f.name, size: t.s ? fmtOf(kind, t.s) : '' } : null;
}
// 내 도감에서 걸 수 있는 것들: 등급이 높은 것부터, 같은 등급이면 큰 것부터
export function trophyChoices(kind: TrophyKind, book: Record<string, BookEntry>): { trophy: Trophy; label: string }[] {
  return Object.entries(book).map(([id, e]) => ({ id, m: e.m, f: defOf(kind, id) }))
    .filter((x): x is { id: string; m: number; f: CollDef } => !!x.f && !x.f.junk && x.f.max > 0 && x.f.rarity >= TROPHY_MIN_RARITY)
    .sort((a, b) => b.f.rarity - a.f.rarity || b.m - a.m)
    .map(({ id, m, f }) => ({ trophy: { id, s: m, ...(kind === 'bug' ? { b: 1 as const } : {}) }, label: `${f.icon} ${f.name} · ${RARITY_NAME[f.rarity]} · 최대 ${fmtOf(kind, m)}` }));
}

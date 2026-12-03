import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) {
        try { return next(`${spec}.ts`, ctx); } catch {}
        return next(`${spec}/index.ts`, ctx);
      }
      throw e;
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});

const { PRESETS, presetById, FRAME_W, FRAME_H, getSprite, getThumb, clearSpriteCache } = await import('../src/game/sprites/index.ts');
const { drawCustom } = await import('../src/game/sprites/custom.ts');

const EXPECTED = [
  ['x62', 'armor', '풀메탈 아머'],
  ['x63', 'diver', '황동 잠수부'],
  ['x64', 'post', '숲의 우편배달부'],
  ['x65', 'fox', '종이접기 여우'],
  ['x66', 'keeper', '밤길 등불지기'],
  ['x67', 'croc', '악어'],
];

function installCanvasStub() {
  const prev = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      let data = null;
      const marks = [];
      return {
        width: 0,
        height: 0,
        getContext() {
          const ctx = {
            fillStyle: '#000000',
            createImageData(w, h) {
              return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            },
            putImageData(img) {
              data = img.data;
            },
            fillRect(x, y, w, h) {
              marks.push([x, y, w, h, ctx.fillStyle]);
            },
            get _pixels() {
              return data;
            },
          };
          return ctx;
        },
        get _pixels() {
          return data;
        },
        get _marks() {
          return marks;
        },
      };
    },
  };
  return () => {
    if (prev === undefined) delete globalThis.document;
    else globalThis.document = prev;
  };
}

function opaqueCount(buf) {
  return buf.data.filter(Boolean).length;
}

function hexAt(rgba, x, y, w = FRAME_W) {
  const i = (y * w + x) * 4;
  if (!rgba[i + 3]) return null;
  return '#' + [rgba[i], rgba[i + 1], rgba[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
}

test('신규 6종 프리셋이 기존 ID를 유지한 채 x62~x67로 선택 가능하다', () => {
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  assert.equal(presetById('m01').id, 'm01');
  assert.equal(presetById('f50').id, 'f50');
  assert.equal(presetById('x01').id, 'x01');
  assert.equal(presetById('x61').id, 'x61');

  for (const [id, customId, name] of EXPECTED) {
    assert.ok(id.length <= 8, `${id} 길이가 DB 규칙(<=8)을 초과함`);
    const p = presetById(id);
    assert.equal(p.id, id);
    assert.equal(p.group, 'x');
    assert.equal(p.name, name);
    assert.deepEqual(p.params, { kind: 'custom', id: customId });
  }
});

test('기계날개: 정면의 양쪽 날개와 측면의 단일 날개가 구분된다', async (t) => {
  t.after(installCanvasStub());
  const { WINGS } = await import('../src/shared/shop.ts');
  const { drawHat } = await import('../src/game/cosmetics.ts');
  const choice = WINGS.find((item) => item.name === '기계날개');
  assert.ok(choice, '날개 카테고리에 없음');
  const drawn = [];
  const world = { drawImage: (canvas) => drawn.push(canvas), save() {}, restore() {}, translate() {}, scale() {} };
  const spans = [];
  for (const dir of [0, 1, 2, 3]) {
    drawn.length = 0;
    drawHat(world, choice.id, 32, 32, 3, dir);
    const xs = drawn.flatMap((canvas) => canvas._marks.map(([x]) => x));
    assert.ok(xs.length > 0, `${dir}: 월드에 날개 픽셀이 표시되지 않음`);
    spans.push(Math.max(...xs) - Math.min(...xs) + 1);
  }
  assert.ok(spans[1] < spans[0] && spans[2] < spans[0], '측면에도 정면의 양쪽 날개가 표시됨');
});

test('신규 6종 모두 24×36 크기에서 정면·옆·뒷모습이 서로 다르고, 걷기 프레임(1·3)과 점프 포즈가 구분된다', () => {
  for (const [, customId] of EXPECTED) {
    const front = drawCustom(customId, 0, 0, 'none');
    const side = drawCustom(customId, 1, 0, 'none');
    const back = drawCustom(customId, 3, 0, 'none');

    assert.equal(front.w, FRAME_W);
    assert.equal(front.h, FRAME_H);
    assert.ok(opaqueCount(front) > 100, `${customId} front 비어 있음`);
    assert.ok(opaqueCount(side) > 100, `${customId} side 비어 있음`);
    assert.ok(opaqueCount(back) > 100, `${customId} back 비어 있음`);
    assert.notDeepEqual(front.data, side.data, `${customId} front/side 동일`);
    assert.notDeepEqual(front.data, back.data, `${customId} front/back 동일`);
    assert.notDeepEqual(side.data, back.data, `${customId} side/back 동일`);

    for (const dir of [0, 1, 3]) {
      const f0 = drawCustom(customId, dir, 0, 'none');
      const f1 = drawCustom(customId, dir, 1, 'none');
      const f2 = drawCustom(customId, dir, 2, 'none');
      const f3 = drawCustom(customId, dir, 3, 'none');
      const jp = drawCustom(customId, dir, 0, 'jump');

      assert.deepEqual(f2.data, f0.data, `${customId} dir=${dir} frame 2 정지 기준 불일치`);
      assert.notDeepEqual(f1.data, f0.data, `${customId} dir=${dir} frame 1 움직임 없음`);
      assert.notDeepEqual(f3.data, f0.data, `${customId} dir=${dir} frame 3 움직임 없음`);
      assert.notDeepEqual(f1.data, f3.data, `${customId} dir=${dir} frame 1/3 좌우 발 교차 없음`);
      assert.notDeepEqual(jp.data, f0.data, `${customId} dir=${dir} jump 포즈 변화 없음`);
    }
  }
});

test('getSprite 는 오른쪽(dir=2)을 왼쪽(dir=1)의 좌우 반전으로 만들고, 시안 색상·외곽선을 변형하지 않는다', () => {
  const restore = installCanvasStub();
  try {
    clearSpriteCache();
    for (const [id] of EXPECTED) {
      const left = getSprite(id, 1, 0, 'none');
      const right = getSprite(id, 2, 0, 'none');
      const thumb = getThumb(id);
      const front = getSprite(id, 0, 0, 'none');
      assert.equal(thumb, front);
      assert.equal(left.width, 24);
      assert.equal(left.height, 36);

      const lp = left._pixels;
      const rp = right._pixels;
      for (let y = 0; y < FRAME_H; y++) {
        for (let x = 0; x < FRAME_W; x++) {
          assert.equal(hexAt(rp, FRAME_W - 1 - x, y), hexAt(lp, x, y), `${id} mirror mismatch at (${x},${y})`);
        }
      }
    }

    // 대표 색상·외곽선 보존 검증 (autoShade 로 어두워지거나 외곽선이 두꺼워지지 않아야 함)
    const armorFront = getSprite('x62', 0, 0, 'none')._pixels;
    assert.equal(hexAt(armorFront, 5, 9), '#63f7e8');
    assert.equal(hexAt(armorFront, 8, 4), '#f0f7ec');
    assert.equal(hexAt(armorFront, 7, 3), '#262626');

    const diverFront = getSprite('x63', 0, 0, 'none')._pixels;
    assert.equal(hexAt(diverFront, 8, 10), '#4caca2');
    assert.equal(hexAt(diverFront, 8, 2), '#262626');

    const postFront = getSprite('x64', 0, 0, 'none')._pixels;
    assert.equal(hexAt(postFront, 12, 25), '#eb7052');
    assert.equal(hexAt(postFront, 15, 27), '#ffdb89');

    const foxFront = getSprite('x65', 0, 0, 'none')._pixels;
    assert.equal(hexAt(foxFront, 6, 13), '#4a392d');
    assert.equal(hexAt(foxFront, 4, 6), '#c96542');

    const keeperFront = getSprite('x66', 0, 0, 'none')._pixels;
    assert.equal(hexAt(keeperFront, 11, 10), '#fff4c8');
    assert.equal(hexAt(keeperFront, 11, 19), '#ee983e');

    const crocFront = getSprite('x67', 0, 0, 'none')._pixels;
    assert.equal(hexAt(crocFront, 5, 8), '#fff3d2');
    assert.equal(hexAt(crocFront, 7, 9), '#262626');
  } finally {
    restore();
  }
});

function parseRgba(css) {
  if (css.startsWith('#')) {
    const h = css.slice(1);
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16), 255];
  }
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return [0, 0, 0, 255];
  const [r, g, b, a = '1'] = m[1].split(',').map((s) => Number(s.trim()));
  return [r, g, b, Math.round(a * 255)];
}

function installCompositeCanvasStub() {
  const prev = globalThis.document;
  const fallbackPixels = new WeakMap();
  const ensurePixels = (cv) => {
    if (cv._pixels && cv._pixels.length === cv.width * cv.height * 4) return cv._pixels;
    let buf = fallbackPixels.get(cv);
    if (!buf || buf.length !== cv.width * cv.height * 4) {
      buf = new Uint8ClampedArray(cv.width * cv.height * 4);
      if (cv._marks?.length) {
        for (const [mx, my, mw, mh, mc] of cv._marks) {
          const [r, g, b, a] = parseRgba(mc);
          for (let y = my; y < my + mh; y++) for (let x = mx; x < mx + mw; x++) {
            if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) continue;
            const i = (y * cv.width + x) * 4;
            buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
          }
        }
      }
      if ('_ctx' in cv) cv._pixels = buf;
      else fallbackPixels.set(cv, buf);
    }
    return buf;
  };
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      let w = 0, h = 0, data = null;
      const cv = {
        _marks: [],
        get width() { return w; },
        set width(v) { w = v; data = null; },
        get height() { return h; },
        set height(v) { h = v; data = null; },
        get _pixels() { return data; },
        set _pixels(v) { data = v; },
        getContext() {
          if (this._ctx) return this._ctx;
          const stack = [];
          let sx = 1, tx = 0;
          const ctx = {
            canvas: cv,
            fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1,
            globalCompositeOperation: 'source-over', font: '', textAlign: 'left', textBaseline: 'alphabetic',
            imageSmoothingEnabled: false, shadowColor: '', shadowBlur: 0,
            createImageData(iw, ih) { return { width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }; },
            putImageData(img) { data = img.data; },
            getImageData(gx, gy, gw, gh) {
              const px = ensurePixels(cv), out = new Uint8ClampedArray(gw * gh * 4);
              for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
                const ix = gx + x, iy = gy + y;
                if (ix < 0 || iy < 0 || ix >= w || iy >= h) continue;
                const si = (iy * w + ix) * 4, di = (y * gw + x) * 4;
                out[di] = px[si]; out[di + 1] = px[si + 1]; out[di + 2] = px[si + 2]; out[di + 3] = px[si + 3];
              }
              return { width: gw, height: gh, data: out };
            },
            fillRect(rx, ry, rw, rh) {
              const px = ensurePixels(cv);
              const [sr, sg, sb, sa] = parseRgba(ctx.fillStyle);
              const a = (sa / 255) * ctx.globalAlpha;
              for (let y = Math.floor(ry); y < Math.floor(ry + rh); y++) {
                for (let x = Math.floor(rx); x < Math.floor(rx + rw); x++) {
                  if (x < 0 || y < 0 || x >= w || y >= h) continue;
                  const i = (y * w + x) * 4;
                  if (ctx.globalCompositeOperation === 'source-atop') {
                    if (!px[i + 3]) continue;
                    px[i] = Math.round(sr * a + px[i] * (1 - a));
                    px[i + 1] = Math.round(sg * a + px[i + 1] * (1 - a));
                    px[i + 2] = Math.round(sb * a + px[i + 2] * (1 - a));
                  } else {
                    px[i] = sr; px[i + 1] = sg; px[i + 2] = sb; px[i + 3] = Math.round(a * 255);
                  }
                }
              }
            },
            drawImage(src, ...args) {
              const spx = ensurePixels(src), dpx = ensurePixels(cv);
              let srx = 0, sry = 0, srw = src.width, srh = src.height, dx = 0, dy = 0, dw = src.width, dh = src.height;
              if (args.length === 2) [dx, dy] = args;
              else if (args.length === 4) [dx, dy, dw, dh] = args;
              else [srx, sry, srw, srh, dx, dy, dw, dh] = args;
              for (let y = 0; y < dh; y++) {
                for (let x = 0; x < dw; x++) {
                  const ix = Math.floor(srx + (x * srw) / dw), iy = Math.floor(sry + (y * srh) / dh);
                  if (ix < 0 || iy < 0 || ix >= src.width || iy >= src.height) continue;
                  const si = (iy * src.width + ix) * 4;
                  if (!spx[si + 3]) continue;
                  const wx = Math.round(tx + sx * (dx + x)), wy = Math.round(dy + y);
                  if (wx < 0 || wy < 0 || wx >= w || wy >= h) continue;
                  const di = (wy * w + wx) * 4;
                  const a = (spx[si + 3] / 255) * ctx.globalAlpha;
                  dpx[di] = Math.round(spx[si] * a + dpx[di] * (1 - a));
                  dpx[di + 1] = Math.round(spx[si + 1] * a + dpx[di + 1] * (1 - a));
                  dpx[di + 2] = Math.round(spx[si + 2] * a + dpx[di + 2] * (1 - a));
                  dpx[di + 3] = Math.max(dpx[di + 3], Math.round(a * 255));
                }
              }
            },
            save() { stack.push([sx, tx]); },
            restore() { const prevTf = stack.pop(); if (prevTf) [sx, tx] = prevTf; },
            translate(x) { tx += sx * x; },
            scale(x) { sx *= x; },
            rotate() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {},
            moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {},
            fill() {}, stroke() {}, setLineDash() {}, measureText(t) { return { width: t.length * 6 }; },
            fillText() {}, strokeText() {},
          };
          this._ctx = ctx;
          return ctx;
        },
      };
      return cv;
    },
  };
  return () => {
    if (prev === undefined) delete globalThis.document;
    else globalThis.document = prev;
  };
}

test('기계날개는 월드 렌더와 잔상에서 캐릭터 몸 뒤로 그려져 x62 어깨·팔과 다른 모자가 가려지지 않는다', async (t) => {
  t.after(installCompositeCanvasStub());
  clearSpriteCache();
  const { render } = await import('../src/game/render.ts');
  const { drawAfterimages, hatBehind, hatPadX } = await import('../src/game/cosmetics.ts');

  assert.equal(hatBehind('wingmech'), true);
  assert.equal(hatBehind('wingangel'), false);
  assert.equal(hatBehind('wingdevil'), false);
  assert.equal(hatBehind('straw'), false);

  const worldCv = document.createElement('canvas');
  worldCv.width = 96; worldCv.height = 96;
  const worldCtx = worldCv.getContext();
  const eng = {
    ctx: worldCtx, cam: { x: 0, y: 0 }, scale: 1, dpr: 1,
    clear() {}, beginWorld() {}, beginScreen() {},
    visibleTiles() { return { x0: 0, y0: 0, x1: 2, y1: 2 }; },
    isTileVisible() { return true; },
    worldToScreen(x, y) { return [x, y]; },
  };
  const map = { id: 't', name: 't', w: 3, h: 3, ground: Array(9).fill(0), objects: Array(9).fill(0), zones: [], spawns: [] };
  // tile (1, 1) -> dx = 32 + (32 - 24)/2 = 36, dy = 32 + 32 - 36 = 28
  const dx = 36, dy = 28;
  render(eng, {
    map,
    entities: [{
      uid: 'u1', nick: '테스트', avatar: 'x62', x: 1, y: 1, dir: 0, moving: false, moveT: 0,
      pose: 'none', poseAt: 0, emoteId: 0, bubble: null, isMe: false, pushAt: 0, hitAt: 0, blockAt: 0, pushDir: 0,
      fishing: null, hat: 'straw', wing: 'wingmech', nameColor: null, fx: null, pet: null,
    }],
    rooms: {}, now: 1000, serverNow: 1000, hint: null, bugs: [], tosses: [],
  });
  // x62 어깨(19,17)와 (3,17)은 기계날개 픽셀과 겹치지만 몸 뒤 레이어라 x62 색이 그대로 보인다
  assert.equal(hexAt(worldCv._pixels, dx + 19, dy + 17, 96), '#ee9e55');
  assert.equal(hexAt(worldCv._pixels, dx + 3, dy + 17, 96), '#c6d9df');
  // 몸 바깥쪽 기계날개(-8, 6)와 머리 위 밀짚모자(8, 2)도 함께 보인다
  assert.equal(hexAt(worldCv._pixels, dx - 8, dy + 6, 96), '#c6d9df');
  assert.equal(hexAt(worldCv._pixels, dx + 8, dy + 2, 96), '#e9cb62');

  // 샤샤샥 잔상: 기계날개를 함께 그려도 겹치는 어깨 픽셀이 모자만 썼을 때와 동일하다
  const spr = getSprite('x62', 0, 0, 'none');
  const captureGhost = (uid, hats) => {
    const out = document.createElement('canvas');
    out.width = 96; out.height = 96;
    const c = out.getContext();
    let ghostCv = null;
    const origDraw = c.drawImage.bind(c);
    c.drawImage = (src, ...args) => { ghostCv = src; origDraw(src, ...args); };
    drawAfterimages(c, uid, 100, true, spr, dx, dy, FRAME_H, hats, 3, 0);
    drawAfterimages(c, uid, 200, false, spr, dx, dy, FRAME_H, hats, 3, 0);
    return ghostCv;
  };
  const ghostBase = captureGhost('ghost-base', ['straw']);
  const ghostWing = captureGhost('ghost-wing', ['wingmech', 'straw']);
  const padBase = 6, padWing = Math.max(6, hatPadX('wingmech'));
  assert.equal(
    hexAt(ghostWing._pixels, padWing + 19, 16 + 17, ghostWing.width),
    hexAt(ghostBase._pixels, padBase + 19, 16 + 17, ghostBase.width),
  );
  assert.ok(hexAt(ghostWing._pixels, padWing - 8, 16 + 6, ghostWing.width) !== null, '잔상에서도 바깥쪽 기계날개가 그려진다');
});

// ---- 시트로 받은 캐릭터 5종 (2026-12-03, sprites/sheets.ts): 원본 시트를 글자로 옮긴 그림 ----
const SHEET_EXPECTED = [
  ['x68', 'raccoon', '너구리'],
  ['x69', 'shark', '상어'],
  ['x70', 'sunfish', '개복치'],
  ['x71', 'snowman', '눈사람'],
  ['x72', 'nugget', '금덩이'],
];

test('시트 캐릭터 5종: x68~x72 로 고를 수 있고 글자 그림의 모양이 맞다 (36줄 · 줄마다 세 칸 · 팔레트에 있는 글자만)', async () => {
  const { SHEET_IDS, sheetArt } = await import('../src/game/sprites/sheets.ts');
  assert.deepEqual([...SHEET_IDS].sort(), SHEET_EXPECTED.map(([, s]) => s).sort());
  for (const [id, sid, name] of SHEET_EXPECTED) {
    const p = presetById(id);
    assert.equal(p.id, id);
    assert.equal(p.group, 'x');
    assert.equal(p.name, name);
    assert.deepEqual(p.params, { kind: 'custom', id: sid });
    const art = sheetArt(sid);
    for (const c of Object.values(art.pal)) assert.match(c, /^#[0-9a-f]{6}$/, `${sid} 빛깔 ${c}`);
    assert.equal(art.pal.k, '#262626', `${sid} 외곽선`);
    for (const key of ['front', 'side', 'back']) {
      const rows = art[key];
      assert.equal(rows.length, FRAME_H, `${sid} ${key} 줄 수`);
      for (const [y, line] of rows.entries()) {
        assert.equal(line.length, FRAME_W * 3 + 2, `${sid} ${key} ${y}줄 길이`);
        assert.equal(line[FRAME_W], ' ');
        assert.equal(line[FRAME_W * 2 + 1], ' ');
        for (const ch of line.replaceAll(' ', '')) assert.ok(ch === '.' || ch in art.pal, `${sid} ${key} ${y}줄의 '${ch}'`);
      }
      assert.ok(rows.some((l) => /[^. ]/.test(l)), `${sid} ${key} 비어 있음`);
    }
  }
});

test('시트 캐릭터: 걸음 2 는 서 있기와 같고 1·3 은 서로 다르며, 점프는 잘리지 않고 위로 올라간다', () => {
  const top = (b) => { for (let y = 0; y < FRAME_H; y++) for (let x = 0; x < FRAME_W; x++) if (b.get(x, y)) return y; return -1; };
  for (const [, sid] of SHEET_EXPECTED) {
    const front = drawCustom(sid, 0, 0, 'none'), side = drawCustom(sid, 1, 0, 'none'), back = drawCustom(sid, 3, 0, 'none');
    assert.equal(front.w, FRAME_W);
    assert.equal(front.h, FRAME_H);
    assert.ok(opaqueCount(front) > 100 && opaqueCount(side) > 100 && opaqueCount(back) > 100, sid);
    assert.notDeepEqual(front.data, side.data);
    assert.notDeepEqual(front.data, back.data);
    assert.notDeepEqual(side.data, back.data);
    assert.deepEqual(drawCustom(sid, 2, 0, 'none').data, side.data, '오른쪽(2)은 왼쪽 그림을 받는다 (뒤집기는 getSprite)');
    for (const dir of [0, 1, 3]) {
      const f0 = drawCustom(sid, dir, 0, 'none'), f1 = drawCustom(sid, dir, 1, 'none'), f2 = drawCustom(sid, dir, 2, 'none'), f3 = drawCustom(sid, dir, 3, 'none');
      assert.deepEqual(f2.data, f0.data, `${sid} dir=${dir} 걸음 2`);
      assert.notDeepEqual(f1.data, f0.data, `${sid} dir=${dir} 걸음 1`);
      assert.notDeepEqual(f3.data, f0.data, `${sid} dir=${dir} 걸음 3`);
      assert.notDeepEqual(f1.data, f3.data, `${sid} dir=${dir} 걸음 1/3`);
      const jp = drawCustom(sid, dir, 0, 'jump');
      assert.notDeepEqual(jp.data, f0.data, `${sid} dir=${dir} 점프`);
      assert.equal(opaqueCount(jp), opaqueCount(f0), `${sid} dir=${dir} 점프에 잘린 칸이 없다`);
      assert.ok(top(f0) - top(jp) >= 1 && top(f0) - top(jp) <= 2, `${sid} dir=${dir} 점프 높이`);
    }
    // 다른 포즈(잠·하트 등)는 서 있는 모습 그대로다 (표정이 없는 그림)
    assert.deepEqual(drawCustom(sid, 0, 0, 'sleep').data, front.data);
  }
});

test('시트 캐릭터: getSprite 가 빛깔·외곽선을 바꾸지 않고(자동 음영 없음), 오른쪽은 왼쪽을 뒤집은 그림이다', () => {
  const restore = installCanvasStub();
  try {
    clearSpriteCache();
    for (const [id, sid] of SHEET_EXPECTED) {
      for (const dir of [0, 1, 3]) {
        const want = drawCustom(sid, dir, 0, 'none'), got = getSprite(id, dir, 0, 'none')._pixels;
        for (let y = 0; y < FRAME_H; y++) for (let x = 0; x < FRAME_W; x++) assert.equal(hexAt(got, x, y), want.get(x, y), `${id} dir=${dir} (${x},${y})`);
      }
      const lp = getSprite(id, 1, 1, 'none')._pixels, rp = getSprite(id, 2, 1, 'none')._pixels;
      for (let y = 0; y < FRAME_H; y++) for (let x = 0; x < FRAME_W; x++) assert.equal(hexAt(rp, FRAME_W - 1 - x, y), hexAt(lp, x, y), `${id} 뒤집기 (${x},${y})`);
      assert.equal(getThumb(id), getSprite(id, 0, 0, 'none'));
    }
  } finally {
    restore();
  }
});

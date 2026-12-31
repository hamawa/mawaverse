import type { PixelBuf } from '../../pixel';
import type { ObjectId, Pose } from '../types';
import type { ObjectDir } from './parts';
import { drawTv } from './tv';
import { drawKeycap } from './keycap';
import { drawTrafficLight } from './trafficlight';
import { drawToaster } from './toaster';
import { drawTubeMan } from './tubeman';
import { drawRainCloud } from './raincloud';
import { drawFlowerPot } from './flowerpot';
import { drawClawMachine } from './clawmachine';
import { drawUfo } from './ufo';
import { drawSnowGlobe } from './snowglobe';
import { drawStickMan } from './stickman';
import { drawRacerBot } from './racerbot';
import { drawPaper } from './paper';
import { drawSpring } from './spring';

// 사물 캐릭터: 걷거나 이모트를 쓰면 표정만이 아니라 몸 전체가 바뀐다.
// 걸음 0 은 서 있을 때만의 그림이고 걷는 동안은 1·2·3 만 쓴다 (신호등: 멈추면 빨간불, 걸으면 초록불. getSprite 의 WALK_FIRST).
// 음영과 외곽선은 그림마다 스스로 넣는다 (UFO 의 빛처럼 외곽선이 없는 것이 있다)
const DRAW: Record<ObjectId, (dir: ObjectDir, frame: number, pose: Pose) => PixelBuf> = {
  tv: drawTv,
  keycap: drawKeycap,
  trafficlight: drawTrafficLight,
  toaster: drawToaster,
  tubeman: drawTubeMan,
  raincloud: drawRainCloud,
  flowerpot: drawFlowerPot,
  clawmachine: drawClawMachine,
  ufo: drawUfo,
  snowglobe: drawSnowGlobe,
  stickman: drawStickMan,
  racerbot: drawRacerBot,
  paper: drawPaper,
  spring: drawSpring,
};

export const isObjectId = (id: string): id is ObjectId => Object.hasOwn(DRAW, id);
// 밀치기는 따로 그리지 않는다. 밀고 나서 걸어도 포즈가 잠시 남으므로 서 있는·걷는 그림으로 돌린다
export const drawObject = (id: ObjectId, dir: ObjectDir, frame: number, pose: Pose): PixelBuf => DRAW[id](dir, frame, pose === 'push' ? 'none' : pose);

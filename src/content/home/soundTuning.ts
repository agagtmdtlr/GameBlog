import type { NumberParam, PageValues, ShaderPage } from '../../lib/tuning/schema';

/**
 * 메인 페이지 소리의 튜닝 페이지 (2026-12-17 사용자 요청: 사운드를 편집기에서 조정, docs/content/home/sound.md "조정하기").
 * 편집기의 소리 탭에서 넘겨 보고(`kind: 'sound'`), 값은 다른 페이지와 같이 `handheld/tuning.json`에 둔다.
 * 기본값은 옮기기 전 각 소리 파일의 상수 그대로다. 범위의 아래쪽은 Web Audio가 받지 않는 값(0초, 0Hz)이 되지 않게 둔다.
 *
 * GPU·DOM·오디오에 의존하지 않는다.
 */
const num = (value: number, min: number, max: number, step: number, label: string, group: string, help?: string): NumberParam => ({
  type: 'number',
  default: value,
  min,
  max,
  step,
  label,
  group,
  help,
});

/** 누르는 소리 한 번: 잡음(딸깍)의 높이·날카로움·길이·크기, 울림의 높이·길이·크기 */
type Click = readonly [noiseHz: number, noiseQ: number, noiseSeconds: number, noiseGain: number, bodyHz: number, bodySeconds: number, bodyGain: number];

const NOISE_HELP = '딸깍거리는 잡음에서 남기는 띠의 가운데. 높을수록 가볍고 얇다';
const Q_HELP = '클수록 좁은 띠만 남아 "삑"에 가깝고, 작을수록 "칙"에 가깝다';
const BODY_HELP = '바닥에 닿는 낮은 울림의 음높이. 낮을수록 묵직하다';

const clickPage = (label: string, down: Click, up: Click) =>
  ({
    label,
    kind: 'sound',
    files: ['../clickSounds.ts'],
    params: {
      volume: num(1, 0, 3, 0.05, '전체 크기', '공통', '누를 때와 뗄 때의 크기에 함께 곱한다. 0이면 나지 않는다'),
      spread: num(0.08, 0, 0.5, 0.01, '음높이 흩기', '공통', '누를 때마다 음높이가 이 몫 안에서 조금씩 달라진다 (기계처럼 똑같이 되풀이되지 않게)'),
      downNoiseHz: num(down[0], 200, 10000, 50, '딸깍 높이 (Hz)', '누를 때', NOISE_HELP),
      downNoiseQ: num(down[1], 0.1, 12, 0.1, '딸깍 날카로움', '누를 때', Q_HELP),
      downNoiseSeconds: num(down[2], 0.003, 0.1, 0.001, '딸깍 길이 (초)', '누를 때'),
      downNoiseGain: num(down[3], 0, 1.5, 0.01, '딸깍 크기', '누를 때'),
      downBodyHz: num(down[4], 40, 3000, 10, '울림 높이 (Hz)', '누를 때', BODY_HELP),
      downBodySeconds: num(down[5], 0.003, 0.4, 0.001, '울림 길이 (초)', '누를 때'),
      downBodyGain: num(down[6], 0, 1.5, 0.01, '울림 크기', '누를 때'),
      upNoiseHz: num(up[0], 200, 10000, 50, '딸깍 높이 (Hz)', '뗄 때', NOISE_HELP),
      upNoiseQ: num(up[1], 0.1, 12, 0.1, '딸깍 날카로움', '뗄 때', Q_HELP),
      upNoiseSeconds: num(up[2], 0.003, 0.1, 0.001, '딸깍 길이 (초)', '뗄 때'),
      upNoiseGain: num(up[3], 0, 1.5, 0.01, '딸깍 크기', '뗄 때'),
      upBodyHz: num(up[4], 40, 3000, 10, '울림 높이 (Hz)', '뗄 때', BODY_HELP),
      upBodySeconds: num(up[5], 0.003, 0.4, 0.001, '울림 길이 (초)', '뗄 때'),
      upBodyGain: num(up[6], 0, 1.5, 0.01, '울림 크기', '뗄 때'),
    },
  }) as const satisfies ShaderPage;

export const SOUND_PAGES = {
  soundMusic: {
    label: '배경 음악',
    kind: 'sound',
    files: ['../music.ts'],
    params: {
      volume: num(0.35, 0, 1, 0.01, '크기', '음악', '책상 스피커나 라디오로 튼 곡의 크기'),
      fade: num(1.2, 0.05, 8, 0.05, '켜고 끄는 시간 (초)', '음악', '켜고 끌 때 서서히 커지고 작아지는 시간'),
      crossfade: num(4, 0.5, 15, 0.5, '겹쳐 잇기 (초)', '음악', '곡 끝과 다음 반복을 겹치는 시간'),
    },
  },
  // 키보드는 낮고 묵직하게, 마우스 스위치는 높고 짧게, 게임기 고무 버튼은 딸깍보다 울림이 앞선 "톡", 모니터 단추는 낮게 걸리는 "달칵". 뗄 때는 더 작고 가볍다
  soundKey: clickPage('키보드', [2200, 0.9, 0.04, 0.5, 170, 0.06, 0.3], [3000, 1.1, 0.025, 0.22, 260, 0.03, 0.08]),
  soundMouse: clickPage('마우스', [4200, 2.2, 0.014, 0.55, 1200, 0.012, 0.12], [5200, 2.4, 0.01, 0.28, 1600, 0.008, 0.06]),
  soundButton: clickPage('게임기 버튼', [1400, 1.2, 0.022, 0.28, 320, 0.055, 0.4], [1900, 1.4, 0.016, 0.14, 430, 0.03, 0.14]),
  soundMonitor: clickPage('모니터 버튼', [1800, 1.6, 0.03, 0.55, 110, 0.085, 0.45], [2500, 1.8, 0.022, 0.3, 150, 0.045, 0.18]),
  soundRobot: {
    label: '로봇',
    kind: 'sound',
    files: ['../clickSounds.ts'],
    params: {
      volume: num(0.16, 0, 0.6, 0.01, '크기', '소리'),
      frequency: num(520, 100, 2000, 10, '가운데 음높이 (Hz)', '소리'),
      detune: num(1.012, 1, 1.1, 0.001, '겹친 소리 어긋남', '소리', '겹쳐 내는 두 소리의 음높이 비. 1에서 멀수록 쇳소리가 난다'),
      cutoff: num(2400, 300, 10000, 50, '밝기 (Hz)', '소리', '이보다 높은 소리를 깎는다. 낮으면 먹먹하다'),
      depth: num(260, 0, 1000, 10, '오르내리는 폭 (Hz)', '위융위융'),
      wobble: num(3.2, 0.5, 12, 0.1, '빠르기 (초당 횟수)', '위융위융', '눈 깜빡임도 이 빠르기를 따른다'),
      cycles: { type: 'int', default: 4, min: 1, max: 12, label: '오르내리는 횟수', group: '위융위융', help: '이만큼 오르내리면 끝난다. 길이 = 횟수 ÷ 빠르기' },
      attack: num(0.04, 0.005, 1, 0.005, '커지는 시간 (초)', '앞뒤'),
      release: num(0.18, 0.005, 1, 0.005, '사라지는 시간 (초)', '앞뒤'),
    },
  },
  soundChair: {
    label: '의자 끼익',
    kind: 'sound',
    files: ['../chairCreak.ts'],
    params: {
      gainSlow: num(0.05, 0, 0.6, 0.005, '크기 (천천히)', '크기·길이', '나기 시작하는 빠르기로 돌릴 때'),
      gainFast: num(0.13, 0, 0.6, 0.005, '크기 (빨리)', '크기·길이', '가장 큰 빠르기로 돌릴 때'),
      secondsSlow: num(0.3, 0.03, 1.5, 0.01, '길이 (천천히, 초)', '크기·길이'),
      secondsFast: num(0.14, 0.03, 1.5, 0.01, '길이 (빨리, 초)', '크기·길이'),
      frequency: num(820, 100, 3000, 10, '음높이 (Hz)', '음색'),
      pitchRise: num(0.35, 0, 2, 0.01, '빠를 때 높아짐', '음색', '가장 빨리 돌릴 때 음높이가 이 몫만큼 더 높다'),
      glideStart: num(0.88, 0.3, 2, 0.01, '끼- (시작 높이)', '음색', '끼-익 한 번의 음높이 비: 시작'),
      glidePeak: num(1.12, 0.3, 2, 0.01, '꺾이는 높이', '음색', '끼-익 한 번의 음높이 비: 꺾이는 곳'),
      glideEnd: num(0.97, 0.3, 2, 0.01, '-익 (끝 높이)', '음색', '끼-익 한 번의 음높이 비: 끝'),
      chatter: num(46, 5, 200, 1, '긁힘 빠르기 (초당)', '음색', '걸렸다 미끄러지는 떨림의 빠르기'),
      chatterDepth: num(0.55, 0, 1, 0.01, '긁힘 깊이', '음색', '0이면 매끈한 소리다'),
      spread: num(0.06, 0, 0.5, 0.01, '음높이 흩기', '음색', '끼익마다 음높이가 이 몫 안에서 달라진다'),
      step: num(0.2, 0.05, 1.5, 0.01, '나는 간격 (rad)', '언제', '이만큼 돌 때마다 한 번 난다. 0.2면 약 11°'),
      minSpeed: num(0.6, 0.05, 2.5, 0.05, '나기 시작하는 빠르기 (rad/초)', '언제', '이보다 느리게 돌면 조용하다'),
      fullSpeed: num(6, 3, 20, 0.5, '가장 큰 빠르기 (rad/초)', '언제', '이 빠르기에서 "빨리"의 크기·길이가 된다'),
    },
  },
  soundFan: {
    label: '선풍기 바람',
    kind: 'sound',
    files: ['../fanWind.ts'],
    params: {
      volume: num(0.055, 0, 0.4, 0.005, '크기', '바람', '2026-12-14 사용자 요청으로 로파이 음악 밑에 깔리게 0.09에서 줄였다'),
      cutoff: num(750, 100, 6000, 10, '밝기 (Hz)', '바람', '다 돌 때 이보다 높은 소리를 깎는다. 높을수록 "쉬-", 낮을수록 "후-"'),
      cutoffStill: num(160, 40, 3000, 10, '멎을 때 밝기 (Hz)', '바람', '켜지고 꺼지는 동안 이 밝기에서 오르내린다'),
      q: num(0.6, 0.1, 8, 0.1, '거르개 날카로움', '바람', '크면 깎는 높이 둘레가 울린다'),
      pulse: num(0.22, 0, 1, 0.01, '날개 부풀기', '날개', '날개가 지날 때마다 소리가 부푸는 몫'),
    },
  },
  soundOutside: {
    label: '창밖',
    kind: 'sound',
    files: ['../outsideAmbience.ts'],
    params: {
      volume: num(0.11, 0, 0.6, 0.005, '전체 크기', '공통', '창을 끝까지 열었을 때의 크기'),
      fullAt: num(0.45, 0.05, 1, 0.01, '다 들리는 열림', '공통', '창을 이 몫만큼 열면 다 들린다'),
      ramp: num(0.25, 0.02, 3, 0.01, '따라가는 시간 (초)', '공통', '창을 여닫을 때 소리가 따라가는 시간'),
      windGain: num(0.32, 0, 2, 0.01, '크기', '바람'),
      windCutoff: num(380, 60, 4000, 10, '밝기 (Hz)', '바람', '이보다 높은 소리를 깎는다. 낮을수록 "후-", 높을수록 "쉬-"'),
      windGust: num(0.07, 0.01, 1, 0.01, '돌풍 빠르기 (초당)', '바람', '느린 물결 셋을 더한 돌풍의 기준 빠르기. 0.07이면 약 14초에 한 번 크게 분다'),
      windDepth: num(0.6, 0, 1, 0.01, '돌풍 깊이', '바람', '돌풍에 따라 세졌다 잦아드는 몫'),
      windSwell: num(180, 0, 1500, 10, '셀 때 밝아짐 (Hz)', '바람', '돌풍이 셀 때 밝기가 이만큼 오른다 (밝기의 70%까지만)'),
      leavesGain: num(1.6, 0, 4, 0.01, '크기', '나뭇잎', '돌풍이 가장 셀 때의 크기'),
      leavesCenter: num(2000, 300, 8000, 50, '높이 (Hz)', '나뭇잎', '남기는 띠의 가운데. 높을수록 "치익"에 가깝다'),
      leavesQ: num(0.6, 0.1, 8, 0.1, '날카로움', '나뭇잎', '클수록 좁은 띠만 남는다'),
      leavesTop: num(4200, 500, 12000, 50, '높은 쪽 깎기 (Hz)', '나뭇잎', '이보다 높은 소리를 깎는다. 높이면 쉬익거린다'),
      leavesCalm: num(0.12, 0, 1, 0.01, '잔잔할 때', '나뭇잎', '돌풍이 약할 때 남는 몫. 0이면 바람이 셀 때만 스친다'),
      leavesThreshold: num(0.2, -0.9, 0.9, 0.01, '스치기 시작', '나뭇잎', '돌풍(−1 약함 ~ 1 셈)이 이보다 세면 잎이 스치기 시작한다'),
      townGain: num(0.18, 0, 2, 0.01, '크기', '먼 동네'),
      townCutoff: num(150, 40, 1500, 10, '밝기 (Hz)', '먼 동네'),
      carGain: num(0.5, 0, 3, 0.01, '크기', '지나가는 차'),
      carEvery: { type: 'vec2', default: [7, 18], min: 1, max: 120, step: 1, label: '다음 차까지 (초, 짧게·길게)', group: '지나가는 차' },
      carRise: num(2.6, 0.2, 10, 0.1, '다가오는 시간 (초)', '지나가는 차'),
      carFall: num(3.4, 0.2, 10, 0.1, '멀어지는 시간 (초)', '지나가는 차'),
      carLow: num(220, 60, 2000, 10, '멀 때 높이 (Hz)', '지나가는 차'),
      carHigh: num(520, 60, 4000, 10, '가까울 때 높이 (Hz)', '지나가는 차'),
    },
  },
} as const satisfies Record<string, ShaderPage>;

/** 소리 페이지의 기본값 (테스트용: 저장된 값은 편집기로 바뀌므로 테스트는 기본값으로 소리의 성질을 본다) */
export const soundDefaults = <K extends keyof typeof SOUND_PAGES>(page: K): PageValues<(typeof SOUND_PAGES)[K]> =>
  Object.fromEntries(Object.entries(SOUND_PAGES[page].params).map(([key, param]) => [key, param.default])) as PageValues<(typeof SOUND_PAGES)[K]>;

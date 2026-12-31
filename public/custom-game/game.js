// Basic configuration
const CANVAS_WIDTH = 500;
const CANVAS_HEIGHT = 400; // 화면에 맞게 조정
const GRID_TOP_OFFSET = 5; // 그리드 상단 여백 (하단 텍스트 공간 확보)
const COLS = 10;
const ROWS = 13; // 15행에서 13행으로 줄여서 HUD까지 보이도록 조정
const CELL_SIZE = 26; // 블록 크기
const NAME_MATCH_NEXT_PREVIEW_SIZE = 52; // Keep in sync with lib/selpicNameGameRules.ts
const FALL_INTERVAL_BASE = 700; // ms

// Level System Configuration
const MAX_LEVEL = 3;

// 레벨별 배경 음악 (각 레벨별로 다른 MP3 파일 지정)
// 현재 사용 가능한 음악 파일:
// - BGM Tetris Bradinsky.mp3
// - tetis2.mp3
// - tetris3.mp3
// - tetris4.mp3
const BASE_LEVEL_MUSIC_SOURCES = [
  './BGM Tetris Bradinsky.mp3',  // Level 1: Beginner
  './tetis2.mp3',                  // Level 2: Easy
  './tetris3.mp3',                 // Level 3: Normal
  './tetris4.mp3',                 // Level 4: Hard
  './BGM Tetris Bradinsky.mp3',   // Level 5: Expert/Master (Level 1과 동일)
];

// 실제로 사용할 레벨별 음악 배열 (게임 시작 시 랜덤으로 섞음)
let LEVEL_MUSIC_SOURCES = [...BASE_LEVEL_MUSIC_SOURCES];

function shuffleLevelMusicSources() {
  LEVEL_MUSIC_SOURCES = [...BASE_LEVEL_MUSIC_SOURCES];
  for (let i = LEVEL_MUSIC_SOURCES.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [LEVEL_MUSIC_SOURCES[i], LEVEL_MUSIC_SOURCES[j]] = [LEVEL_MUSIC_SOURCES[j], LEVEL_MUSIC_SOURCES[i]];
  }
}

// 레벨 완료 조건: 모든 레벨에서 6회 폭발
// 3개 블록 매칭 = 1회 폭발, 6회 폭발 = 레벨 완료
const EXPLOSIONS_TARGET_PER_LEVEL = 6;
const BLOCKS_PER_EXPLOSION = 3; // 1회 폭발에 필요한 블록 수
const GAME_REWARD_PENDING_LOGIN_KEY = 'selpic-game-reward-pending-login';

const LEVEL_MISSIONS = [
  { level: 1, name: 'Beginner', explosionsTarget: EXPLOSIONS_TARGET_PER_LEVEL, fallInterval: 700, 
    bgTheme: { baseHue: 200, saturation: 70, lightness: 8, name: 'Ocean Blue' } },
  { level: 2, name: 'Easy', explosionsTarget: EXPLOSIONS_TARGET_PER_LEVEL, fallInterval: 620,
    bgTheme: { baseHue: 140, saturation: 65, lightness: 10, name: 'Forest Green' } },
  { level: 3, name: 'Normal', explosionsTarget: EXPLOSIONS_TARGET_PER_LEVEL, fallInterval: 540,
    bgTheme: { baseHue: 280, saturation: 75, lightness: 9, name: 'Purple Dream' } }
];

function obstacleChanceForLevel(currentLevel) {
  if (currentLevel <= 1) return 0.15;
  if (currentLevel === 2) return 0.20;
  return 0.25;
}

function getSpawnWeights() {
  const obstacle = obstacleChanceForLevel(level);
  const selpic = 0.10;
  const english = Math.max(0, 1 - obstacle - selpic);
  return { english, selpic, obstacle };
}

// Stable type colors so matching tiles read as one set.
const COLOR_PALETTE = {
  english: ['#3b82f6'],
  korean: ['#f97316'],
  selpic: ['#7c3aed'],
  random: ['#64748b']
};

const BLOCK_TILE = {
  english: { fill: '#3b82f6', text: '#ffffff' },
  korean: { fill: '#f97316', text: '#ffffff' },
  selpic: { fill: '#7c3aed', text: '#ffffff' },
  obstacle: { fill: '#475569', text: '#e2e8f0' }
};

// Stable whole-tile colors keyed by A-Z. Keep in sync with lib/selpicNameGameRules.ts.
const NAME_LETTER_TILE_FILLS = {
  A: '#ef4444',
  B: '#f97316',
  C: '#fde047',
  D: '#84cc16',
  E: '#22c55e',
  F: '#14b8a6',
  G: '#06b6d4',
  H: '#0ea5e9',
  I: '#2563eb',
  J: '#4f46e5',
  K: '#c026d3',
  L: '#db2777',
  M: '#ca8a04',
  N: '#d97706',
  O: '#65a30d',
  P: '#0f766e',
  Q: '#0369a1',
  R: '#1e3a8a',
  S: '#be123c',
  T: '#c2410c',
  U: '#a16207',
  V: '#4d7c0f',
  W: '#155e75',
  X: '#9d174d',
  Y: '#b45309',
  Z: '#7f1d1d'
};

function nameLetterTileAppearance(letter) {
  const key = String(letter || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
  const fill = NAME_LETTER_TILE_FILLS[key] || NAME_LETTER_TILE_FILLS.A;
  const hex = fill.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = (r * 299 + g * 587 + b * 114) / 1000;
  return { fill: fill, text: luminance >= 160 ? '#111827' : '#ffffff' };
}

// 랜덤 블록 텍스트 (다양한 기호 및 문자)
const RANDOM_BLOCK_TEXTS = ['★', '◆', '●', '▲', '■', '♦', '♠', '♥', '♣', '☆', '◇', '○', '△', '□', '✿', '✾', '✽', '✼', '✻', '✺'];

// SELPIC 블록 종류 및 특징
const SELPIC_BLOCK_TYPES = [
  {
    name: 'SELPIC',
    displayName: 'SP',
    color: '#a855f7', // 보라색
    colors: ['#7c3aed'],
    icon: '✨',
    pattern: 'shimmer' // 반짝이는 효과
  }
];

// Game state
let canvas, ctx;
let grid;
let currentBlock = null;
let nextBlockSpec = null;
let lastFallTime = 0;
let isGameOver = false;
let isPaused = false;
let isGameStarted = false; // 게임 시작 여부
let score = 0;
let level = 1;
let linesCleared = 0;
let gameTime = 0;
let blocksMatched = 0; // 매칭된 블록 수 (점수 계산용)
let explosionsMatched = 0; // 폭발 횟수 (레벨 미션용) - 3개 블록 매칭 = 1회 폭발
let levelCompleted = false; // 현재 레벨 완료 여부
let levelStartScore = 0; // 레벨 시작 시점의 점수
let levelStartExplosionsMatched = 0; // 레벨 시작 시점의 폭발 횟수
let setLevelMusicForLevel = null; // 레벨별 음악 변경 함수 (setupMusicControls에서 설정)

// User configuration (default for standalone testing)
let userNameEnglish = '';
let userNameKorean = '';
let userMaterial = 'SELPIC';
let userId = 'guest'; // 사용자 ID (localStorage 키 분리용)

// Background stars for visual interest
let backgroundStars = [];

// Particle system for visual effects
class Particle {
  constructor(x, y, vx, vy, color, size, life) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.color = color;
    this.size = size;
    this.life = life;
    this.maxLife = life;
    this.alpha = 1;
  }
  
  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += 0.1; // gravity
    this.life--;
    this.alpha = this.life / this.maxLife;
  }
  
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  
  isDead() {
    return this.life <= 0;
  }
}

let particles = [];
let screenShake = { x: 0, y: 0, intensity: 0 };
let backgroundHue = 220; // Starting hue for dynamic background
let backgroundHueDirection = 1;
let currentLevelTheme = null; // 현재 레벨의 배경 테마

let englishNameSet = [];
let nameLetterSet = [];
let collectedNameLetters = {};
let nameClearBonusUsedThisLevel = false;
const NAME_CLEAR_BONUS_MIN_UNIQUE_LETTERS = 2;

// Input queue: 한 번 키를 누를 때마다 한 칸씩만 이동
const inputQueue = [];

// 애니메이션을 위한 블록 위치 보간
let blockAnimation = {
  x: 0,
  y: 0,
  targetX: 0,
  targetY: 0,
  progress: 1
};

class Block {
  constructor(x, y, content, color, options = {}) {
    this.x = x;
    this.y = y;
    this.content = content;
    this.color = color;
    this.isSelpicBlock = !!options.isSelpicBlock;
    this.isKoreanCollectionBlock = !!options.isKoreanCollectionBlock;
    this.isRandomBlock = !!options.isRandomBlock; // 랜덤 블록 (매칭 불가)
    this.isMatchable = !options.isRandomBlock; // 매칭 가능 여부
    this.selpicType = options.selpicType || null; // SELPIC 타입 정보
  }
}

function parseUrlConfig() {
  try {
    const params = new URLSearchParams(window.location.search);
    const en = params.get('en');
    const ko = params.get('ko');
    const mat = params.get('mat');
    const uid = params.get('userId');
    
    // URL 파라미터가 있으면 무조건 업데이트 (빈 문자열도 허용)
    if (en !== null) {
      userNameEnglish = decodeURIComponent(en).trim() || '';
    }
    // Korean name input is no longer used by Name Match.
    userNameKorean = '';
    if (mat !== null) {
      userMaterial = decodeURIComponent(mat).trim() || 'SELPIC';
    }
    if (uid !== null) {
      userId = decodeURIComponent(uid).trim() || 'guest';
    }
    
    console.log('URL Config parsed:', { en: userNameEnglish, ko: userNameKorean, mat: userMaterial, userId: userId });
  } catch (e) {
    console.warn('Failed to parse URL params for game config:', e);
  }
}

function lettersFromEnglishName(name) {
  const letters = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .split('')
    .filter(Boolean);
  return letters.length > 0 ? letters : ['S', 'E', 'L', 'P', 'I', 'C'];
}

function uniqueLettersFromEnglishName(name) {
  const seen = {};
  const unique = [];
  lettersFromEnglishName(name).forEach((letter) => {
    if (seen[letter]) return;
    seen[letter] = true;
    unique.push(letter);
  });
  return unique;
}

function resetNameLetterCollection() {
  collectedNameLetters = {};
  nameLetterSet.forEach((ch) => {
    collectedNameLetters[ch] = false;
  });
  nameClearBonusUsedThisLevel = false;
  updateNameLetterProgressUI();
}

function initNameSets() {
  englishNameSet = lettersFromEnglishName(userNameEnglish);
  nameLetterSet = uniqueLettersFromEnglishName(userNameEnglish);
  resetNameLetterCollection();
  updateSettingsUI();
}

function updateSettingsUI() {
  const enEl = document.getElementById('settingEnglishName');
  const lettersEl = document.getElementById('settingNameLetters');
  const matEl = document.getElementById('settingMaterial');
  if (enEl) enEl.textContent = userNameEnglish || 'SELPIC';
  if (lettersEl) {
    lettersEl.textContent = nameLetterSet.length ? nameLetterSet.join(' ') : '—';
  }
  if (matEl) matEl.textContent = userMaterial || 'Standard';
}

function updateNameLetterProgressUI() {
  const containers = [
    document.getElementById('nameLetterProgress'),
    document.getElementById('settingNameLetters')
  ];
  containers.forEach((container) => {
    if (!container) return;
    container.innerHTML = '';
    if (!nameLetterSet.length) {
      container.textContent = '—';
      return;
    }
    nameLetterSet.forEach((ch) => {
      const chip = document.createElement('span');
      chip.className = 'name-letter-chip' + (collectedNameLetters[ch] ? ' collected' : '');
      chip.textContent = collectedNameLetters[ch] ? ch + '✓' : ch;
      const look = nameLetterTileAppearance(ch);
      chip.style.background = look.fill;
      chip.style.color = look.text;
      chip.style.borderColor = collectedNameLetters[ch] ? '#34d399' : 'rgba(255, 255, 255, 0.28)';
      container.appendChild(chip);
    });
  });
}

function recordClearedNameLetter(block) {
  if (!block || block.isSelpicBlock || block.isRandomBlock) return;
  const ch = String(block.content || '').toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(collectedNameLetters, ch)) return;
  if (collectedNameLetters[ch]) return;
  collectedNameLetters[ch] = true;
  updateNameLetterProgressUI();
}

function initGrid() {
  grid = [];
  for (let y = 0; y < ROWS; y++) {
    const row = new Array(COLS).fill(null);
    grid.push(row);
  }
}

function initBackgroundStars() {
  backgroundStars = [];
  const count = 80; // 더 많은 별
  for (let i = 0; i < count; i++) {
    backgroundStars.push({
      x: Math.random() * CANVAS_WIDTH,
      y: Math.random() * CANVAS_HEIGHT,
      radius: 0.5 + Math.random() * 2, // 다양한 크기
      phase: Math.random() * Math.PI * 2,
      speed: 0.5 + Math.random() * 1.5, // 각 별마다 다른 속도
    });
  }
}

function getRandomColorForType(type) {
  const palette = COLOR_PALETTE[type] || COLOR_PALETTE.random;
  return randomChoice(palette);
}

function getRandomSelpic() {
  // SELPIC 블록 중 랜덤 선택
  return randomChoice(SELPIC_BLOCK_TYPES);
}

function getSelpicColor(selpicType) {
  if (selpicType && selpicType.colors) {
    return randomChoice(selpicType.colors);
  }
  return randomChoice(COLOR_PALETTE.selpic);
}

function randomChoice(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function createBlockSpec() {
  const weights = getSpawnWeights();
  const r = Math.random();
  let type = 'english';

  if (r < weights.english) {
    type = 'english';
  } else if (r < weights.english + weights.selpic) {
    type = 'selpic';
  } else {
    type = 'random';
  }

  let content = '';
  let options = {};
  let color = '';

  if (type === 'english') {
    content = randomChoice(englishNameSet.length > 0 ? englishNameSet : ['S']);
    color = nameLetterTileAppearance(content).fill;
  } else if (type === 'selpic') {
    const selpicType = randomChoice(SELPIC_BLOCK_TYPES);
    content = selpicType.displayName;
    options.isSelpicBlock = true;
    options.selpicType = selpicType;
    color = BLOCK_TILE.selpic.fill;
  } else {
    content = randomChoice(RANDOM_BLOCK_TEXTS);
    options.isRandomBlock = true;
    color = BLOCK_TILE.obstacle.fill;
  }

  return { content, color, options };
}

function getNextPreviewLayout() {
  const wellRight = (CANVAS_WIDTH + COLS * CELL_SIZE) / 2;
  const gutterWidth = CANVAS_WIDTH - wellRight;
  const size = Math.min(NAME_MATCH_NEXT_PREVIEW_SIZE, gutterWidth - 16);
  const x = wellRight + (gutterWidth - size) / 2;
  const labelY = GRID_TOP_OFFSET + 12;
  const y = labelY + 10;
  return { x: x, y: y, size: size, wellRight: wellRight, labelX: x + size / 2, labelY: labelY };
}

function nextPreviewLabel(spec) {
  if (!spec) return '—';
  if (spec.options && spec.options.isSelpicBlock) return 'SP';
  return String(spec.content || '').slice(0, 5);
}

function updateNextBlockPreview() {
  const preview = document.getElementById('nextBlockValue');
  if (!preview) return;
  preview.textContent = nextBlockSpec ? 'Next ' + nextPreviewLabel(nextBlockSpec) : 'Next —';
}

function spawnNewBlock() {
  // Level complete / game over must not drop a new tile onto the board.
  // Continue / retry / reset clear those flags before calling spawn.
  if (levelCompleted || isGameOver) return;
  if (!nextBlockSpec) {
    nextBlockSpec = createBlockSpec();
  }
  const spec = nextBlockSpec;
  nextBlockSpec = createBlockSpec();
  updateNextBlockPreview();

  const content = spec.content;
  const options = spec.options || {};
  const color = spec.color;

  const x = Math.floor(COLS / 2);
  const y = 0;
  
  const newBlock = new Block(x, y, content, color, options);
  
  // 애니메이션 초기화
  blockAnimation.x = x;
  blockAnimation.y = y;
  blockAnimation.targetX = x;
  blockAnimation.targetY = y;
  blockAnimation.progress = 1;

  if (grid[y][x]) {
    triggerGameOver();
    return;
  }

  currentBlock = newBlock;
}

function triggerGameOver() {
  isGameOver = true;
  
  // GAME OVER 시 음악 완전 정지 (하드코딩된 모든 경로 정지)
  // 1. stopMusic 함수 호출
  if (stopMusic) {
    stopMusic();
  }
  
  // 2. 직접 오디오 요소 정지 (fallback)
  const audio = document.getElementById('bgm');
  if (audio) {
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch (e) {
      console.warn('Error stopping audio in triggerGameOver:', e);
    }
  }
  
  // 3. 전역 변수 직접 설정
  if (typeof isMusicPlaying !== 'undefined') {
    isMusicPlaying = false;
  }
  if (typeof musicTimeoutId !== 'undefined' && musicTimeoutId) {
    clearTimeout(musicTimeoutId);
    musicTimeoutId = null;
  }
  
  // 4. AudioContext 정지
  if (typeof audioContext !== 'undefined' && audioContext && audioContext.state !== 'closed') {
    try {
      audioContext.suspend();
    } catch (e) {
      console.warn('Failed to suspend audio context in triggerGameOver:', e);
    }
  }
  
  // 게임 오버 패널 표시 및 메시지 설정
  const panel = document.getElementById('gameOverPanel');
  
  if (panel) {
    panel.classList.remove('hidden');
    
    // 게임 오버 제목과 메시지 업데이트
    const gameOverLabel = panel.querySelector('.score-board-label');
    const gameOverValue = panel.querySelector('.score-board-value');
    
    if (gameOverLabel) {
      gameOverLabel.textContent = 'GAME OVER';
      gameOverLabel.style.color = '#fecaca';
      gameOverLabel.style.fontSize = '16px';
      gameOverLabel.style.fontWeight = 'bold';
    }
    
    if (gameOverValue) {
      gameOverValue.textContent = 'Blocks reached the top row. Play Again retries this level.';
      gameOverValue.style.color = '#fca5a5';
      gameOverValue.style.fontSize = '12px';
      gameOverValue.style.textAlign = 'left';
    }
  }
  
  setStatusMessage('GAME OVER - Blocks reached the top row. Click Play Again to restart.');
}

function applyStartScreenNames() {
  const enInput = document.getElementById('startEnglishName');
  if (enInput) {
    userNameEnglish = enInput.value.trim();
  }
  userNameKorean = '';
}

function retryCurrentLevel() {
  isGameOver = false;
  isPaused = false;
  isGameStarted = true;
  levelCompleted = false;
  explosionsMatched = levelStartExplosionsMatched;
  currentBlock = null;
  nextBlockSpec = null;
  particles = [];
  screenShake = { x: 0, y: 0, intensity: 0 };
  lastFallTime = 0;
  inputQueue.length = 0;
  initGrid();
  initNameSets();

  const panel = document.getElementById('gameOverPanel');
  if (panel) panel.classList.add('hidden');

  const mission = getCurrentLevelMission();
  setStatusMessage(`Level ${level}: ${mission.name} - Try this level again`);
  spawnNewBlock();
  updatePauseButton();
  updateHud();
}

function resetGame() {
  isGameOver = false;
  isPaused = false;
  isGameStarted = true; // 게임 재시작

  // 새 게임마다 레벨별 음악 순서를 랜덤으로 섞기
  shuffleLevelMusicSources();

  score = 0;
  level = 1;
  linesCleared = 0;
  gameTime = 0;
  blocksMatched = 0; // 블록 카운터 초기화
  explosionsMatched = 0; // 폭발 횟수 초기화
  levelCompleted = false; // 레벨 완료 상태 초기화
  levelStartScore = 0; // 레벨 시작 점수 초기화
  levelStartExplosionsMatched = 0; // 레벨 시작 폭발 횟수 초기화
  particles = []; // 파티클 초기화
  screenShake = { x: 0, y: 0, intensity: 0 }; // 화면 흔들림 초기화
  
  parseUrlConfig();
  applyStartScreenNames();
  initGrid();
  initNameSets();
  initBackgroundStars(); // 별 재생성
  
  // 레벨 1 배경 테마 초기화
  const mission = getCurrentLevelMission();
  if (mission && mission.bgTheme) {
    currentLevelTheme = mission.bgTheme;
    backgroundHue = mission.bgTheme.baseHue;
  }

  // Music stays off unless the player turns it on.
  if (typeof setLevelMusicForLevel === 'function') {
    setLevelMusicForLevel(level, false);
  }
  
  const panel = document.getElementById('gameOverPanel');
  if (panel) panel.classList.add('hidden');
  const startScreen = document.getElementById('startScreen');
  if (startScreen) {
    startScreen.style.display = 'none'; // 시작 화면 숨기기
  }
  
  // 레벨 1 미션 안내
  setStatusMessage(`Level ${level}: ${mission.name} - Complete ${EXPLOSIONS_TARGET_PER_LEVEL} explosions to advance`);
  nextBlockSpec = null;
  spawnNewBlock();
  updatePauseButton();
  
  lastTimestamp = performance.now();
  updateHud();
}

function isLevelCompleteModalOpen() {
  const modal = document.getElementById('levelCompleteModal');
  return Boolean(modal && !modal.classList.contains('hidden'));
}

function setLevelCompleteUi(open) {
  document.body.classList.toggle('level-complete-open', Boolean(open));
}

function togglePause() {
  if (isGameOver) return;
  // Level-complete modal owns Continue / Close. Pause must not resume the same board.
  if (levelCompleted || isLevelCompleteModalOpen()) return;
  
  isPaused = !isPaused;
  updatePauseButton();
  
  if (isPaused) {
    // 일시정지 시 음악도 정지
    if (pauseMusic) {
      pauseMusic();
    }
    setStatusMessage('Paused. Press SPACE / P or tap Resume below.');
  } else {
    // 재개 시 음악도 다시 재생 (일시정지 전에 재생 중이었던 경우)
    if (resumeMusic) {
      resumeMusic();
    }
    setStatusMessage('Game Resumed!');
    // 일시정지 해제 시 타임스탬프 업데이트 (delta 계산 오류 방지)
    lastTimestamp = performance.now();
  }
}

function updatePauseButton() {
  const pauseButton = document.getElementById('pauseButton');
  if (pauseButton) {
    if (isPaused) {
      pauseButton.textContent = '▶️ Resume';
      pauseButton.classList.add('paused');
    } else {
      pauseButton.textContent = '⏸️ Pause';
      pauseButton.classList.remove('paused');
    }
  }
  const touchPause = document.getElementById('touchBtnPause');
  if (touchPause) {
    touchPause.textContent = isPaused ? 'Resume' : 'Pause';
    touchPause.setAttribute('aria-label', isPaused ? 'Resume game' : 'Pause game');
  }
}

function updateHud() {
  const scoreEl = document.getElementById('scoreValue');
  const levelEl = document.getElementById('levelValue');
  const linesEl = document.getElementById('linesValue');
  if (scoreEl) scoreEl.textContent = String(score);
  if (levelEl) levelEl.textContent = String(level);
  if (linesEl) linesEl.textContent = String(linesCleared);
  
  // 사이드바 스코어 전광판 업데이트
  const sidebarPlayerEl = document.getElementById('sidebarPlayerValue');
  const sidebarScoreEl = document.getElementById('sidebarScoreValue');
  const sidebarLevelEl = document.getElementById('sidebarLevelValue');
  const sidebarMissionProgressEl = document.getElementById('sidebarMissionProgress');
  
  // 플레이어 이름 업데이트 (Custom Design Studio에서 전달된 이름 사용)
  // 영어 이름 우선, 없으면 한글 이름, 둘 다 없으면 "SELPIC" 기본값
  if (sidebarPlayerEl) {
    let playerName = 'SELPIC'; // 기본값
    
    // 영어 이름이 있으면 사용 (Custom Design Studio의 Sticker Text 첫 줄)
    if (userNameEnglish && userNameEnglish.trim()) {
      playerName = userNameEnglish.trim();
    }
    
    sidebarPlayerEl.textContent = playerName;
  }
  
  if (sidebarScoreEl) sidebarScoreEl.textContent = String(score);
  if (sidebarLevelEl) sidebarLevelEl.textContent = String(level);
  
  // 미션 진행률 업데이트 (레벨별로 0%에서 시작)
  // 진행률 계산: 1회 폭발 = 10% 진행, 10회 폭발 = 100% (레벨 완료)
  if (sidebarMissionProgressEl) {
    // 현재 레벨에서의 폭발 횟수 계산
    const currentLevelExplosions = explosionsMatched - levelStartExplosionsMatched;
    // 1회 폭발 = 10% 진행
    const explosionsProgress = Math.min(100, Math.floor((currentLevelExplosions / EXPLOSIONS_TARGET_PER_LEVEL) * 100));
    
    sidebarMissionProgressEl.textContent = `${explosionsProgress}%`;
  }
  
  // 레벨 미션 진행률 업데이트
  updateLevelProgress();
  updateNameLetterProgressUI();
}

function getCurrentLevelMission() {
  return LEVEL_MISSIONS[level - 1] || LEVEL_MISSIONS[LEVEL_MISSIONS.length - 1];
}

function checkLevelCompletion() {
  // 이미 완료되었거나 최대 레벨을 초과한 경우 리턴
  if (levelCompleted) {
    console.log(`Level ${level} already completed, skipping check`);
    return;
  }
  if (level > MAX_LEVEL) {
    console.log(`Level ${level} exceeds MAX_LEVEL ${MAX_LEVEL}, skipping check`);
    return;
  }
  
  // 현재 레벨에서의 폭발 횟수 계산
  const currentLevelExplosions = explosionsMatched - levelStartExplosionsMatched;
  
  console.log(`checkLevelCompletion: level=${level}, currentLevelExplosions=${currentLevelExplosions}, target=${EXPLOSIONS_TARGET_PER_LEVEL}`);
  
  // 10회 폭발 시 레벨 완료 (3개 블록 매칭 = 1회 폭발)
  if (currentLevelExplosions >= EXPLOSIONS_TARGET_PER_LEVEL) {
    console.log(`Level ${level} completed! currentLevelExplosions=${currentLevelExplosions} >= ${EXPLOSIONS_TARGET_PER_LEVEL}`);
    levelCompleted = true;
    completeLevel();
  }
}

function completeLevel() {
  const mission = getCurrentLevelMission();
  
  // 최종 레벨 완료 시 배경 음악 정지
  if (level >= MAX_LEVEL && typeof stopMusic === 'function') {
    stopMusic();
  }
  
  // 완료 음악 재생
  playLevelCompleteSound();
  
  // 게임 일시정지 (레벨 완료 화면 표시 중)
  isPaused = true;
  updatePauseButton();
  
  if (level >= MAX_LEVEL) {
    if (!userId || userId === 'guest') {
      try {
        localStorage.setItem(GAME_REWARD_PENDING_LOGIN_KEY, JSON.stringify({
          at: Date.now(),
          score: score,
          level: level
        }));
      } catch (e) {
        console.warn('Failed to save pending reward login:', e);
      }
      showLevelCompleteScreen(true, null, true);
      setStatusMessage('Mission complete. Sign in to receive your promo code.');
    } else {
      setStatusMessage('Mission complete. Loading your promo code...');
      resolveAccountPromoCode().then((promoCode) => {
        const issued = promoCode || generatePromoCode();
        showLevelCompleteScreen(true, issued, false);
        setStatusMessage(`Mission complete. Promo Code: ${issued}`);
      }).catch(() => {
        const promoCode = generatePromoCode();
        showLevelCompleteScreen(true, promoCode, false);
        setStatusMessage(`Mission complete. Promo Code: ${promoCode}`);
      });
    }
  } else {
    // 다음 레벨로 진행
    showLevelCompleteScreen(false);
    setStatusMessage(`Level ${level} Complete! Tap Continue to Next Level.`);
  }
}

// 사운드 효과 재생을 위한 AudioContext 초기화
function initSoundContext() {
  if (soundContext && soundContext.state !== 'closed') {
    return soundContext;
  }
  
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    return null;
  }
  
  try {
    soundContext = new AudioContextClass();
    return soundContext;
  } catch (err) {
    console.warn('Failed to create sound context:', err);
    return null;
  }
}

// 사운드 재생 헬퍼 함수
async function playSound(frequency, duration, type = 'sine', volume = 0.2) {
  const ctx = initSoundContext();
  if (!ctx) return;
  
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    
    const now = ctx.currentTime;
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(volume, now + 0.01);
    gainNode.gain.linearRampToValueAtTime(volume, now + duration - 0.01);
    gainNode.gain.linearRampToValueAtTime(0, now + duration);
    
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);
    
    oscillator.start(now);
    oscillator.stop(now + duration);
  } catch (err) {
    console.warn('Failed to play sound:', err);
  }
}

// 블록 제거 사운드
function playBlockClearSound(count = 1) {
  const baseFreq = 400 + Math.min(count * 20, 200);
  playSound(baseFreq, 0.1, 'square', 0.15);
}

// 행/열 폭발 사운드
function playExplosionSound() {
  // 폭발음: 낮은 주파수에서 높은 주파수로 급상승
  const ctx = initSoundContext();
  if (!ctx) return;
  
  (async () => {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      oscillator.type = 'sawtooth';
      const now = ctx.currentTime;
      
      // 주파수 급상승 효과
      oscillator.frequency.setValueAtTime(100, now);
      oscillator.frequency.exponentialRampToValueAtTime(800, now + 0.2);
      
      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(0.3, now + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      oscillator.start(now);
      oscillator.stop(now + 0.2);
    } catch (err) {
      console.warn('Failed to play explosion sound:', err);
    }
  })();
}

// 블록 이동 사운드
function playMoveSound() {
  playSound(200, 0.05, 'sine', 0.1);
}

// 레벨 업 사운드
function playLevelUpSound() {
  const ctx = initSoundContext();
  if (!ctx) return;
  
  (async () => {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      
      const notes = [
        { freq: 523.25, time: 0 },    // C5
        { freq: 659.25, time: 0.1 },  // E5
        { freq: 783.99, time: 0.2 }   // G5
      ];
      
      const gainNode = ctx.createGain();
      gainNode.connect(ctx.destination);
      gainNode.gain.value = 0.25;
      
      notes.forEach((note) => {
        const oscillator = ctx.createOscillator();
        const noteGain = ctx.createGain();
        
        oscillator.type = 'sine';
        oscillator.frequency.value = note.freq;
        
        const startTime = ctx.currentTime + note.time;
        const duration = 0.15;
        
        noteGain.gain.setValueAtTime(0, startTime);
        noteGain.gain.linearRampToValueAtTime(0.4, startTime + 0.02);
        noteGain.gain.linearRampToValueAtTime(0.4, startTime + duration - 0.02);
        noteGain.gain.linearRampToValueAtTime(0, startTime + duration);
        
        oscillator.connect(noteGain);
        noteGain.connect(gainNode);
        
        oscillator.start(startTime);
        oscillator.stop(startTime + duration);
      });
    } catch (err) {
      console.warn('Failed to play level up sound:', err);
    }
  })();
}

function playLevelCompleteSound() {
  try {
    // AudioContext 생성 (브라우저 호환성 고려)
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      console.warn('Web Audio API not supported for completion sound');
      return;
    }

    // 기존 audioContext 사용 또는 새로 생성
    let ctx = audioContext;
    if (!ctx || ctx.state === 'closed') {
      ctx = new AudioContextClass();
    }

    // AudioContext가 suspended 상태면 resume
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        playCompletionTone(ctx);
      }).catch(err => {
        console.error('Failed to resume audio context for completion sound:', err);
      });
    } else {
      playCompletionTone(ctx);
    }
  } catch (err) {
    console.error('Failed to play level complete sound:', err);
  }
}

function playCompletionTone(audioContext) {
  try {
    // 완료 음악: 승리 멜로디 (C major 스케일 상승)
    const notes = [
      { freq: 523.25, time: 0 },    // C5
      { freq: 587.33, time: 0.1 },  // D5
      { freq: 659.25, time: 0.2 },  // E5
      { freq: 698.46, time: 0.3 },  // F5
      { freq: 783.99, time: 0.4 },  // G5
      { freq: 880.00, time: 0.5 },  // A5
      { freq: 987.77, time: 0.6 },  // B5
      { freq: 1046.50, time: 0.7 }  // C6
    ];

    const gainNode = audioContext.createGain();
    gainNode.connect(audioContext.destination);
    gainNode.gain.value = 0.3; // 볼륨 조절

    notes.forEach((note, index) => {
      const oscillator = audioContext.createOscillator();
      const noteGain = audioContext.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.value = note.freq;

      // 부드러운 페이드 인/아웃
      const startTime = audioContext.currentTime + note.time;
      const duration = 0.15;
      
      noteGain.gain.setValueAtTime(0, startTime);
      noteGain.gain.linearRampToValueAtTime(0.3, startTime + 0.02);
      noteGain.gain.linearRampToValueAtTime(0.3, startTime + duration - 0.02);
      noteGain.gain.linearRampToValueAtTime(0, startTime + duration);

      oscillator.connect(noteGain);
      noteGain.connect(gainNode);

      oscillator.start(startTime);
      oscillator.stop(startTime + duration);
    });
  } catch (err) {
    console.error('Error playing completion tone:', err);
  }
}

function proceedToNextLevel() {
  // 디버깅을 위한 로그
  console.log(`proceedToNextLevel called: current level = ${level}, MAX_LEVEL = ${MAX_LEVEL}`);
  
  if (level >= MAX_LEVEL) {
    console.warn(`Cannot proceed: current level ${level} >= MAX_LEVEL ${MAX_LEVEL}`);
    return;
  }
  
  // 레벨 변경 전 음악 재생 상태 확인 (음악 정지 전에 확인해야 함)
  const audio = document.getElementById('bgm');
  // `isPlaying` lives inside setupMusicControls(); reading it here throws and blocks the next level.
  const wasMusicPlayingBeforeLevelChange = Boolean(audio && audio.readyState >= 2 && !audio.paused);
  
  // 다음 레벨로 진행
  const previousLevel = level;
  level++;
  levelCompleted = false;
  
  console.log(`Level increased from ${previousLevel} to ${level}`);
  
  // 레벨 업 사운드 재생
  playLevelUpSound();
  
  // 현재 레벨 시작 시점의 점수와 폭발 횟수 저장
  levelStartScore = score;
  levelStartExplosionsMatched = explosionsMatched;
  
  // 레벨별 배경 테마 업데이트
  const mission = getCurrentLevelMission();
  if (mission && mission.bgTheme) {
    currentLevelTheme = mission.bgTheme;
    backgroundHue = mission.bgTheme.baseHue; // 배경 색상 초기화
  }
  
  // 레벨별 배경 음악 변경 (이전에 재생 중이었으면 자동 재생)
  if (typeof setLevelMusicForLevel === 'function') {
    // 이전에 음악이 재생 중이었으면 자동 재생하도록 설정
    setLevelMusicForLevel(level, wasMusicPlayingBeforeLevelChange);
  }
  
  initGrid();
  resetNameLetterCollection();
  currentBlock = null;
  nextBlockSpec = null;
  particles = []; // 파티클 초기화
  screenShake = { x: 0, y: 0, intensity: 0 }; // 화면 흔들림 초기화
  lastFallTime = 0; // 낙하 타이머 리셋
  
  // 입력 큐 초기화 (레벨 전환 시 남아있는 입력 제거)
  inputQueue.length = 0;
  
  // 애니메이션 초기화
  blockAnimation.x = 0;
  blockAnimation.y = 0;
  blockAnimation.targetX = 0;
  blockAnimation.targetY = 0;
  blockAnimation.progress = 1;
  
  // 새 블록 스폰 (그리드가 완전히 비어있고 currentBlock이 null인 상태에서)
  spawnNewBlock();
  
  // 게임 재개
  isPaused = false;
  updatePauseButton();
  
  // HUD를 명시적으로 업데이트하기 전에 모든 Game Score Board 필드를 강제로 초기화
  // DOM 요소를 직접 업데이트하여 즉시 반영 (하드코딩 방지)
  const sidebarPlayerEl = document.getElementById('sidebarPlayerValue');
  const sidebarScoreEl = document.getElementById('sidebarScoreValue');
  const sidebarLevelEl = document.getElementById('sidebarLevelValue');
  const sidebarMissionProgressEl = document.getElementById('sidebarMissionProgress');
  const levelProgressEl = document.getElementById('levelProgress');
  
  // 모든 필드를 현재 상태로 명시적으로 업데이트
  if (sidebarLevelEl) {
    sidebarLevelEl.textContent = String(level);
  }
  if (sidebarScoreEl) {
    sidebarScoreEl.textContent = String(score);
  }
  if (sidebarMissionProgressEl) {
    sidebarMissionProgressEl.textContent = '0%';
  }
  if (levelProgressEl) {
    levelProgressEl.textContent = `Mission: 0/${EXPLOSIONS_TARGET_PER_LEVEL} explosions (0%)`;
  }
  // 플레이어 이름은 updateHud()에서 처리 (변경되지 않으므로)
  
  // HUD 전체 업데이트 (모든 필드 동기화)
  updateHud();
  
  const nextMission = getCurrentLevelMission();
  setStatusMessage(`Level ${level}: ${nextMission.name} - Complete ${EXPLOSIONS_TARGET_PER_LEVEL} explosions to advance`);
}

function showLevelCompleteScreen(isFinalLevel, promoCode = null, needsLogin = false) {
  const modal = document.getElementById('levelCompleteModal');
  const title = document.getElementById('levelCompleteTitle');
  const message = document.getElementById('levelCompleteMessage');
  const promoCodeSection = document.getElementById('promoCodeSection');
  const promoCodeInput = document.getElementById('promoCodeValue');
  const continueButton = document.getElementById('continueButton');
  
  if (!modal) return;
  
  const loginPrompt = document.getElementById('promoLoginPrompt');
  const codeDisplay = document.getElementById('promoCodeDisplay');
  const codeHint = document.querySelector('.promo-code-hint');
  const codeLinks = document.querySelector('.promo-code-link-section');
  const promoTitle = document.getElementById('promoCodeTitle');
  const promoDescription = document.getElementById('promoCodeDescription');
  const promoTerms = document.querySelector('.promo-code-terms');

  if (isFinalLevel && needsLogin) {
    if (title) title.textContent = 'Mission Complete!';
    if (message) message.textContent = 'Sign in or create an account to receive your promo code.';
    if (promoCodeSection) promoCodeSection.classList.remove('hidden');
    if (loginPrompt) loginPrompt.classList.remove('hidden');
    if (codeDisplay) codeDisplay.classList.add('hidden');
    if (codeHint) codeHint.classList.add('hidden');
    if (codeLinks) codeLinks.classList.add('hidden');
    if (promoTitle) promoTitle.classList.add('hidden');
    if (promoDescription) promoDescription.classList.add('hidden');
    if (promoTerms) promoTerms.classList.add('hidden');
    if (continueButton) {
      continueButton.textContent = 'Close';
      continueButton.onclick = () => {
        modal.classList.add('hidden');
        setLevelCompleteUi(false);
      };
    }
  } else if (isFinalLevel && promoCode) {
    if (title) title.textContent = '🎉 All Levels Complete! 🎉';
    if (message) message.textContent = `Congratulations! You've completed all ${MAX_LEVEL} levels!`;
    if (promoCodeSection) promoCodeSection.classList.remove('hidden');
    if (loginPrompt) loginPrompt.classList.add('hidden');
    if (codeDisplay) codeDisplay.classList.remove('hidden');
    if (codeHint) codeHint.classList.remove('hidden');
    if (codeLinks) codeLinks.classList.remove('hidden');
    if (promoTitle) promoTitle.classList.remove('hidden');
    if (promoDescription) promoDescription.classList.remove('hidden');
    if (promoTerms) promoTerms.classList.remove('hidden');
    if (promoCodeInput) promoCodeInput.value = promoCode;
    
    // Promo Code 복사 기능
    const copyButton = document.getElementById('copyPromoCode');
    if (copyButton) {
      copyButton.onclick = () => {
        if (promoCodeInput) {
          promoCodeInput.select();
          document.execCommand('copy');
          copyButton.textContent = 'Copied!';
          setTimeout(() => {
            copyButton.textContent = 'Copy';
          }, 2000);
        }
      };
    }
    
    if (continueButton) {
      continueButton.textContent = 'Close';
      continueButton.onclick = () => {
        modal.classList.add('hidden');
        setLevelCompleteUi(false);
        // 게임 오버 상태로 전환 (최종 레벨 완료)
        triggerGameOver();
      };
    }
  } else {
    if (promoCodeSection) promoCodeSection.classList.add('hidden');
    // 중간 레벨 완료
    if (title) title.textContent = `Level ${level} Complete!`;
    if (message) {
      // 다음 레벨의 미션을 가져오기 위해 level + 1 사용
      const nextLevel = level + 1;
      const nextMission = LEVEL_MISSIONS[nextLevel - 1] || LEVEL_MISSIONS[LEVEL_MISSIONS.length - 1];
      message.textContent = `Great job! Moving to Level ${nextLevel}: ${nextMission.name}`;
    }
    if (promoCodeSection) promoCodeSection.classList.add('hidden');
    
    if (continueButton) {
      continueButton.textContent = 'Continue to Next Level';
      continueButton.onclick = () => {
        try {
          proceedToNextLevel();
          modal.classList.add('hidden');
          setLevelCompleteUi(false);
        } catch (err) {
          console.error('Failed to continue to next level:', err);
          modal.classList.remove('hidden');
          setLevelCompleteUi(true);
          setStatusMessage('Could not start the next level. Please tap Continue to Next Level again.');
        }
      };
    }
  }
  
  modal.classList.remove('hidden');
  setLevelCompleteUi(true);
}

function saveLoggedInPromoEntry(code, meta) {
  if (!userId || userId === 'guest' || !code) return;
  const userKey = `selpic-game-completed-${userId}`;
  let entries = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(userKey) || '[]');
    entries = Array.isArray(parsed) ? parsed : [];
  } catch {
    entries = [];
  }
  const existing = entries.find((entry) => entry && entry.source === 'game_level_5' && entry.code);
  if (existing && existing.code === code) return;
  const next = entries.filter((entry) => !(entry && entry.source === 'game_level_5'));
  next.push({
    code: code,
    date: (meta && meta.date) || new Date().toISOString(),
    score: meta && typeof meta.score === 'number' ? meta.score : score,
    level: meta && typeof meta.level === 'number' ? meta.level : level,
    source: 'game_level_5'
  });
  localStorage.setItem(userKey, JSON.stringify(next));
  localStorage.setItem('selpic-game-promo-pending', JSON.stringify({
    code: code,
    source: 'game_level_5',
    level: level,
    score: score,
    timestamp: new Date().toISOString()
  }));
}

async function resolveAccountPromoCode() {
  try {
    const res = await fetch('/api/game/promo-wallet', { credentials: 'same-origin' });
    if (res.ok) {
      const data = await res.json();
      const walletCode = Array.isArray(data && data.codes)
        ? data.codes.find((entry) => entry && entry.source === 'game_level_5' && entry.code)
        : null;
      if (walletCode && walletCode.code) {
        saveLoggedInPromoEntry(String(walletCode.code).toUpperCase(), walletCode);
        return String(walletCode.code).toUpperCase();
      }
    }
  } catch (e) {
    console.warn('Failed to load account promo wallet:', e);
  }
  return generatePromoCode();
}

function generatePromoCode() {
  if (!userId || userId === 'guest') {
    return '';
  }
  const guestKey = 'selpic-game-completed-guest';
  const userKey = userId && userId !== 'guest' ? `selpic-game-completed-${userId}` : guestKey;

  function readEntries(key) {
    const raw = localStorage.getItem(key) || '[]';
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeEntries(key, entries) {
    localStorage.setItem(key, JSON.stringify(entries));
  }

  // Logged-in: reuse guest final-level code and migrate to user key
  if (userId && userId !== 'guest') {
    const guestEntries = readEntries(guestKey);
    const guestFinal = guestEntries.find((entry) => entry && entry.source === 'game_level_5' && entry.code);
    const userEntries = readEntries(userKey);
    const userFinal = userEntries.find((entry) => entry && entry.source === 'game_level_5' && entry.code);

    if (userFinal && userFinal.code) {
      return userFinal.code;
    }

    if (guestFinal && guestFinal.code) {
      const merged = userEntries.filter((e) => !(e && e.source === 'game_level_5'));
      merged.push(guestFinal);
      writeEntries(userKey, merged);
      writeEntries(
        guestKey,
        guestEntries.filter((e) => !(e && e.source === 'game_level_5'))
      );
      localStorage.setItem('selpic-game-promo-pending', JSON.stringify({
        code: guestFinal.code,
        source: 'game_level_5',
        level: guestFinal.level,
        score: guestFinal.score,
        timestamp: new Date().toISOString(),
      }));
      return guestFinal.code;
    }
  }

  const storageKey = userKey;
  // 1) 기존에 발급된 게임 프로모 코드가 있는지 확인
  //    - 한 "고객(사용자)"당 1번만 발급하기 위함
  const raw = localStorage.getItem(storageKey) || '[]';
  let completedGames = [];
  try {
    completedGames = JSON.parse(raw);
    if (!Array.isArray(completedGames)) {
      completedGames = [];
    }
  } catch {
    completedGames = [];
  }

  // 기존에 game_level_5(최종 레벨)로 발급된 코드가 있다면, 새로 만들지 않고 그 코드 재사용
  const existing = completedGames.find(
    (entry) => entry && entry.source === 'game_level_5'
  );
  if (existing && existing.code) {
    return existing.code;
  }

  // 2) 기존 코드가 없다면 새 코드 생성
  // 고유한 Promo Code 생성: SELPIC-GAME-XXXXXX
  let randomCode = '';
  while (randomCode.length < 6) {
    randomCode += Math.random().toString(36).substring(2).toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  randomCode = randomCode.slice(0, 6);
  const promoCode = `SELPIC-GAME-${randomCode}`;
  
  // localStorage에 저장 (나중에 확인 가능) - 사용자별로 분리된 키 사용
  completedGames.push({
    code: promoCode,
    date: new Date().toISOString(),
    score: score,
    level: level,
    source: 'game_level_5', // 최종 레벨 보상임을 명시
  });
  localStorage.setItem(storageKey, JSON.stringify(completedGames));
  
  // contentStore에 추가하기 위해 특별한 키로도 저장 (Next.js 앱이 감지)
  localStorage.setItem('selpic-game-promo-pending', JSON.stringify({
    code: promoCode,
    source: 'game_level_5',
    level: level,
    score: score,
    timestamp: new Date().toISOString(),
  }));
  
  return promoCode;
}

function updateLevelProgress() {
  const progressEl = document.getElementById('levelProgress');
  
  if (progressEl) {
    // 현재 레벨에서의 폭발 횟수 진행률 계산
    // 진행률 계산: 1회 폭발 = 10% 진행, 10회 폭발 = 100% (레벨 완료)
    const currentLevelExplosions = explosionsMatched - levelStartExplosionsMatched;
    const explosionsProgress = Math.min(100, Math.floor((currentLevelExplosions / EXPLOSIONS_TARGET_PER_LEVEL) * 100));
    
    progressEl.textContent = `Mission: ${currentLevelExplosions}/${EXPLOSIONS_TARGET_PER_LEVEL} explosions (${explosionsProgress}%)`;
  }
}

function setStatusMessage(msg) {
  const el = document.getElementById('statusMessage');
  if (el) el.textContent = msg || '';
}

function canMove(block, dx, dy) {
  const newX = block.x + dx;
  const newY = block.y + dy;
  if (newX < 0 || newX >= COLS || newY < 0 || newY >= ROWS) {
    return false;
  }
  if (grid[newY][newX]) {
    return false;
  }
  return true;
}

function settleCurrentBlock() {
  if (!currentBlock) return;
  const { x, y } = currentBlock;
  
  // 경계 체크
  if (y < 0 || y >= ROWS || x < 0 || x >= COLS) {
    triggerGameOver();
    return;
  }
  
  // 맨 위 행(y=0)에 블록이 쌓이면 게임 실패
  if (y === 0) {
    triggerGameOver();
    return;
  }
  
  grid[y][x] = currentBlock;

  resolveBoardMatches();

  // The 6th explosion or name-clear bonus can finish the level during resolve.
  // Spawning here can occupy the top cell and fire GAME OVER on top of the complete modal.
  if (levelCompleted || isGameOver || isLevelCompleteModalOpen()) {
    currentBlock = null;
    return;
  }

  spawnNewBlock();
}

function updateFall(delta) {
  // 레벨별 낙하 속도 적용
  const mission = getCurrentLevelMission();
  const fallInterval = mission ? mission.fallInterval : FALL_INTERVAL_BASE;
  lastFallTime += delta;
  if (lastFallTime >= fallInterval) {
    lastFallTime = 0;
    if (!currentBlock) return;
    if (canMove(currentBlock, 0, 1)) {
      currentBlock.y += 1;
    } else {
      settleCurrentBlock();
    }
  }
}

function handleInput() {
  if (!currentBlock || isPaused) return;
  const command = inputQueue.shift();
  if (!command) return;
  let moved = false;
  if (command === 'left' && canMove(currentBlock, -1, 0)) {
    currentBlock.x -= 1;
    blockAnimation.targetX = currentBlock.x;
    blockAnimation.progress = 0; // 애니메이션 재시작
    moved = true;
  } else if (command === 'right' && canMove(currentBlock, 1, 0)) {
    currentBlock.x += 1;
    blockAnimation.targetX = currentBlock.x;
    blockAnimation.progress = 0; // 애니메이션 재시작
    moved = true;
  } else if (command === 'down' && canMove(currentBlock, 0, 1)) {
    currentBlock.y += 1;
    blockAnimation.targetY = currentBlock.y;
    blockAnimation.progress = 0; // 애니메이션 재시작
    moved = true;
  }
  // 이동 사운드 (너무 자주 재생되지 않도록 제한)
  if (moved && Math.random() < 0.3) {
    playMoveSound();
  }
}

function resolveBoardMatches() {
  let safety = 0;
  while (safety < 24) {
    safety += 1;
    const matches = findMatches();
    if (!matches.length) break;
    clearMatches(matches);
  }
  tryNameClearBonus();
}

function findMatches() {
  const matches = [];
  const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const rowsToClear = new Set(); // 가로 매치로 인한 행 전체 클리어
  const colsToClear = new Set(); // 세로 매치로 인한 열 전체 클리어

  const directions = [
    [1, 0],  // 가로
    [0, 1],  // 세로
    [1, 1],  // 대각선
    [1, -1], // 대각선
  ];

  function dfs(x, y, dirX, dirY, content, collection, localVisited) {
    const nx = x + dirX;
    const ny = y + dirY;
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) return;
    
    // 이미 이번 탐색에서 방문한 셀은 건너뛰기
    if (localVisited[ny][nx]) return;
    
    const cell = grid[ny][nx];
    // 랜덤 블록은 매칭되지 않도록 체크, content가 다르면 중단
    if (!cell || !cell.isMatchable || cell.content !== content) return;
    
    // 같은 content를 가진 블록을 찾았으므로 추가하고 계속 탐색
    localVisited[ny][nx] = true;
    collection.push({ x: nx, y: ny });
    dfs(nx, ny, dirX, dirY, content, collection, localVisited);
  }

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const cell = grid[y][x];
      // 랜덤 블록은 매칭 체크에서 제외, 이미 처리된 블록도 제외
      if (!cell || visited[y][x] || !cell.isMatchable) continue;
      
      const baseContent = cell.content;
      
      // 각 방향별로 독립적으로 탐색
      for (const [dx, dy] of directions) {
        // 이번 탐색에서 사용할 로컬 방문 배열 (각 방향별로 독립적)
        const localVisited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
        localVisited[y][x] = true; // 시작 블록은 이미 방문한 것으로 표시
        
        // 시작 블록을 포함한 컬렉션
        const collection = [{ x, y }];
        
        // 같은 방향으로 연속된 같은 content 블록 찾기
        dfs(x, y, dx, dy, baseContent, collection, localVisited);
        
        // 정확히 3개 이상 연속으로 같은 블록이 있어야 매칭
        if (collection.length >= 3) {
          // 매칭된 블록들을 전역 visited에 표시하여 중복 처리 방지
          collection.forEach(({ x: cx, y: cy }) => {
            visited[cy][cx] = true;
          });
          
          const isSelpicGroup = collection.every(({ x: cx, y: cy }) => {
            const matched = grid[cy][cx];
            return Boolean(matched && matched.isSelpicBlock);
          });
          // Only SELPIC triples clear a full row or column.
          if (isSelpicGroup && dx === 1 && dy === 0) {
            rowsToClear.add(y);
          } else if (isSelpicGroup && dx === 0 && dy === 1) {
            colsToClear.add(x);
          }
          
          matches.push(collection);
        }
      }
    }
  }

  // 행/열 전체 클리어 정보를 matches에 추가
  if (rowsToClear.size > 0 || colsToClear.size > 0) {
    matches.push({
      isRowClear: Array.from(rowsToClear),
      isColClear: Array.from(colsToClear)
    });
  }

  return matches;
}

function createExplosionParticles(x, y, color, count = 15) {
  const px = x * CELL_SIZE + (CANVAS_WIDTH - COLS * CELL_SIZE) / 2 + CELL_SIZE / 2;
  const py = y * CELL_SIZE + GRID_TOP_OFFSET + CELL_SIZE / 2;
  
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const speed = 2 + Math.random() * 3;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    const size = 2 + Math.random() * 3;
    const life = 30 + Math.random() * 20;
    
    particles.push(new Particle(px, py, vx, vy, color, size, life));
  }
}

function createBonusParticles(x, y, count = 50) {
  const px = x * CELL_SIZE + (CANVAS_WIDTH - COLS * CELL_SIZE) / 2 + CELL_SIZE / 2;
  const py = y * CELL_SIZE + GRID_TOP_OFFSET + CELL_SIZE / 2;
  
  const colors = ['#fbbf24', '#f97316', '#ef4444', '#ec4899', '#a855f7', '#3b82f6'];
  
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 5;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    const size = 3 + Math.random() * 4;
    const life = 40 + Math.random() * 30;
    const color = colors[Math.floor(Math.random() * colors.length)];
    
    particles.push(new Particle(px, py, vx, vy, color, size, life));
  }
}

function addScreenShake(intensity = 5) {
  screenShake.intensity = Math.max(screenShake.intensity, intensity);
}

function clearMatches(matchGroups) {
  let blocksCleared = 0;
  const affectedSelpics = [];
  let rowsToClear = [];
  let colsToClear = [];
  
  matchGroups.forEach((group) => {
    // 행/열 전체 클리어 정보 처리
    if (group && typeof group === 'object' && !Array.isArray(group)) {
      if (group.isRowClear) {
        rowsToClear = group.isRowClear;
        return;
      }
      if (group.isColClear) {
        colsToClear = group.isColClear;
        return;
      }
    }
    
    // 일반 매치 그룹 처리 (배열인 경우만)
    if (Array.isArray(group) && group.length > 0) {
      group.forEach(({ x, y }) => {
        // 유효한 좌표인지 확인
        if (x >= 0 && x < COLS && y >= 0 && y < ROWS) {
          const block = grid[y][x];
          if (block) {
            blocksCleared++;
            recordClearedNameLetter(block);
            // 폭발 파티클 생성
            createExplosionParticles(x, y, block.color, 12);
            if (block.isSelpicBlock) {
              affectedSelpics.push(block);
              // SELPIC 블록은 더 화려한 폭발
              createExplosionParticles(x, y, '#eab308', 20);
            }
          }
          grid[y][x] = null;
        }
      });
    }
  });

  // 가로 3개 매치로 인한 행 전체 폭발
  if (rowsToClear.length > 0) {
    playExplosionSound(); // 행 폭발 사운드
  }
  rowsToClear.forEach((row) => {
    for (let x = 0; x < COLS; x++) {
      const block = grid[row][x];
      if (block) {
        blocksCleared++;
        recordClearedNameLetter(block);
        createExplosionParticles(x, row, block.color, 15);
        if (block.isSelpicBlock) {
          affectedSelpics.push(block);
        }
        grid[row][x] = null;
      }
    }
    // 행 전체 폭발 파티클 효과
    addScreenShake(5);
  });

  // 세로 3개 매치로 인한 열 전체 폭발
  if (colsToClear.length > 0) {
    playExplosionSound(); // 열 폭발 사운드
  }
  colsToClear.forEach((col) => {
    for (let y = 0; y < ROWS; y++) {
      const block = grid[y][col];
      if (block) {
        blocksCleared++;
        recordClearedNameLetter(block);
        createExplosionParticles(col, y, block.color, 15);
        if (block.isSelpicBlock) {
          affectedSelpics.push(block);
        }
        grid[y][col] = null;
      }
    }
    // 열 전체 폭발 파티클 효과
    addScreenShake(5);
  });

  // 화면 흔들림 효과
  if (blocksCleared > 0) {
    addScreenShake(3 + blocksCleared * 0.5);
    // 블록 제거 사운드 (일반 매칭)
    if (rowsToClear.length === 0 && colsToClear.length === 0) {
      playBlockClearSound(blocksCleared);
    }
  }

  // SELPIC 효과는 현재는 없음 (행/열 폭발이 주 효과)

  applyGravity();

  const totalBlocksCleared = blocksCleared;
  
  // 각 블록마다 랜덤 점수 부여 (5~50점 범위)
  let totalPoints = 0;
  for (let i = 0; i < totalBlocksCleared; i++) {
    const randomPoints = Math.floor(Math.random() * 46) + 5; // 5~50점
    totalPoints += randomPoints;
  }
  
  score += totalPoints;
  linesCleared += totalBlocksCleared;
  blocksMatched += totalBlocksCleared; // 모든 블록 카운트 (점수 계산용)
  
  // One matched group = one explosion, including SELPIC row/column clears.
  let explosionsThisTurn = 0;
  matchGroups.forEach((group) => {
    if (group && typeof group === 'object' && !Array.isArray(group)) {
      return;
    }
    if (Array.isArray(group) && group.length >= BLOCKS_PER_EXPLOSION) {
      explosionsThisTurn++;
    }
  });
  
  // 레벨 완료 체크를 위해 현재 레벨에서의 폭발 횟수 계산
  const currentLevelExplosions = explosionsMatched - levelStartExplosionsMatched;
  const remainingExplosionsNeeded = EXPLOSIONS_TARGET_PER_LEVEL - currentLevelExplosions;
  
  // 이번 턴의 폭발 중에서 필요한 만큼만 카운트
  // 예: 현재 7회 폭발, 10회 필요 → 이번에 5회 폭발되면 3회만 카운트, 나머지 2회는 무시
  // 단, 레벨이 이미 완료된 경우에는 카운트하지 않음
  let explosionsToCount = 0;
  if (!levelCompleted && remainingExplosionsNeeded > 0) {
    explosionsToCount = Math.min(explosionsThisTurn, remainingExplosionsNeeded);
  }
  
  explosionsMatched += explosionsToCount; // 필요한 만큼만 카운트 (10회를 초과하지 않도록)
  
  // 디버깅 로그
  if (explosionsToCount > 0) {
    console.log(`Explosions matched: ${explosionsMatched}, Level explosions: ${currentLevelExplosions + explosionsToCount}/${EXPLOSIONS_TARGET_PER_LEVEL}`);
  }
  
  // 레벨은 미션 완료 시에만 증가 (자동 증가 제거)
  // level = 1 + Math.floor(linesCleared / 20); // 기존 자동 레벨 증가 제거
  
  updateHud();
  
  // 레벨 완료 체크 (레벨이 완료되지 않은 경우에만)
  if (!levelCompleted) {
    checkLevelCompletion();
  }
}

function applyGravity() {
  for (let x = 0; x < COLS; x++) {
    let writeRow = ROWS - 1;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (grid[y][x]) {
        if (y !== writeRow) {
          grid[writeRow][x] = grid[y][x];
          grid[y][x] = null;
        }
        writeRow--;
      }
    }
  }
}

function isNameClearBonusReady() {
  if (nameLetterSet.length < NAME_CLEAR_BONUS_MIN_UNIQUE_LETTERS) return false;
  return nameLetterSet.every((ch) => collectedNameLetters[ch]);
}

function tryNameClearBonus() {
  if (nameClearBonusUsedThisLevel || !isNameClearBonusReady()) return;

  nameClearBonusUsedThisLevel = true;
  let blocksCleared = 0;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const block = grid[y][x];
      if (!block) continue;
      blocksCleared++;
      createBonusParticles(x, y, 4);
      grid[y][x] = null;
    }
  }

  score += 500;
  if (blocksCleared > 0) {
    let totalPoints = 0;
    for (let i = 0; i < blocksCleared; i++) {
      totalPoints += Math.floor(Math.random() * 46) + 5;
    }
    score += totalPoints;
    linesCleared += blocksCleared;
    blocksMatched += blocksCleared;
    addScreenShake(10);
    playExplosionSound();
  }

  const currentLevelExplosions = explosionsMatched - levelStartExplosionsMatched;
  const remainingExplosionsNeeded = EXPLOSIONS_TARGET_PER_LEVEL - currentLevelExplosions;
  if (!levelCompleted && remainingExplosionsNeeded > 0) {
    explosionsMatched += 1;
  }

  applyGravity();
  setStatusMessage('Name complete! All blocks cleared.');
  updateHud();
  if (!levelCompleted) {
    checkLevelCompletion();
  }
}

function applyMaterialEffects(materialBlocks) {
  if (!materialBlocks || materialBlocks.length === 0) return 0;
  
  let totalCleared = 0;
  materialBlocks.forEach((block) => {
    if (!block.materialType) {
      // 이전 방식 호환성 (materialType이 없는 경우)
      const type = userMaterial ? userMaterial.toLowerCase() : '';
      let cleared = 0;
      if (type.includes('hologram')) {
        cleared = clearByContent(block.content);
      } else if (type.includes('water')) {
        cleared = clearRow(block.y);
      } else {
        cleared = clearArea(block.x, block.y, 1);
      }
      totalCleared += cleared;
      return;
    }
    
    // Material 타입에 따른 효과 적용
    const materialType = block.materialType;
    let cleared = 0;
    
    switch (materialType.effect) {
      case 'clearByContent':
        // 홀로그램: 같은 내용의 모든 블록 제거
        cleared = clearByContent(block.content);
        break;
      case 'clearRow':
        // 방수: 전체 행 제거
        cleared = clearRow(block.y);
        break;
      case 'clearCross':
        // 엠보: 십자 모양 제거
        cleared = clearCross(block.x, block.y);
        break;
      case 'clearArea':
      default:
        // 종이, 글로시, 매트: 3x3 영역 제거
        cleared = clearArea(block.x, block.y, 1);
        break;
    }
    
    totalCleared += cleared;
  });
  
  return totalCleared;
}

function clearCross(cx, cy) {
  let cleared = 0;
  // 십자 모양으로 제거 (상하좌우)
  const directions = [[0, -1], [0, 1], [-1, 0], [1, 0], [0, 0]]; // 중앙 포함
  directions.forEach(([dx, dy]) => {
    const x = cx + dx;
    const y = cy + dy;
    if (x >= 0 && x < COLS && y >= 0 && y < ROWS) {
      if (grid[y][x]) {
        if (grid[y][x].isMatchable) {
          cleared++;
        }
        grid[y][x] = null;
      }
    }
  });
  return cleared;
}

function clearByContent(content) {
  let cleared = 0;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (grid[y][x] && grid[y][x].content === content && grid[y][x].isMatchable) {
        // 매칭 가능한 블록만 카운트 (랜덤 블록 제외)
        grid[y][x] = null;
        cleared++;
      } else if (grid[y][x] && grid[y][x].content === content) {
        // 랜덤 블록도 제거하지만 카운트는 하지 않음
        grid[y][x] = null;
      }
    }
  }
  return cleared;
}

function clearRow(row) {
  if (row < 0 || row >= ROWS) return 0;
  let cleared = 0;
  for (let x = 0; x < COLS; x++) {
    if (grid[row][x]) {
      // 매칭 가능한 블록만 카운트
      if (grid[row][x].isMatchable) {
        cleared++;
      }
      grid[row][x] = null;
    }
  }
  return cleared;
}

function clearArea(cx, cy, radius) {
  let cleared = 0;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x >= 0 && x < COLS && y >= 0 && y < ROWS) {
        if (grid[y][x]) {
          // 매칭 가능한 블록만 카운트
          if (grid[y][x].isMatchable) {
            cleared++;
          }
          grid[y][x] = null;
        }
      }
    }
  }
  return cleared;
}

function drawGrid() {
  // 화면 흔들림 적용
  ctx.save();
  if (screenShake.intensity > 0) {
    screenShake.x = (Math.random() - 0.5) * screenShake.intensity;
    screenShake.y = (Math.random() - 0.5) * screenShake.intensity;
    screenShake.intensity *= 0.9;
    if (screenShake.intensity < 0.1) screenShake.intensity = 0;
    ctx.translate(screenShake.x, screenShake.y);
  }
  
  // 레벨별 배경 테마 가져오기
  const mission = getCurrentLevelMission();
  if (mission && mission.bgTheme) {
    currentLevelTheme = mission.bgTheme;
  }
  
  // 레벨별 배경 그리기
  if (currentLevelTheme) {
    // 레벨별 고정된 배경 테마 사용
    const theme = currentLevelTheme;
    
    // 동적 색상 변화 (레벨 테마 기반)
    backgroundHue = theme.baseHue + Math.sin(gameTime * 0.0005) * 10;
    
    // 레벨별 그라디언트 배경
    const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    const hue1 = backgroundHue;
    const hue2 = (backgroundHue + 15) % 360;
    const hue3 = (backgroundHue + 30) % 360;
    
    gradient.addColorStop(0, `hsl(${hue1}, ${theme.saturation}%, ${theme.lightness + 2}%)`);
    gradient.addColorStop(0.3, `hsl(${hue2}, ${theme.saturation - 5}%, ${theme.lightness + 4}%)`);
    gradient.addColorStop(0.6, `hsl(${hue3}, ${theme.saturation}%, ${theme.lightness + 1}%)`);
    gradient.addColorStop(1, `hsl(${hue1}, ${theme.saturation}%, ${theme.lightness}%)`);
    
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else {
    // 기본 배경 (레벨 정보가 없을 때)
    backgroundHue += backgroundHueDirection * 0.1;
    if (backgroundHue > 280 || backgroundHue < 200) {
      backgroundHueDirection *= -1;
    }
    
    const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    const hue1 = backgroundHue;
    const hue2 = (backgroundHue + 20) % 360;
    const hue3 = (backgroundHue + 40) % 360;
    gradient.addColorStop(0, `hsl(${hue1}, 70%, 8%)`);
    gradient.addColorStop(0.3, `hsl(${hue2}, 60%, 12%)`);
    gradient.addColorStop(0.6, `hsl(${hue3}, 65%, 10%)`);
    gradient.addColorStop(1, `hsl(${hue1}, 70%, 6%)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // 움직이는 별들 (레벨별 색상 적용)
  if (backgroundStars && backgroundStars.length) {
    backgroundStars.forEach((star, index) => {
      const speed = star.speed || 1;
      const t = gameTime * 0.001 * speed + star.phase;
      const alpha = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2));
      const size = star.radius * (1 + 0.4 * Math.sin(t * 3));
      
      // 레벨별 테마에 맞는 별 색상
      let starHue;
      if (currentLevelTheme) {
        starHue = (currentLevelTheme.baseHue + index * 3 + Math.sin(t) * 20) % 360;
      } else {
        starHue = (backgroundHue + index * 5) % 360;
      }
      
      // 별 본체
      ctx.fillStyle = `hsla(${starHue}, 85%, 75%, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, size, 0, Math.PI * 2);
      ctx.fill();
      
      // 별 주변 글로우 (더 강하게)
      ctx.save();
      ctx.shadowBlur = 10 + size * 2;
      ctx.shadowColor = `hsl(${starHue}, 85%, 75%)`;
      ctx.fill();
      ctx.restore();
      
      // 별 중심 하이라이트
      ctx.fillStyle = `hsla(${starHue}, 100%, 90%, ${alpha * 0.8})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, size * 0.4, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  
  // 파티클 렌더링
  particles.forEach(particle => {
    particle.draw(ctx);
  });

  // 그리드 그리기
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const cell = grid[y][x];
      if (cell) {
        drawCell(x, y, cell);
      } else {
        drawEmptyCell(x, y);
      }
    }
  }

  if (currentBlock) {
    const trailY = currentBlock.y + 1;
    if (trailY < ROWS && !grid[trailY][currentBlock.x]) {
      ctx.save();
      ctx.globalAlpha = 0.18;
      drawCell(currentBlock.x, trailY, currentBlock);
      ctx.restore();
    }
    drawCell(currentBlock.x, currentBlock.y, currentBlock);
  }

  drawNextBlockPreview();
  
  ctx.restore();
}

function drawNextBlockPreview() {
  if (!nextBlockSpec) return;
  const layout = getNextPreviewLayout();
  ctx.save();
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NEXT', layout.labelX, layout.labelY);

  const block = {
    content: nextBlockSpec.content,
    isSelpicBlock: !!(nextBlockSpec.options && nextBlockSpec.options.isSelpicBlock),
    isRandomBlock: !!(nextBlockSpec.options && nextBlockSpec.options.isRandomBlock),
    isKoreanCollectionBlock: false
  };
  drawPreviewTile(layout.x, layout.y, layout.size, block);
  ctx.restore();
}

function drawPreviewTile(px, py, size, block) {
  const appearance = resolveBlockAppearance(block);
  const inset = 2.5;
  const tileX = px + inset;
  const tileY = py + inset;
  const tileSize = size - inset * 2;
  const radius = 8;
  const isObstacle = !!block.isRandomBlock;
  const isSelpic = !!block.isSelpicBlock;

  ctx.save();
  ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 1.5;
  roundRect(ctx, tileX, tileY, tileSize, tileSize, radius);
  ctx.fillStyle = appearance.fill;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const fillGradient = ctx.createLinearGradient(tileX, tileY, tileX, tileY + tileSize);
  if (isObstacle) {
    fillGradient.addColorStop(0, '#64748b');
    fillGradient.addColorStop(1, '#334155');
  } else {
    fillGradient.addColorStop(0, adjustBrightness(appearance.fill, 28));
    fillGradient.addColorStop(0.55, appearance.fill);
    fillGradient.addColorStop(1, adjustBrightness(appearance.fill, -22));
  }
  roundRect(ctx, tileX, tileY, tileSize, tileSize, radius);
  ctx.fillStyle = fillGradient;
  ctx.fill();

  if (!isObstacle) {
    ctx.save();
    roundRect(ctx, tileX, tileY, tileSize, tileSize, radius);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    roundRect(ctx, tileX + 2, tileY + 2, tileSize - 4, tileSize * 0.38, 4);
    ctx.fill();
    ctx.restore();
  }

  roundRect(ctx, tileX + 0.5, tileY + 0.5, tileSize - 1, tileSize - 1, radius - 0.5);
  ctx.strokeStyle = isSelpic ? 'rgba(253, 224, 71, 0.85)' : 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = isSelpic ? 1.4 : 1;
  ctx.stroke();

  const label = isSelpic ? 'SP' : String(block.content || '').slice(0, 5);
  const fontSize = fitBlockLabel(label, tileSize - 8, isObstacle ? 18 : 20);
  ctx.font = '700 ' + fontSize + 'px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = appearance.text;
  ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
  ctx.shadowBlur = 2;
  ctx.fillText(label, px + size / 2, py + size / 2 + 0.5);
  ctx.restore();
}

function drawPauseOverlay() {
  // 반투명 배경
  ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  
  // 일시정지 텍스트
  ctx.save();
  ctx.font = 'bold 36px Arial';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(59, 130, 246, 0.8)';
  ctx.shadowBlur = 20;
  ctx.fillText('PAUSED', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 20);
  
  ctx.font = '16px Arial';
  ctx.shadowBlur = 10;
  ctx.fillText('Press SPACE or P to Resume', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 20);
  ctx.restore();
}

function drawGameOverOverlay() {
  // 반투명 배경
  ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  
  // GAME OVER 텍스트
  ctx.save();
  ctx.font = 'bold 48px Arial';
  ctx.fillStyle = '#ef4444';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(239, 68, 68, 0.8)';
  ctx.shadowBlur = 30;
  ctx.fillText('GAME OVER', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 40);
  
  // 서브 메시지
  ctx.font = '18px Arial';
  ctx.fillStyle = '#fca5a5';
  ctx.shadowColor = 'rgba(252, 165, 165, 0.6)';
  ctx.shadowBlur = 15;
  ctx.fillText('Blocks reached the top row', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 10);
  
  // 안내 메시지
  ctx.font = '14px Arial';
  ctx.fillStyle = '#cbd5e1';
  ctx.shadowBlur = 10;
  ctx.fillText('Click Play Again button to restart', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 40);
  ctx.restore();
}

function getCellOrigin(x, y) {
  return {
    px: x * CELL_SIZE + (CANVAS_WIDTH - COLS * CELL_SIZE) / 2,
    py: y * CELL_SIZE + GRID_TOP_OFFSET
  };
}

function hexToRgb(color) {
  const hex = String(color || '').replace('#', '');
  if (hex.length !== 6) {
    return { r: 148, g: 163, b: 184 };
  }
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16)
  };
}

function resolveBlockAppearance(block) {
  if (!block) return BLOCK_TILE.english;
  if (block.isRandomBlock) return BLOCK_TILE.obstacle;
  if (block.isSelpicBlock) return BLOCK_TILE.selpic;
  if (block.isKoreanCollectionBlock) return BLOCK_TILE.korean;
  return nameLetterTileAppearance(block.content);
}

function drawEmptyCell(x, y) {
  const { px, py } = getCellOrigin(x, y);
  const inset = 3;
  roundRect(ctx, px + inset, py + inset, CELL_SIZE - inset * 2, CELL_SIZE - inset * 2, 6);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.fill();
}

function fitBlockLabel(text, maxWidth, baseSize) {
  let size = baseSize;
  ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
  while (size > 8 && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
  }
  return size;
}

function drawCell(x, y, block) {
  const { px, py } = getCellOrigin(x, y);
  const appearance = resolveBlockAppearance(block);
  const inset = 2.5;
  const tileX = px + inset;
  const tileY = py + inset;
  const tileSize = CELL_SIZE - inset * 2;
  const radius = 6;
  const isObstacle = !!block.isRandomBlock;
  const isSelpic = !!block.isSelpicBlock;

  ctx.save();

  ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 1.5;
  roundRect(ctx, tileX, tileY, tileSize, tileSize, radius);
  ctx.fillStyle = appearance.fill;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const fillGradient = ctx.createLinearGradient(tileX, tileY, tileX, tileY + tileSize);
  if (isObstacle) {
    fillGradient.addColorStop(0, '#64748b');
    fillGradient.addColorStop(1, '#334155');
  } else {
    fillGradient.addColorStop(0, adjustBrightness(appearance.fill, 28));
    fillGradient.addColorStop(0.55, appearance.fill);
    fillGradient.addColorStop(1, adjustBrightness(appearance.fill, -22));
  }
  roundRect(ctx, tileX, tileY, tileSize, tileSize, radius);
  ctx.fillStyle = fillGradient;
  ctx.fill();

  if (!isObstacle) {
    ctx.save();
    roundRect(ctx, tileX, tileY, tileSize, tileSize, radius);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    roundRect(ctx, tileX + 2, tileY + 2, tileSize - 4, tileSize * 0.38, 4);
    ctx.fill();
    ctx.restore();
  }

  roundRect(ctx, tileX + 0.5, tileY + 0.5, tileSize - 1, tileSize - 1, radius - 0.5);
  ctx.strokeStyle = isSelpic ? 'rgba(253, 224, 71, 0.85)' : 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = isSelpic ? 1.4 : 1;
  ctx.stroke();

  if (isSelpic) {
    const pulse = 0.35 + 0.2 * Math.sin(gameTime * 0.006);
    roundRect(ctx, tileX + 2, tileY + 2, tileSize - 4, tileSize - 4, 4);
    ctx.strokeStyle = `rgba(255, 255, 255, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const label = isSelpic
    ? 'SP'
    : String(block.content || '').slice(0, 5);
  const textX = px + CELL_SIZE / 2;
  const textY = py + CELL_SIZE / 2 + 0.5;
  const fontSize = fitBlockLabel(label, tileSize - 6, isObstacle ? 13 : 11);
  ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = appearance.text;
  ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
  ctx.shadowBlur = 2;
  ctx.fillText(label, textX, textY);

  ctx.restore();
}

function adjustBrightness(color, amount) {
  const { r, g, b } = hexToRgb(color);
  const nextR = Math.max(0, Math.min(255, r + amount));
  const nextG = Math.max(0, Math.min(255, g + amount));
  const nextB = Math.max(0, Math.min(255, b + amount));
  return `#${nextR.toString(16).padStart(2, '0')}${nextG.toString(16).padStart(2, '0')}${nextB.toString(16).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

let lastTimestamp = 0;

function gameLoop(timestamp) {
  if (!isGameStarted) {
    // 게임이 시작되지 않았으면 화면만 그리고 리턴
    drawGrid();
    requestAnimationFrame(gameLoop);
    return;
  }
  
  // 게임 오버일 때는 화면을 그리고 오버레이 표시
  if (isGameOver) {
    drawGrid();
    drawGameOverOverlay();
    requestAnimationFrame(gameLoop);
    return;
  }
  
  if (!lastTimestamp) {
    lastTimestamp = timestamp;
  }
  const delta = timestamp - lastTimestamp;
  lastTimestamp = timestamp;
  
  // 일시정지 중에는 화면만 다시 그리고 게임 로직은 건너뛰기
  if (isPaused) {
    drawGrid();
    // 일시정지 메시지 오버레이 그리기
    drawPauseOverlay();
    requestAnimationFrame(gameLoop);
    return;
  }
  
  gameTime += delta;

  // 파티클 업데이트
  particles = particles.filter(particle => {
    particle.update();
    return !particle.isDead();
  });

  handleInput();
  updateFall(delta);
  drawGrid();

  requestAnimationFrame(gameLoop);
}

function setupInput() {
  window.addEventListener('keydown', (e) => {
    // 일시정지 단축키 (SPACE 또는 P)
    if (e.key === ' ' || e.key === 'p' || e.key === 'P') {
      if (!isGameOver) {
        e.preventDefault();
        togglePause();
      }
      return;
    }
    
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
    }
    
    // 일시정지 중에는 게임 입력 무시
    if (isPaused) return;
    
    if (e.key === 'ArrowLeft') {
      inputQueue.push('left');
    } else if (e.key === 'ArrowRight') {
      inputQueue.push('right');
    } else if (e.key === 'ArrowDown') {
      inputQueue.push('down');
    }
  });

  const restartButton = document.getElementById('restartButton');
  if (restartButton) {
    restartButton.addEventListener('click', () => {
      retryCurrentLevel();
    });
  }
  
  const pauseButton = document.getElementById('pauseButton');
  if (pauseButton) {
    pauseButton.addEventListener('click', () => {
      togglePause();
    });
  }

  setupTouchControls();
  setupSwipeControls();
}

function setupSwipeControls() {
  if (!canvas) return;
  let startX = 0;
  let startY = 0;
  let tracking = false;

  canvas.addEventListener('touchstart', (event) => {
    if (!event.changedTouches || !event.changedTouches[0]) return;
    tracking = true;
    startX = event.changedTouches[0].clientX;
    startY = event.changedTouches[0].clientY;
  }, { passive: true });

  canvas.addEventListener('touchend', (event) => {
    if (!tracking || !event.changedTouches || !event.changedTouches[0]) return;
    tracking = false;
    const dx = event.changedTouches[0].clientX - startX;
    const dy = event.changedTouches[0].clientY - startY;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      enqueueMove(dx > 0 ? 'right' : 'left');
    } else if (dy > 0) {
      enqueueMove('down');
    }
  }, { passive: true });
}

/** Queue the same logical input as Arrow keys — used by on-screen buttons on touch devices. */
function enqueueMove(dir) {
  if (!isGameStarted || isGameOver || isPaused) return;
  if (dir === 'left' || dir === 'right' || dir === 'down') {
    inputQueue.push(dir);
  }
}

function setupTouchControls() {
  /** iOS Safari: rely on `click` (pointerdown + preventDefault can swallow taps in iframe). */
  function bind(btnId, dir) {
    const el = document.getElementById(btnId);
    if (!el) return;
    el.addEventListener('click', () => {
      enqueueMove(dir);
    });
  }

  bind('touchBtnLeft', 'left');
  bind('touchBtnDown', 'down');
  bind('touchBtnRight', 'right');

  const pauseTouch = document.getElementById('touchBtnPause');
  if (pauseTouch) {
    pauseTouch.addEventListener('click', () => {
      if (!isGameOver) togglePause();
    });
  }
}

// Web Audio API를 사용한 프로그래밍 방식 배경음악 생성
let audioContext = null;
let musicGainNode = null;
let isMusicPlaying = false;
let musicTimeoutId = null;

// 사운드 효과용 AudioContext (별도로 관리)
let soundContext = null;

// 전역 음악 제어 함수 (일시정지에서 사용)
let pauseMusic = null;
let resumeMusic = null;
let playMusic = null; // 게임 시작 시 음악 재생
let stopMusic = null; // 게임 오버 시 음악 완전 정지

function generateBackgroundMusic() {
  try {
    // AudioContext 생성 (브라우저 호환성 고려)
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      console.warn('Web Audio API not supported');
      return null;
    }

    // AudioContext는 사용자 상호작용 시점에 생성 (브라우저 정책 준수)
    // 여기서는 함수만 반환하고, 실제 생성은 start()에서 수행

    // 간단한 멜로디 생성 (C major 스케일 기반)
    const notes = [
      261.63, // C4
      293.66, // D4
      329.63, // E4
      349.23, // F4
      392.00, // G4
      440.00, // A4
      493.88, // B4
      523.25  // C5
    ];

    const melody = [0, 2, 4, 2, 0, 4, 2, 0, 4, 5, 4, 2, 0, 2, 4, 2]; // 간단한 멜로디 패턴
    let noteIndex = 0;
    const noteDuration = 0.4; // 각 음표 길이 (초)

    function playNextNote() {
      if (!audioContext || !isMusicPlaying) {
        return;
      }

      // AudioContext가 suspended 상태면 resume
      if (audioContext.state === 'suspended') {
        audioContext.resume().then(() => {
          if (isMusicPlaying) {
            playNextNote();
          }
        }).catch(err => {
          console.error('Failed to resume audio context:', err);
        });
        return;
      }

      if (audioContext.state !== 'running') {
        return;
      }

      const note = notes[melody[noteIndex % melody.length]];
      noteIndex++;

      try {
        // 오실레이터 생성 (사인파)
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.type = 'sine';
        oscillator.frequency.value = note;

        // 부드러운 페이드 인/아웃
        const now = audioContext.currentTime;
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(0.15, now + 0.05);
        gainNode.gain.linearRampToValueAtTime(0.15, now + noteDuration - 0.05);
        gainNode.gain.linearRampToValueAtTime(0, now + noteDuration);

        oscillator.connect(gainNode);
        gainNode.connect(musicGainNode);

        oscillator.start(now);
        oscillator.stop(now + noteDuration);

        // 다음 음표 스케줄링
        musicTimeoutId = setTimeout(() => {
          if (isMusicPlaying && audioContext && audioContext.state === 'running') {
            playNextNote();
          }
        }, noteDuration * 1000);
      } catch (err) {
        console.error('Error playing note:', err);
      }
    }

    return {
      start: async () => {
        // AudioContext 생성 (사용자 상호작용 시점에 생성)
        if (!audioContext) {
          try {
            audioContext = new AudioContextClass();
            musicGainNode = audioContext.createGain();
            musicGainNode.gain.value = 0.25; // 볼륨 조절 (0.25 = 25%)
            musicGainNode.connect(audioContext.destination);
            console.log('AudioContext created');
          } catch (err) {
            console.error('Failed to create AudioContext:', err);
            return;
          }
        }

        isMusicPlaying = true;
        
        // AudioContext가 suspended 상태면 resume
        if (audioContext.state === 'suspended') {
          try {
            await audioContext.resume();
            console.log('AudioContext resumed, state:', audioContext.state);
          } catch (err) {
            console.error('Failed to resume audio context:', err);
            isMusicPlaying = false;
            return;
          }
        }

        // 첫 음표 재생
        console.log('Starting to play notes, AudioContext state:', audioContext.state);
        playNextNote();
      },
      stop: () => {
        isMusicPlaying = false;
        if (musicTimeoutId) {
          clearTimeout(musicTimeoutId);
          musicTimeoutId = null;
        }
        if (audioContext && audioContext.state === 'running') {
          audioContext.suspend().catch(err => {
            console.error('Failed to suspend audio context:', err);
          });
        }
      },
      isPlaying: () => {
        return isMusicPlaying && audioContext && audioContext.state === 'running';
      }
    };
  } catch (err) {
    console.error('Failed to generate background music:', err);
    return null;
  }
}

function setupMusicControls() {
  const audio = document.getElementById('bgm');
  const toggle = document.getElementById('musicToggle');
  if (!audio || !toggle) {
    console.warn('Music controls not found');
    return;
  }

  let isPlaying = false;
  let wasPlayingBeforePause = false; // 일시정지 전 음악 재생 상태 저장
  let audioAvailable = false;
  let generatedMusic = null;

  // 오디오 파일 존재 여부 확인
  const checkAudioAvailability = () => {
    // 오디오가 로드되었는지 확인
    if (audio.readyState >= 2) { // HAVE_CURRENT_DATA 이상
      audioAvailable = true;
      return true;
    }
    return false;
  };

  // 오디오 로드 성공 - 파일 음악 사용
  audio.addEventListener('loadeddata', () => {
    console.log('Background music loaded from file:', audio.src);
    audioAvailable = true;
    // 생성된 음악은 사용하지 않음 (파일이 있으므로)
    if (generatedMusic) {
      generatedMusic.stop();
      generatedMusic = null;
    }
    toggle.disabled = false;
    updateLabel();
  });

  // 오디오 로드 완료 (모든 데이터 로드됨)
  audio.addEventListener('canplaythrough', () => {
    console.log('Audio file can play through:', audio.src);
    // 파일이 완전히 로드되었으므로 생성된 음악 비활성화
    if (generatedMusic) {
      generatedMusic.stop();
      generatedMusic = null;
    }
  });

  // 오디오 로드 실패 (파일 없음 또는 형식 오류) - 생성된 음악 사용
  audio.addEventListener('error', (e) => {
    console.error('Audio file load error:', e);
    console.log('Audio file not found:', audio.src);
    console.log('Using generated music instead');
    
    // 파일이 없으므로 생성된 음악 초기화 (한 번만)
    if (!generatedMusic) {
      generatedMusic = generateBackgroundMusic();
    }
    if (generatedMusic) {
      audioAvailable = true; // 생성된 음악 사용 가능
      toggle.disabled = false;
      updateLabel();
      setStatusMessage('Using generated music (no MP3 file). Add an MP3 in public/custom-game to use file playback.');
    } else {
      toggle.disabled = true;
      toggle.textContent = '🎵 Music: Not Available';
      toggle.title = 'Web Audio API is not supported in this browser.';
      setStatusMessage('Music unavailable. The game still runs normally.');
    }
  });

  // 오디오 로드 시도 (파일이 없으면 error 이벤트 발생)
  audio.load();

  // 파일 로드 확인 (더 긴 타임아웃으로 변경)
  setTimeout(() => {
    const isFileLoaded = checkAudioAvailability();
    console.log('Audio file check after timeout:', {
      readyState: audio.readyState,
      isFileLoaded: isFileLoaded,
      hasGeneratedMusic: !!generatedMusic,
      src: audio.src
    });

    // 파일이 로드되지 않았고, 생성된 음악도 없으면 생성된 음악 사용
    if (!isFileLoaded && !generatedMusic && !toggle.disabled) {
      console.log('Audio file not found after timeout, using generated music');
      generatedMusic = generateBackgroundMusic();
      if (generatedMusic) {
        audioAvailable = true;
        toggle.disabled = false;
        updateLabel();
        setStatusMessage('Using generated music (no MP3 file). Add an MP3 in public/custom-game to use file playback.');
      }
    }
  }, 3000); // 타임아웃을 2초에서 3초로 증가

  const updateLabel = () => {
    if (toggle.disabled) return;
    toggle.textContent = isPlaying ? '⏸️ Music: ON' : '🎵 Music: OFF';
    if (isPlaying) {
      toggle.classList.add('playing');
    } else {
      toggle.classList.remove('playing');
    }
  };

  toggle.addEventListener('click', async () => {
    if (toggle.disabled || !audioAvailable) {
      if (!generatedMusic) {
        setStatusMessage('Music playback unavailable.');
      }
      return;
    }
    
    try {
      if (!isPlaying) {
        // 파일이 로드되었는지 확인 (readyState >= 2: HAVE_CURRENT_DATA 이상)
        const isFileLoaded = audio.readyState >= 2 && !audio.error;
        
        if (isFileLoaded) {
          // 파일 음악 재생 (우선순위 1)
          console.log('Playing audio file:', audio.src);
          console.log('Audio readyState:', audio.readyState);
          
          // 생성된 음악이 재생 중이면 먼저 정지
          if (generatedMusic) {
            generatedMusic.stop();
          }
          
          await audio.play();
          isPlaying = true;
          setStatusMessage('Playing music from file.');
        } else if (generatedMusic) {
          // 생성된 음악 재생 (파일이 없을 때만)
          console.log('Starting generated music (file not available)');
          console.log('Audio readyState:', audio.readyState, 'error:', audio.error);
          
          // 파일 재생 중이면 먼저 정지
          if (audio.readyState >= 2) {
            audio.pause();
            audio.currentTime = 0;
          }
          
          await generatedMusic.start();
          isPlaying = true;
          setStatusMessage('Playing generated music.');
          console.log('Generated music started, isPlaying:', isPlaying);
        } else {
          console.warn('No audio source available');
          setStatusMessage('No music source available.');
        }
      } else {
        // 음악 정지
        console.log('Stopping music...');
        
        // 파일 음악 정지
        if (audio.readyState >= 2) {
          audio.pause();
          audio.currentTime = 0; // 처음부터 재생되도록
        }
        
        // 생성된 음악 정지
        if (generatedMusic) {
          generatedMusic.stop();
        }
        
        isPlaying = false;
        wasPlayingBeforePause = false; // 수동으로 정지했으므로 일시정지 전 상태도 초기화
        setStatusMessage('Music stopped.');
      }
      updateLabel();
    } catch (err) {
      console.error('Failed to play background music:', err);
      // 더 구체적인 에러 메시지
      if (err.name === 'NotAllowedError') {
        setStatusMessage('Browser blocked audio. Allow sound for this site in browser settings.');
      } else if (err.name === 'NotSupportedError') {
        setStatusMessage('Audio format not supported. Check your MP3 file.');
      } else {
        setStatusMessage(`Music error: ${err.message || 'unknown error'}`);
      }
      isPlaying = false;
      updateLabel();
    }
  });

  // 오디오 재생 상태 추적
  audio.addEventListener('play', () => {
    isPlaying = true;
    updateLabel();
  });

  audio.addEventListener('pause', () => {
    isPlaying = false;
    updateLabel();
  });

  audio.addEventListener('ended', () => {
    // loop 속성이 있으면 ended 이벤트가 발생하지 않지만, 혹시 모르니
    isPlaying = false;
    updateLabel();
  });

  // 초기 상태 설정
  if (checkAudioAvailability()) {
    updateLabel();
  } else {
    toggle.disabled = true;
    toggle.textContent = '🎵 Music: Loading...';
  }

  // 전역 음악 제어 함수 설정 (일시정지에서 사용)
  pauseMusic = () => {
    // 일시정지 전 음악 재생 상태 저장
    wasPlayingBeforePause = isPlaying;
    
    if (isPlaying) {
      // 파일 음악 정지
      if (audio.readyState >= 2) {
        audio.pause();
      }
      // 생성된 음악 정지
      if (generatedMusic) {
        generatedMusic.stop();
      }
      // isPlaying 상태는 유지하지 않음 (실제로는 정지되었으므로)
      // 대신 wasPlayingBeforePause에 저장된 상태를 사용
    }
  };

  resumeMusic = async () => {
    // 일시정지 전에 재생 중이 아니었으면 무시
    if (!wasPlayingBeforePause) {
      return;
    }

    if (toggle.disabled || !audioAvailable) {
      return; // 음악을 재생할 수 없으면 무시
    }

    try {
      // 일시정지 전에 재생 중이었으면 다시 재생
      const isFileLoaded = audio.readyState >= 2 && !audio.error;
      
      if (isFileLoaded) {
        // 파일 음악 재생
        console.log('Resuming audio file after pause');
        
        // 생성된 음악이 재생 중이면 먼저 정지
        if (generatedMusic) {
          generatedMusic.stop();
        }
        
        await audio.play();
        isPlaying = true;
        updateLabel();
      } else if (generatedMusic) {
        // 생성된 음악 재생
        console.log('Resuming generated music after pause');
        
        // 파일 재생 중이면 먼저 정지
        if (audio.readyState >= 2) {
          audio.pause();
          audio.currentTime = 0;
        }
        
        await generatedMusic.start();
        isPlaying = true;
        updateLabel();
      }
      
      // 재생 상태 초기화
      wasPlayingBeforePause = false;
    } catch (err) {
      console.warn('Failed to resume music after pause:', err);
      wasPlayingBeforePause = false;
      // 에러가 발생해도 게임은 계속 진행
    }
  };

  // 레벨별 배경 음악을 설정하는 함수 (외부에서 호출)
  setLevelMusicForLevel = async (level, forceAutoPlay = false) => {
    if (!audio || !LEVEL_MUSIC_SOURCES || !LEVEL_MUSIC_SOURCES.length) return;
    const index = Math.max(0, Math.min(level - 1, LEVEL_MUSIC_SOURCES.length - 1));
    const src = LEVEL_MUSIC_SOURCES[index];
    if (!src) return;

    console.log(`Setting music for level ${level}: ${src} (index: ${index}), forceAutoPlay: ${forceAutoPlay}`);

    // 레벨 변경 전 음악 재생 상태 저장 (음악 정지 전에 확인)
    // forceAutoPlay가 true이면 강제 재생, false이면 재생 안 함, undefined이면 현재 상태 확인
    let wasMusicPlaying = false;
    if (forceAutoPlay === true) {
      wasMusicPlaying = true; // 강제 재생 (게임 시작 시)
    } else if (forceAutoPlay === false) {
      wasMusicPlaying = false; // 재생 안 함 (명시적으로 false 전달)
    } else {
      // forceAutoPlay가 전달되지 않았거나 undefined이면 현재 상태 확인
      wasMusicPlaying = isPlaying || (audio.readyState >= 2 && !audio.paused);
    }

    // 현재 재생 중인 음악 정지
    try {
      if (audio && audio.readyState >= 2) {
        audio.pause();
        audio.currentTime = 0;
      }
    } catch (e) {
      console.warn('Error stopping audio before switching level music:', e);
    }

    if (generatedMusic) {
      try {
        generatedMusic.stop();
      } catch (e) {
        console.warn('Error stopping generated music before switching level music:', e);
      }
      generatedMusic = null;
    }

    // 새로운 소스로 교체
    const oldSrc = audio.src;
    audio.src = src;
    audio.load();

    // 상태 초기화 (재생 상태는 유지하지 않음, 로드 후 다시 재생)
    isPlaying = false;
    audioAvailable = false;
    // wasPlayingBeforePause는 유지하지 않음 (레벨 변경이므로)

    if (toggle) {
      toggle.disabled = true;
      toggle.textContent = '🎵 Music: Loading...';
    }

    // 음악 로드 후 자동 재생 조건:
    // 1. forceAutoPlay가 true이면 강제 재생
    // 2. 또는 게임이 진행 중이고 일시정지 상태가 아니고 게임 오버가 아니고 이전에 음악이 재생 중이었으면
    const shouldAutoPlay = forceAutoPlay === true || (isGameStarted && !isPaused && !isGameOver && wasMusicPlaying);
    
    audio.addEventListener('canplaythrough', async function onCanPlay() {
      audio.removeEventListener('canplaythrough', onCanPlay);
      
      if (toggle) {
        toggle.disabled = false;
        updateLabel();
      }
      
      audioAvailable = true;
      
      // 자동 재생이 필요한 경우 (이전에 재생 중이었고, 게임이 진행 중이면)
      if (shouldAutoPlay && playMusic) {
        try {
          await playMusic();
          console.log(`Level ${level} music auto-played: ${src} (forceAutoPlay: ${forceAutoPlay})`);
        } catch (err) {
          console.warn('Failed to auto-play level music:', err);
        }
      } else {
        console.log(`Level ${level} music loaded but not auto-playing (wasPlaying: ${wasMusicPlaying}, gameStarted: ${isGameStarted}, paused: ${isPaused}, forceAutoPlay: ${forceAutoPlay})`);
      }
    }, { once: true });

    // 로드 실패 시 처리
    audio.addEventListener('error', function onError() {
      audio.removeEventListener('error', onError);
      console.warn(`Failed to load music for level ${level}: ${src}`);
      if (toggle) {
        toggle.disabled = false;
        updateLabel();
      }
    }, { once: true });
  };

  // 게임 오버 시 음악 완전 정지 함수
  stopMusic = () => {
    // 재생 상태 완전히 초기화
    wasPlayingBeforePause = false;
    isPlaying = false;
    
    // 전역 isMusicPlaying도 false로 설정 (generatedMusic용)
    if (typeof isMusicPlaying !== 'undefined') {
      isMusicPlaying = false;
    }
    
    // musicTimeoutId 정리
    if (musicTimeoutId) {
      clearTimeout(musicTimeoutId);
      musicTimeoutId = null;
    }
    
    // 파일 음악 정지 및 리셋
    try {
      if (audio && audio.readyState >= 2) {
        audio.pause();
        audio.currentTime = 0; // 처음부터 재생되도록 리셋
      }
    } catch (e) {
      console.warn('Error stopping audio file:', e);
    }
    
    // 생성된 음악 정지
    try {
      if (generatedMusic) {
        generatedMusic.stop();
      }
    } catch (e) {
      console.warn('Error stopping generated music:', e);
    }
    
    // AudioContext도 정지
    try {
      if (audioContext && audioContext.state !== 'closed') {
        audioContext.suspend();
      }
    } catch (e) {
      console.warn('Error suspending audio context:', e);
    }
    
    // UI 업데이트
    updateLabel();
  };

  // 게임 시작 시 음악 자동 재생 함수
  playMusic = async () => {
    if (toggle.disabled || !audioAvailable) {
      return; // 음악을 재생할 수 없으면 무시
    }

    if (isPlaying) {
      return; // 이미 재생 중이면 무시
    }

    try {
      // 파일이 로드되었는지 확인 (readyState >= 2: HAVE_CURRENT_DATA 이상)
      const isFileLoaded = audio.readyState >= 2 && !audio.error;
      
      if (isFileLoaded) {
        // 파일 음악 재생 (우선순위 1)
        console.log('Auto-playing audio file on game start:', audio.src);
        
        // 생성된 음악이 재생 중이면 먼저 정지
        if (generatedMusic) {
          generatedMusic.stop();
        }
        
        await audio.play();
        isPlaying = true;
        updateLabel();
      } else if (generatedMusic) {
        // 생성된 음악 재생 (파일이 없을 때만)
        console.log('Auto-playing generated music on game start');
        
        // 파일 재생 중이면 먼저 정지
        if (audio.readyState >= 2) {
          audio.pause();
          audio.currentTime = 0;
        }
        
        await generatedMusic.start();
        isPlaying = true;
        updateLabel();
      }
    } catch (err) {
      console.warn('Failed to auto-play music on game start:', err);
      // 에러가 발생해도 게임은 계속 진행
    }
  };
}

function setupSidebarToggle() {
  const sidebar = document.getElementById('gameSidebar');
  const sidebarToggle = document.getElementById('sidebarToggle');
  const sidebarCloseButton = document.getElementById('sidebarCloseButton');
  const gameLayout = document.querySelector('.game-layout');
  
  if (!sidebar || !gameLayout) return;

  const setSidebarCollapsed = (collapsed) => {
    gameLayout.classList.toggle('sidebar-collapsed', collapsed);
    const toggleIcon = document.getElementById('sidebarToggleIcon');
    if (toggleIcon) {
      toggleIcon.textContent = collapsed ? '▶' : '◀';
    }
  };

  const toggleSidebar = () => {
    setSidebarCollapsed(!gameLayout.classList.contains('sidebar-collapsed'));
  };

  if (window.matchMedia('(max-width: 900px)').matches) {
    setSidebarCollapsed(true);
  }

  if (sidebarToggle) {
    sidebarToggle.addEventListener('click', toggleSidebar);
  }

  if (sidebarCloseButton) {
    sidebarCloseButton.addEventListener('click', toggleSidebar);
  }
}

function startGame() {
  if (isGameStarted) return;
  
  isGameStarted = true;
  isGameOver = false;
  isPaused = false;
  
  // 시작 화면 숨기기
  const startScreen = document.getElementById('startScreen');
  if (startScreen) {
    startScreen.style.display = 'none';
  }

  const gameRoot = document.getElementById('game-root');
  if (gameRoot) {
    gameRoot.classList.add('game-running');
  }
  
  resetGame();
  lastTimestamp = performance.now();
  
  setStatusMessage('Game Started! Collect characters and match blocks!');
}

function init() {
  canvas = document.getElementById('gameCanvas');
  if (!canvas) {
    console.error('Canvas element not found');
    return;
  }
  ctx = canvas.getContext('2d');
  parseUrlConfig();
  const enInput = document.getElementById('startEnglishName');
  if (enInput && userNameEnglish) enInput.value = userNameEnglish;
  initGrid();
  initBackgroundStars();
  initNameSets();
  setupInput();
  setupMusicControls();
  setupSidebarToggle();
  updatePauseButton();
  // initPromoBanner(); // 슬라이드 홍보 배너 초기화 - 헤더로 이동됨
  
  // 시작 버튼 이벤트 리스너
  const startButton = document.getElementById('startButton');
  if (startButton) {
    startButton.addEventListener('click', startGame);
  }
  
  // 튜토리얼 버튼 이벤트 리스너
  const tutorialButton = document.getElementById('tutorialButton');
  const tutorialModal = document.getElementById('tutorialModal');
  const tutorialClose = document.getElementById('tutorialClose');
  const tutorialStartButton = document.getElementById('tutorialStartButton');
  
  if (tutorialButton && tutorialModal) {
    tutorialButton.addEventListener('click', () => {
      tutorialModal.classList.remove('hidden');
    });
  }
  
  if (tutorialClose) {
    tutorialClose.addEventListener('click', () => {
      tutorialModal.classList.add('hidden');
    });
  }
  
  if (tutorialStartButton) {
    tutorialStartButton.addEventListener('click', () => {
      tutorialModal.classList.add('hidden');
      startGame();
    });
  }
  
  // 튜토리얼 모달 외부 클릭 시 닫기
  if (tutorialModal) {
    tutorialModal.addEventListener('click', (e) => {
      if (e.target === tutorialModal) {
        tutorialModal.classList.add('hidden');
      }
    });
  }
  
  // 초기 화면 그리기 (게임 시작 전)
  drawGrid();
  updateHud();
  
  // 게임 루프는 시작하지 않음 (버튼 클릭 시 시작)
  requestAnimationFrame((ts) => {
    lastTimestamp = ts;
    requestAnimationFrame(gameLoop);
  });
}

// 슬라이드 홍보 배너 초기화 (게임 로직과 완전히 분리)
function initPromoBanner() {
  const banner = document.getElementById('promoBanner');
  if (!banner) return;
  
  const company = banner.querySelector('.promo-company');
  
  
  function startAnimation() {
    const words = banner.querySelectorAll('.promo-word');
    
    if (words.length === 0) return;
    
    // 모든 단어 초기화
    words.forEach((word) => {
      word.style.opacity = '0';
      word.classList.remove('active');
    });
    
    // 단어별 롤링 순서 정의
    // "Stick" (0), "it" (1), "stamp" (2), "it" (3), "you little ripper!" (4)
    const wordTimings = [
      { index: 0, delay: 0 },      // "Stick" - 롤링
      { index: 1, delay: 600 },     // "it" - 롤링
      { index: 2, delay: 1200 },    // "stamp" - 롤링
      { index: 3, delay: 1800 },    // "it" - 롤링
      { index: 4, delay: 2400 },    // "you little ripper!" - bounce-in (강조 색상)
    ];
    
    // 각 단어를 순차적으로 표시
    wordTimings.forEach(({ index, delay }) => {
      if (words[index]) {
        setTimeout(() => {
          words[index].style.opacity = '1';
          words[index].classList.add('active');
        }, delay);
      }
    });
    
    // 모든 단어가 표시된 후 (약 4.5초 후) SELPIC 도장 효과
    setTimeout(() => {
      // 모든 단어 페이드 아웃
      words.forEach(word => {
        word.style.transition = 'opacity 0.5s ease-out';
        word.style.opacity = '0';
        word.classList.remove('active');
      });
      
      // SELPIC 도장 효과
      if (company) {
        // 애니메이션을 위해 초기 상태 리셋
        company.style.opacity = '0';
        company.style.transform = 'translate(-50%, -50%) scale(0)';
        company.style.animation = 'none';
        
        // 약간의 지연 후 애니메이션 시작 (리플로우 트리거)
        setTimeout(() => {
          company.style.animation = '';
          company.classList.add('stamp-in');
          company.style.opacity = '1';
        }, 10);
      }
    }, 4500);
    
    // SELPIC도 페이드 아웃 후 다시 시작
    setTimeout(() => {
      if (company) {
        company.style.transition = 'opacity 0.5s ease-out';
        company.style.opacity = '0';
      }
      
      // 모든 요소 리셋
      setTimeout(() => {
        words.forEach(word => {
          word.style.opacity = '0';
          word.style.transition = 'none';
          word.style.animation = 'none';
          word.classList.remove('active');
        });
        if (company) {
          company.classList.remove('stamp-in');
          company.style.opacity = '0';
          company.style.transition = 'none';
          company.style.animation = 'none';
        }
        
        // 애니메이션 재시작
        setTimeout(() => {
          words.forEach(word => {
            word.style.animation = '';
          });
          startAnimation();
        }, 100);
      }, 500);
    }, 5500);
  }
  
  // 애니메이션 시작
  startAnimation();
}

window.addEventListener('load', init);



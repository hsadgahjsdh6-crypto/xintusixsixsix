// main.js —— 经典脚本版本（适配 file:// 协议）
(function () {

const { Scene, PerspectiveCamera, WebGLRenderer, BasicShadowMap, Clock, Color } = THREE;
const CSS2DRenderer = THREE.CSS2DRenderer;

const GameData = XINGTU.GameData;
const SpaceEnvironment = XINGTU.SpaceEnvironment;
const FutureBeacon = XINGTU.FutureBeacon;
const GameplayMusic = XINGTU.GameplayMusic;
const AstronautController = XINGTU.AstronautController;
const CameraController = XINGTU.CameraController;
const ExhibitManager = XINGTU.ExhibitManager;
const InteractionSystem = XINGTU.InteractionSystem;
const HUD = XINGTU.HUD;
const InfoPanel = XINGTU.InfoPanel;
const EditorPanel = XINGTU.EditorPanel;

/* ==================== 全局状态 ==================== */

/** 状态机：boot=启动 transitioning=转场 playing=游玩 paused=暂停 info=详情 editor=编辑 beacon=穿越终点 complete=完成 returning=返回首页 */
let state = 'boot';

/* ==================== 场景基础 ==================== */

const scene = new Scene();
scene.background = new Color(0x000005); // 近乎纯黑的深空

const camera = new PerspectiveCamera(
  70,
  window.innerWidth / window.innerHeight,
  0.1,
  2000
);

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = BasicShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

// CSS2DRenderer：叠加渲染中文名称标签，保证文字清晰
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.classList.add('css2d-layer');
document.body.appendChild(labelRenderer.domElement);

const clock = new Clock();

/* ==================== DOM 引用 ==================== */

const startOverlay = document.getElementById('start-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const pauseDialog = pauseOverlay.querySelector('.pause-dialog');
const pauseActions = [...pauseOverlay.querySelectorAll('.pause-action')];
const startBtn = document.getElementById('start-btn');
const resumeBtn = document.getElementById('resume-btn');
const returnHomeBtn = document.getElementById('return-home-btn');
const futureBeaconPrompt = document.getElementById('future-beacon-prompt');
const futureBeaconDistance = document.getElementById('future-beacon-distance');
const futureBeaconStatus = document.getElementById('future-beacon-status');
const futureBeaconActionLabel = document.getElementById('future-beacon-action-label');
const futureBeaconActionEn = document.getElementById('future-beacon-action-en');
const beaconTransit = document.getElementById('beacon-transit');
const missionCompleteOverlay = document.getElementById('mission-complete-overlay');
const missionCompleteFrame = missionCompleteOverlay.querySelector('.mission-complete__frame');
const missionHomeBtn = document.getElementById('mission-home-btn');
const pauseAudio = document.querySelector('.pause-audio');
const musicToggle = document.getElementById('music-toggle');
const musicToggleLabel = document.getElementById('music-toggle-label');
const musicVolume = document.getElementById('music-volume');
const musicVolumeValue = document.getElementById('music-volume-value');

/* ==================== 模块实例 ==================== */

const gameData = new GameData();
const hud = new HUD();
const gameMusic = new GameplayMusic();

let settings = {};
let environment, futureBeacon, astronaut, cameraCtrl, exhibitMgr, interaction, infoPanel, editorPanel, wormholeEditor;
let launchStarted = false;
let pauseTimeline = null;
let infoClosingByEscape = false;
let pendingEscapeRelock = false;
let suppressPauseUnlockUntil = 0;
let futureBeaconPromptVisible = false;
let futureBeaconReady = false;
let futureBeaconPromptTimeline = null;
let futureBeaconIdleTween = null;
let missionTimeline = null;

/* ==================== 游戏音乐 ==================== */

function syncMusicControls() {
  const enabled = gameMusic.enabled;
  const percent = Math.round(gameMusic.volume * 100);
  pauseAudio.dataset.enabled = enabled ? 'true' : 'false';
  musicToggle.setAttribute('aria-checked', enabled ? 'true' : 'false');
  musicToggleLabel.textContent = enabled ? '音乐开启' : '音乐关闭';
  musicVolume.value = String(percent);
  musicVolumeValue.value = `${percent}%`;
  musicVolumeValue.textContent = `${percent}%`;
}

function bindMusicControls() {
  syncMusicControls();
  musicToggle.addEventListener('click', () => {
    gameMusic.toggle();
    syncMusicControls();
  });
  musicVolume.addEventListener('input', () => {
    gameMusic.setVolume(Number(musicVolume.value) / 100);
    musicVolumeValue.value = `${musicVolume.value}%`;
    musicVolumeValue.textContent = `${musicVolume.value}%`;
  });
}

/* ==================== 初始化 ==================== */

async function init() {
  startBtn.textContent = '资源加载中…';
  try {
    await gameData.load();
  } catch (err) {
    startBtn.textContent = '数据加载失败，请检查 data 目录';
    window.__XINGTU_FAIL__ = true;
    console.error(err);
    return;
  }
  settings = gameData.getSettings();

  // 太空环境（星空 / 雾 / 虫洞隧道 / 星云）
  environment = new SpaceEnvironment(scene);
  environment.build(settings);

  // 十个航天坐标之后的终点；独立于代表物系统，避免占用飞船档案交互。
  futureBeacon = new FutureBeacon(scene, {
    position: [0, 0, -690],
    revealDistance: 85,
    interactionDistance: 18,
  });

  // 宇航员 + 相机
  astronaut = new AstronautController(scene, settings, exhibitMgr);
  cameraCtrl = new CameraController(camera, renderer.domElement, astronaut, settings);

  // 虫洞调节面板（需在 astronaut 创建后构造，以便同步飞行边界）
  wormholeEditor = new XINGTU.WormholeEditor(environment, astronaut);

  // 代表物
  exhibitMgr = new ExhibitManager(scene);
  exhibitMgr.buildAll(gameData.getExhibits());

  // 交互系统：进入 / 离开范围时更新 HUD 提示与相机聚焦
  interaction = new InteractionSystem(astronaut, exhibitMgr, {
    onProximityChange: (data) => {
      hud.setPrompt(data);
      if (!data) cameraCtrl.setFocus(false);
    },
    onInteractabilityChange: (isInteractive) => {
      hud.setPromptInteractive(isInteractive);
      cameraCtrl.setFocus(isInteractive);
    },
  });

  // 详情面板
  infoPanel = new InfoPanel({
    onClose: () => resumeFromInfo(),
  });

  // 编辑面板
  editorPanel = new EditorPanel(gameData, exhibitMgr, hud, {
    scene: scene,
    camera: camera,
    renderer: renderer,
    astronautGroup: astronaut.group,
  }, {
    onDataChanged: refreshAfterDataChange,
    onCloseRequested: () => closeEditorAndLock(),
  });
  // 注入相机控制器引用（TransformControls 拖拽时禁用轨道控制）
  editorPanel.setCameraController(cameraCtrl);

  hud.buildTimeline(gameData.getExhibits());

  bindMusicControls();
  bindPointerLockEvents();
  bindGlobalKeys();

  startBtn.textContent = '开始航行';
  window.__XINGTU_READY__ = true; // 就绪标记：供 index.html 诊断脚本检测

  // 设计验收预览：仅在显式 query 参数下启用，不影响正常游戏流程。
  const previewMode = new URLSearchParams(window.location.search).get('preview');
  if (previewMode === 'beacon' || previewMode === 'beacon-ready') {
    startOverlay.classList.add('hidden');
    if (window.XINGTU_HOME) window.XINGTU_HOME.destroy();
    hidePauseOverlay(true);
    state = 'playing';
    astronaut.enabled = false;
    astronaut.group.position.set(0, 0, previewMode === 'beacon-ready' ? -674 : -635);
    astronaut.velocity.set(0, 0, 0);
    cameraCtrl.resetRotation();
    cameraCtrl.update(0);
    hud.show();
  }
  animate();
}

/* ==================== Pointer Lock 与状态切换 ==================== */

function retireStartOverlay() {
  if (window.XINGTU_HOME) window.XINGTU_HOME.exit();
  startOverlay.classList.add('fade-out');
  setTimeout(() => {
    startOverlay.classList.add('hidden');
    if (window.XINGTU_HOME) window.XINGTU_HOME.destroy();
  }, 680);
}

function killPauseMotion() {
  if (pauseTimeline) {
    pauseTimeline.kill();
    pauseTimeline = null;
  }
  if (window.gsap) gsap.killTweensOf([pauseOverlay, pauseDialog, ...pauseActions]);
}

function showPauseOverlay() {
  killPauseMotion();
  pauseOverlay.classList.remove('hidden');
  pauseOverlay.setAttribute('aria-hidden', 'false');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!window.gsap || reduceMotion) {
    pauseOverlay.style.opacity = '1';
    pauseOverlay.style.visibility = 'visible';
    resumeBtn.focus({ preventScroll: true });
    return;
  }

  const parts = [
    pauseOverlay.querySelector('.pause-eyebrow'),
    pauseOverlay.querySelector('.pause-title'),
    pauseOverlay.querySelector('.pause-subtitle'),
    ...pauseActions,
    pauseAudio,
    pauseOverlay.querySelector('.pause-controls'),
    pauseOverlay.querySelector('.pause-foot'),
  ];
  gsap.set([pauseOverlay, pauseDialog, ...parts], { clearProps: 'transform,opacity,visibility' });
  gsap.set(pauseOverlay, { autoAlpha: 1 });
  pauseTimeline = gsap.timeline({ defaults: { ease: 'power3.out' } })
    .addLabel('pause', 0)
    .fromTo(pauseDialog,
      { autoAlpha: 0, y: 16, scale: .985 },
      { autoAlpha: 1, y: 0, scale: 1, duration: .38 },
      'pause')
    .fromTo(parts,
      { autoAlpha: 0, y: 8 },
      { autoAlpha: 1, y: 0, duration: .29, stagger: .045 },
      'pause+=.12');
  resumeBtn.focus({ preventScroll: true });
}

function hidePauseOverlay(immediate = false) {
  if (pauseOverlay.classList.contains('hidden')) return;
  killPauseMotion();
  pauseOverlay.setAttribute('aria-hidden', 'true');

  const finish = () => {
    pauseOverlay.classList.add('hidden');
    if (window.gsap) gsap.set([pauseOverlay, pauseDialog, ...pauseActions], { clearProps: 'transform,opacity,visibility' });
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (immediate || !window.gsap || reduceMotion) {
    finish();
    return;
  }
  pauseTimeline = gsap.timeline({ onComplete: finish })
    .to(pauseActions, { autoAlpha: 0, y: 5, duration: .13, stagger: .025, ease: 'power1.in' })
    .to(pauseDialog, { autoAlpha: 0, y: 10, scale: .992, duration: .20, ease: 'power2.in' }, '<.02')
    .to(pauseOverlay, { autoAlpha: 0, duration: .16, ease: 'power1.in' }, '<.03');
}

/* ==================== 未来航标：终点提示与结局 ==================== */

function killFutureBeaconPromptMotion() {
  if (futureBeaconPromptTimeline) {
    futureBeaconPromptTimeline.kill();
    futureBeaconPromptTimeline = null;
  }
  if (futureBeaconIdleTween) {
    futureBeaconIdleTween.kill();
    futureBeaconIdleTween = null;
  }
  if (window.gsap) {
    gsap.killTweensOf([
      futureBeaconPrompt,
      futureBeaconPrompt.querySelector('.future-beacon-lock'),
      futureBeaconPrompt.querySelector('.future-beacon-card'),
      futureBeaconPrompt.querySelector('.future-beacon-action'),
    ]);
  }
}

function setFutureBeaconPromptVisible(visible, immediate = false) {
  if (visible === futureBeaconPromptVisible) return;
  futureBeaconPromptVisible = visible;
  killFutureBeaconPromptMotion();

  const lock = futureBeaconPrompt.querySelector('.future-beacon-lock');
  const card = futureBeaconPrompt.querySelector('.future-beacon-card');
  const action = futureBeaconPrompt.querySelector('.future-beacon-action');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (visible) {
    futureBeaconPrompt.classList.remove('hidden');
    futureBeaconPrompt.setAttribute('aria-hidden', 'false');
    if (!window.gsap || reduceMotion || immediate) return;

    gsap.set([futureBeaconPrompt, lock, card, action], { clearProps: 'transform,opacity,visibility' });
    gsap.set(futureBeaconPrompt, { autoAlpha: 1 });
    futureBeaconPromptTimeline = gsap.timeline({ defaults: { ease: 'power3.out' } })
      .addLabel('signal', 0)
      .fromTo(lock,
        { autoAlpha: 0, scale: .72, rotation: -7 },
        { autoAlpha: 1, scale: 1, rotation: 0, duration: .52 },
        'signal')
      .fromTo(card,
        { autoAlpha: 0, x: 18, y: 7, scale: .978 },
        { autoAlpha: 1, x: 0, y: 0, scale: 1, duration: .42 },
        'signal+=.16')
      .fromTo(action,
        { autoAlpha: 0, y: 8, scale: .98 },
        { autoAlpha: 1, y: 0, scale: 1, duration: .34 },
        'signal+=.27');
    futureBeaconIdleTween = gsap.to(lock, {
      rotation: 360,
      duration: 30,
      repeat: -1,
      ease: 'none',
    });
    return;
  }

  futureBeaconPrompt.setAttribute('aria-hidden', 'true');
  const finish = () => {
    futureBeaconPrompt.classList.add('hidden');
    if (window.gsap) gsap.set([futureBeaconPrompt, lock, card, action], { clearProps: 'transform,opacity,visibility' });
  };
  if (immediate || !window.gsap || reduceMotion || futureBeaconPrompt.classList.contains('hidden')) {
    finish();
    return;
  }
  futureBeaconPromptTimeline = gsap.timeline({ onComplete: finish })
    .to(action, { autoAlpha: 0, y: 5, duration: .12, ease: 'power1.in' })
    .to(card, { autoAlpha: 0, x: 8, scale: .985, duration: .16, ease: 'power2.in' }, '<.01')
    .to(lock, { autoAlpha: 0, scale: .88, duration: .19, ease: 'power2.in' }, '<.02');
}

function setFutureBeaconReady(ready, animate = true) {
  if (ready === futureBeaconReady) return;
  futureBeaconReady = ready;
  futureBeaconPrompt.dataset.ready = ready ? 'true' : 'false';
  futureBeaconStatus.textContent = ready ? '最终坐标已锁定' : '航标信号已捕获';
  futureBeaconActionLabel.textContent = ready ? '进入航标' : '继续靠近';
  futureBeaconActionEn.textContent = ready ? 'ENTER BEACON' : 'APPROACH BEACON';

  if (!animate || !window.gsap || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const action = futureBeaconPrompt.querySelector('.future-beacon-action');
  gsap.killTweensOf(action);
  gsap.fromTo(action,
    { autoAlpha: .72, scale: ready ? .97 : 1.012 },
    { autoAlpha: 1, scale: 1, duration: .30, ease: 'power3.out', overwrite: 'auto' });
}

function updateFutureBeaconPrompt() {
  if (!futureBeacon || state !== 'playing') {
    setFutureBeaconPromptVisible(false);
    return;
  }
  const relation = futureBeacon.getInteractionState(
    astronaut.group.position,
    camera,
    futureBeaconPromptVisible
  );
  setFutureBeaconPromptVisible(relation.visible);
  setFutureBeaconReady(relation.visible && relation.interactive);
  if (relation.visible) {
    futureBeaconDistance.textContent = `${Math.max(0, relation.distance).toFixed(1)} m`;
    // 终点提示优先级高于普通代表物，但只在最后一段航线出现。
    if (interaction.current) interaction.clear();
  }
}

function showMissionComplete() {
  state = 'complete';
  beaconTransit.classList.add('hidden');
  beaconTransit.setAttribute('aria-hidden', 'true');
  missionCompleteOverlay.classList.remove('hidden');
  missionCompleteOverlay.setAttribute('aria-hidden', 'false');

  const parts = [
    missionCompleteOverlay.querySelector('.mission-complete__eyebrow'),
    missionCompleteOverlay.querySelector('.mission-complete__index'),
    missionCompleteOverlay.querySelector('h2'),
    missionCompleteOverlay.querySelector('p'),
    missionCompleteOverlay.querySelector('.mission-complete__rule'),
    missionHomeBtn,
  ];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!window.gsap || reduceMotion) {
    missionHomeBtn.focus({ preventScroll: true });
    return;
  }
  gsap.set([missionCompleteOverlay, missionCompleteFrame, ...parts], { clearProps: 'transform,opacity,visibility' });
  missionTimeline = gsap.timeline({ defaults: { ease: 'power3.out' } })
    .fromTo(missionCompleteOverlay, { autoAlpha: 0 }, { autoAlpha: 1, duration: .42 }, 0)
    .fromTo(missionCompleteFrame,
      { autoAlpha: 0, y: 18, scale: .982 },
      { autoAlpha: 1, y: 0, scale: 1, duration: .48 },
      .08)
    .fromTo(parts,
      { autoAlpha: 0, y: 8 },
      { autoAlpha: 1, y: 0, duration: .34, stagger: .055 },
      .22)
    .call(() => missionHomeBtn.focus({ preventScroll: true }));
}

function enterFutureBeacon() {
  if (state !== 'playing' || !futureBeaconReady) return;
  state = 'beacon';
  gameMusic.stop(true);
  astronaut.enabled = false;
  astronaut.clearKeys();
  astronaut.velocity.set(0, 0, 0);
  interaction.clear();
  cameraCtrl.setFocus(false);
  setFutureBeaconPromptVisible(false, true);
  hud.hide();
  futureBeacon.beginTransit();

  beaconTransit.classList.remove('hidden');
  beaconTransit.setAttribute('aria-hidden', 'false');
  if (cameraCtrl.isLocked) cameraCtrl.unlock();

  const rings = [...beaconTransit.querySelectorAll('.beacon-transit__ring')];
  const core = beaconTransit.querySelector('.beacon-transit__core');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!window.gsap || reduceMotion) {
    setTimeout(showMissionComplete, 450);
    return;
  }
  if (missionTimeline) missionTimeline.kill();
  gsap.set(beaconTransit, { autoAlpha: 0 });
  gsap.set(rings, { autoAlpha: 0, scale: .42, transformOrigin: '50% 50%' });
  gsap.set(core, { autoAlpha: 0, scale: .3 });
  missionTimeline = gsap.timeline({ onComplete: showMissionComplete })
    .addLabel('transit', 0)
    .to(beaconTransit, { autoAlpha: 1, duration: .24, ease: 'power2.out' }, 'transit')
    .to(rings, {
      autoAlpha: 1,
      scale: 2.75,
      duration: 1.22,
      stagger: .08,
      ease: 'power3.in',
    }, 'transit')
    .to(core, { autoAlpha: 1, scale: 8, duration: .82, ease: 'power3.in' }, 'transit+=.34')
    .to(beaconTransit, { autoAlpha: 0, duration: .30, ease: 'power2.in' }, 'transit+=1.04');
}

function returnToHome() {
  if (state !== 'paused') return;
  state = 'returning';
  gameMusic.stop(true);
  astronaut.enabled = false;
  astronaut.clearKeys();
  interaction.clear();
  hud.hide();
  resumeBtn.disabled = true;
  returnHomeBtn.disabled = true;

  const reloadHome = () => window.location.reload();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!window.gsap || reduceMotion) {
    reloadHome();
    return;
  }
  killPauseMotion();
  pauseTimeline = gsap.timeline({ onComplete: reloadHome })
    .to(pauseActions, { autoAlpha: 0, x: -8, duration: .15, stagger: .025, ease: 'power1.in' })
    .to(pauseDialog, { autoAlpha: 0, scale: .985, duration: .22, ease: 'power2.in' }, '<.02')
    .to(pauseOverlay, { autoAlpha: 0, duration: .18, ease: 'power1.in' }, '<');
}

/**
 * ESC 关闭上层界面后先回到游玩态，等 keyup 再请求 Pointer Lock。
 * 避免同一次 ESC 在锁定成功后又被浏览器解释成“退出锁定”。
 */
function resumePlayingAfterEscape() {
  pendingEscapeRelock = true;
  suppressPauseUnlockUntil = performance.now() + 500;
  state = 'playing';
  astronaut.enabled = true;
  hidePauseOverlay();
  hud.show();
}

function finishLaunchSequence() {
  if (cameraCtrl.isLocked) {
    state = 'playing';
    astronaut.enabled = true;
    hidePauseOverlay(true);
    hud.show();
    gameMusic.start();
  } else {
    state = 'paused';
    astronaut.enabled = false;
    hud.hide();
    showPauseOverlay();
  }
}

function beginLaunchSequence() {
  if (launchStarted || state !== 'boot') return;
  launchStarted = true;
  // 在点击手势中激活音频上下文；首页与过场仍然保持静音。
  gameMusic.arm();
  state = 'transitioning';
  astronaut.enabled = false;
  astronaut.clearKeys();
  hud.hide();
  hidePauseOverlay(true);
  retireStartOverlay();

  const cinematic = window.XINGTU_CINEMATIC;
  if (cinematic) {
    cinematic.start({
      blackHold: 3,
      onReveal: () => {
        if (cameraCtrl.isLocked) hud.show();
      },
      onComplete: finishLaunchSequence,
    });
  } else {
    setTimeout(finishLaunchSequence, 3000);
  }

  // 保持在用户点击手势中请求鼠标锁定，过场结束后无需再次点击。
  cameraCtrl.lock();
  if (document.activeElement) document.activeElement.blur();
}

function bindPointerLockEvents() {
  cameraCtrl.onlock = () => {
    if (state === 'transitioning') {
      astronaut.enabled = false;
      hidePauseOverlay(true);
      hud.hide();
      return;
    }

    // 进入游戏
    state = 'playing';
    astronaut.enabled = true;
    pendingEscapeRelock = false;
    hidePauseOverlay();
    hud.show();
    gameMusic.start();
    // 让残留焦点元素失焦，防止空格键误触发按钮
    if (document.activeElement) document.activeElement.blur();
  };

  cameraCtrl.onunlock = () => {
    // 编辑器打开时不禁用宇航员，允许继续 WASD 移动
    if (state !== 'editor') {
      astronaut.enabled = false;
      astronaut.clearKeys();
    }
    // 过场期间 ESC 只释放鼠标，不打断视频或显示暂停层。
    if (state === 'transitioning') return;
    // 主动解锁打开面板时不显示暂停画面
    if (state === 'info' || state === 'editor' || state === 'beacon' || state === 'complete') return;
    // 详情 / 暂停层的 ESC 已经消费；忽略同一次按键造成的延迟 unlock。
    if (state === 'playing' && performance.now() < suppressPauseUnlockUntil) {
      suppressPauseUnlockUntil = 0;
      astronaut.enabled = true;
      hud.show();
      return;
    }
    // 浏览器 ESC 触发的解锁 → 暂停
    state = 'paused';
    hud.setPrompt(null);
    interaction.clear();
    hud.hide();
    showPauseOverlay();
  };

  startBtn.addEventListener('click', beginLaunchSequence);
  resumeBtn.addEventListener('click', () => {
    if (state === 'paused') cameraCtrl.lock();
  });
  returnHomeBtn.addEventListener('click', returnToHome);
  missionHomeBtn.addEventListener('click', () => {
    if (state === 'complete') window.location.reload();
  });

  // 若浏览器拒绝在 ESC 键事件里重新锁定，点击游戏画面仍可无缝恢复操控。
  renderer.domElement.addEventListener('click', () => {
    if (state === 'playing' && !cameraCtrl.isLocked) cameraCtrl.lock();
  });
}

/** 打开详情面板（释放鼠标） */
function openInfo(data) {
  state = 'info';
  hud.setPrompt(null);
  cameraCtrl.setFocus(false);
  cameraCtrl.unlock();
  infoPanel.show(data);
}

/** 详情面板关闭 → 恢复操控 */
function resumeFromInfo() {
  if (state !== 'info') return;
  const closedByEscape = infoClosingByEscape;
  infoClosingByEscape = false;
  state = 'playing';
  if (closedByEscape) {
    resumePlayingAfterEscape();
  } else {
    cameraCtrl.lock(); // 点击关闭按钮属于稳定的用户手势，可直接重新锁定
  }
  // 若仍处于交互范围内，主动恢复接近提示与相机聚焦
  if (interaction.current) {
    hud.setPrompt(interaction.current.data);
    hud.setPromptInteractive(interaction.isInteractive, false);
    cameraCtrl.setFocus(true);
  }
}

/** 打开编辑面板（释放鼠标锁定以显示光标，但保持游戏可WASD移动） */
function openEditor() {
  state = 'editor';
  hud.setPrompt(null);
  interaction.clear();
  cameraCtrl.setFocus(false);
  hud.hide();
  document.body.classList.add('editor-open');
  // 释放 pointer lock，让鼠标光标可见
  cameraCtrl.unlock();
  // unlock 事件会将 enabled 设为 false，这里重新启用以允许 WASD 移动
  astronaut.enabled = true;
  editorPanel.open();
}

/** 关闭编辑面板并恢复 pointer lock */
function closeEditorAndLock() {
  if (state !== 'editor') return;
  editorPanel.close();
  document.body.classList.remove('editor-open');
  state = 'playing';
  hud.show();
  // 重新锁定鼠标
  cameraCtrl.lock();
}

/** 数据增删改后刷新 HUD 时间线与交互状态 */
function refreshAfterDataChange() {
  hud.buildTimeline(gameData.getExhibits());
  interaction.clear();
}

/* ==================== 全局按键 ==================== */

function bindGlobalKeys() {
  window.addEventListener('keydown', (e) => {
    // E：编辑面板开关
    if (e.code === 'KeyE') {
      if (state === 'playing') openEditor();
      else if (state === 'editor') closeEditorAndLock();
      return;
    }

    // ESC：面板打开时关闭并返回游戏（锁定时 ESC 由浏览器处理为解锁 → 暂停）
    if (e.code === 'Escape') {
      if (state === 'info') {
        // 详情层只返回游戏；阻止同一次 ESC 继续触发浏览器的 Pointer Lock 退出逻辑。
        e.preventDefault();
        e.stopPropagation();
        infoClosingByEscape = true;
        infoPanel.hide();
      } else if (state === 'editor') {
        e.preventDefault();
        e.stopPropagation();
        closeEditorAndLock();
      } else if (state === 'paused') {
        e.preventDefault();
        e.stopPropagation();
        resumePlayingAfterEscape();
      }
      return;
    }

    // F：查看代表物详情
    if (state === 'playing' && e.code === 'KeyF') {
      if (futureBeaconReady) {
        enterFutureBeacon();
      } else {
        const rec = interaction.current;
        if (rec && interaction.isInteractive) openInfo(rec.data);
        else if (rec) hud.nudgePrompt();
      }
    }

    // R：回到初始位置（指引线起点）并归正朝向
    if (state === 'playing' && e.code === 'KeyR') {
      astronaut.group.position.set(0, 0, 0);
      astronaut.group.rotation.set(0, Math.PI, 0);
      astronaut.velocity.set(0, 0, 0);
    }

    // H：虫洞调节面板开关
    if (e.code === 'KeyH') {
      e.preventDefault();
      if (wormholeEditor) wormholeEditor.toggle();
    }
  });

  // 窗口失焦时清空按键，防止按键卡死
  window.addEventListener('blur', () => astronaut.clearKeys());

  // ESC 的默认退出锁定行为已在 keydown 完成；keyup 时再安全恢复视角控制。
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Escape' || !pendingEscapeRelock) return;
    e.preventDefault();
    e.stopPropagation();
    pendingEscapeRelock = false;
    if (state === 'playing' && !cameraCtrl.isLocked) cameraCtrl.lock();
  });
}

/* ==================== 渲染循环 ==================== */

let lastHudZ = Infinity;

function animate() {
  requestAnimationFrame(animate);

  // 限制大帧（切换标签页返回时避免瞬移）
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  // 首页和视频完全遮挡 3D 场景时停止所有 WebGL/CSS2D 更新与绘制，
  // 把 GPU 与主线程预算让给分层首页和硬件视频解码。
  if (document.hidden || state === 'boot' || state === 'transitioning') return;

  if (state === 'playing' || state === 'editor') {
    astronaut.update(dt, cameraCtrl.viewPivot);
    // 编辑器打开时不更新交互检测，防止靠近时自动显示设施名字
    if (state === 'playing') {
      interaction.update(camera);
    }
  }

  cameraCtrl.update(dt);
  updateFutureBeaconPrompt();

  // 接近信息卡跟随代表物的屏幕投影，并显示实时距离。
  if (state === 'playing' && interaction.current) {
    hud.updatePromptTarget(
      interaction.current.root.position,
      interaction.currentDistance,
      camera,
      interaction.isInteractive
    );
  }

  exhibitMgr.update(time, dt);
  environment.update(time, dt);
  futureBeacon.update(time, dt, astronaut.group.position);

  // 更新 TransformControls（如果编辑器打开且有选中对象）
  if (editorPanel && editorPanel.transformControls) {
    editorPanel.transformControls.update();
  }

  // HUD 进度节流：Z 变化超过 0.3 才刷新 DOM
  const z = astronaut.group.position.z;
  if (Math.abs(z - lastHudZ) > 0.3) {
    hud.updateProgress(z);
    lastHudZ = z;
  }

  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

/* ==================== 窗口自适应 ==================== */

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
});

/* ==================== 启动 ==================== */

init();

})();

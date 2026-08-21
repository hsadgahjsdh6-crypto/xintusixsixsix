// HUD.js —— 经典脚本版本（适配 file:// 协议）
(function () {

/** 航线总深度：z=0 → z=-690（最后 90 米通往未来航标） */
const TIMELINE_DEPTH = 690;

/** 十张概念图对应的任务专属布局与文字。 */
const PROXIMITY_UI = {
  dongfanghong1:       { variant: 'v01', index: '01', meta: '人造卫星', enterX: -16 },
  shenzhou5:           { variant: 'v02', index: '02', meta: '载人航天', enterX: 0 },
  shenzhou7:           { variant: 'v03', index: '03', meta: '首次出舱', enterX: 16 },
  tiangong1_shenzhou8: { variant: 'v04', index: '04', meta: '交会对接', enterX: 0 },
  change3:             { variant: 'v05', index: '05', meta: '落月', enterX: -12 },
  tianwen1:            { variant: 'v06', index: '06', meta: '火星绕落巡', enterX: 16 },
  change5:             { variant: 'v07', index: '07', meta: '月球采样返回', enterX: -16 },
  tianhe:              { variant: 'v08', index: '08', meta: '空间站核心舱', enterX: 0 },
  css_complete:        { variant: 'v09', index: '09', meta: 'T字构型建成', enterX: -16 },
  change6:             { variant: 'v10', index: '10', meta: '月背采样返回', enterX: 16 },
};

class HUD {
  constructor() {
    this.root = document.getElementById('hud');
    this.crosshair = document.getElementById('crosshair');
    this.prompt = document.getElementById('interact-prompt');
    this.promptName = document.getElementById('prompt-name');
    this.promptEra = document.getElementById('prompt-era');
    this.promptTag = document.getElementById('prompt-tag');
    this.promptDistance = document.getElementById('prompt-distance');
    this.promptIndex = document.getElementById('prompt-index');
    this.promptStage = this.prompt.querySelector('.proximity-stage');
    this.promptTarget = this.prompt.querySelector('.proximity-target');
    this.promptLeader = this.prompt.querySelector('.proximity-leader');
    this.promptCard = this.prompt.querySelector('.proximity-card');
    this.promptDistanceBox = this.prompt.querySelector('.proximity-distance');
    this.promptAction = this.prompt.querySelector('.proximity-action');
    this.promptActionKey = document.getElementById('prompt-action-key');
    this.promptActionLabel = document.getElementById('prompt-action-label');
    this.promptActionEn = document.getElementById('prompt-action-en');
    this.promptOrbits = [...this.prompt.querySelectorAll('.proximity-orbit')];
    this.promptOrbitNodes = [...this.prompt.querySelectorAll('.proximity-orbit-node')];
    this.eraValue = document.getElementById('era-value');
    this.timelineFill = document.getElementById('timeline-fill');
    this.timelineDot = document.getElementById('timeline-dot');
    this.timelineNodes = document.getElementById('timeline-nodes');
    this.toastEl = document.getElementById('toast');

    /** 时间线节点 DOM 缓存：id → element */
    this.nodeEls = new Map();
    /** 当前代表物数据缓存（供年代指示计算） */
    this.exhibits = [];
    this._toastTimer = null;
    this._projectedTarget = new THREE.Vector3();
    this._promptTimeline = null;
    this._idleTweens = [];
    this._promptToken = 0;
    this._promptReady = null;
    this._reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // GSAP matchMedia 会在系统动态效果设置改变时自动刷新此状态。
    if (window.gsap && gsap.matchMedia) {
      this._motionMedia = gsap.matchMedia();
      this._motionMedia.add({
        reduce: '(prefers-reduced-motion: reduce)',
        full: '(prefers-reduced-motion: no-preference)',
      }, (context) => {
        this._reduceMotion = !!context.conditions.reduce;
      });
    }
  }

  show() {
    this.root.classList.remove('hidden');
  }

  hide() {
    this.root.classList.add('hidden');
  }

  /* ==================== 接近提示 + 准星 ==================== */

  /**
   * 设置接近提示
   * @param {Object|null} data 代表物数据；null 表示离开范围
   */
  setPrompt(data) {
    if (data) {
      const layout = PROXIMITY_UI[data.id] || {
        variant: 'v01', index: '--', meta: data.tag || '航天档案', enterX: -12,
      };

      this._promptToken += 1;
      this._killPromptMotion();
      this.prompt.dataset.variant = layout.variant;
      this.promptName.textContent = data.name;
      this.promptEra.textContent = (data.era || '----').replace('年', '');
      this.promptTag.textContent = layout.meta;
      this.promptIndex.textContent = layout.index;
      this.setPromptInteractive(false, false);
      this.prompt.classList.remove('hidden');
      this.prompt.setAttribute('aria-hidden', 'false');
      this.crosshair.classList.add('interact');
      this._animatePromptIn(layout);
    } else {
      this.crosshair.classList.remove('interact');
      this._animatePromptOut();
    }
  }

  /**
   * 切换远距识别 / 近距可操作状态。只有状态改变时才触发动效，避免逐帧创建 tween。
   */
  setPromptInteractive(isReady, animate = true) {
    const ready = !!isReady;
    if (ready === this._promptReady) return;
    this._promptReady = ready;
    this.prompt.dataset.ready = ready ? 'true' : 'false';
    this.promptActionKey.textContent = 'F';
    this.promptActionLabel.textContent = ready ? '查看档案' : '继续靠近';
    this.promptActionEn.textContent = ready ? 'OPEN ARCHIVE' : 'APPROACH TARGET';

    if (!animate || !window.gsap || this._reduceMotion) return;
    gsap.killTweensOf(this.promptAction);
    if (ready) {
      gsap.fromTo(this.promptAction,
        { autoAlpha: .72, scale: .97 },
        { autoAlpha: 1, scale: 1, duration: .32, ease: 'power3.out', overwrite: 'auto' });
    } else {
      gsap.fromTo(this.promptAction,
        { autoAlpha: .72, scale: 1.015 },
        { autoAlpha: 1, scale: 1, duration: .24, ease: 'power2.out', overwrite: 'auto' });
    }
  }

  /** 玩家在远距识别阶段按 F 时，给出克制的方向反馈。 */
  nudgePrompt() {
    if (!window.gsap || this._reduceMotion || this.prompt.classList.contains('hidden')) return;
    gsap.killTweensOf(this.promptAction);
    gsap.timeline()
      .to(this.promptAction, { autoAlpha: 1, x: 4, duration: .07, ease: 'power1.out' })
      .to(this.promptAction, { x: 0, duration: .18, ease: 'power2.out' });
  }

  _killPromptMotion() {
    if (this._promptTimeline) {
      this._promptTimeline.kill();
      this._promptTimeline = null;
    }
    this._idleTweens.forEach((tween) => tween.kill());
    this._idleTweens.length = 0;
    if (window.gsap) {
      gsap.killTweensOf([
        this.prompt, this.promptCard, this.promptTarget, this.promptLeader,
        this.promptDistanceBox, this.promptAction, ...this.promptOrbits,
        ...this.promptOrbitNodes,
      ]);
    }
  }

  _animatePromptIn(layout) {
    if (!window.gsap || this._reduceMotion) {
      this.prompt.style.opacity = '1';
      this.prompt.style.visibility = 'visible';
      return;
    }

    const parts = [
      this.promptTarget, this.promptLeader, this.promptCard,
      this.promptDistanceBox, this.promptAction,
      ...this.promptOrbits, ...this.promptOrbitNodes,
    ];
    gsap.set(parts, { clearProps: 'transform,opacity,visibility' });
    gsap.set(this.prompt, { autoAlpha: 1 });

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.addLabel('lock', 0)
      .fromTo(this.promptTarget,
        { autoAlpha: 0, scale: .68 },
        { autoAlpha: 1, scale: 1, duration: .30 },
        'lock')
      .fromTo(this.promptOrbits,
        { autoAlpha: 0, scale: .82 },
        { autoAlpha: 1, scale: 1, duration: .52, stagger: .055 },
        'lock+=.04')
      .fromTo(this.promptLeader,
        { autoAlpha: 0, scaleX: 0, transformOrigin: '0 50%' },
        { autoAlpha: 1, scaleX: 1, duration: .34 },
        'lock+=.12')
      .fromTo(this.promptCard,
        { autoAlpha: 0, x: layout.enterX, y: 7, scale: .975 },
        { autoAlpha: 1, x: 0, y: 0, scale: 1, duration: .38 },
        'lock+=.19')
      .fromTo([this.promptDistanceBox, this.promptAction],
        { autoAlpha: 0, y: 7 },
        { autoAlpha: 1, y: 0, duration: .30, stagger: .065 },
        'lock+=.29')
      .fromTo(this.promptOrbitNodes,
        { autoAlpha: 0, scale: .55 },
        { autoAlpha: 1, scale: 1, duration: .24, stagger: .045 },
        'lock+=.24');

    this._promptTimeline = tl;
    this._idleTweens.push(
      gsap.to(this.promptOrbitNodes, {
        autoAlpha: .38,
        scale: 1.28,
        duration: 1.45,
        repeat: -1,
        yoyo: true,
        stagger: .18,
        ease: 'sine.inOut',
        delay: .72,
      })
    );
  }

  _animatePromptOut() {
    const token = ++this._promptToken;
    this._killPromptMotion();

    const finish = () => {
      if (token !== this._promptToken) return;
      this.prompt.classList.add('hidden');
      this.prompt.setAttribute('aria-hidden', 'true');
      this.prompt.style.removeProperty('opacity');
      this.prompt.style.removeProperty('visibility');
    };

    if (this.prompt.classList.contains('hidden') || !window.gsap || this._reduceMotion) {
      finish();
      return;
    }

    this._promptTimeline = gsap.timeline({ onComplete: finish })
      .to([this.promptAction, this.promptDistanceBox], {
        autoAlpha: 0, y: 5, duration: .12, stagger: .025, ease: 'power1.in',
      })
      .to(this.promptCard, {
        autoAlpha: 0, scale: .98, duration: .15, ease: 'power2.in',
      }, '<.02')
      .to([this.promptLeader, ...this.promptOrbitNodes], {
        autoAlpha: 0, duration: .12, ease: 'power1.in',
      }, '<')
      .to([this.promptTarget, ...this.promptOrbits], {
        autoAlpha: 0, scale: .9, duration: .17, ease: 'power2.in',
      }, '<.02');
  }

  /**
   * 将接近提示贴到代表物的屏幕投影位置，并刷新实时距离。
   * 卡片会自动选择目标左右两侧，避免越出视口或遮住飞船。
   */
  updatePromptTarget(worldPosition, distance, camera, isInteractive) {
    if (!worldPosition || !camera || this.prompt.classList.contains('hidden')) return;

    this._projectedTarget.copy(worldPosition).project(camera);

    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const targetX = Math.min(viewportW - 76, Math.max(76, (this._projectedTarget.x * 0.5 + 0.5) * viewportW));
    const targetY = Math.min(viewportH - 84, Math.max(84, (-this._projectedTarget.y * 0.5 + 0.5) * viewportH));

    this.prompt.style.setProperty('--target-x', `${targetX.toFixed(1)}px`);
    this.prompt.style.setProperty('--target-y', `${targetY.toFixed(1)}px`);
    this.promptDistance.textContent = `${Math.max(0, distance).toFixed(1)} m`;
    this.setPromptInteractive(isInteractive);
  }

  /* ==================== 时间线进度条 ==================== */

  /** 依据数据生成进度条节点（数据变更时重新调用） */
  buildTimeline(exhibits) {
    this.exhibits = [...exhibits].sort((a, b) => a.timeline_order - b.timeline_order);
    this.timelineNodes.innerHTML = '';
    this.nodeEls.clear();

    this.exhibits.forEach((ex) => {
      const node = document.createElement('div');
      node.className = 'timeline-node';
      node.style.top = this._zToPercent(ex.position[2]) + '%';
      node.textContent = `${ex.era.replace('年', '')} ${ex.name}`;
      node.title = `${ex.name}（${ex.era}）`;
      this.timelineNodes.appendChild(node);
      this.nodeEls.set(ex.id, node);
    });
  }

  /** Z 坐标 → 进度百分比（z=0 → 0%，z=-690 → 100%） */
  _zToPercent(z) {
    return Math.min(100, Math.max(0, (-z / TIMELINE_DEPTH) * 100));
  }

  /**
   * 每帧刷新进度条与年代指示器
   * @param {number} playerZ 宇航员 Z 坐标
   */
  updateProgress(playerZ) {
    const percent = this._zToPercent(playerZ);
    this.timelineFill.style.height = percent + '%';
    this.timelineDot.style.top = percent + '%';

    // 已飞过的节点点亮
    for (const ex of this.exhibits) {
      const el = this.nodeEls.get(ex.id);
      if (!el) continue;
      const passed = playerZ <= ex.position[2] + 6; // 接近 / 飞过即点亮
      el.classList.toggle('passed', passed);
    }

    this._updateEra(playerZ);
  }

  /** 根据 Z 坐标计算当前所处年代区间 */
  _updateEra(playerZ) {
    const list = this.exhibits;
    if (!list.length) {
      this.eraValue.textContent = '起点 · 等待启航';
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];

    if (playerZ > first.position[2]) {
      // 尚未抵达第一个代表物
      this.eraValue.textContent = `起航 · 飞向 ${first.era} ${first.name}`;
      return;
    }
    if (playerZ <= last.position[2]) {
      // 穿过最后一个历史坐标后，仍需抵达未来航标才算完成航程。
      this.eraValue.textContent = `${last.era} ${last.name} · 前往未来航标`;
      return;
    }
    // 位于两个代表物之间：显示航段
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (playerZ <= a.position[2] && playerZ > b.position[2]) {
        this.eraValue.textContent =
          `${a.era.replace('年', '')} ${a.name} → ${b.era.replace('年', '')} ${b.name}`;
        return;
      }
    }
  }

  /* ==================== Toast ==================== */

  /**
   * 显示轻提示（2.6 秒后自动消失）
   * @param {string} msg 提示文字
   */
  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 2600);
  }
}

XINGTU.HUD = HUD;

})();

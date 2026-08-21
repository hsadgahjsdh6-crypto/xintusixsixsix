// InfoPanel.js —— 经典脚本版本（适配 file:// 协议）
(function () {

/**
 * 根据 tag 文本返回对应配色 CSS 类
 * 卫星=橙红、载人=蓝、出舱=青、对接=紫、落月=金、
 * 探火=红、采样=暗金、建站=靛蓝、月背=橘
 * @param {string} tag
 * @returns {string} CSS 类名
 */
function tagClassOf(tag = '') {
  if (tag.includes('月背')) return 'tag-farside';
  if (tag.includes('采样') || tag.includes('取样')) return 'tag-sample';
  if (tag.includes('建站')) return 'tag-station';
  if (tag.includes('探火')) return 'tag-mars';
  if (tag.includes('落月')) return 'tag-moonlanding';
  if (tag.includes('对接')) return 'tag-docking';
  if (tag.includes('出舱')) return 'tag-eva';
  if (tag.includes('载人')) return 'tag-crewed';
  if (tag.includes('卫星')) return 'tag-satellite';
  return '';
}

/** 十个任务共用同一结构，但拥有独立编号、对象代码与克制的渐变识别色。 */
const DETAIL_UI = {
  dongfanghong1:       { variant: 'v01', index: '01', code: 'OBJECT 01', accent: '105, 205, 231', accent2: '151, 126, 215' },
  shenzhou5:           { variant: 'v02', index: '02', code: 'OBJECT 02', accent: '102, 178, 226', accent2: '137, 131, 214' },
  shenzhou7:           { variant: 'v03', index: '03', code: 'OBJECT 03', accent: '91, 205, 215', accent2: '107, 135, 211' },
  tiangong1_shenzhou8: { variant: 'v04', index: '04', code: 'OBJECT 04', accent: '132, 170, 224', accent2: '159, 118, 207' },
  change3:             { variant: 'v05', index: '05', code: 'OBJECT 05', accent: '205, 185, 116', accent2: '104, 181, 205' },
  tianwen1:            { variant: 'v06', index: '06', code: 'OBJECT 06', accent: '199, 128, 112', accent2: '100, 177, 201' },
  change5:             { variant: 'v07', index: '07', code: 'OBJECT 07', accent: '194, 166, 103', accent2: '139, 126, 196' },
  tianhe:              { variant: 'v08', index: '08', code: 'OBJECT 08', accent: '94, 160, 218', accent2: '129, 122, 202' },
  css_complete:        { variant: 'v09', index: '09', code: 'OBJECT 09', accent: '103, 165, 218', accent2: '109, 190, 208' },
  change6:             { variant: 'v10', index: '10', code: 'OBJECT 10', accent: '202, 148, 101', accent2: '143, 119, 196' },
};

class InfoPanel {
  /**
   * @param {Object} hooks
   * @param {Function} hooks.onClose 面板关闭后回调（主状态机据此恢复操控）
   */
  constructor(hooks = {}) {
    this.onClose = hooks.onClose || (() => {});

    this.mask = document.getElementById('info-panel');
    this.card = this.mask.querySelector('.info-card');
    this.closeBtn = document.getElementById('info-close-btn');
    this.elName = document.getElementById('info-name');
    this.elTag = document.getElementById('info-tag');
    this.elEra = document.getElementById('info-era');
    this.elIndex = document.getElementById('info-index');
    this.elDesc = document.getElementById('info-desc');
    this.elSig = document.getElementById('info-significance');
    this.elModelCode = document.getElementById('info-model-code');
    this.modelMount = document.getElementById('info-model-mount');
    this.copy = this.mask.querySelector('.info-copy');
    this.visual = this.mask.querySelector('.info-visual');
    this.body = this.mask.querySelector('.info-body');
    this.sections = [...this.mask.querySelectorAll('.info-section')];
    this.orbits = [...this.mask.querySelectorAll('.info-orbit')];
    this.orbitNodes = [...this.mask.querySelectorAll('.info-orbit-node')];
    this.modelControls = this.mask.querySelector('.info-model-controls');

    this.visible = false;
    this.currentData = null;
    this._timeline = null;
    this._idleTweens = [];
    this._hideToken = 0;
    this._reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.closeBtn.addEventListener('click', () => this.hide());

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

  /**
   * 展示代表物详情
   * @param {Object} data 代表物数据
   */
  show(data) {
    const layout = DETAIL_UI[data.id] || {
      variant: 'v01', index: '--', code: 'OBJECT --',
      accent: '105, 205, 231', accent2: '151, 126, 215',
    };

    this._hideToken += 1;
    this._killMotion();
    this.currentData = data;
    this.card.dataset.variant = layout.variant;
    this.card.style.setProperty('--info-accent-rgb', layout.accent);
    this.card.style.setProperty('--info-accent-2-rgb', layout.accent2);
    this.mask.style.setProperty('--info-accent-rgb', layout.accent);
    this.mask.style.setProperty('--info-accent-2-rgb', layout.accent2);
    this.elName.textContent = data.name;
    this.elName.dataset.outline = data.name;
    this.elTag.textContent = data.tag;
    this.elTag.className = 'info-tag ' + tagClassOf(data.tag);
    this.elEra.textContent = (data.era || '----').replace('年', '');
    this.elIndex.textContent = layout.index;
    this.elDesc.textContent = data.description;
    this.elSig.textContent = data.significance;
    this.elModelCode.textContent = layout.code;
    this.modelMount.dataset.exhibitId = data.id;
    this.body.scrollTop = 0;
    this.markModelMounted(false);

    this.mask.classList.remove('hidden');
    this.mask.classList.add('show');
    this.mask.setAttribute('aria-hidden', 'false');
    this.visible = true;
    this._animateIn();
    this.closeBtn.focus({ preventScroll: true });

    // 为后续模型实现者提供稳定的接入事件与容器，不在本阶段创建模型。
    window.dispatchEvent(new CustomEvent('xingtu:detail-model-change', {
      detail: { data, mount: this.modelMount },
    }));
  }

  /** 关闭面板并触发回调 */
  hide() {
    if (!this.visible) return;
    const token = ++this._hideToken;
    this._killMotion();
    this.mask.classList.remove('show');
    this.mask.setAttribute('aria-hidden', 'true');
    this.visible = false;

    const finish = () => {
      if (token !== this._hideToken || this.visible) return;
      this.mask.classList.add('hidden');
      if (window.gsap) {
        gsap.set([this.mask, this.card, this.copy, this.visual], { clearProps: 'transform,opacity,visibility' });
      }
    };

    if (!window.gsap || this._reduceMotion) {
      finish();
    } else {
      this._timeline = gsap.timeline({ onComplete: finish })
        .to([this.modelControls, ...this.sections], {
          autoAlpha: 0, y: 5, duration: .14, stagger: .025, ease: 'power1.in',
        })
        .to(this.visual, {
          autoAlpha: 0, x: 12, duration: .18, ease: 'power2.in',
        }, '<')
        .to(this.card, {
          autoAlpha: 0, y: 10, scale: .992, duration: .22, ease: 'power2.in',
        }, '<.02')
        .to(this.mask, { autoAlpha: 0, duration: .18, ease: 'power1.in' }, '<.03');
    }

    window.dispatchEvent(new CustomEvent('xingtu:detail-model-change', {
      detail: { data: null, mount: this.modelMount },
    }));
    this.currentData = null;
    this.onClose();
  }

  /** 后续模型代码的固定挂载点。 */
  getModelMount() {
    return this.modelMount;
  }

  /** 模型接入后调用，以隐藏占位标记并切换抓取光标。 */
  markModelMounted(mounted = true) {
    this.modelMount.classList.toggle('has-model', !!mounted);
  }

  _killMotion() {
    if (this._timeline) {
      this._timeline.kill();
      this._timeline = null;
    }
    this._idleTweens.forEach((tween) => tween.kill());
    this._idleTweens.length = 0;
    if (window.gsap) {
      gsap.killTweensOf([
        this.mask, this.card, this.copy, this.visual, ...this.sections,
        ...this.orbits, ...this.orbitNodes, this.modelControls,
      ]);
    }
  }

  _animateIn() {
    if (!window.gsap || this._reduceMotion) {
      this.mask.style.opacity = '1';
      this.mask.style.visibility = 'visible';
      return;
    }

    const copyParts = [
      this.mask.querySelector('.info-eyebrow'),
      this.mask.querySelector('.info-header'),
      ...this.sections,
      this.mask.querySelector('.info-footer'),
    ];

    gsap.set([this.mask, this.card, this.copy, this.visual, ...copyParts,
      ...this.orbits, ...this.orbitNodes, this.modelControls], {
      clearProps: 'transform,opacity,visibility',
    });
    gsap.set(this.mask, { autoAlpha: 1 });

    this._timeline = gsap.timeline({ defaults: { ease: 'power3.out' } })
      .addLabel('open', 0)
      .fromTo(this.card,
        { autoAlpha: 0, y: 18, scale: .985 },
        { autoAlpha: 1, y: 0, scale: 1, duration: .42 },
        'open')
      .fromTo(this.copy,
        { autoAlpha: 0, x: -12 },
        { autoAlpha: 1, x: 0, duration: .38 },
        'open+=.08')
      .fromTo(this.visual,
        { autoAlpha: 0, x: 16 },
        { autoAlpha: 1, x: 0, duration: .44 },
        'open+=.10')
      .fromTo(copyParts,
        { autoAlpha: 0, y: 9 },
        { autoAlpha: 1, y: 0, duration: .32, stagger: .055 },
        'open+=.16')
      .fromTo(this.orbits,
        { autoAlpha: 0, scale: .86 },
        { autoAlpha: 1, scale: 1, duration: .55, stagger: .07 },
        'open+=.17')
      .fromTo(this.orbitNodes,
        { autoAlpha: 0, scale: .5 },
        { autoAlpha: 1, scale: 1, duration: .25, stagger: .08 },
        'open+=.30')
      .fromTo(this.modelControls,
        { autoAlpha: 0, y: 7 },
        { autoAlpha: 1, y: 0, duration: .30 },
        'open+=.35');

    // 仅在详情页可见时运行两个极慢的合成层旋转，关闭时立即清理。
    this._idleTweens.push(
      gsap.to(this.orbits[0], { rotation: 360, duration: 44, repeat: -1, ease: 'none' }),
      gsap.to(this.orbits[1], { rotation: -360, duration: 58, repeat: -1, ease: 'none' })
    );
  }
}

XINGTU.tagClassOf = tagClassOf;
XINGTU.InfoPanel = InfoPanel;

})();

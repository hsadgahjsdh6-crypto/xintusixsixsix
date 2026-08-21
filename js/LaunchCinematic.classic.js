/**
 * LaunchCinematic.classic.js
 * ------------------------------------------------------------
 * 首页与 3D 场景之间的启航过场：
 * 视频播放 → 淡入纯黑 → 黑屏停留 3 秒 → 游戏画面渐显。
 */
(function () {
  'use strict';

  var overlay = document.getElementById('launch-cinematic');
  var video = document.getElementById('launch-video');
  var blackout = overlay && overlay.querySelector('.launch-cinematic__blackout');
  var status = overlay && overlay.querySelector('.launch-cinematic__status');
  var gsap = window.gsap;

  if (!overlay || !video || !blackout || !status || !gsap) return;

  var active = false;
  var phase = 'idle';
  var callbacks = {};
  var introTimeline = null;
  var transitionTimeline = null;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var blackStartedAt = 0;

  function skipCinematic() {
    if (!active) return;
    if (introTimeline) introTimeline.kill();
    if (transitionTimeline) transitionTimeline.kill();
    resetVideo();
    gsap.set(overlay, { autoAlpha: 0 });
    completeSequence();
  }

  function onTabDown(e) {
    if (e.code === 'Tab' && active) {
      e.preventDefault();
      skipCinematic();
    }
  }

  document.addEventListener('keydown', onTabDown);

  function setPhase(nextPhase) {
    phase = nextPhase;
    overlay.setAttribute('data-phase', nextPhase);
    overlay.setAttribute('data-phase-at', String(Math.round(performance.now())));
  }

  function callSafely(name) {
    if (typeof callbacks[name] !== 'function') return;
    try {
      callbacks[name]();
    } catch (error) {
      console.error('[LaunchCinematic] 回调执行失败:', name, error);
    }
  }

  function resetVideo() {
    video.pause();
    try { video.currentTime = 0; } catch (_) {}
  }

  function completeSequence() {
    setPhase('complete');
    active = false;
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('launch-transition-active');
    resetVideo();
    callSafely('onComplete');
  }

  function beginBlackout() {
    if (!active || phase !== 'video') return;
    setPhase('to-black');

    if (introTimeline) introTimeline.kill();
    var fadeToBlack = reducedMotion ? 0.12 : 0.52;
    var revealDuration = reducedMotion ? 0.25 : 1.85;
    var blackHold = Number(callbacks.blackHold);
    if (!Number.isFinite(blackHold)) blackHold = 3;
    blackHold = Math.max(2, Math.min(4, blackHold));

    transitionTimeline = gsap.timeline({ defaults: { ease: 'power2.inOut' } });
    transitionTimeline
      .addLabel('toBlack', 0)
      .to(blackout, { autoAlpha: 1, duration: fadeToBlack }, 'toBlack')
      .to(video, { autoAlpha: 0, duration: fadeToBlack * 0.86 }, 'toBlack')
      .to(status, { autoAlpha: 0, duration: Math.min(0.28, fadeToBlack) }, 'toBlack')
      .call(function () {
        setPhase('black');
        blackStartedAt = performance.now();
        callSafely('onBlack');
      }, [], 'toBlack+=' + fadeToBlack)
      .addLabel('blackHold')
      .to({}, { duration: blackHold })
      .addLabel('reveal')
      .call(function () {
        setPhase('reveal');
        overlay.setAttribute(
          'data-black-hold-ms',
          String(Math.round(performance.now() - blackStartedAt))
        );
        callSafely('onReveal');
      }, [], 'reveal')
      .to(overlay, { autoAlpha: 0, duration: revealDuration }, 'reveal')
      .call(completeSequence);
  }

  function playVideo() {
    var playRequest;
    try {
      playRequest = video.play();
    } catch (_) {
      beginBlackout();
      return;
    }

    if (playRequest && typeof playRequest.catch === 'function') {
      playRequest.catch(function () {
        // 某些内嵌浏览器会禁止有声播放；保留画面并降级为静音重试。
        video.muted = true;
        var mutedRequest = video.play();
        if (mutedRequest && typeof mutedRequest.catch === 'function') {
          mutedRequest.catch(beginBlackout);
        }
      });
    }
  }

  function start(options) {
    if (active) return false;

    callbacks = options || {};
    active = true;
    setPhase('video');
    video.muted = false;
    video.volume = 1;
    resetVideo();

    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('launch-transition-active');

    gsap.set(overlay, { autoAlpha: 1 });
    gsap.set(blackout, { autoAlpha: 0 });
    gsap.set(video, { autoAlpha: 0 });
    gsap.set(status, { autoAlpha: 0, y: 8 });

    introTimeline = gsap.timeline({ defaults: { ease: 'power2.out' } });
    introTimeline
      .to(video, { autoAlpha: 1, duration: reducedMotion ? 0.1 : 0.38 }, 0)
      .to(status, { autoAlpha: 0.72, y: 0, duration: reducedMotion ? 0.1 : 0.42 }, 0.25)
      .to(status, { autoAlpha: 0, duration: 0.42 }, 2.2);

    playVideo();
    return true;
  }

  video.addEventListener('ended', beginBlackout);
  video.addEventListener('error', function () {
    if (active) beginBlackout();
  });

  // 首页空闲时提前建立解码缓冲，避免首次点击后才开始拉取视频。
  var warmVideo = function () {
    if (video.readyState < 3) video.load();
  };
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(warmVideo, { timeout: 1800 });
  } else {
    window.setTimeout(warmVideo, 500);
  }

  window.XINGTU_CINEMATIC = {
    start: start,
    isActive: function () { return active; },
    getPhase: function () { return phase; },
    getDuration: function () { return Number.isFinite(video.duration) ? video.duration : 0; },
  };
})();

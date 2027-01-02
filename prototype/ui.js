export function ui() {
  const speed = document.querySelector('#speed');
  let duration = 4;
  const play = document.querySelector('#play');
  const birth = document.querySelector('#birth');
  const hint = document.querySelector('#hint');
  const cinematic = document.querySelector('#cinematic');
  const seek = document.querySelector('#seek');
  const elapsed = document.querySelector('#elapsed');
  const total = document.querySelector('#total');
  const fps = document.querySelector('#fps');
  let playing = false;
  let mode = 'orbit';
  let seconds = 0;
  let frames = 0;
  let sampleTime = 0;

  function update() {
    birth.disabled = playing && mode === 'birth';
    hint.hidden = playing;
    const label = playing ? 'Pause' : 'Play';
    play.setAttribute('aria-label', label);
    play.title = label + ' (Space)';
    play.setAttribute('aria-pressed', String(playing));
    cinematic.setAttribute('aria-pressed', String(duration === 18 && playing));
    seek.value = seconds / duration;
    seek.style.setProperty('--position', seconds / duration * 100 + '%');
    const time = '0:' + String(Math.floor(seconds)).padStart(2, '0');
    elapsed.textContent = time;
    total.textContent = '0:' + String(duration).padStart(2, '0');
    seek.setAttribute('aria-valuetext', time + ' of ' + total.textContent);
  }

  function begin(nextMode, secondsToPlay = 4) {
    mode = nextMode;
    duration = secondsToPlay;
    seconds = 0;
    playing = true;
    update();
  }

  function disrupt(secondsToPlay) {
    window.dispatchEvent(new CustomEvent('disrupt', { detail: secondsToPlay }));
  }

  function togglePlayback() {
    if (mode === 'orbit' || seconds === duration) {
      disrupt(4);
      return;
    }
    playing = !playing;
    update();
  }

  function toggleUi() {
    const hidden = document.body.classList.toggle('clean');
    document.querySelector(hidden ? '#show' : '#hide').focus({ preventScroll: true });
  }

  play.addEventListener('click', togglePlayback);
  birth.addEventListener('click', () => window.dispatchEvent(new Event('birth')));
  document.querySelector('#replay').addEventListener('click', () => disrupt(4));
  cinematic.addEventListener('click', () => {
    disrupt(18);
  });
  document.querySelector('#reset').addEventListener('click', () => {
    window.dispatchEvent(new Event('resetview'));
  });
  document.querySelector('#hide').addEventListener('click', toggleUi);
  document.querySelector('#show').addEventListener('click', toggleUi);
  seek.addEventListener('input', () => {
    const progress = Number(seek.value);
    if (mode === 'orbit') disrupt(4);
    playing = false;
    seconds = progress * duration;
    update();
  });
  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.key.toLowerCase() === 'h') toggleUi();
    if (event.code === 'Space' && !event.target.closest('button, input, select')) {
      event.preventDefault();
      togglePlayback();
    }
  });
  update();

  return {
    tick(dtSeconds) {
      frames++;
      sampleTime += dtSeconds;
      if (sampleTime >= 0.5) {
        fps.textContent = Math.round(frames / sampleTime) + ' FPS';
        frames = 0;
        sampleTime = 0;
      }
      if (playing) {
        seconds = Math.min(duration, seconds + dtSeconds * Number(speed.value));
        if (seconds === duration) playing = false;
        update();
      }
      return seconds / duration;
    },
    begin,
    get speed() { return Number(speed.value); },
    get mode() { return mode; },
    get duration() { return duration; },
    get playing() { return playing; },
  };
}

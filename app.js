(function () {
  const { fitWithin, clamp01, grow, crop, stamp, toRow, fromRow, shown, STRETCH } = RecordCore;
  const store = RecordStore;
  const CONFIG = globalThis.RECORD_CONFIG || {};
  const PHOTO_MAX = 1000;
  const PHOTO_LIMIT = 590000; // schema.sql의 사진 글자 수 제한보다 조금 작게
  const PAD_ON_PAPER = 0.2; // 그리는 칸 전체 폭 = 종이 폭의 20%
  const PAD_MARGIN = 8; // 그림 잘라낼 때 둘레 여백(px)
  const COLORS = ['#161616', '#e8412c', '#2f5bff', '#1f9d55', '#f5b800', '#ff6fae'];
  const $ = (id) => document.getElementById(id);

  let entries = [];
  const ids = new Set();

  // 지금 쓰고 있는 기록 하나
  let spot = null; // { x, y } 0~1, 종이 기준
  let mode = 'text'; // text | draw | photo
  let photo = null; // 올릴 그림·사진 data URL
  // 그림·사진 폭 (판 폭 대비) = 기본 폭 × 배율. 크기 막대 가운데 = 지금 크기(1배), 양옆으로 1/4배~4배
  const PHOTO_BASE = 0.14; // 사진 기본 폭
  const SCALE_SPAN = 25; // 막대 25칸마다 2배
  let baseW = PHOTO_BASE; // 그림은 그린 크기 그대로가 기본
  let scale = 1;
  let photoW = baseW;
  const applySize = () => { photoW = Math.min(1, Math.max(0.01, baseW * scale)); };
  let drawn = null; // 그린 범위 { x0, y0, x1, y1 } (칸 기준 px)
  let drawing = false;
  let color = COLORS[0];

  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  $('quote').textContent = CONFIG.quote || '';
  $('cite').textContent = CONFIG.cite || '';
  // A반·B반은 하나로 합침 (2026-11-27). 어느 주소로 와도 같은 판. room은 이제 늘어난 쪽 구분 (core.js)
  // 화면 속 x는 원래 판 폭 기준 0~STRETCH, y는 0~1
  $('paper').style.setProperty('--stretch', STRETCH);
  const baseWidth = (rect) => rect.width / STRETCH;
  const units = (v) => `calc(${(v * 100).toFixed(3)} * var(--u))`; // 원래 판 폭 대비 길이
  const TIME_TAP = CONFIG.timeStyle === 'tap';
  document.body.classList.toggle('time-always', !TIME_TAP);

  // ── 종이 ──────────────────────────────────────────

  function addEntry(e) {
    if (ids.has(e.id) || !shown(e)) return;
    ids.add(e.id);
    entries = [...entries, e];
    render();
  }

  // 소개 블록이 차지하는 자리 (판 비율 0~1). 그 안에 놓인 기록은 블록 바로 밑으로 내려 보여 준다
  const BELOW_GAP = 0.012;
  function introBox() {
    const p = $('paper').getBoundingClientRect();
    const r = $('intro').getBoundingClientRect();
    if (!p.width) return { right: 0, bottom: 0 };
    return { right: (r.right - p.left) / baseWidth(p), bottom: (r.bottom - p.top) / p.height };
  }
  function avoidIntro(x, y) {
    const box = introBox();
    const inside = x < box.right && y < box.bottom;
    return inside ? { x, y: box.bottom + BELOW_GAP, below: true } : { x, y, below: false };
  }

  function place(el, x, y) {
    const at = avoidIntro(x, y);
    el.style.left = `${(at.x / STRETCH) * 100}%`;
    el.style.top = `${at.y * 100}%`;
    el.classList.toggle('below', at.below); // 위쪽을 맞춰서 블록과 안 겹치게
  }

  // 기준점은 블록 밖이어도 글·사진이 퍼지면서 블록에 걸치면 블록 밑으로 내린다 (판에 붙인 뒤에 잰다)
  // 맨 아래에서 판 밖으로 넘치면 넘친 만큼 올린다 (사진 밑 시각이 잘리지 않게)
  const EDGE_GAP = 0.005; // 판 아래 끝과의 틈 (판 폭 대비)
  function nudge(el) {
    const p = $('paper').getBoundingClientRect();
    const ir = $('intro').getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (!p.height) return;
    if (r.top < ir.bottom && r.left < ir.right) {
      el.style.top = `${((ir.bottom - p.top) / p.height + BELOW_GAP) * 100}%`;
      el.classList.add('below');
    }
    const over = (el.getBoundingClientRect().bottom - p.bottom) / baseWidth(p) + EDGE_GAP;
    if (over > 0) el.style.top = `calc(${el.style.top} - ${units(over)})`;
  }

  function noteNode(e) {
    const el = document.createElement('figure');
    el.className = 'note';
    el.dataset.id = e.id;
    el.hidden = !e.text && !e.photo; // 사진이 아직 안 온 기록
    place(el, fromRow(e), e.y);
    if (typeof e.photo === 'string' && e.photo.startsWith('data:image/')) {
      const img = new Image();
      img.addEventListener('load', () => nudge(el)); // 사진 높이는 열린 뒤에야 알 수 있다
      img.src = e.photo;
      img.alt = e.text || '올라온 사진';
      if (e.w) img.style.width = units(e.w);
      el.append(img);
    }
    if (e.text) {
      const cap = document.createElement('figcaption');
      cap.textContent = e.text;
      el.append(cap);
    }
    if (e.created_at) {
      const t = document.createElement('time');
      t.className = 'when';
      t.dateTime = e.created_at;
      t.textContent = stamp(new Date(e.created_at));
      el.append(t);
    }
    if (TIME_TAP) {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation(); // 판 클릭(새 기록)으로 번지지 않게
        el.classList.toggle('show-time');
      });
    }
    return el;
  }

  // 아직 안 남긴 기록(글·그림·사진): 판 위에 미리 보이고, 끌어서 옮긴다. 그림·사진은 크기도 바꾼다
  const draft = document.createElement('figure');
  draft.className = 'note draft';
  const draftImg = new Image();
  draftImg.alt = '올릴 그림·사진';
  const draftCap = document.createElement('figcaption');
  draft.append(draftImg, draftCap);
  draftImg.addEventListener('load', () => {
    if (!draft.isConnected) return;
    nudge(draft);
    reveal();
  });

  const draftText = () => (mode === 'text' ? $('text').value.trim() : '');
  const hasDraft = () => (mode === 'text' ? !!draftText() : !!photo);

  function syncDraft() {
    const isText = mode === 'text';
    draftImg.hidden = isText;
    draftCap.hidden = !isText;
    draftCap.textContent = draftText();
    draftImg.style.width = units(photoW);
    place(draft, spot.x, spot.y);
    if (draft.isConnected) nudge(draft);
    $('dragHint').hidden = false;
  }

  function render() {
    // 모두 한 장에 겹쳐 쌓인다 (나중 것이 위)
    const nodes = entries.map(noteNode);
    $('paper').replaceChildren($('intro'), ...nodes);
    nodes.forEach(nudge);
    $('dragHint').hidden = true;
    if (!spot) return;
    if (!$('box').hidden && hasDraft()) {
      $('paper').append(draft);
      syncDraft();
      return;
    }
    const dot = document.createElement('span');
    dot.className = 'spot';
    place(dot, spot.x, spot.y);
    $('paper').append(dot);
    nudge(dot);
  }

  function paperPoint(ev) {
    const r = $('paper').getBoundingClientRect();
    return { x: clamp01((ev.clientX - r.left) / r.width) * STRETCH, y: clamp01((ev.clientY - r.top) / r.height) };
  }

  $('paper').addEventListener('click', (ev) => {
    if ($('intro').contains(ev.target) || draft.contains(ev.target)) return;
    spot = paperPoint(ev); // 상자가 열려 있으면 자리만 옮긴다
    if ($('box').hidden) openBox();
    else render();
    reveal();
  });

  let dragging = false;
  draft.addEventListener('pointerdown', (ev) => {
    draft.setPointerCapture(ev.pointerId);
    dragging = true;
  });
  draft.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    spot = paperPoint(ev);
    syncDraft();
  });
  const stopDrag = () => { dragging = false; };
  draft.addEventListener('pointerup', stopDrag);
  draft.addEventListener('pointercancel', stopDrag);

  $('size').addEventListener('input', () => {
    scale = 2 ** ((Number($('size').value) - 50) / SCALE_SPAN);
    applySize();
    if (spot) syncDraft();
  });
  $('size').addEventListener('change', reveal); // 막대를 놓은 뒤에만 (움직이는 중엔 화면 고정)

  // ── 아래 상자 ─────────────────────────────────────

  // 상자가 놓는 중인 기록을 가리지 않게: 열린 동안 판 아래에 상자만큼 공간을 주고, 가려졌으면 화면을 민다
  const BOX_GAP = 24; // 기록과 상자 사이(px)
  function reveal() {
    const target = draft.isConnected ? draft : document.querySelector('.spot');
    if ($('box').hidden || !target) return;
    const r = target.getBoundingClientRect();
    const hidden = r.bottom + BOX_GAP - $('box').getBoundingClientRect().top;
    if (hidden > 0) scrollBy({ top: hidden, behavior: 'smooth' });
  }
  new ResizeObserver(() => {
    const box = $('box');
    const covered = box.hidden ? 0 : innerHeight - box.getBoundingClientRect().top + BOX_GAP;
    document.querySelector('.stage').style.paddingBottom = `${covered}px`;
    reveal();
  }).observe($('box'));

  function setMode(next) {
    stopCam();
    mode = next;
    photo = mode === 'photo' ? photo : null;
    if (mode !== 'draw') drawn = null;
    scale = 1;
    $('size').value = '50';
    applySize();
    $('text').hidden = mode !== 'text';
    $('pad').hidden = mode !== 'draw';
    $('sizer').hidden = mode === 'text' || !photo;
    document.querySelectorAll('.kw').forEach((b) => b.classList.toggle('on', (b.dataset.mode || 'photo') === mode));
    if (mode === 'draw') resetPad();
    if (mode === 'text') $('text').focus();
    $('msg').textContent = '';
    updateSend();
    render();
  }

  function openBox() {
    $('box').hidden = false;
    setMode('text');
  }

  function closeBox() {
    stopCam();
    spot = null;
    photo = null;
    drawn = null;
    drawing = false;
    dragging = false;
    $('box').reset();
    scale = 1; // 크기 막대도 가운데로 (box.reset이 값을 50으로 되돌린다)
    baseW = PHOTO_BASE;
    applySize();
    $('box').hidden = true;
    render();
  }

  function updateSend() {
    const ready = { text: !!$('text').value.trim(), draw: !!photo, photo: !!photo };
    $('send').disabled = !ready[mode];
  }

  // 문장 속 「글·그림·사진·앨범」 = 버튼. 자리를 아직 안 골랐으면 지금 보이는 화면 가운데 근처에 놓는다
  // (조금씩 흩어서, 바로 남겨도 한 점에 쌓이지 않게. 놓인 뒤 끌어서 옮기면 된다)
  const SCATTER = 0.3; // 화면 폭·높이의 30% 범위 안에서
  function viewCenter() {
    const r = $('paper').getBoundingClientRect();
    const px = innerWidth * (0.5 + (Math.random() - 0.5) * SCATTER);
    const py = innerHeight * (0.4 + (Math.random() - 0.5) * SCATTER);
    return { x: clamp01((px - r.left) / r.width) * STRETCH, y: clamp01((py - r.top) / r.height) };
  }
  document.querySelectorAll('.kw').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.pick === 'camera' && USE_WEBCAM) {
        openCam();
        return;
      }
      if (b.dataset.pick) {
        $(b.dataset.pick).click(); // 사진 찍기·앨범: 고른 뒤에 상자가 열린다
        return;
      }
      if (!spot) spot = viewCenter();
      $('box').hidden = false;
      setMode(b.dataset.mode);
    });
  });
  $('text').addEventListener('input', () => {
    updateSend();
    if (draft.isConnected && hasDraft()) syncDraft(); // 적는 대로 판 위 미리보기도 바뀐다
    else render();
  });
  $('cancel').addEventListener('click', closeBox);

  // ── 그리기 ────────────────────────────────────────

  const pad = $('draw');
  const ctx = pad.getContext('2d');

  COLORS.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--c', c);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', c);
    b.setAttribute('aria-checked', String(c === color));
    b.addEventListener('click', () => {
      color = c;
      $('colors').querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    });
    $('colors').append(b);
  });

  function resetPad() {
    const r = pad.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    pad.width = Math.round(r.width * dpr);
    pad.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Object.assign(ctx, { lineWidth: 3, lineCap: 'round', lineJoin: 'round' });
    drawn = null;
    updateSend();
  }

  function padPoint(ev) {
    const r = pad.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  }

  pad.addEventListener('pointerdown', (ev) => {
    pad.setPointerCapture(ev.pointerId);
    drawing = true;
    const [x, y] = padPoint(ev);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y); // 점 하나만 찍어도 남게
    ctx.stroke();
    drawn = grow(drawn, x, y);
    updateSend();
  });
  pad.addEventListener('pointermove', (ev) => {
    if (!drawing) return;
    const [x, y] = padPoint(ev);
    ctx.lineTo(x, y);
    ctx.stroke();
    drawn = grow(drawn, x, y);
  });
  // 한 획이 끝날 때마다 그림을 판 위에 미리 놓는다 → 끌어 옮기고 크기 조절
  function finishStroke() {
    if (!drawing) return;
    drawing = false;
    if (!drawn) return;
    try {
      const out = exportDrawing();
      photo = out.photo;
      draftImg.src = photo;
      baseW = out.w; // 그린 크기가 기본, 막대로 정한 배율은 그대로
      applySize();
      $('sizer').hidden = false;
      $('msg').textContent = '';
    } catch (err) {
      $('msg').textContent = err.message;
    }
    updateSend();
    render();
  }
  pad.addEventListener('pointerup', finishStroke);
  pad.addEventListener('pointercancel', finishStroke);
  $('clear').addEventListener('click', () => {
    resetPad();
    photo = null;
    $('sizer').hidden = true;
    render();
  });

  // 그린 부분만 잘라 투명 PNG로
  function exportDrawing() {
    const r = pad.getBoundingClientRect();
    const dpr = pad.width / r.width;
    const c = crop(drawn, PAD_MARGIN, r.width, r.height);
    const size = fitWithin(c.w * dpr, c.h * dpr, PHOTO_MAX);
    const out = Object.assign(document.createElement('canvas'), { width: size.w, height: size.h });
    out.getContext('2d').drawImage(pad, c.x * dpr, c.y * dpr, c.w * dpr, c.h * dpr, 0, 0, size.w, size.h);
    const data = out.toDataURL('image/png');
    if (data.length > PHOTO_LIMIT) throw new Error('그림이 너무 커요');
    return { photo: data, w: (c.w / r.width) * PAD_ON_PAPER };
  }

  // ── 사진 ──────────────────────────────────────────

  function toJpeg(source, w, h) {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    canvas.getContext('2d').drawImage(source, 0, 0, w, h);
    for (const q of [0.8, 0.6, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', q);
      if (data.length <= PHOTO_LIMIT) return data;
    }
    throw new Error('사진이 너무 커요');
  }

  // 컴퓨터: 파일 입력의 capture가 무시되니 웹캠 화면을 상자 안에 띄워 찍는다. 폰은 기본 카메라
  const USE_WEBCAM = matchMedia('(pointer: fine)').matches && !!navigator.mediaDevices?.getUserMedia;
  let camStream = null;

  function stopCam() {
    camStream?.getTracks().forEach((t) => t.stop());
    camStream = null;
    $('camVideo').srcObject = null;
    $('cam').hidden = true;
  }

  async function openCam() {
    if (!spot) spot = viewCenter();
    $('box').hidden = false;
    setMode('photo');
    $('cam').hidden = false;
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      $('camVideo').srcObject = camStream;
      await $('camVideo').play();
    } catch (err) {
      console.error(err);
      stopCam();
      $('msg').textContent = '카메라를 열 수 없어요. 앨범에서 골라 주세요';
    }
  }

  $('shoot').addEventListener('click', () => {
    const v = $('camVideo');
    if (!v.videoWidth) {
      $('msg').textContent = '카메라가 켜지는 중이에요. 잠시 뒤 다시 눌러 주세요';
      return;
    }
    try {
      const { w, h } = fitWithin(v.videoWidth, v.videoHeight, PHOTO_MAX);
      const shot = toJpeg(v, w, h);
      stopCam();
      photo = shot;
      draftImg.src = photo;
      setMode('photo');
    } catch (err) {
      $('msg').textContent = err.message;
    }
  });

  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const { w, h } = fitWithin(img.naturalWidth, img.naturalHeight, PHOTO_MAX);
      return toJpeg(img, w, h);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function onPhotoPicked(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (!spot) spot = viewCenter();
    $('box').hidden = false;
    baseW = PHOTO_BASE;
    applySize();
    try {
      photo = await shrink(file);
      draftImg.src = photo;
      setMode('photo');
    } catch (err) {
      photo = null;
      setMode('photo');
      $('msg').textContent = err.message === '사진이 너무 커요' ? err.message : '이 사진은 열 수 없어요. 다른 사진을 골라 주세요';
    }
  }
  $('file').addEventListener('change', () => onPhotoPicked($('file')));
  $('camera').addEventListener('change', () => onPhotoPicked($('camera')));

  // ── 남기기 ────────────────────────────────────────

  function content() {
    if (mode !== 'text') return { text: null, photo, w: photoW };
    return { text: $('text').value.trim(), photo: null, w: null };
  }

  $('box').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!spot || $('send').disabled) return;
    $('send').disabled = true;
    try {
      const at = avoidIntro(spot.x, spot.y);
      const row = await store.add({ ...toRow(at.x, newId()), y: at.y, ...content() });
      closeBox();
      addEntry(row);
    } catch (err) {
      console.error(err);
      $('msg').textContent = err.message === '그림이 너무 커요' ? err.message : '올리지 못했어요. 잠시 뒤 다시 눌러 주세요';
      updateSend();
    }
  });

  // 폰 위치 막대: 지금 보이는 폭 / 판 전체 폭
  const stage = document.querySelector('.stage');
  function syncTrack() {
    const total = stage.scrollWidth;
    if (!total) return;
    $('thumb').style.width = `${(stage.clientWidth / total) * 100}%`;
    $('thumb').style.left = `${(stage.scrollLeft / total) * 100}%`;
  }
  // 밀고 있을 때만 보이고, 가만히 있으면 사라진다 (아래쪽 구석의 기록을 가리지 않게)
  const TRACK_IDLE = 1500; // 멈춘 뒤 사라질 때까지(ms)
  const TRACK_FIRST = 3000; // 처음 들어왔을 때 보여 주는 시간(ms)
  let trackTimer = 0;
  function showTrack(ms) {
    $('track').classList.add('on');
    clearTimeout(trackTimer);
    trackTimer = setTimeout(() => $('track').classList.remove('on'), ms);
  }
  stage.addEventListener('scroll', () => { syncTrack(); showTrack(TRACK_IDLE); }, { passive: true });
  addEventListener('resize', syncTrack);
  syncTrack();
  showTrack(TRACK_FIRST);

  // 글꼴(안상수체)이 늦게 내려오거나 화면 폭이 바뀌면 소개 블록 크기가 달라진다 → 기록 위치 다시 계산
  new ResizeObserver(() => render()).observe($('intro'));

  // 사진은 목록 뒤에 몇 장씩 나눠 받아서, 오는 대로 그 기록만 바꿔 끼운다
  const PHOTO_PARALLEL = 6;
  const PHOTO_TRIES = 3;
  async function fetchPhoto(id) {
    for (let i = 1; ; i += 1) {
      try {
        return await store.photo(id);
      } catch (err) {
        if (i === PHOTO_TRIES) throw err;
      }
    }
  }
  function showPhoto(id, data) {
    entries = entries.map((e) => (e.id === id ? { ...e, photo: data } : e));
    const old = [...$('paper').children].find((n) => n.dataset.id === id);
    const node = noteNode(entries.find((e) => e.id === id));
    old.replaceWith(node);
    nudge(node);
  }
  async function loadPhotos(rows) {
    // 목록에는 photo 칸이 없다. 글만 있는 기록(w 없음)은 건너뛴다
    const queue = rows.filter((e) => e.photo === undefined && (e.w || !e.text)).map((e) => e.id);
    let failed = 0;
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift();
        try {
          showPhoto(id, await fetchPhoto(id));
        } catch (err) {
          console.error(err);
          failed += 1;
        }
      }
    };
    await Promise.all(Array.from({ length: PHOTO_PARALLEL }, worker));
    if (failed) $('hint').textContent = '사진 몇 장을 불러오지 못했어요. 새로고침해 주세요';
  }

  store.subscribe(addEntry);
  store.list()
    .then((rows) => {
      const fresh = rows.filter((e) => !ids.has(e.id) && shown(e));
      fresh.forEach((e) => ids.add(e.id));
      entries = [...entries, ...fresh];
      render();
      return loadPhotos(fresh);
    })
    .catch((err) => {
      console.error(err);
      $('hint').textContent = '기록을 불러오지 못했어요. 새로고침해 주세요';
    });
  render();
})();

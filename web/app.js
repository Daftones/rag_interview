const $ = id => document.getElementById(id);
const welcome = $('welcome');
const topicNames = { python: 'Python & OOP', sql: 'Database & SQL', web: 'Web Development' };
const rubricNames = { accuracy: 'Konsep', completeness: 'Kelengkapan', example: 'Contoh', clarity: 'Kejelasan' };
const state = {
  id: null, status: 'idle', number: 0, count: 0, topic: '', level: '', history: [],
  busy: false, ready: false, dialogAction: null, toastTimer: null,
  elapsedSeconds: 0, timerInterval: null
};

function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function appendInline(parent, text) {
  const pattern = /(\[([^\]]+)\]\((https:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*)/g;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(text))) {
    parent.append(document.createTextNode(text.slice(cursor, match.index)));
    if (match[2] && match[3]) {
      const link = makeElement('a', match[2]);
      link.href = match[3];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      parent.append(link);
    } else if (match[4]) {
      parent.append(makeElement('code', match[4]));
    } else if (match[5]) {
      parent.append(makeElement('strong', match[5]));
    }
    cursor = pattern.lastIndex;
  }
  parent.append(document.createTextNode(text.slice(cursor)));
}

function renderRichText(parent, text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let paragraph = [];
  let list = null;
  let code = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const p = makeElement('p', undefined, 'mb-2 text-[11px] leading-7 last:mb-0');
    appendInline(p, paragraph.join(' '));
    parent.append(p);
    paragraph = [];
  };
  const closeList = () => {
    if (list) parent.append(list);
    list = null;
  };

  lines.forEach(line => {
    if (line.trim().startsWith('```')) {
      flushParagraph();
      closeList();
      if (code) {
        parent.append(code);
        code = null;
      } else {
        code = makeElement('pre', undefined, 'my-2 max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[10px] leading-relaxed text-emerald-100');
      }
      return;
    }
    if (code) {
      code.append(document.createTextNode(`${line}\n`));
      return;
    }
    if (!line.trim()) {
      flushParagraph();
      closeList();
      return;
    }
    const item = line.match(/^\s*[-*]\s+(.+)$/) || line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (item) {
      flushParagraph();
      const isOrdered = /^\s*\d+[.)]\s+/.test(line);
      const tag = isOrdered ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) {
        closeList();
        list = makeElement(tag, undefined, `my-2 pl-5 text-[11px] leading-6 ${isOrdered ? 'list-decimal' : 'list-disc'}`);
      }
      const li = makeElement('li', undefined, 'pl-1');
      appendInline(li, item[1]);
      list.append(li);
      return;
    }
    closeList();
    paragraph.push(line.trim());
  });
  if (code) parent.append(code);
  flushParagraph();
  closeList();
}

function scrollToLatest() {
  requestAnimationFrame(() => {
    const messages = $('messages');
    messages.scrollTop = messages.scrollHeight;
  });
}

function renderMessage(role, text) {
  const row = makeElement('div', undefined, `mb-5 flex gap-3 ${role === 'user' ? 'justify-end' : 'justify-start'}`);
  const avatar = makeElement('span', role === 'user' ? 'K' : 'AI', `mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border text-[9px] font-bold ${role === 'user' ? 'order-2 border-slate-200 bg-slate-100 font-mono text-slate-600' : 'border-emerald-200 bg-emerald-50 font-mono text-emerald-800'}`);
  avatar.setAttribute('aria-hidden', 'true');
  const content = makeElement('div', undefined, `max-w-3xl rounded-2xl border-2 p-4 shadow-sm ${role === 'user' ? 'order-1 rounded-tr-sm border-emerald-800 bg-emerald-900 text-white' : 'rounded-tl-sm border-slate-200 bg-white'}`);
  const meta = makeElement('div', undefined, 'mb-2 flex items-center gap-2 font-mono text-[9px] text-slate-400');
  meta.append(makeElement('strong', role === 'user' ? 'KAMU' : 'AI INTERVIEWER', `font-bold tracking-wide ${role === 'user' ? 'text-emerald-100' : 'text-emerald-800'}`));
  if (role !== 'user') meta.append(makeElement('span', `Q${state.number} / ${state.count}`, 'rounded-md border border-emerald-700/20 bg-emerald-50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-800'));
  meta.append(makeElement('span', new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date()), 'ml-auto'));
  const body = makeElement('div', undefined, `break-words text-[11px] leading-7 ${role === 'user' ? 'text-white' : 'text-slate-800'}`);
  renderRichText(body, text);
  content.append(meta, body);
  row.append(avatar, content);
  $('messages').append(row);
  scrollToLatest();
}

function renderFeedback(feedback) {
  const card = makeElement('section', undefined, 'mb-5 ml-11 rounded-xl border-2 border-emerald-700/30 bg-emerald-50/90 p-4');
  card.setAttribute('aria-label', 'Evaluasi jawaban');
  card.append(makeElement('h2', 'EVALUASI JAWABAN', 'mb-2 font-mono text-[9px] font-bold tracking-wider text-emerald-900'));

  if (feedback.rubric && typeof feedback.score === 'number') {
    const rubric = makeElement('div', undefined, 'mb-3 flex flex-wrap gap-1.5');
    Object.keys(rubricNames).forEach(key => {
      if (typeof feedback.rubric[key] !== 'number') return;
      const chip = makeElement('span', undefined, 'rounded-md border border-emerald-700/20 bg-white px-2 py-1 font-mono text-[9px] text-slate-700');
      chip.append(document.createTextNode(`${rubricNames[key]} `));
      chip.append(makeElement('strong', `${feedback.rubric[key]}${key === 'accuracy' ? '/40' : key === 'completeness' ? '/30' : key === 'example' ? '/20' : '/10'}`));
      rubric.append(chip);
    });
    card.append(rubric);
  }

  if (feedback.feedback) appendFeedbackSection(card, 'Catatan interviewer', feedback.feedback);
  if (feedback.strengths && feedback.strengths.length) appendFeedbackSection(card, 'Yang sudah baik', feedback.strengths);
  if (feedback.improvements && feedback.improvements.length) appendFeedbackSection(card, 'Yang bisa ditingkatkan', feedback.improvements);
  if (feedback.reference_answer) appendFeedbackSection(card, 'Contoh jawaban yang lebih kuat', feedback.reference_answer);
  appendSources(card, feedback.sources || []);
  $('messages').append(card);
  scrollToLatest();
}

function appendFeedbackSection(parent, title, text) {
  const section = makeElement('div', undefined, 'mt-3 border-t border-emerald-900/10 pt-2');
  section.append(makeElement('h3', title, 'mb-1 text-[10px] font-bold text-slate-800'));
  const body = makeElement('div', undefined, 'text-[11px] leading-6 text-slate-700');
  renderRichText(body, Array.isArray(text) ? text.map(item => `- ${item}`).join('\n') : text);
  section.append(body);
  parent.append(section);
}

function appendSources(parent, sources) {
  const unique = new Map();
  sources.forEach(source => {
    if (source && typeof source.url === 'string' && /^https:\/\//i.test(source.url) && !unique.has(source.url)) unique.set(source.url, source);
  });
  if (!unique.size) return;
  const section = makeElement('details', undefined, 'mt-3 border-t border-emerald-900/10 pt-2');
  section.append(makeElement('summary', `Referensi RAG digunakan · ${unique.size}`, 'w-fit cursor-pointer list-none rounded-full border border-emerald-700/20 bg-white px-2.5 py-1 font-mono text-[9px] font-bold text-emerald-800 marker:content-none'));
  const links = makeElement('div', undefined, 'mt-2 flex flex-wrap gap-1.5');
  unique.forEach(source => {
    const link = makeElement('a', source.title || source.url, 'rounded-full border border-emerald-700/20 bg-white px-2.5 py-1 text-[9px] font-semibold text-emerald-800 underline-offset-2 hover:underline');
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    links.append(link);
  });
  section.append(links);
  parent.append(section);
}

function addTypingIndicator() {
  removeTypingIndicator();
  const row = makeElement('div', undefined, 'my-3 flex items-center gap-3 text-[10px] text-slate-500');
  row.id = 'typing-indicator';
  const dots = makeElement('span', undefined, 'flex gap-1 rounded-xl bg-white px-3 py-2');
  dots.setAttribute('aria-label', 'AI sedang menyiapkan pertanyaan');
  for (let index = 0; index < 3; index += 1) dots.append(makeElement('i', undefined, 'h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-600'));
  row.append(dots, makeElement('span', 'AI interviewer sedang berpikir'));
  $('messages').append(row);
  scrollToLatest();
}

function removeTypingIndicator() {
  const current = $('typing-indicator');
  if (current) current.remove();
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.hidden = true; }, 3600);
}

function setError(message) {
  const error = $('error');
  error.textContent = message || '';
  error.hidden = !message;
  if (message) showToast(message);
}

function progressText() {
  if (state.status === 'idle') return 'Belum dimulai';
  if (state.status === 'completed') return 'Sesi selesai';
  if (state.status === 'ended') return 'Sesi diakhiri';
  return `Pertanyaan ${state.number} dari ${state.count}`;
}

function renderProgress() {
  const done = state.history.length;
  const selectedCount = state.count || Number($('count').value) || 5;
  const percent = selectedCount ? Math.round((done / selectedCount) * 100) : 0;
  $('progress-text').textContent = progressText();
  $('progress-percent').textContent = `${percent}%`;
  $('progress-fill').style.width = `${percent}%`;
  $('progress-bar').setAttribute('aria-valuenow', String(percent));
  const segmentTrack = $('progress-segments');
  segmentTrack.replaceChildren();
  for (let index = 0; index < selectedCount; index += 1) {
    const segment = makeElement('i', undefined, `min-w-0 flex-1 rounded-full transition-colors ${index < done ? 'bg-emerald-700' : state.status === 'active' && index === done ? 'bg-emerald-300 ring-2 ring-emerald-700/20' : 'bg-slate-200'}`);
    segmentTrack.append(segment);
  }
  segmentTrack.setAttribute('aria-valuemax', String(selectedCount));
  segmentTrack.setAttribute('aria-valuenow', String(done));
  $('progress-step').textContent = `${done} / ${selectedCount} SELESAI`;
  updateTimerDisplay();
}

function renderControls() {
  const statusLabel = $('session-status');
  statusLabel.dataset.state = state.status;
  statusLabel.lastChild.textContent = ({
    idle: state.ready ? 'Siap dimulai' : 'Layanan belum siap',
    active: state.busy ? 'Menyiapkan respons' : 'Sedang berlangsung',
    paused: 'Dijeda',
    completed: 'Selesai',
    ended: 'Diakhiri'
  })[state.status];
  $('start').disabled = state.busy || !state.ready;
  $('start').querySelector('span:first-child').textContent = state.status === 'idle' ? 'Mulai wawancara' : 'Mulai sesi baru';
  $('hint').disabled = state.status !== 'active' || state.busy;
  const hasSession = Boolean(state.id);
  $('session-toolbar').hidden = !hasSession;
  $('topic-chip').textContent = hasSession ? `${topicNames[state.topic]} · ${state.level}` : '';
  $('continue').hidden = state.status !== 'paused';
  $('pause').hidden = state.status !== 'active';
  $('end').hidden = !['active', 'paused'].includes(state.status);
  $('restart').hidden = !hasSession || state.status === 'idle';

  const writable = state.status === 'active' && !state.busy;
  $('answer').disabled = !writable;
  $('send').disabled = !writable || !$('answer').value.trim();
  $('insert-code').disabled = !writable;
  $('voice-input').disabled = !writable;
  $('status').textContent = state.busy ? 'AI sedang menyusun evaluasi…' :
    writable ? 'Jawab dengan penjelasan dan contoh bila memungkinkan.' :
      state.status === 'paused' ? 'Sesi dijeda. Lanjutkan untuk menjawab.' :
        state.status === 'completed' || state.status === 'ended' ? 'Tinjau hasil latihanmu di ringkasan.' : 'Mulai sesi untuk menjawab.';
  $('form').hidden = state.status === 'completed' || state.status === 'ended';
  $('conversation').hidden = state.status === 'completed' || state.status === 'ended';
  $('summary').hidden = state.status !== 'completed' && state.status !== 'ended';
  $('session-id').textContent = state.id ? `#SES-${String(state.id).slice(0, 8).toUpperCase()}` : '#SES-READY';
  $('rag-telemetry').textContent = state.ready ? 'READY' : 'OFFLINE';
  $('evaluator-telemetry').textContent = state.ready ? 'ONLINE' : 'OFFLINE';
  $('rag-sync').textContent = state.ready ? 'Ready' : 'Offline';
  $('rag-sync').classList.toggle('text-emerald-700', state.ready);
  $('rag-sync').classList.toggle('text-red-700', !state.ready);
  renderProgress();
}

function updateTimerDisplay() {
  const minutes = Math.floor(state.elapsedSeconds / 60).toString().padStart(2, '0');
  const seconds = (state.elapsedSeconds % 60).toString().padStart(2, '0');
  $('session-timer').textContent = `${minutes}:${seconds}`;
}

function updateAnswerCount() {
  const text = $('answer').value.trim();
  const words = text ? text.split(/\s+/).length : 0;
  $('answer-count').textContent = `${words} kata · ${$('answer').value.length} karakter`;
}

function stopTimer() {
  if (state.timerInterval) clearInterval(state.timerInterval);
  state.timerInterval = null;
}

function startTimer() {
  stopTimer();
  state.timerInterval = setInterval(() => {
    state.elapsedSeconds += 1;
    updateTimerDisplay();
  }, 1000);
}

function updateConfigurationPreview() {
  const topic = topicNames[$('topic').value];
  const level = $('level').value;
  $('spec-topic').textContent = topic;
  $('heading-topic').textContent = topic.toUpperCase();
  $('spec-level').textContent = `${level} · Teknis`;
  const activeBars = $('level').selectedIndex + 1;
  $('difficulty-bars').querySelectorAll('i').forEach((bar, index) => {
    bar.classList.toggle('bg-emerald-700', index < activeBars);
    bar.classList.toggle('bg-slate-200', index >= activeBars);
  });
  $('duration-estimate').textContent = `~${Number($('count').value) * 3} menit`;
  renderProgress();
}

async function api(path, data) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Server mengirim respons yang tidak dapat dibaca.');
  }
  if (!response.ok) {
    const detail = payload && typeof payload.detail === 'string' ? payload.detail : 'Permintaan tidak berhasil.';
    throw new Error(detail);
  }
  return payload;
}

function openDialog(action) {
  state.dialogAction = action;
  const isRestart = action === 'restart';
  $('dialog-title').textContent = isRestart ? 'Mulai ulang wawancara?' : 'Akhiri sesi?';
  $('dialog-description').textContent = isRestart
    ? 'Progres sesi ini akan digantikan oleh sesi baru. Jawaban yang sudah dikirim tidak akan muncul di ringkasan sesi baru.'
    : 'Sesi latihan ini akan ditandai selesai. Kamu tetap bisa meninjau jawaban dan memulai sesi baru.';
  $('dialog-confirm').textContent = isRestart ? 'Mulai ulang' : 'Akhiri sesi';
  $('confirm-dialog').hidden = false;
  $('dialog-cancel').focus();
}

function closeDialog() {
  $('confirm-dialog').hidden = true;
  state.dialogAction = null;
}

function startSession() {
  if (state.busy) return;
  if (state.status === 'active' || state.status === 'paused') {
    openDialog('restart');
    return;
  }
  beginSession();
}

async function beginSession() {
  if (state.busy) return;
  state.busy = true;
  setError('');
  $('start').disabled = true;
  $('status').textContent = 'Menyiapkan wawancara…';
  addTypingIndicator();
  try {
    const result = await api('/api/start', {
      topic: $('topic').value,
      level: $('level').value,
      count: Number($('count').value)
    });
    state.id = result.session_id;
    state.number = result.number;
    state.count = result.count;
    state.topic = $('topic').value;
    state.level = $('level').value;
    state.history = [];
    state.status = 'active';
    state.elapsedSeconds = 0;
    startTimer();
    state.currentQuestion = result.question;
    $('session-title').textContent = topicNames[state.topic];
    $('session-subtitle').textContent = `${state.level} · ${state.count} pertanyaan · Jawabanmu akan dievaluasi berdasarkan referensi`;
    $('spec-topic').textContent = topicNames[state.topic];
    $('heading-topic').textContent = topicNames[state.topic].toUpperCase();
    $('spec-level').textContent = `${state.level} · Teknis`;
    removeTypingIndicator();
    $('messages').replaceChildren();
    $('answer').value = '';
    $('answer').style.height = 'auto';
    updateAnswerCount();
    $('summary').replaceChildren();
    renderMessage('interviewer', result.question);
    renderControls();
    $('answer').focus();
  } catch (error) {
    removeTypingIndicator();
    setError(error.message);
  } finally {
    state.busy = false;
    renderControls();
  }
}

async function submitAnswer(event) {
  event.preventDefault();
  const text = $('answer').value.trim();
  if (!text || state.busy || state.status !== 'active') return;
  state.busy = true;
  setError('');
  addTypingIndicator();
  renderControls();
  try {
    const result = await api('/api/answer', {
      session_id: state.id,
      answer: text,
      question_number: state.number
    });
    removeTypingIndicator();
    const exchange = { question: state.currentQuestion, answer: text, feedback: result.feedback };
    state.history.push(exchange);
    renderMessage('user', text);
    renderFeedback(result.feedback);
    $('answer').value = '';
    $('answer').style.height = 'auto';
    updateAnswerCount();
    if (result.done) {
      state.status = 'completed';
      stopTimer();
      state.serverSummary = result.summary || null;
      renderSummary();
      showToast('Wawancara selesai. Ringkasan hasil latihanmu sudah siap.');
    } else {
      state.number = result.number;
      state.currentQuestion = result.question;
      renderMessage('interviewer', result.question);
    }
  } catch (error) {
    removeTypingIndicator();
    setError(error.message);
  } finally {
    state.busy = false;
    renderControls();
  }
}

function renderSummary() {
  const summary = $('summary');
  summary.replaceChildren();
  const head = makeElement('div', undefined, 'flex items-start justify-between gap-5 border-b-2 border-slate-200 pb-4');
  const title = makeElement('div');
  const heading = makeElement('h2', 'Ringkasan wawancara', 'm-0 text-xl font-extrabold tracking-tight text-slate-900');
  heading.id = 'summary-title';
  title.append(heading);
  title.append(makeElement('p', state.status === 'completed'
    ? 'Sesi latihan selesai. Tinjau evaluasi untuk menentukan langkah latihan berikutnya.'
    : 'Sesi ini diakhiri sebelum seluruh pertanyaan selesai. Berikut hasil yang tersedia saat ini.',
  'mb-0 mt-1.5 text-[11px] leading-relaxed text-slate-500'));
  head.append(title, makeElement('span', state.status === 'completed' ? 'Selesai' : 'Diakhiri', 'shrink-0 rounded-lg border border-emerald-700/20 bg-emerald-50 px-2.5 py-1.5 font-mono text-[9px] font-bold text-emerald-800'));
  summary.append(head);

  const overview = makeElement('div', undefined, 'my-4 grid grid-cols-1 gap-2 sm:grid-cols-3');
  [
    ['Topik', topicNames[state.topic]],
    ['Kesulitan', state.level],
    ['Pertanyaan dijawab', `${state.history.length} dari ${state.count}`]
  ].forEach(([label, value]) => {
    const item = makeElement('div', undefined, 'rounded-xl border-2 border-slate-200 bg-white p-3');
    item.append(makeElement('span', label, 'mb-1.5 block text-[9px] font-semibold text-slate-500'), makeElement('strong', value || '—', 'text-[11px] font-bold text-slate-800'));
    overview.append(item);
  });
  summary.append(overview);

  const scores = state.history.map(item => item.feedback).filter(item => item && typeof item.score === 'number' && item.rubric);
  if (scores.length) {
    const metricsTitle = makeElement('h3', 'Performa sesi', 'mb-2 text-sm font-extrabold text-slate-900');
    summary.append(metricsTitle);
    const panel = makeElement('section', undefined, 'mb-5 flex items-center gap-4 rounded-xl border-2 border-slate-200 bg-white p-4');
    const avg = state.serverSummary && typeof state.serverSummary.average === 'number'
      ? state.serverSummary.average
      : scores.reduce((total, item) => total + item.score, 0) / scores.length;
    const score = makeElement('div', undefined, 'grid h-16 w-16 shrink-0 content-center justify-items-center rounded-full bg-emerald-50 text-emerald-800');
    score.append(makeElement('strong', String(Math.round(avg)), 'text-xl font-extrabold leading-tight'), makeElement('span', 'rata-rata', 'mt-1 text-[8px] text-slate-500'));
    panel.append(score);
    const detail = makeElement('div', undefined, 'min-w-0 flex-1');
    detail.append(makeElement('p', `Evaluasi AI untuk ${scores.length} jawaban · skor latihan, bukan penilaian rekrutmen.`, 'mb-2 text-[10px] leading-relaxed text-slate-500'));
    const bars = makeElement('div', undefined, 'grid grid-cols-1 gap-2 sm:grid-cols-2');
    Object.entries(rubricNames).forEach(([key, label]) => {
      const available = scores.filter(item => typeof item.rubric[key] === 'number');
      if (!available.length) return;
      const max = { accuracy: 40, completeness: 30, example: 20, clarity: 10 }[key];
      const mean = available.reduce((total, item) => total + item.rubric[key], 0) / available.length;
      const group = makeElement('div', undefined, 'min-w-0');
      const labelRow = makeElement('div', undefined, 'mb-1 flex justify-between text-[9px] text-slate-600');
      labelRow.append(makeElement('span', label), makeElement('span', `${Math.round(mean)}/${max}`, 'font-mono font-semibold'));
      const track = makeElement('div', undefined, 'h-1 overflow-hidden rounded-full bg-slate-200');
      const fill = makeElement('span', undefined, 'block h-full rounded-full bg-emerald-600');
      fill.style.width = `${Math.max(0, Math.min(100, (mean / max) * 100))}%`;
      track.append(fill);
      group.append(labelRow, track);
      bars.append(group);
    });
    detail.append(bars);
    panel.append(detail);
    summary.append(panel);
  }

  summary.append(makeElement('h3', 'Tinjau jawaban', 'mb-2 mt-5 text-sm font-extrabold text-slate-900'));
  const reviews = makeElement('div', undefined, 'space-y-2');
  reviews.id = 'answer-review-list';
  state.history.forEach((item, index) => {
    const review = makeElement('article', undefined, 'scroll-mt-5 rounded-xl border-2 border-slate-200 bg-white p-3.5');
    review.id = `review-${index + 1}`;
    const top = makeElement('div', undefined, 'mb-2 flex justify-between gap-3 font-mono text-[9px] text-slate-500');
    top.append(makeElement('span', `PERTANYAAN ${index + 1}`, 'font-bold'));
    if (typeof item.feedback.score === 'number') top.append(makeElement('strong', `Skor latihan ${item.feedback.score}/100`, 'font-bold text-emerald-800'));
    review.append(top);
    appendFeedbackSection(review, 'Pertanyaan', item.question);
    appendFeedbackSection(review, 'Jawabanmu', item.answer);
    if (item.feedback.feedback) appendFeedbackSection(review, 'Evaluasi AI', item.feedback.feedback);
    if (item.feedback.strengths && item.feedback.strengths.length) appendFeedbackSection(review, 'Yang sudah baik', item.feedback.strengths);
    if (item.feedback.improvements && item.feedback.improvements.length) appendFeedbackSection(review, 'Area pengembangan', item.feedback.improvements);
    if (item.feedback.reference_answer) appendFeedbackSection(review, 'Saran jawaban', item.feedback.reference_answer);
    appendSources(review, item.feedback.sources || []);
    reviews.append(review);
  });
  summary.append(reviews);

  const recommendations = [...new Set(state.history.flatMap(item => item.feedback.improvements || []).filter(Boolean))];
  if (recommendations.length) {
    const recommendationBlock = makeElement('section', undefined, 'my-4 rounded-xl border-2 border-emerald-700/20 bg-emerald-50 p-4');
    recommendationBlock.append(makeElement('h3', 'Rekomendasi latihan', 'mb-2 text-sm font-extrabold text-slate-900'));
    const list = makeElement('div', undefined, 'text-[11px] leading-6 text-slate-700');
    renderRichText(list, recommendations.map(item => `- ${item}`).join('\n'));
    recommendationBlock.append(list);
    summary.append(recommendationBlock);
  }

  const actions = makeElement('div', undefined, 'mt-5 flex flex-wrap gap-2');
  const reviewButton = makeElement('button', 'Tinjau jawaban', 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-[10px] font-bold text-slate-700 hover:bg-slate-50');
  reviewButton.type = 'button';
  reviewButton.addEventListener('click', () => $('answer-review-list').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  const practiceButton = makeElement('button', 'Latihan lagi', 'rounded-lg border border-emerald-900 border-b-4 bg-emerald-800 px-3 py-2 text-[10px] font-bold text-white hover:bg-emerald-900');
  practiceButton.type = 'button';
  practiceButton.addEventListener('click', beginSession);
  const dashboardButton = makeElement('button', 'Kembali ke ruang latihan', 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-[10px] font-bold text-slate-700 hover:bg-slate-50');
  dashboardButton.type = 'button';
  dashboardButton.addEventListener('click', resetWorkspace);
  actions.append(reviewButton, practiceButton, dashboardButton);
  summary.append(actions);
}

function resetWorkspace() {
  state.id = null;
  stopTimer();
  state.status = 'idle';
  state.number = 0;
  state.count = 0;
  state.history = [];
  state.currentQuestion = '';
  state.serverSummary = null;
  $('session-title').textContent = 'Ruang latihanmu';
  $('session-subtitle').textContent = 'Pilih pengaturan sesi, lalu mulai latihan wawancara teknis.';
  $('spec-topic').textContent = topicNames[$('topic').value];
  $('heading-topic').textContent = topicNames[$('topic').value].toUpperCase();
  $('spec-level').textContent = `${$('level').value} · Teknis`;
  state.elapsedSeconds = 0;
  updateTimerDisplay();
  $('messages').replaceChildren(welcome);
  $('answer').value = '';
  $('answer').style.height = 'auto';
  updateAnswerCount();
  setError('');
  renderControls();
}

function pauseSession() {
  if (state.status !== 'active' || state.busy) return;
  state.status = 'paused';
  stopTimer();
  renderControls();
  showToast('Sesi dijeda. Kamu bisa melanjutkan kapan saja.');
}

function endSession() {
  if (state.status !== 'active' && state.status !== 'paused') return;
  state.status = 'ended';
  stopTimer();
  renderSummary();
  renderControls();
}

async function init() {
  try {
    const response = await fetch('/api/config');
    const config = await response.json();
    state.ready = Boolean(config.ready);
    $('rag-state').textContent = state.ready ? 'ACTIVE' : 'OFFLINE';
    $('kb-state').textContent = state.ready ? 'Ready · RAG aktif' : 'Belum tersedia';
    $('config-mode').textContent = config.retrieval ? String(config.retrieval).toUpperCase() : 'Belum aktif';
    $('config-k').textContent = `Top-K: ${config.k || '—'}`;
    $('config').textContent = config.retrieval
      ? `${String(config.retrieval).toUpperCase()} · Top-K ${config.k} · ${config.chunking}`
      : 'Eksperimen retrieval belum tersedia.';
    if (!state.ready) {
      $('rag-state').textContent = 'OFFLINE';
      $('kb-state').textContent = 'Tidak siap';
      setError(config.error || 'Server belum siap. Periksa konfigurasi sebelum memulai.');
    }
  } catch (error) {
    $('config').textContent = 'Konfigurasi tidak dapat dimuat.';
    $('rag-state').textContent = 'OFFLINE';
    $('kb-state').textContent = 'Tidak tersedia';
    $('config-mode').textContent = 'Tidak tersedia';
    $('config-k').textContent = 'Top-K: —';
    $('rag-telemetry').textContent = 'OFFLINE';
    $('evaluator-telemetry').textContent = 'OFFLINE';
    setError(`Tidak dapat terhubung ke server: ${error.message}`);
  }
  renderControls();
}

$('start').addEventListener('click', startSession);
$('form').addEventListener('submit', submitAnswer);
$('answer').addEventListener('input', () => {
  $('answer').style.height = 'auto';
  $('answer').style.height = `${Math.min($('answer').scrollHeight, 150)}px`;
  $('send').disabled = state.busy || state.status !== 'active' || !$('answer').value.trim();
  updateAnswerCount();
});
$('answer').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    $('form').requestSubmit();
  }
});
$('continue').addEventListener('click', () => {
  if (state.status !== 'paused') return;
  state.status = 'active';
  startTimer();
  renderControls();
  $('answer').focus();
});
$('topic').addEventListener('change', updateConfigurationPreview);
$('level').addEventListener('change', updateConfigurationPreview);
$('count').addEventListener('change', updateConfigurationPreview);
$('session-id').addEventListener('click', async () => {
  if (!state.id) {
    showToast('ID sesi tersedia setelah wawancara dimulai.');
    return;
  }
  try {
    await navigator.clipboard.writeText(state.id);
    showToast('ID sesi disalin ke clipboard.');
  } catch {
    showToast(`ID sesi: ${state.id}`);
  }
});
$('sample-toggle').addEventListener('click', () => {
  const expanded = $('sample-toggle').getAttribute('aria-expanded') === 'true';
  $('sample-toggle').setAttribute('aria-expanded', String(!expanded));
  $('sample-question').hidden = expanded;
});
$('insert-code').addEventListener('click', () => {
  const answer = $('answer');
  const insertion = '\n```python\n\n```';
  const start = answer.selectionStart;
  const end = answer.selectionEnd;
  answer.setRangeText(insertion, start, end, 'end');
  answer.focus();
  answer.dispatchEvent(new Event('input', { bubbles: true }));
  answer.setSelectionRange(start + 10, start + 10);
});
$('hint').addEventListener('click', () => {
  if (state.status !== 'active') return;
  showToast('Petunjuk: jelaskan konsep inti, alasan memilih pendekatan tersebut, lalu beri contoh konkret.');
});
$('voice-input').addEventListener('click', () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('Input suara tidak didukung browser ini. Kamu tetap bisa mengetik jawaban.');
    return;
  }
  if (state.recognition) {
    if (state.recognition) state.recognition.stop();
    return;
  }
  const recognition = new SpeechRecognition();
  state.recognition = recognition;
  recognition.lang = 'id-ID';
  recognition.interimResults = false;
  recognition.onstart = () => {
    $('voice-indicator').classList.replace('bg-slate-300', 'bg-red-500');
    $('voice-indicator').classList.add('animate-pulse');
  };
  recognition.onresult = event => {
    const transcript = event.results[0][0].transcript;
    $('answer').value = `${$('answer').value}${$('answer').value ? ' ' : ''}${transcript}`;
    $('answer').dispatchEvent(new Event('input', { bubbles: true }));
  };
  recognition.onerror = event => showToast(`Input suara gagal: ${event.error}.`);
  recognition.onend = () => {
    $('voice-indicator').classList.remove('animate-pulse');
    $('voice-indicator').classList.replace('bg-red-500', 'bg-slate-300');
    state.recognition = null;
  };
  try {
    recognition.start();
  } catch (error) {
    showToast(`Input suara gagal dimulai: ${error.message}`);
    $('voice-indicator').classList.remove('animate-pulse');
    $('voice-indicator').classList.replace('bg-red-500', 'bg-slate-300');
    state.recognition = null;
  }
});
$('pause').addEventListener('click', pauseSession);
$('end').addEventListener('click', () => openDialog('end'));
$('restart').addEventListener('click', () => openDialog('restart'));
$('dialog-cancel').addEventListener('click', closeDialog);
$('dialog-confirm').addEventListener('click', () => {
  const action = state.dialogAction;
  closeDialog();
  if (action === 'restart') beginSession();
  if (action === 'end') endSession();
});
$('confirm-dialog').addEventListener('click', event => {
  if (event.target === $('confirm-dialog')) closeDialog();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('confirm-dialog').hidden) closeDialog();
});
$('settings-toggle').addEventListener('click', () => {
  const sidebar = $('sidebar');
  const isOpen = $('settings-toggle').getAttribute('aria-expanded') !== 'true';
  sidebar.classList.toggle('-translate-x-full', !isOpen);
  sidebar.classList.toggle('translate-x-0', isOpen);
  $('settings-toggle').setAttribute('aria-expanded', String(isOpen));
});
document.addEventListener('click', event => {
  if (window.innerWidth < 1024 && $('settings-toggle').getAttribute('aria-expanded') === 'true' &&
      !$('sidebar').contains(event.target) && !$('settings-toggle').contains(event.target)) {
    $('sidebar').classList.add('-translate-x-full');
    $('sidebar').classList.remove('translate-x-0');
    $('settings-toggle').setAttribute('aria-expanded', 'false');
  }
});

if (window.lucide) window.lucide.createIcons();
updateConfigurationPreview();
init();

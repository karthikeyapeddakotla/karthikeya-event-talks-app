/* ============================================================
   State
   ============================================================ */
let allEntries = [];
let activeFilter = 'all';
let activeEntryIndex = -1;

/* ============================================================
   Category helpers
   ============================================================ */
function catClass(cat) {
  const c = (cat || '').toLowerCase();
  if (c.includes('feature'))      return 'cat-feature';
  if (c.includes('announcement')) return 'cat-announcement';
  if (c.includes('issue'))        return 'cat-issue';
  if (c.includes('deprecat'))     return 'cat-deprecation';
  if (c.includes('changed'))      return 'cat-changed';
  return 'cat-default';
}

function catDotHtml(cat) {
  return `<span class="cat-dot"></span>`;
}

function buildTweetText(entry, section) {
  const prefix = `📦 BigQuery Update – ${entry.date}\n`;
  const catLabel = section.category ? `[${section.category}] ` : '';
  const body = section.text.slice(0, 200);
  const suffix = `\n\n🔗 ${entry.link}\n#BigQuery #GoogleCloud`;
  const full = prefix + catLabel + body + suffix;
  return full.slice(0, 280);
}

/* ============================================================
   Particle background canvas
   ============================================================ */
(function initCanvas() {
  const canvas = document.getElementById('bgCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let W, H, particles;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function createParticles() {
    particles = Array.from({ length: 60 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.5 + 0.3,
      dx: (Math.random() - 0.5) * 0.15,
      dy: (Math.random() - 0.5) * 0.15,
      alpha: Math.random() * 0.4 + 0.05,
    }));
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (const p of particles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(66,133,244,${p.alpha})`;
      ctx.fill();

      p.x += p.dx;
      p.y += p.dy;
      if (p.x < 0) p.x = W;
      if (p.x > W) p.x = 0;
      if (p.y < 0) p.y = H;
      if (p.y > H) p.y = 0;
    }
    requestAnimationFrame(draw);
  }

  resize();
  createParticles();
  draw();
  window.addEventListener('resize', () => { resize(); createParticles(); });
})();

/* ============================================================
   API
   ============================================================ */
async function loadReleaseNotes() {
  const btn    = document.getElementById('refreshBtn');
  const list   = document.getElementById('entryList');

  btn.classList.add('loading');
  btn.disabled = true;

  try {
    const res  = await fetch('/api/release-notes');
    const json = await res.json();

    if (!json.ok) throw new Error(json.error || 'Unknown error');

    allEntries = json.data.entries;
    renderEntryList(allEntries);

    const fetched = document.getElementById('fetchedAt');
    fetched.textContent = `Last fetched: ${json.data.fetched_at}`;

    showToast('Feed refreshed successfully', 'success');

    // Auto-select first entry
    if (allEntries.length > 0) selectEntry(0);

  } catch (err) {
    showToast(`Error: ${err.message}`, 'error');
    list.innerHTML = `
      <div class="error-panel">
        <div class="error-icon">⚠️</div>
        <strong>Failed to load feed</strong>
        <p>${err.message}</p>
      </div>`;
  } finally {
    btn.classList.remove('loading');
    btn.disabled = false;
  }
}

/* ============================================================
   Render sidebar entry list
   ============================================================ */
function renderEntryList(entries) {
  const list = document.getElementById('entryList');

  if (entries.length === 0) {
    list.innerHTML = `<div class="list-placeholder"><p>No releases match your search.</p></div>`;
    return;
  }

  list.innerHTML = entries.map((entry, idx) => {
    // Find original index so selection works with filtered lists
    const originalIdx = allEntries.indexOf(entry);
    const catPills = [...new Set(entry.sections.map(s => s.category))]
      .slice(0, 3)
      .map(cat => `<span class="cat-badge ${catClass(cat)}">${cat}</span>`)
      .join('');

    return `
      <div class="entry-item" id="listItem-${originalIdx}"
           onclick="selectEntry(${originalIdx})"
           role="button" tabindex="0"
           onkeydown="if(event.key==='Enter')selectEntry(${originalIdx})">
        <div class="entry-item-date">${entry.date}</div>
        <div class="entry-item-title">${entry.title}</div>
        ${catPills ? `<div class="entry-item-cats">${catPills}</div>` : ''}
      </div>`;
  }).join('');
}

/* ============================================================
   Select & display an entry
   ============================================================ */
function selectEntry(index) {
  // Deactivate previous
  if (activeEntryIndex >= 0) {
    const prev = document.getElementById(`listItem-${activeEntryIndex}`);
    if (prev) prev.classList.remove('active');
  }

  activeEntryIndex = index;
  const item = document.getElementById(`listItem-${index}`);
  if (item) item.classList.add('active');

  const entry = allEntries[index];
  if (!entry) return;

  // Hide welcome screen, show detail
  document.getElementById('welcomeScreen').style.display = 'none';
  const detail = document.getElementById('entryDetail');
  detail.style.display = 'block';

  // Header
  document.getElementById('detailDate').textContent  = entry.date;
  document.getElementById('detailTitle').textContent = entry.title;
  const link = document.getElementById('detailLink');
  link.href = entry.link;

  // Sections
  const container = document.getElementById('sectionsContainer');
  if (entry.sections.length === 0) {
    container.innerHTML = `
      <div class="section-card">
        <div class="section-body">${entry.raw_html || '<em>No content available.</em>'}</div>
      </div>`;
    return;
  }

  container.innerHTML = entry.sections.map((sec, sIdx) => {
    const cls = catClass(sec.category);
    return `
      <div class="section-card" style="animation-delay:${sIdx * 60}ms">
        <div class="section-header">
          <span class="section-category-pill ${cls}">
            ${catDotHtml(sec.category)}
            ${sec.category}
          </span>
          <div class="section-header-actions">
            <button class="btn-tweet-entry" onclick="openTweetModal(${index}, ${sIdx})" title="Tweet this update">
              <svg viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.736l7.73-8.835L1.254 2.25H8.08l4.26 5.632 5.904-5.632zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
              Post on 𝕏
            </button>
          </div>
        </div>
        <div class="section-body">${sec.html}</div>
      </div>`;
  }).join('');

  // Scroll main panel to top
  document.querySelector('.main-panel').scrollTop = 0;
}

/* ============================================================
   Filter & search
   ============================================================ */
function setFilter(filter, el) {
  activeFilter = filter;
  document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  applyFilters();
}

function filterEntries() {
  applyFilters();
}

function applyFilters() {
  const query = document.getElementById('searchInput').value.toLowerCase().trim();

  const filtered = allEntries.filter(entry => {
    // Category filter
    if (activeFilter !== 'all') {
      const hasCategory = entry.sections.some(s =>
        s.category.toLowerCase().includes(activeFilter.toLowerCase())
      );
      if (!hasCategory) return false;
    }

    // Search filter
    if (query) {
      const searchable = (entry.title + ' ' + entry.sections.map(s => s.text).join(' ')).toLowerCase();
      if (!searchable.includes(query)) return false;
    }

    return true;
  });

  renderEntryList(filtered);
}

/* ============================================================
   Tweet Modal
   ============================================================ */
let _tweetEntryIndex  = -1;
let _tweetSectionIndex = -1;

function openTweetModal(entryIdx, sectionIdx) {
  _tweetEntryIndex   = entryIdx;
  _tweetSectionIndex = sectionIdx;

  const entry   = allEntries[entryIdx];
  const section = entry.sections[sectionIdx];
  const text    = buildTweetText(entry, section);

  const textarea = document.getElementById('tweetText');
  textarea.value = text;
  updateCharCounter();

  document.getElementById('tweetModal').style.display = 'flex';
  setTimeout(() => textarea.focus(), 100);
}

function closeTweetModal() {
  document.getElementById('tweetModal').style.display = 'none';
}

function closeModal(e) {
  if (e.target === document.getElementById('tweetModal')) closeTweetModal();
}

function updateCharCounter() {
  const textarea = document.getElementById('tweetText');
  const remaining = 280 - textarea.value.length;
  const count = document.getElementById('charCount');
  count.textContent = remaining;

  // Update ring
  const fill = document.getElementById('charRingFill');
  const CIRC = 100; // approximate SVG circumference used for dasharray
  const used = textarea.value.length;
  const pct  = Math.min(used / 280, 1);
  const offset = CIRC - pct * CIRC;
  fill.style.strokeDashoffset = offset;

  // Colour
  if (remaining <= 0) {
    fill.style.stroke = '#f4212e';
    count.style.color = '#f4212e';
  } else if (remaining <= 20) {
    fill.style.stroke = '#ffd400';
    count.style.color = '#ffd400';
  } else {
    fill.style.stroke = '#1d9bf0';
    count.style.color = 'rgba(255,255,255,0.6)';
  }

  // Disable post button if over limit
  document.getElementById('tweetSendBtn').disabled = remaining < 0;
}

function openTweetURL() {
  const text = document.getElementById('tweetText').value;
  const url  = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  closeTweetModal();
  showToast('Opening X / Twitter compose window…', 'success');
}

// Live character counter
document.addEventListener('DOMContentLoaded', () => {
  const ta = document.getElementById('tweetText');
  if (ta) ta.addEventListener('input', updateCharCounter);

  // ESC to close modal
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeTweetModal();
  });
});

/* ============================================================
   Toast
   ============================================================ */
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

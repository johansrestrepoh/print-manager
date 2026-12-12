'use strict';

/* ============================================================
   Print Manager — application
   ============================================================ */

const PAPER_SIZES = {
  letter: { label: 'Carta', w: 215.9, h: 279.4 },
  a4: { label: 'A4', w: 210, h: 297 },
  legal: { label: 'Legal', w: 215.9, h: 355.6 },
  'mexico-legal': { label: 'México Legal', w: 215.9, h: 339.85 },
  'india-legal': { label: 'India Legal', w: 215, h: 345 },
  folio: { label: 'Folio', w: 215.9, h: 330.2 },
  executive: { label: 'Ejecutivo', w: 184.15, h: 266.7 },
  a5: { label: 'A5', w: 148, h: 210 },
  a6: { label: 'A6', w: 105, h: 148 },
  c5: { label: 'Sobre C5', w: 162, h: 229 },
  com10: { label: 'Sobre Com-10', w: 104.8, h: 241.3 },
  dl: { label: 'Sobre DL', w: 110, h: 220 },
  monarch: { label: 'Sobre Monarca', w: 98.4, h: 190.5 },
  photo4x6: { label: 'Foto 4 × 6"', w: 100, h: 150 },
  'photo-l': { label: 'Foto L', w: 90, h: 130 },
  'photo-2l': { label: 'Foto 2L', w: 130, h: 180 },
  indexcard: { label: 'Ficha 5 × 8"', w: 130, h: 200 },
  custom: { label: 'Personalizado', w: 210, h: 297 }
};

const DEFAULTS = Object.freeze({
  paper: 'letter',
  orientation: 'portrait',
  customW: 210,
  customH: 297,
  perPage: 1,
  total: 1,
  totalManual: false,
  repeat: false,
  fit: 'cover',
  margin: 10,
  gap: 4,
  frame: 2,
  guides: false,
  zoom: 0.7,
  zoomAuto: true
});

const MAX_TOTAL = 500;
const MIN_TOTAL = 1;
const PX_PER_MM = 96 / 25.4;

const state = {
  images: [],
  ...DEFAULTS
};

// Printed marks belong to a specific slot (sheet + position), so the
// same image can be pending on one sheet and printed on another.
const printedSlots = new Set();

const FIT_HELP = {
  cover: 'Rellenar recorta los bordes de la foto para cubrir todo el marco.',
  contain: 'Ajustar muestra la imagen completa, con espacio libre si hace falta.',
  fill: 'Estirar ocupa todo el marco sin conservar la proporción original.'
};

const el = {
  pages: document.getElementById('pages'),
  previewScroll: document.getElementById('previewScroll'),
  paperSize: document.getElementById('paperSize'),
  customSizeFields: document.getElementById('customSizeFields'),
  customW: document.getElementById('customW'),
  customH: document.getElementById('customH'),
  orientationControl: document.getElementById('orientationControl'),
  perPageControl: document.getElementById('perPageControl'),
  gridSummary: document.getElementById('gridSummary'),
  totalInput: document.getElementById('totalInput'),
  totalMinus: document.getElementById('totalMinus'),
  totalPlus: document.getElementById('totalPlus'),
  repeatSwitch: document.getElementById('repeatSwitch'),
  fitControl: document.getElementById('fitControl'),
  fitHelp: document.getElementById('fitHelp'),
  guidesSwitch: document.getElementById('guidesSwitch'),
  marginRange: document.getElementById('marginRange'),
  marginNumber: document.getElementById('marginNumber'),
  gapRange: document.getElementById('gapRange'),
  gapNumber: document.getElementById('gapNumber'),
  frameRange: document.getElementById('frameRange'),
  frameNumber: document.getElementById('frameNumber'),
  zoomRange: document.getElementById('zoomRange'),
  zoomValue: document.getElementById('zoomValue'),
  zoomOut: document.getElementById('zoomOut'),
  zoomIn: document.getElementById('zoomIn'),
  fitZoom: document.getElementById('fitZoom'),
  statPages: document.getElementById('statPages'),
  statPagesLabel: document.getElementById('statPagesLabel'),
  statImages: document.getElementById('statImages'),
  statGrid: document.getElementById('statGrid'),
  layoutWarning: document.getElementById('layoutWarning'),
  printPageStyle: document.getElementById('printPageStyle'),
  fileInput: document.getElementById('fileInput'),
  dropzone: document.getElementById('dropzone'),
  dropTitle: document.getElementById('dropTitle'),
  thumbGrid: document.getElementById('thumbGrid'),
  imageActions: document.getElementById('imageActions'),
  imagesCount: document.getElementById('imagesCount'),
  rotateAllBtn: document.getElementById('rotateAllBtn'),
  clearImagesBtn: document.getElementById('clearImagesBtn'),
  clearPrintedBtn: document.getElementById('clearPrintedBtn'),
  printedHelp: document.getElementById('printedHelp'),
  resetBtn: document.getElementById('resetBtn'),
  printBtn: document.getElementById('printBtn'),
  toast: document.getElementById('toast')
};

/* ------------------------------------------------------------
   Small helpers
   ------------------------------------------------------------ */

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundStep(value, step) {
  return Math.round(value / step) * step;
}

function mmShort(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1).replace('.', ',');
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return 'img-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
}

function makeIconButton(symbol, className, action, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.dataset.action = action;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#' + symbol + '"></use></svg>';
  return button;
}

function updateRangeFill(range) {
  if (!range) return;
  const min = Number(range.min) || 0;
  const max = Number(range.max) || 100;
  const value = Number(range.value) || 0;
  const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
  range.style.setProperty('--fill', clamp(percent, 0, 100) + '%');
}

let toastTimer = null;
function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(function () {
    el.toast.classList.remove('is-visible');
  }, 2600);
}

/* ------------------------------------------------------------
   Paper + layout maths
   ------------------------------------------------------------ */

function getPageDimensions() {
  const preset = PAPER_SIZES[state.paper] || PAPER_SIZES.a4;
  let width = state.paper === 'custom' ? state.customW : preset.w;
  let height = state.paper === 'custom' ? state.customH : preset.h;

  width = clamp(Number(width) || preset.w, 20, 2000);
  height = clamp(Number(height) || preset.h, 20, 2000);

  if (state.orientation === 'landscape') {
    const temp = width;
    width = height;
    height = temp;
  }

  return {
    w: width,
    h: height,
    label: preset.label
  };
}

function syncAutoTotal() {
  if (state.totalManual) return;
  state.total = clamp(state.images.length, MIN_TOTAL, MAX_TOTAL);
  el.totalInput.value = String(state.total);
}

function getTargetAspect() {
  const images = state.images;
  if (!images.length) return 3 / 2;

  let logSum = 0;
  let count = 0;

  for (let i = 0; i < images.length; i++) {
    const image = images[i];
    let ratio = Number(image.ratio) || 1;
    if (image.rotation % 180 !== 0) ratio = 1 / ratio;
    ratio = clamp(ratio, 0.2, 5);
    logSum += Math.log(ratio);
    count++;
  }

  return count ? Math.exp(logSum / count) : 3 / 2;
}

function computeLayout() {
  const page = getPageDimensions();
  const availableW = Math.max(1, page.w - state.margin * 2);
  const availableH = Math.max(1, page.h - state.margin * 2);
  const count = state.perPage;
  const gap = state.gap;
  const target = getTargetAspect();

  let best = null;

  for (let cols = 1; cols <= count; cols++) {
    if (count % cols !== 0) continue;
    const rows = count / cols;
    const balance = cols / rows;

    // Keep layouts reasonably balanced (from 1:2 to 2:1) so a grid
    // never becomes a single row/column unnecessarily.
    if (balance < 0.5 || balance > 2) continue;

    const cellW = (availableW - gap * (cols - 1)) / cols;
    const cellH = (availableH - gap * (rows - 1)) / rows;
    if (cellW <= 0.2 || cellH <= 0.2) continue;

    const score = Math.abs(Math.log((cellW / cellH) / target));
    if (!best || score < best.score - 1e-9) {
      best = { cols: cols, rows: rows, cellW: cellW, cellH: cellH, score: score };
    }
  }

  if (!best) {
    // Fallback for extreme paper/margin combinations: use the most
    // balanced factor pair and let the warning expose the overflow.
    const cols = Math.min(count, Math.max(1, Math.round(Math.sqrt(count))));
    const rows = Math.ceil(count / cols);
    const cellW = Math.max(0.2, (availableW - gap * (cols - 1)) / cols);
    const cellH = Math.max(0.2, (availableH - gap * (rows - 1)) / rows);
    best = { cols: cols, rows: rows, cellW: cellW, cellH: cellH, score: 0 };
  }

  const innerW = best.cellW - state.frame * 2;
  const innerH = best.cellH - state.frame * 2;
  const fits = best.cellW > 2 && best.cellH > 2 && innerW >= 1 && innerH >= 1;

  return {
    w: page.w,
    h: page.h,
    label: page.label,
    cols: best.cols,
    rows: best.rows,
    cellW: best.cellW,
    cellH: best.cellH,
    innerW: Math.max(innerW, 0.1),
    innerH: Math.max(innerH, 0.1),
    fits: fits
  };
}

function getPageCount() {
  return Math.max(1, Math.ceil(state.total / state.perPage));
}

function imageForIndex(index) {
  const images = state.images;
  if (!images.length) return null;
  if (!state.repeat && index >= images.length) return null;
  return images[index % images.length];
}

function isSlotPrinted(index) {
  return printedSlots.has(index);
}

function countPrintableSlots() {
  let count = 0;

  for (let i = 0; i < state.total; i++) {
    if (imageForIndex(i) && !isSlotPrinted(i)) count++;
  }

  return count;
}

function pageHasPrintableImage(pageIndex) {
  for (let i = 0; i < state.perPage; i++) {
    const globalIndex = pageIndex * state.perPage + i;
    if (globalIndex >= state.total) continue;
    if (imageForIndex(globalIndex) && !isSlotPrinted(globalIndex)) return true;
  }

  return false;
}

function getPrintablePageCount() {
  const pageCount = getPageCount();
  let count = 0;

  for (let p = 0; p < pageCount; p++) {
    if (pageHasPrintableImage(p)) count++;
  }

  return count;
}

/* ------------------------------------------------------------
   Page + slot rendering
   ------------------------------------------------------------ */

function buildSlot(globalIndex) {
  const slot = document.createElement('div');
  slot.className = 'slot';

  if (globalIndex >= state.total) {
    slot.classList.add('is-extra');
    return slot;
  }

  slot.classList.add('is-planned');
  const image = imageForIndex(globalIndex);
  const slotPrinted = isSlotPrinted(globalIndex);
  const inner = document.createElement('div');
  inner.className = 'slot-inner';

  if (image && slotPrinted) {
    // Keep the slot in place so the remaining images do not shift.
    slot.classList.add('is-printed-slot');
    slot.dataset.imageId = image.id;

    const printed = document.createElement('div');
    printed.className = 'slot-printed';
    printed.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg><span>Ya impresa</span>';
    inner.appendChild(printed);
  } else if (image) {
    slot.classList.add('has-image');
    slot.dataset.imageId = image.id;

    const rotation = image.rotation % 360;
    if (rotation) slot.classList.add('rot-' + rotation);

    const wrap = document.createElement('div');
    wrap.className = 'photo-wrap';

    const img = document.createElement('img');
    img.className = 'photo';
    img.src = image.url;
    img.alt = 'Imagen ' + (state.images.indexOf(image) + 1);
    img.draggable = false;
    img.decoding = 'async';

    wrap.appendChild(img);
    inner.appendChild(wrap);
  } else {
    const empty = document.createElement('div');
    empty.className = 'slot-empty';
    empty.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-image"></use></svg>';
    inner.appendChild(empty);
  }

  const size = document.createElement('div');
  size.className = 'slot-size';
  size.textContent = '';

  const guides = document.createElement('div');
  guides.className = 'slot-guides';
  guides.setAttribute('aria-hidden', 'true');
  ['tl', 'tr', 'bl', 'br'].forEach(function (corner) {
    const mark = document.createElement('span');
    mark.className = 'guide guide-' + corner;
    guides.appendChild(mark);
  });

  if (image) {
    const pageNumber = Math.floor(globalIndex / state.perPage) + 1;
    const positionNumber = (globalIndex % state.perPage) + 1;
    const where = 'la hoja ' + pageNumber + ', posición ' + positionNumber;

    const mark = document.createElement('button');
    mark.type = 'button';
    mark.className = 'slot-mark';
    mark.dataset.slotMark = String(globalIndex);
    mark.setAttribute('aria-pressed', String(slotPrinted));
    mark.setAttribute(
      'aria-label',
      slotPrinted
        ? 'Marcar la imagen de ' + where + ' como pendiente'
        : 'Marcar la imagen de ' + where + ' como impresa'
    );
    mark.title = slotPrinted
      ? 'Marcar la imagen de ' + where + ' como pendiente'
      : 'Marcar la imagen de ' + where + ' como impresa';
    mark.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>';
    slot.appendChild(mark);
  }

  slot.appendChild(inner);
  slot.appendChild(size);
  slot.appendChild(guides);
  return slot;
}

function buildPages() {
  const pageCount = getPageCount();
  const page = getPageDimensions();
  const orientation = state.orientation === 'portrait' ? 'Vertical' : 'Horizontal';
  const fragment = document.createDocumentFragment();
  const cards = [];

  for (let p = 0; p < pageCount; p++) {
    const card = document.createElement('div');
    card.className = 'page-card';
    card.classList.toggle(
      'is-all-printed',
      state.images.length > 0 && !pageHasPrintableImage(p)
    );

    const label = document.createElement('div');
    label.className = 'page-label';

    const left = document.createElement('span');
    left.innerHTML = '<strong>Hoja ' + (p + 1) + '</strong> de ' + pageCount;

    const right = document.createElement('span');
    right.className = 'page-label-right';
    right.textContent = page.label + ' · ' + orientation;

    label.appendChild(left);
    label.appendChild(right);

    const sheet = document.createElement('div');
    sheet.className = 'page-sheet';

    for (let i = 0; i < state.perPage; i++) {
      sheet.appendChild(buildSlot(p * state.perPage + i));
    }

    card.appendChild(label);
    card.appendChild(sheet);
    cards.push(card);
  }

  // In print, sheets with nothing pending are skipped. Page breaks are
  // added only between the sheets that will actually print so a skipped
  // first sheet does not produce a leading blank page.
  const visibleCards = cards.filter(function (card) {
    return !card.classList.contains('is-all-printed');
  });

  visibleCards.forEach(function (card, index) {
    if (index > 0) card.classList.add('is-break');
  });

  if (visibleCards.length) {
    visibleCards[visibleCards.length - 1].classList.add('is-last-print');
  }

  cards.forEach(function (card) {
    fragment.appendChild(card);
  });

  el.pages.replaceChildren(fragment);
}

function updatePrintStyle(layout) {
  el.printPageStyle.textContent =
    '@page { size: ' + layout.w + 'mm ' + layout.h + 'mm; margin: 0; }';
}

function applyLayout() {
  const layout = computeLayout();
  const pageCount = getPageCount();
  const frame = state.frame + 'mm';

  el.pages.dataset.fit = state.fit;
  el.pages.classList.toggle('show-guides', state.guides);

  const sheets = el.pages.querySelectorAll('.page-sheet');
  const columns = 'repeat(' + layout.cols + ', minmax(0, 1fr))';
  const rows = 'repeat(' + layout.rows + ', minmax(0, 1fr))';
  const dense = layout.innerW < 16 || layout.innerH < 11;

  sheets.forEach(function (sheet) {
    // The card keeps the sheet width so the counter-scaled page label
    // wraps inside the sheet instead of widening the whole page card.
    if (sheet.parentElement) sheet.parentElement.style.width = layout.w + 'mm';
    sheet.style.width = layout.w + 'mm';
    sheet.style.height = layout.h + 'mm';
    sheet.style.padding = state.margin + 'mm';
    sheet.style.gap = state.gap + 'mm';
    sheet.style.gridTemplateColumns = columns;
    sheet.style.gridTemplateRows = rows;
    sheet.style.setProperty('--frame-in', frame);
    sheet.style.setProperty('--inner-w', layout.innerW + 'mm');
    sheet.style.setProperty('--inner-h', layout.innerH + 'mm');
    sheet.classList.toggle('is-dense', dense);
  });

  const sizeText = mmShort(layout.innerW) + ' × ' + mmShort(layout.innerH) + ' mm';

  sheets.forEach(function (sheet) {
    sheet.querySelectorAll('.slot-size').forEach(function (node) {
      node.textContent = sizeText;
      node.classList.toggle('is-hidden', !layout.fits);
    });
  });

  const printablePages = state.images.length ? getPrintablePageCount() : pageCount;
  const printableImages = state.images.length ? countPrintableSlots() : state.total;

  el.gridSummary.textContent = layout.cols + ' × ' + layout.rows;
  el.statGrid.textContent = layout.cols + ' × ' + layout.rows;
  el.statPages.textContent = String(printablePages);
  el.statPagesLabel.textContent = printablePages === 1 ? 'hoja' : 'hojas';
  el.statImages.textContent = String(printableImages);
  el.layoutWarning.hidden = layout.fits;
  el.layoutWarning.title = layout.fits
    ? ''
    : 'Reduce el margen, el espacio entre imágenes o el marco interior.';

  const orientation = state.orientation === 'portrait' ? 'Vertical' : 'Horizontal';
  el.pages.querySelectorAll('.page-label-right').forEach(function (node) {
    node.textContent = layout.label + ' · ' + orientation;
  });

  updatePrintStyle(layout);
  applyZoom();
}

function refreshSlotRotations() {
  const slots = el.pages.querySelectorAll('.slot.has-image');

  slots.forEach(function (slot) {
    const image = state.images.find(function (item) {
      return item.id === slot.dataset.imageId;
    });
    if (!image) return;

    slot.classList.remove('rot-90', 'rot-180', 'rot-270');
    const rotation = image.rotation % 360;
    if (rotation) slot.classList.add('rot-' + rotation);
  });
}

/* ------------------------------------------------------------
   Zoom
   ------------------------------------------------------------ */

function applyZoom() {
  const percent = Math.round(state.zoom * 100);
  el.pages.style.zoom = String(state.zoom);
  // Keep preview annotations at a constant screen size: CSS `zoom`
  // scales everything, so the labels counter-scale with the inverse.
  el.pages.style.setProperty('--inv-zoom', String(1 / state.zoom));
  el.zoomRange.value = String(percent);
  el.zoomValue.textContent = percent + '%';
  updateRangeFill(el.zoomRange);
  fitPreviewLabels();
}

// Counter-scaled labels stay readable at any zoom, but in very small
// cells they would overlap. Hide only the in-cell annotations that no
// longer fit; the page labels and the sidebar keep the information.
function fitPreviewLabels() {
  function hideWhenCramped(node, host) {
    if (!host) return;
    // Measure the natural size even if the label was hidden last time.
    node.classList.remove('is-cramped');
    const label = node.getBoundingClientRect();
    const cell = host.getBoundingClientRect();
    const cramped = label.width > cell.width - 4 || label.height > cell.height - 4;
    node.classList.toggle('is-cramped', cramped);
  }

  el.pages.querySelectorAll('.slot-size').forEach(function (node) {
    hideWhenCramped(node, node.closest('.slot'));
  });

  el.pages.querySelectorAll('.slot-printed span').forEach(function (node) {
    hideWhenCramped(node, node.closest('.slot'));
  });
}

function setZoom(percent, automatic) {
  state.zoom = clamp(Number(percent) / 100, 0.25, 1.5);
  state.zoomAuto = Boolean(automatic);
  applyZoom();
}

function fitToWindow(automatic) {
  const layout = computeLayout();
  // Subtract the real padding instead of a fixed guess so the fit is the
  // same on desktop, tablet and the tighter mobile preview.
  const scrollStyle = window.getComputedStyle(el.previewScroll);
  const padX =
    (parseFloat(scrollStyle.paddingLeft) || 0) +
    (parseFloat(scrollStyle.paddingRight) || 0) +
    8;
  const padY =
    (parseFloat(scrollStyle.paddingTop) || 0) +
    (parseFloat(scrollStyle.paddingBottom) || 0) +
    16;
  const availableW = Math.max(120, el.previewScroll.clientWidth - padX);
  const availableH = Math.max(120, el.previewScroll.clientHeight - padY);
  const pageW = layout.w * PX_PER_MM;
  const pageH = layout.h * PX_PER_MM;
  const scale = Math.min(availableW / pageW, availableH / pageH, 1.5);
  const percent = Math.floor(clamp(scale, 0.25, 1.5) * 100 / 5) * 5;

  state.zoom = percent / 100;
  state.zoomAuto = automatic !== false;
  applyZoom();
}

/* ------------------------------------------------------------
   Image thumbnails
   ------------------------------------------------------------ */

function countImageSlots() {
  let count = 0;

  for (let i = 0; i < state.total; i++) {
    if (imageForIndex(i)) count++;
  }

  return count;
}

function syncPrintedControls() {
  const marked = printedSlots.size;

  el.clearPrintedBtn.hidden = marked === 0;
  el.imagesCount.title = marked
    ? marked + ' de ' + countImageSlots() + ' imágenes marcadas como impresas'
    : '';
}

function renderThumbs() {
  const hasImages = state.images.length > 0;

  el.thumbGrid.hidden = !hasImages;
  el.imageActions.hidden = !hasImages;
  el.printedHelp.hidden = !hasImages;
  el.imagesCount.textContent = String(state.images.length);
  syncPrintedControls();
  el.dropzone.classList.toggle('is-compact', hasImages);
  el.dropTitle.textContent = hasImages
    ? 'Añadir más imágenes'
    : 'Arrastra tus imágenes aquí';

  if (!hasImages) {
    el.thumbGrid.replaceChildren();
    return;
  }

  const fragment = document.createDocumentFragment();

  state.images.forEach(function (image, index) {
    const thumb = document.createElement('div');
    thumb.className = 'thumb';
    thumb.dataset.id = image.id;
    thumb.title = image.name || 'Imagen ' + (index + 1);

    const preview = document.createElement('img');
    preview.src = image.url;
    preview.alt = 'Imagen ' + (index + 1);
    preview.draggable = false;

    const number = document.createElement('span');
    number.className = 'thumb-num';
    number.textContent = String(index + 1);

    const tools = document.createElement('div');
    tools.className = 'thumb-tools';

    tools.appendChild(
      makeIconButton('i-rotate-left', 'thumb-tool', 'rotate-left', 'Girar a la izquierda')
    );
    tools.appendChild(
      makeIconButton('i-rotate-right', 'thumb-tool', 'rotate-right', 'Girar a la derecha')
    );
    tools.appendChild(
      makeIconButton(
        'i-trash',
        'thumb-tool thumb-remove',
        'delete',
        'Eliminar imagen ' + (index + 1)
      )
    );

    thumb.appendChild(preview);
    thumb.appendChild(number);

    if (image.rotation % 360 !== 0) {
      const rotation = document.createElement('span');
      rotation.className = 'thumb-rot';
      rotation.textContent = (image.rotation % 360) + '°';
      rotation.title = 'Imagen girada ' + (image.rotation % 360) + '°';
      thumb.appendChild(rotation);
    }

    thumb.appendChild(tools);

    fragment.appendChild(thumb);
  });

  el.thumbGrid.replaceChildren(fragment);
}

/* ------------------------------------------------------------
   Image file handling
   ------------------------------------------------------------ */

function loadImageFile(file) {
  return new Promise(function (resolve) {
    const url = URL.createObjectURL(file);
    const probe = new Image();

    function fail() {
      URL.revokeObjectURL(url);
      resolve(null);
    }

    probe.onload = function () {
      const ratio = probe.naturalWidth && probe.naturalHeight
        ? probe.naturalWidth / probe.naturalHeight
        : 1;

      resolve({
        id: createId(),
        name: file.name || 'Imagen',
        url: url,
        ratio: ratio || 1,
        rotation: 0
      });
    };

    probe.onerror = fail;
    probe.src = url;
  });
}

async function addFiles(fileList) {
  const files = Array.from(fileList || []).filter(function (file) {
    return file && file.type && file.type.indexOf('image/') === 0;
  });

  if (!files.length) {
    toast('Selecciona archivos de imagen válidos.');
    return;
  }

  toast(files.length === 1 ? 'Cargando imagen…' : 'Cargando ' + files.length + ' imágenes…');

  const results = await Promise.all(files.map(loadImageFile));
  const loaded = results.filter(Boolean);

  if (!loaded.length) {
    toast('No se pudieron cargar las imágenes.');
    return;
  }

  state.images.push.apply(state.images, loaded);
  syncAutoTotal();

  renderThumbs();
  buildPages();
  applyLayout();
  toast(
    loaded.length === 1
      ? 'Imagen añadida.'
      : loaded.length + ' imágenes añadidas.'
  );
}

function removeImage(id) {
  const index = state.images.findIndex(function (image) {
    return image.id === id;
  });
  if (index === -1) return;

  const removed = state.images.splice(index, 1)[0];
  URL.revokeObjectURL(removed.url);
  printedSlots.clear();
  syncAutoTotal();

  renderThumbs();
  buildPages();
  applyLayout();
}

function rotateImage(id, delta) {
  const image = state.images.find(function (item) {
    return item.id === id;
  });
  if (!image) return;

  image.rotation = (image.rotation + delta + 360) % 360;
  renderThumbs();
  refreshSlotRotations();
  applyLayout();
}

function rotateAllImages() {
  state.images.forEach(function (image) {
    image.rotation = (image.rotation + 90) % 360;
  });
  renderThumbs();
  refreshSlotRotations();
  applyLayout();
  toast('Todas las imágenes giradas 90°.');
}

function toggleSlotPrinted(index) {
  if (index < 0 || index >= state.total || !imageForIndex(index)) return;

  if (printedSlots.has(index)) {
    printedSlots.delete(index);
  } else {
    printedSlots.add(index);
  }

  buildPages();
  applyLayout();
  syncPrintedControls();

  const page = Math.floor(index / state.perPage) + 1;
  const position = (index % state.perPage) + 1;
  const where = 'la hoja ' + page + ', posición ' + position;
  toast(
    printedSlots.has(index)
      ? 'Imagen de ' + where + ' marcada como impresa.'
      : 'Imagen de ' + where + ' marcada como pendiente.'
  );
}

function clearPrintedMarks() {
  if (!printedSlots.size) return;

  printedSlots.clear();
  buildPages();
  applyLayout();
  syncPrintedControls();
  toast('Marcas de impresión eliminadas.');
}

function clearAllImages() {
  if (!state.images.length) return;
  if (!window.confirm('¿Eliminar todas las imágenes cargadas?')) return;

  state.images.forEach(function (image) {
    URL.revokeObjectURL(image.url);
  });

  state.images = [];
  printedSlots.clear();
  state.totalManual = false;
  state.total = 1;
  el.totalInput.value = '1';

  renderThumbs();
  buildPages();
  applyLayout();
  toast('Todas las imágenes fueron eliminadas.');
}

/* ------------------------------------------------------------
   Control syncing
   ------------------------------------------------------------ */

function setActive(container, attribute, value) {
  container.querySelectorAll('[' + attribute + ']').forEach(function (button) {
    const active = button.getAttribute(attribute) === String(value);
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function setTotal(value, manual) {
  state.total = clamp(Math.round(Number(value) || MIN_TOTAL), MIN_TOTAL, MAX_TOTAL);
  if (manual) state.totalManual = true;
  el.totalInput.value = String(state.total);

  printedSlots.forEach(function (index) {
    if (index >= state.total) printedSlots.delete(index);
  });

  buildPages();
  applyLayout();
  syncPrintedControls();
}

function setFit(fit) {
  state.fit = fit;
  setActive(el.fitControl, 'data-fit', fit);
  el.fitHelp.textContent = FIT_HELP[fit] || FIT_HELP.cover;
  el.pages.dataset.fit = fit;
}

function setGuides(enabled) {
  state.guides = Boolean(enabled);
  el.guidesSwitch.setAttribute('aria-checked', String(state.guides));
  el.pages.classList.toggle('show-guides', state.guides);
}

function setRepeat(enabled) {
  state.repeat = Boolean(enabled);
  el.repeatSwitch.setAttribute('aria-checked', String(state.repeat));
  printedSlots.clear();
  buildPages();
  applyLayout();
  syncPrintedControls();
}

function syncControls() {
  el.paperSize.value = state.paper;
  el.customSizeFields.hidden = state.paper !== 'custom';
  el.customW.value = String(state.customW);
  el.customH.value = String(state.customH);

  setActive(el.orientationControl, 'data-orientation', state.orientation);
  setActive(el.perPageControl, 'data-count', state.perPage);
  setActive(el.fitControl, 'data-fit', state.fit);
  el.fitHelp.textContent = FIT_HELP[state.fit] || FIT_HELP.cover;

  el.totalInput.value = String(state.total);
  el.repeatSwitch.setAttribute('aria-checked', String(state.repeat));
  el.guidesSwitch.setAttribute('aria-checked', String(state.guides));
  el.pages.dataset.fit = state.fit;
  el.pages.classList.toggle('show-guides', state.guides);

  const rangePairs = [
    [el.marginRange, state.margin],
    [el.gapRange, state.gap],
    [el.frameRange, state.frame]
  ];

  rangePairs.forEach(function (pair) {
    pair[0].value = String(pair[1]);
    updateRangeFill(pair[0]);
  });

  el.marginNumber.value = String(state.margin);
  el.gapNumber.value = String(state.gap);
  el.frameNumber.value = String(state.frame);

  applyZoom();
}

/* ------------------------------------------------------------
   Range controls
   ------------------------------------------------------------ */

const RANGE_BINDINGS = [
  { key: 'margin', range: el.marginRange, number: el.marginNumber, min: 0, max: 10, step: 0.5 },
  { key: 'gap', range: el.gapRange, number: el.gapNumber, min: 0, max: 10, step: 0.5 },
  { key: 'frame', range: el.frameRange, number: el.frameNumber, min: 0, max: 10, step: 0.5 }
];

function commitRange(binding, raw) {
  let value = Number(raw);
  if (!Number.isFinite(value)) return;

  value = clamp(roundStep(value, binding.step), binding.min, binding.max);
  state[binding.key] = value;
  binding.range.value = String(value);
  binding.number.value = String(value);
  updateRangeFill(binding.range);
  applyLayout();
}

function bindRangeControl(binding) {
  binding.range.addEventListener('input', function (event) {
    commitRange(binding, event.target.value);
  });

  binding.number.addEventListener('input', function (event) {
    if (event.target.value === '') return;
    commitRange(binding, event.target.value);
  });

  binding.number.addEventListener('blur', function (event) {
    if (event.target.value === '') {
      event.target.value = String(state[binding.key]);
    }
  });
}

/* ------------------------------------------------------------
   Actions
   ------------------------------------------------------------ */

function resetSettings() {
  Object.assign(state, DEFAULTS);
  printedSlots.clear();
  state.totalManual = false;
  syncAutoTotal();

  syncControls();
  renderThumbs();
  buildPages();
  applyLayout();

  requestAnimationFrame(function () {
    fitToWindow(true);
  });

  toast('Ajustes restablecidos.');
}

function printNow() {
  if (!state.images.length) {
    toast('Añade al menos una imagen antes de imprimir.');
    return;
  }

  if (!countPrintableSlots()) {
    toast('No hay imágenes pendientes por imprimir. Desmarca alguna o aumenta el total.');
    return;
  }

  applyLayout();

  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }

  window.setTimeout(function () {
    window.print();
  }, 80);
}

/* ------------------------------------------------------------
   Event bindings
   ------------------------------------------------------------ */

RANGE_BINDINGS.forEach(bindRangeControl);

el.fileInput.addEventListener('change', function () {
  const files = Array.from(this.files || []);
  this.value = '';
  addFiles(files);
});

el.dropzone.addEventListener('keydown', function (event) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    el.fileInput.click();
  }
});

el.thumbGrid.addEventListener('click', function (event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const thumb = button.closest('.thumb');
  if (!thumb) return;

  const id = thumb.dataset.id;
  const action = button.dataset.action;

  if (action === 'delete') {
    removeImage(id);
  } else if (action === 'rotate-left') {
    rotateImage(id, -90);
  } else if (action === 'rotate-right') {
    rotateImage(id, 90);
  }
});

el.pages.addEventListener('click', function (event) {
  const mark = event.target.closest('[data-slot-mark]');
  if (!mark) return;

  event.preventDefault();
  toggleSlotPrinted(Number(mark.dataset.slotMark));
});

el.rotateAllBtn.addEventListener('click', rotateAllImages);
el.clearImagesBtn.addEventListener('click', clearAllImages);
el.clearPrintedBtn.addEventListener('click', clearPrintedMarks);

el.paperSize.addEventListener('change', function () {
  state.paper = this.value;
  el.customSizeFields.hidden = state.paper !== 'custom';
  applyLayout();
  if (state.zoomAuto) {
    requestAnimationFrame(function () {
      fitToWindow(true);
    });
  }
});

function commitCustomSize() {
  const width = Number(el.customW.value);
  const height = Number(el.customH.value);

  if (!(width >= 20 && width <= 2000) || !(height >= 20 && height <= 2000)) return;

  state.customW = width;
  state.customH = height;
  applyLayout();

  if (state.zoomAuto) {
    requestAnimationFrame(function () {
      fitToWindow(true);
    });
  }
}

el.customW.addEventListener('input', commitCustomSize);
el.customH.addEventListener('input', commitCustomSize);

[el.customW, el.customH].forEach(function (input) {
  input.addEventListener('change', function () {
    const fallback = input === el.customW ? state.customW : state.customH;
    const value = Number(input.value);
    if (!(value >= 20 && value <= 2000)) {
      input.value = String(fallback);
    }
    commitCustomSize();
  });
});

el.orientationControl.addEventListener('click', function (event) {
  const button = event.target.closest('[data-orientation]');
  if (!button) return;

  state.orientation = button.dataset.orientation;
  setActive(el.orientationControl, 'data-orientation', state.orientation);
  applyLayout();

  if (state.zoomAuto) {
    requestAnimationFrame(function () {
      fitToWindow(true);
    });
  }
});

el.perPageControl.addEventListener('click', function (event) {
  const button = event.target.closest('[data-count]');
  if (!button) return;

  state.perPage = Number(button.dataset.count);
  setActive(el.perPageControl, 'data-count', state.perPage);
  printedSlots.clear();
  buildPages();
  applyLayout();
  syncPrintedControls();
});

let totalInputTimer = null;

el.totalInput.addEventListener('input', function () {
  if (this.value === '') return;
  const input = this;
  window.clearTimeout(totalInputTimer);
  totalInputTimer = window.setTimeout(function () {
    setTotal(input.value, true);
  }, 180);
});

el.totalInput.addEventListener('change', function () {
  window.clearTimeout(totalInputTimer);
  setTotal(this.value, true);
});

el.totalInput.addEventListener('keydown', function (event) {
  if (event.key === 'Enter') {
    event.preventDefault();
    this.blur();
  }
});

el.totalMinus.addEventListener('click', function () {
  setTotal(state.total - 1, true);
});

el.totalPlus.addEventListener('click', function () {
  setTotal(state.total + 1, true);
});

el.repeatSwitch.addEventListener('click', function () {
  setRepeat(this.getAttribute('aria-checked') !== 'true');
});

el.fitControl.addEventListener('click', function (event) {
  const button = event.target.closest('[data-fit]');
  if (!button) return;
  setFit(button.dataset.fit);
});

el.guidesSwitch.addEventListener('click', function () {
  setGuides(this.getAttribute('aria-checked') !== 'true');
});

el.zoomRange.addEventListener('input', function () {
  setZoom(Number(this.value), false);
});

el.zoomOut.addEventListener('click', function () {
  setZoom(Math.round(state.zoom * 100) - 5, false);
});

el.zoomIn.addEventListener('click', function () {
  setZoom(Math.round(state.zoom * 100) + 5, false);
});

el.fitZoom.addEventListener('click', function () {
  fitToWindow(true);
});

el.resetBtn.addEventListener('click', resetSettings);
el.printBtn.addEventListener('click', printNow);

window.addEventListener('keydown', function (event) {
  if ((event.metaKey || event.ctrlKey) && String(event.key).toLowerCase() === 'p') {
    event.preventDefault();
    printNow();
  }
});

let resizeTimer = null;
window.addEventListener('resize', function () {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(function () {
    if (state.zoomAuto) fitToWindow(true);
  }, 140);
});

/* ------------------------------------------------------------
   Drag & drop
   ------------------------------------------------------------ */

let dragDepth = 0;

function hasFiles(event) {
  if (!event.dataTransfer) return false;
  const types = Array.from(event.dataTransfer.types || []);
  return types.indexOf('Files') !== -1;
}

function clearDropState() {
  dragDepth = 0;
  el.dropzone.classList.remove('is-over');
}

el.dropzone.addEventListener('dragenter', function (event) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth++;
  el.dropzone.classList.add('is-over');
});

el.dropzone.addEventListener('dragover', function (event) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  el.dropzone.classList.add('is-over');
});

el.dropzone.addEventListener('dragleave', function () {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) el.dropzone.classList.remove('is-over');
});

el.dropzone.addEventListener('drop', function (event) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  const files = event.dataTransfer ? event.dataTransfer.files : null;
  clearDropState();
  addFiles(files);
});

// Dropping files outside the dropzone must not open them in the browser.
document.addEventListener('dragover', function (event) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  if (!el.dropzone.contains(event.target) && event.dataTransfer) {
    event.dataTransfer.dropEffect = 'none';
  }
});

document.addEventListener('drop', function (event) {
  if (hasFiles(event)) event.preventDefault();
});

window.addEventListener('blur', clearDropState);
window.addEventListener('dragend', clearDropState);

/* ------------------------------------------------------------
   Initial render
   ------------------------------------------------------------ */

syncControls();
renderThumbs();
buildPages();
applyLayout();

requestAnimationFrame(function () {
  fitToWindow(true);
});

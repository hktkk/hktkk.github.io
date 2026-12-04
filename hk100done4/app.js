import { peaks } from './peaks.js';

const $ = (id) => document.getElementById(id);
const formatId = (id) => String(id).padStart(3, '0');
const storagePrefix = 'hk100done4:completed:';
const completed = new Set();
const records = new Map();
let filter = 'all';
let selected = peaks[0];
let visible = peaks;
let map;
let groups;
let highlighted;

function loadProgress() {
  try {
    for (const peak of peaks) {
      const value = localStorage.getItem(storagePrefix + peak.id);
      if (value === '1') completed.add(peak.id);
      else completed.delete(peak.id);
    }
  } catch {
    storageUnavailable();
  }
}

function storageUnavailable() {
  $('storage-note').textContent = '瀏覽器未能儲存紀錄，本次變更只在此頁保留。';
}

function setCompleted(id, checked) {
  if (checked) completed.add(id);
  else completed.delete(id);
  try {
    if (checked) localStorage.setItem(storagePrefix + id, '1');
    else localStorage.removeItem(storagePrefix + id);
  } catch {
    storageUnavailable();
  }
  refresh();
}

function buildTable() {
  const fragment = document.createDocumentFragment();
  for (const p of peaks) {
    // All inserted text comes from the bundled, fixed event roster.
    const row = document.createElement('tr');
    row.innerHTML = `<td><label class="check-label"><input type="checkbox" aria-label="標記${p.name}已完成"></label></td>
      <td>${formatId(p.id)}</td><td><button type="button" class="peak-name">${p.name}</button></td>
      <td>${p.height} <small>m</small></td>`;
    const check = row.querySelector('input');
    const button = row.querySelector('.peak-name');
    check.addEventListener('change', () => setCompleted(p.id, check.checked));
    button.addEventListener('click', () => selectPeak(p, true));
    records.set(p.id, { row, check, button });
    fragment.append(row);
  }
  $('rows').append(fragment);
}

function pin(id, active = false) {
  const size = active ? 36 : 30;
  return L.divIcon({
    className: 'pin-icon',
    html: `<span class="pin${active ? ' selected' : ''}"><span>${formatId(id)}</span></span>`,
    iconSize: [size, size], iconAnchor: [size / 2, size + 4]
  });
}

function createMarker(p, active) {
  const marker = L.marker([p.lat, p.lng], {
    icon: pin(p.id, active), title: p.name, alt: p.name,
    zIndexOffset: active ? 1000 : 0
  }).bindTooltip(p.name, { direction: 'top', offset: [0, -33] });
  marker.on('click', () => selectPeak(p, false));
  return marker;
}

function initMap() {
  map = L.map('map', {
    minZoom: 9, maxZoom: 18, zoomSnap: .25, zoomDelta: 1,
    maxBounds: [[21.96, 113.54], [22.77, 114.71]], maxBoundsViscosity: .9,
    scrollWheelZoom: false, zoomControl: false
  });
  map.attributionControl.setPrefix(false);
  L.control.zoom({ position: 'topleft', zoomInTitle: '放大', zoomOutTitle: '縮小' }).addTo(map);
  const api = 'https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/';
  const tiles = { minNativeZoom: 10, maxZoom: 18, updateWhenIdle: true };
  const attribution = '<a href="https://www.landsd.gov.hk/tc/" target="_blank" rel="noopener"><img class="landsd-logo" src="./vendor/landsd.jpg" alt="">地圖由地政總署提供</a> · <a href="https://static.csdi.gov.hk/csdi-webpage/doc/TNC" target="_blank" rel="noopener">CSDI 使用條款</a>';
  const base = L.tileLayer(api + 'basemap/WGS84/{z}/{x}/{y}.png', { ...tiles, attribution }).addTo(map);
  base.on('tileerror', () => {
    $('tile-status').hidden = false;
  });
  base.on('load', () => {
    const loaded = Array.from(base.getContainer().querySelectorAll('img')).some(img => img.naturalWidth > 0);
    $('tile-status').hidden = loaded;
  });
  L.tileLayer(api + 'label/hk/tc/WGS84/{z}/{x}/{y}.png', tiles).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
  groups = L.markerClusterGroup({
    maxClusterRadius: 29, showCoverageOnHover: false, animate: false,
    iconCreateFunction(group) {
      const count = group.getChildCount();
      return L.divIcon({
        className: 'cluster-icon', iconSize: [38, 38],
        html: `<span class="cluster" aria-label="${count} 座山峰"><span>${count}<small>峰</small></span></span>`
      });
    }
  }).addTo(map);
  for (const p of peaks) records.get(p.id).marker = createMarker(p, false);
  fitPeaks(peaks);
  new ResizeObserver(() => map.invalidateSize()).observe($('map'));
}

function fitPeaks(list) {
  if (!map || !list.length) return;
  map.fitBounds(list.map(p => [p.lat, p.lng]), {
    paddingTopLeft: [30, 40], paddingBottomRight: [30, 24], maxZoom: 15, animate: false
  });
}

function showDetail() {
  if (!selected) {
    $('detail').innerHTML = visible.length
      ? '<div class="detail-line"><h3>山峰全覽</h3><span class="facts">按山名或地圖標記查看打卡位置</span></div>'
      : '<div class="detail-line"><h3>沒有符合條件的山峰</h3></div>';
    return;
  }
  const p = selected;
  $('detail').innerHTML = `<div class="detail-line"><h3>${p.name}</h3>
    <span class="facts">編號 ${formatId(p.id)} · ${p.zone} · ${p.height} m · ${p.score} 分</span></div>
    <p>建議打卡位置：${p.checkpoint}　<span class="coords">GPX　${p.lat.toFixed(6)}° N, ${p.lng.toFixed(6)}° E</span></p>
    ${p.note ? `<p class="note">${p.note}</p>` : ''}`;
}

function drawSelection() {
  for (const p of peaks) {
    const { row, button } = records.get(p.id);
    const active = selected?.id === p.id;
    row.classList.toggle('is-selected', active);
    if (active) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  showDetail();
}

function showMarkers() {
  if (!map) return;
  if (highlighted) highlighted.remove();
  highlighted = null;
  groups.clearLayers();
  groups.addLayers(visible.filter(p => p !== selected).map(p => records.get(p.id).marker));
  if (selected) highlighted = createMarker(selected, true).addTo(map);
}

function selectPeak(p, fromList) {
  selected = p;
  drawSelection();
  showMarkers();
  if (map) map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15), { animate: false });
  if (fromList && window.matchMedia('(max-width: 740px)').matches) {
    $('map-title').focus({ preventScroll: true });
    $('map-title').scrollIntoView({ block: 'start' });
  } else if (!fromList) {
    const scroller = $('table-scroll');
    const row = records.get(p.id).row;
    const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop += offset - scroller.clientHeight / 2 + row.offsetHeight / 2;
  }
}

function refresh(refit = false) {
  const term = $('query').value.trim();
  visible = peaks.filter(p => {
    const { row, check } = records.get(p.id);
    check.checked = completed.has(p.id);
    const matchesStatus = filter === 'all' || (filter === 'done') === check.checked;
    const matchesTerm = [p.name, p.alias, p.zone, formatId(p.id)].some(v => v?.includes(term));
    row.hidden = !(matchesStatus && matchesTerm);
    return !row.hidden;
  });
  if (!visible.includes(selected)) selected = null;
  $('total-done').textContent = completed.size;
  $('progress').value = completed.size;
  $('empty').hidden = visible.length > 0;
  $('overview').disabled = !visible.length || !map;
  $('results').textContent = visible.length === peaks.length ? '共 100 座山峰' : `顯示 ${visible.length} / 100 座山峰`;
  drawSelection();
  showMarkers();
  if (refit) {
    $('table-scroll').scrollTop = 0;
    fitPeaks(visible);
  }
}

buildTable();
loadProgress();
try {
  initMap();
} catch (error) {
  console.error('地圖啟動失敗', error);
  map = null;
  $('tile-status').textContent = '地圖未能載入，仍可點選山名查看座標。';
  $('tile-status').hidden = false;
}
refresh();
$('query').addEventListener('input', () => refresh(true));
document.querySelector('.filters').addEventListener('click', event => {
  const button = event.target.closest('button[data-filter]');
  if (!button) return;
  filter = button.dataset.filter;
  for (const b of button.parentElement.children) b.setAttribute('aria-pressed', String(b === button));
  refresh(true);
});
$('overview').addEventListener('click', () => {
  selected = null;
  refresh();
  fitPeaks(visible);
});
window.addEventListener('storage', event => {
  if (event.key === null || event.key.startsWith(storagePrefix)) {
    loadProgress();
    refresh();
  }
});

'use strict';

// ---------- Состояние ----------
let allRows = [];         // все строки из CSV
let filteredRows = [];    // результат отбора
let currentMode = null;   // 'fn' | 'ofd' | null

// ---------- DOM ----------
const fileInput   = document.getElementById('fileInput');
const btnLoad     = document.getElementById('btnLoad');
const fileName    = document.getElementById('fileName');
const monthInput  = document.getElementById('monthInput');
const searchInput = document.getElementById('searchInput');
const resetBtn    = document.getElementById('resetBtn');
const exportBtn   = document.getElementById('exportBtn');
const btnFn       = document.getElementById('btnFn');
const btnOfd      = document.getElementById('btnOfd');
const chkOverdue  = document.getElementById('chkOverdue');
const summaryEl   = document.getElementById('summary');
const tableEl     = document.getElementById('resultTable');

// Колонки, выводимые в таблицу (ключи — как в CSV)
const COLUMNS = [
  'ИНН', 'Организация', 'ФН', 'РНМ', 'ЗН', 'Касса в ЛК',
  'Адрес установки', 'Партнер', 'Тарифный план', 'Стоимость ТП',
  'Начало подписки', 'Конец подписки', 'Период подписки',
  'Активации ФН', 'Окончание ФН', 'Маркировка',
  'Последний чек', 'Статус ФНС', 'Открытие смены', 'Закрытие смены'
];

// ---------- Утилиты ----------
// Парсит дату DD.MM.YYYY -> {year, month(1-12), day} или null
function parseDate(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return null;
  const day = +m[1], month = +m[2], year = +m[3];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

// Попадает ли дата в месяц "YYYY-MM"
function inMonth(dateStr, monthStr) {
  const d = parseDate(dateStr);
  if (!d) return false;
  const [y, m] = monthStr.split('-').map(Number);
  return d.year === y && d.month === m;
}

// Сегодняшняя дата в виде числа YYYYMMDD для быстрого сравнения
function todayNum() {
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

// Дата как число YYYYMMDD или null
function dateNum(s) {
  const d = parseDate(s);
  if (!d) return null;
  return d.year * 10000 + d.month * 100 + d.day;
}

// Статус записи относительно сегодня: 'overdue' | 'active'
// Смотрим на самую раннюю из релевантных дат (ФН и подписка):
// если она уже прошла — просрочено; иначе — действует.
function rowStatus(row) {
  const nums = [row['Окончание ФН'], row['Конец подписки']]
    .map(dateNum).filter(n => n !== null);
  if (nums.length === 0) return 'active';
  return Math.min(...nums) < todayNum() ? 'overdue' : 'active';
}

// Экранирование HTML
function esc(v) {
  if (v == null) return '';
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------- Кнопка загрузки CSV ----------
// Клик по кнопке открывает системный диалог выбора файла
btnLoad.addEventListener('click', () => fileInput.click());

// ---------- Загрузка CSV ----------
fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) {
    fileName.textContent = 'файл не выбран';
    return;
  }
  fileName.textContent = file.name;

    Papa.parse(file, {
    header: true,
    delimiter: ';',
    skipEmptyLines: 'greedy',
    encoding: 'windows-1251', // <-- Важно для корректного чтения кириллицы из Excel
    transformHeader: h => h.trim().replace(/^"|"$/g, ''), // убираем кавычки из заголовков
    transform: v => {
      // убираем кавычки из значений, если они там есть
      if (typeof v === 'string') {
        return v.replace(/^"|"$/g, '').trim();
      }
      return v;
    },
    complete: (res) => {
      // Проверяем, что поля действительно называются 'Организация' и 'ФН'
      allRows = res.data.filter(r =>
        r && r['Организация'] && r['ФН'] && Object.keys(r).length >= COLUMNS.length
      );
      
      const loaded = allRows.length;
      btnFn.disabled  = loaded === 0;
      btnOfd.disabled = loaded === 0;
      exportBtn.disabled = true;

      currentMode = null;
      btnFn.classList.remove('active');
      btnOfd.classList.remove('active');
      filteredRows = [];
      tableEl.querySelector('thead').innerHTML = '';
      tableEl.querySelector('tbody').innerHTML = '';

      if (loaded === 0) {
        summaryEl.innerHTML = `<span style="color:red">Ошибка: не удалось распознать данные в файле. Проверьте, что это CSV с разделителем ";"</span>`;
      } else {
        summaryEl.innerHTML = `Загружено строк: <b>${loaded}</b>` +
          (res.errors.length ? ` (пропущено с ошибками: ${res.errors.length})` : '');
      }
    },
    error: (err) => {
      alert('Ошибка чтения файла: ' + err.message);
    }
  });

// ---------- Режимы отбора ----------
function setMode(mode) {
  currentMode = mode;
  btnFn.classList.toggle('active', mode === 'fn');
  btnOfd.classList.toggle('active', mode === 'ofd');
  if (allRows.length) applyFilter();
}

btnFn.addEventListener('click', () => setMode('fn'));
btnOfd.addEventListener('click', () => setMode('ofd'));

// ---------- Основной отбор ----------
function applyFilter() {
  const month = monthInput.value;
  if (!month) {
    alert('Укажите месяц отбора');
    return;
  }
  if (!currentMode) {
    alert('Выберите кнопку: «Окончание ФН» или «Окончание подписки ОФД»');
    return;
  }

  const onlyOverdue = chkOverdue.checked;
  const q = searchInput.value.trim().toLowerCase();
  const dateField = currentMode === 'fn' ? 'Окончание ФН' : 'Конец подписки';

  filteredRows = allRows.filter(row => {
    // 1) текстовый поиск
    if (q) {
      const hay = [
        row['ИНН'], row['Организация'], row['Адрес установки'],
        row['Партнер'], row['Касса в ЛК'], row['ФН']
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    // 2) попадание в выбранный месяц по выбранному критерию
    if (!inMonth(row[dateField], month)) return false;
    // 3) опционально — только просроченные
    const status = rowStatus(row);
    if (onlyOverdue && status !== 'overdue') return false;
    return true;
  }).map(row => ({ ...row, _status: rowStatus(row) }));

  renderSummary(month);
  renderTable();
  exportBtn.disabled = filteredRows.length === 0;
}

// ---------- Отрисовка ----------
function renderSummary(month) {
  const total = filteredRows.length;
  const orgCount = new Set(filteredRows.map(r => r['ИНН'])).size;
  const overdue = filteredRows.filter(r => r._status === 'overdue').length;
  const active  = total - overdue;

  const [y, m] = month.split('-');
  const monthName = new Date(y, m - 1, 1)
    .toLocaleString('ru-RU', { month: 'long', year: 'numeric' });

  const modeLabel = currentMode === 'fn'
    ? 'Окончание ФН'
    : 'Окончание подписки ОФД';

  summaryEl.innerHTML = `
    <div class="stat" style="min-width:200px">
      <b style="font-size:15px">${modeLabel}</b>
      <span>за ${monthName}</span>
    </div>
    <div class="stat"><b>${total}</b><span>записей</span></div>
    <div class="stat"><b>${orgCount}</b><span>уникальных ИНН</span></div>
    <div class="stat" style="color:#b91c1c"><b>${overdue}</b><span>уже просрочено</span></div>
    <div class="stat" style="color:#047857"><b>${active}</b><span>ещё действует</span></div>
  `;
}

function renderTable() {
  const thead = tableEl.querySelector('thead');
  const tbody = tableEl.querySelector('tbody');

  if (filteredRows.length === 0) {
    thead.innerHTML = '';
    tbody.innerHTML =
      `<tr><td class="empty-msg">Нет записей, удовлетворяющих условиям</td></tr>`;
    return;
  }

  thead.innerHTML = '<tr>' +
    '<th>Статус</th>' +
    COLUMNS.map(c => `<th>${esc(c)}</th>`).join('') +
    '</tr>';

  const statusLabel = {
    overdue: '<span class="badge overdue">просрочено</span>',
    active:  '<span class="badge active">действует</span>'
  };

  tbody.innerHTML = filteredRows.map(r =>
    '<tr>' +
      `<td>${statusLabel[r._status] || ''}</td>` +
      COLUMNS.map(c => `<td>${esc(r[c])}</td>`).join('') +
    '</tr>'
  ).join('');
}

// ---------- Сброс ----------
resetBtn.addEventListener('click', () => {
  fileInput.value = '';
  fileName.textContent = 'файл не выбран';
  monthInput.value = '';
  searchInput.value = '';
  chkOverdue.checked = false;
  allRows = [];
  filteredRows = [];
  currentMode = null;
  btnFn.classList.remove('active');
  btnOfd.classList.remove('active');
  btnFn.disabled = true;
  btnOfd.disabled = true;
  exportBtn.disabled = true;
  summaryEl.innerHTML = '';
  tableEl.querySelector('thead').innerHTML = '';
  tableEl.querySelector('tbody').innerHTML = '';
});

// ---------- Реакция на изменение параметров ----------
monthInput.addEventListener('change', () => {
  if (allRows.length && currentMode) applyFilter();
});
searchInput.addEventListener('input', () => {
  if (allRows.length && currentMode) applyFilter();
});
chkOverdue.addEventListener('change', () => {
  if (allRows.length && currentMode) applyFilter();
});

// ---------- Экспорт результата ----------
exportBtn.addEventListener('click', () => {
  if (filteredRows.length === 0) return;

  const modeLabel = currentMode === 'fn'
    ? 'Окончание ФН'
    : 'Окончание подписки ОФД';
  const headers = ['Критерий', 'Статус', ...COLUMNS];
  const lines = [headers.map(h => `"${h}"`).join(';')];

  for (const r of filteredRows) {
    const st = r._status === 'overdue' ? 'просрочено' : 'действует';
    const vals = [modeLabel, st, ...COLUMNS.map(c => r[c] ?? '')];
    lines.push(vals.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'));
  }

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')],
    { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${currentMode === 'fn' ? 'FN' : 'OFD'}_${monthInput.value}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});
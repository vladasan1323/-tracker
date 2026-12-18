'use strict';

/**
 * Справочник категорий доходов и расходов
 */
const CATEGORIES = {
  expense: [
    { key: 'rent',          label: 'Аренда',           icon: '🏠' },
    { key: 'groceries',     label: 'Продукты',         icon: '🛒' },
    { key: 'transport',     label: 'Проезд',           icon: '🚌' },
    { key: 'utilities',     label: 'Коммуналка',       icon: '💡' },
    { key: 'entertainment', label: 'Развлечения',      icon: '🎬' },
    { key: 'health',        label: 'Здоровье',         icon: '🏥' },
    { key: 'clothing',      label: 'Одежда',           icon: '👕' },
    { key: 'education',     label: 'Образование',      icon: '📚' },
    { key: 'cafe',          label: 'Кафе / Рестораны', icon: '🍔' },
    { key: 'communication', label: 'Связь / Интернет', icon: '📱' },
    { key: 'gifts_out',     label: 'Подарки',          icon: '🎁' },
    { key: 'other_expense', label: 'Прочее',           icon: '📦' }
  ],
  income: [
    { key: 'salary',        label: 'Зарплата',         icon: '💼' },
    { key: 'sidejob',       label: 'Подработка',       icon: '🛠' },
    { key: 'bonus',         label: 'Премия',           icon: '🏆' },
    { key: 'gifts_in',      label: 'Подарки',          icon: '🎁' },
    { key: 'investments',   label: 'Инвестиции',       icon: '📈' },
    { key: 'refund',        label: 'Возврат средств',  icon: '💸' },
    { key: 'other_income',  label: 'Прочее',           icon: '📦' }
  ]
};

/**
 * Главный объект приложения Finance Tracker
 */
const App = {
  STORAGE_KEYS: {
    TRANSACTIONS: 'finance_transactions',
    SETTINGS: 'finance_settings'
  },

  state: {
    transactions: [],
    filters: {
      type: 'all',
      category: 'all',
      period: 'month',
      search: ''
    },
    theme: 'dark',
    editingId: null
  },

  /**
   * Вспомогательные утилиты
   */
  utils: {
    // Генерация UUID v4 с fallback
    generateId() {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
      const timePart = Date.now().toString(16);
      const randPart = Math.random().toString(16).slice(2, 10);
      return `${timePart}-${randPart}-4000-8000-${Math.random().toString(16).slice(2, 14)}`;
    },

    // Форматирование суммы: "1 234,56 ₽", "0 ₽", "−12 000 ₽"
    formatMoney(n) {
      const rounded = Math.round(Number(n) * 100) / 100;
      if (!Number.isFinite(rounded) || rounded === 0) {
        return '0 ₽';
      }
      const isNegative = rounded < 0;
      const abs = Math.abs(rounded);
      const isInt = Math.abs(abs - Math.round(abs)) < 1e-9;
      const fixed = isInt ? String(Math.round(abs)) : abs.toFixed(2);
      const [intPart, decPart] = fixed.split('.');
      const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
      const numberStr = decPart ? `${formattedInt},${decPart}` : formattedInt;
      return `${isNegative ? '−' : ''}${numberStr} ₽`;
    },

    // Короткая дата: "14 дек 2026"
    formatDate(isoDate) {
      const date = App.utils.parseISODate(isoDate);
      if (!date) return isoDate;
      return date.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      }).replace(/\s?г\.$/, '');
    },

    // Полная дата для заголовка дня: "14 декабря 2026, понедельник"
    formatFullDate(isoDate) {
      const date = App.utils.parseISODate(isoDate);
      if (!date) return isoDate;
      const datePart = date.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).replace(/\s?г\.$/, '');
      const weekday = date.toLocaleDateString('ru-RU', { weekday: 'long' });
      return `${datePart}, ${weekday}`;
    },

    // Безопасный парсинг YYYY-MM-DD в локальное время
    parseISODate(isoDate) {
      if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        return null;
      }
      const [y, m, d] = isoDate.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
        return null;
      }
      return date;
    },

    // Сегодняшняя дата в локальном формате YYYY-MM-DD
    todayISO() {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    },

    // Валидация и нормализация суммы (поддержка запятой)
    validateAmount(v) {
      if (v === null || v === undefined) return null;
      const raw = String(v).trim().replace(/\s+/g, '').replace(',', '.');
      if (!raw || !/^\d+(\.\d{1,2})?$/.test(raw)) {
        return null;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0 || num > 999999999) {
        return null;
      }
      return Math.round(num * 100) / 100;
    },

    // Экранирование HTML для защиты от XSS
    escapeHTML(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    // Проверка попадания даты в выбранный период
    isInPeriod(dateISO, period) {
      if (period === 'all') return true;
      const txDate = App.utils.parseISODate(dateISO);
      if (!txDate) return false;

      const today = App.utils.parseISODate(App.utils.todayISO());
      if (period === 'week') {
        const weekAgo = new Date(today);
        weekAgo.setDate(today.getDate() - 6);
        return txDate >= weekAgo && txDate <= today;
      }
      if (period === 'month') {
        return txDate.getFullYear() === today.getFullYear()
          && txDate.getMonth() === today.getMonth();
      }
      if (period === 'year') {
        return txDate.getFullYear() === today.getFullYear();
      }
      return true;
    },

    // Поиск категории с fallback на "Прочее"
    getCategoryInfo(type, key) {
      const list = CATEGORIES[type] || [];
      const found = list.find((c) => c.key === key);
      return found || { key: 'other', label: 'Прочее', icon: '📦' };
    },

    // Дебаунс-обёртка
    debounce(fn, ms) {
      let timer = null;
      return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), ms);
      };
    }
  },

  /**
   * Работа с localStorage и JSON
   */
  storage: {
    available: true,

    // Проверка доступности localStorage (например, приватный режим)
    checkAvailability() {
      try {
        const testKey = '__finance_test__';
        localStorage.setItem(testKey, '1');
        localStorage.removeItem(testKey);
        this.available = true;
      } catch (err) {
        this.available = false;
      }
      return this.available;
    },

    // Загрузка транзакций из localStorage
    load() {
      if (!this.checkAvailability()) {
        App.ui.showToast('Хранение недоступно, данные не сохраняются', 'info');
        return [];
      }
      try {
        const raw = localStorage.getItem(App.STORAGE_KEYS.TRANSACTIONS);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
          throw new Error('Некорректный формат данных');
        }
        return parsed.filter((tx) => App.storage.isValidTransaction(tx));
      } catch (err) {
        localStorage.removeItem(App.STORAGE_KEYS.TRANSACTIONS);
        App.ui.showToast('Повреждённые данные в хранилище были сброшены', 'error');
        return [];
      }
    },

    // Сохранение транзакций
    save(data) {
      if (!this.available) return;
      try {
        localStorage.setItem(App.STORAGE_KEYS.TRANSACTIONS, JSON.stringify(data));
      } catch (err) {
        this.available = false;
        App.ui.showToast('Хранение недоступно, данные не сохраняются', 'error');
      }
    },

    // Загрузка настроек (тема)
    loadSettings() {
      if (!this.available) return { currency: '₽', theme: 'dark' };
      try {
        const raw = localStorage.getItem(App.STORAGE_KEYS.SETTINGS);
        if (!raw) return { currency: '₽', theme: 'dark' };
        const parsed = JSON.parse(raw);
        return {
          currency: '₽',
          theme: parsed.theme === 'light' ? 'light' : 'dark'
        };
      } catch (err) {
        return { currency: '₽', theme: 'dark' };
      }
    },

    // Сохранение настроек
    saveSettings(settings) {
      if (!this.available) return;
      try {
        localStorage.setItem(App.STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
      } catch (err) {
        // Игнорируем ошибку записи настроек при переполнении/ограничении
      }
    },

    // Очистка данных транзакций
    clear() {
      if (!this.available) return;
      try {
        localStorage.removeItem(App.STORAGE_KEYS.TRANSACTIONS);
      } catch (err) {
        // Игнорируем
      }
    },

    // Экспорт в JSON-строку
    exportJSON() {
      return JSON.stringify(App.state.transactions, null, 2);
    },

    // Валидация объекта транзакции при загрузке/импорте
    isValidTransaction(tx) {
      if (!tx || typeof tx !== 'object') return false;
      const validType = tx.type === 'income' || tx.type === 'expense';
      const validId = typeof tx.id === 'string' && tx.id.trim().length > 0;
      const validCat = typeof tx.category === 'string' && tx.category.trim().length > 0;
      const validAmount = App.utils.validateAmount(tx.amount) !== null;
      const validDate = App.utils.parseISODate(tx.date) !== null;
      return validType && validId && validCat && validAmount && validDate;
    },

    // Парсинг и валидация импортируемого JSON
    importJSON(str) {
      const parsed = JSON.parse(str);
      if (!Array.isArray(parsed)) {
        throw new Error('Ожидается массив транзакций');
      }
      const valid = [];
      let skipped = 0;

      for (const item of parsed) {
        if (this.isValidTransaction(item)) {
          valid.push({
            id: String(item.id),
            type: item.type,
            category: String(item.category),
            amount: App.utils.validateAmount(item.amount),
            date: item.date,
            comment: typeof item.comment === 'string' ? item.comment.trim().slice(0, 100) : '',
            createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString()
          });
        } else {
          skipped += 1;
        }
      }
      return { valid, skipped, total: parsed.length };
    }
  },

  /**
   * Модуль расчёта статистики
   */
  stats: {
    calculateBalance(transactions) {
      return transactions.reduce((sum, tx) => (
        tx.type === 'income' ? sum + tx.amount : sum - tx.amount
      ), 0);
    },

    calculateTotals(transactions) {
      return transactions.reduce((acc, tx) => {
        if (tx.type === 'income') acc.income += tx.amount;
        else if (tx.type === 'expense') acc.expense += tx.amount;
        return acc;
      }, { income: 0, expense: 0 });
    },

    calculatePeriodTotals(transactions, period) {
      const filtered = transactions.filter((tx) => App.utils.isInPeriod(tx.date, period));
      return this.calculateTotals(filtered);
    },

    groupByCategory(transactions, type) {
      return transactions
        .filter((tx) => tx.type === type)
        .reduce((acc, tx) => {
          const info = App.utils.getCategoryInfo(type, tx.category);
          const key = info.key === 'other' ? `other_${type}` : info.key;
          acc[key] = (acc[key] || 0) + tx.amount;
          return acc;
        }, {});
    },

    getTopCategories(transactions, n = 3) {
      const grouped = this.groupByCategory(transactions, 'expense');
      return Object.entries(grouped)
        .map(([key, sum]) => {
          const info = App.utils.getCategoryInfo('expense', key);
          return { key, label: `${info.icon} ${info.label}`, sum };
        })
        .sort((a, b) => b.sum - a.sum)
        .slice(0, n);
    },

    getAverageDailyExpense(transactions) {
      const monthExpenses = transactions.filter(
        (tx) => tx.type === 'expense' && App.utils.isInPeriod(tx.date, 'month')
      );
      if (monthExpenses.length === 0) return 0;
      const total = monthExpenses.reduce((sum, tx) => sum + tx.amount, 0);
      const dayOfMonth = new Date().getDate();
      return total / Math.max(1, dayOfMonth);
    }
  },

  /**
   * Рендеринг интерфейса и DOM-управление
   */
  ui: {
    modalAction: null,
    modalSecondaryAction: null,

    renderSummary() {
      const balanceEl = document.getElementById('balance');
      if (!balanceEl) return;

      const { transactions } = App.state;
      const balance = App.stats.calculateBalance(transactions);
      const totals = App.stats.calculateTotals(transactions);
      const monthTotals = App.stats.calculatePeriodTotals(transactions, 'month');

      balanceEl.textContent = App.utils.formatMoney(balance);
      document.getElementById('total-income').textContent = App.utils.formatMoney(totals.income);
      document.getElementById('total-expense').textContent = App.utils.formatMoney(totals.expense);
      document.getElementById('period-income').textContent =
        `за месяц: ${App.utils.formatMoney(monthTotals.income)}`;
      document.getElementById('period-expense').textContent =
        `за месяц: ${App.utils.formatMoney(monthTotals.expense)}`;
    },

    // Отрисовка CSS-баров по категориям
    renderCategoryBars(barsEl, transactions, type, emptyMessage, fillClass = '') {
      const grouped = App.stats.groupByCategory(transactions, type);
      const entries = Object.entries(grouped).sort((a, b) => b[1] - a[1]);

      if (entries.length === 0) {
        barsEl.innerHTML = `<p class="stats__empty">${App.utils.escapeHTML(emptyMessage)}</p>`;
        return false;
      }

      const total = entries.reduce((sum, [, val]) => sum + val, 0);
      const maxVal = entries[0][1];
      const extraClass = fillClass ? ` ${fillClass}` : '';

      barsEl.innerHTML = entries.map(([key, sum]) => {
        const info = App.utils.getCategoryInfo(type, key);
        const pct = total > 0 ? Math.round((sum / total) * 100) : 0;
        const widthPct = maxVal > 0 ? Math.max(4, Math.round((sum / maxVal) * 100)) : 0;
        return `
          <div class="stats__bar-item">
            <div class="stats__bar-meta">
              <span class="stats__bar-label">${App.utils.escapeHTML(info.icon)} ${App.utils.escapeHTML(info.label)}</span>
              <span class="stats__bar-value">${App.utils.formatMoney(sum)}<span class="stats__bar-pct">(${pct}%)</span></span>
            </div>
            <div class="stats__bar-track">
              <div class="stats__bar-fill${extraClass}" style="width: ${widthPct}%"></div>
            </div>
          </div>
        `;
      }).join('');
      return true;
    },

    // Отрисовка статистики и CSS-баров расходов и доходов за текущий месяц
    renderStats() {
      const barsEl = document.getElementById('stats-bars');
      if (barsEl) {
        const monthExpenses = App.state.transactions.filter(
          (tx) => tx.type === 'expense' && App.utils.isInPeriod(tx.date, 'month')
        );
        const avgEl = document.getElementById('avg-daily-expense');
        const topEl = document.getElementById('stats-top');

        const avg = App.stats.getAverageDailyExpense(App.state.transactions);
        avgEl.textContent = `Средний расход в день: ${App.utils.formatMoney(avg)}`;

        const hasData = this.renderCategoryBars(
          barsEl,
          monthExpenses,
          'expense',
          'За текущий месяц расходов пока нет'
        );

        if (!hasData) {
          topEl.innerHTML = '';
          topEl.hidden = true;
        } else {
          const top3 = App.stats.getTopCategories(monthExpenses, 3);
          topEl.hidden = false;
          topEl.innerHTML = top3.map((item, idx) => (
            `<span class="stats__top-badge">#${idx + 1} ${App.utils.escapeHTML(item.label)}: ${App.utils.formatMoney(item.sum)}</span>`
          )).join('');
        }
      }

      const incomeBarsEl = document.getElementById('income-stats-bars');
      if (incomeBarsEl) {
        const monthIncome = App.state.transactions.filter(
          (tx) => tx.type === 'income' && App.utils.isInPeriod(tx.date, 'month')
        );
        const totalIncome = monthIncome.reduce((sum, tx) => sum + tx.amount, 0);
        const totalEl = document.getElementById('month-income-total');
        if (totalEl) {
          totalEl.textContent = `Всего за месяц: ${App.utils.formatMoney(totalIncome)}`;
        }
        this.renderCategoryBars(
          incomeBarsEl,
          monthIncome,
          'income',
          'За текущий месяц доходов пока нет',
          'stats__bar-fill--income'
        );
      }
    },

    // Фильтрация, группировка по дням и отрисовка списка транзакций
    renderTransactions() {
      const listEl = document.getElementById('transactions-list');
      if (!listEl) return;

      const countEl = document.getElementById('transactions-count');
      const { transactions, filters } = App.state;

      if (transactions.length === 0) {
        listEl.innerHTML = '';
        if (countEl) countEl.textContent = '';
        this.setEmptyState(true, 'Нет транзакций. Добавьте первую! 🎉');
        return;
      }

      const searchLower = filters.search.trim().toLowerCase();
      const filtered = transactions
        .filter((tx) => filters.type === 'all' || tx.type === filters.type)
        .filter((tx) => filters.category === 'all' || tx.category === filters.category)
        .filter((tx) => App.utils.isInPeriod(tx.date, filters.period))
        .filter((tx) => !searchLower || (tx.comment || '').toLowerCase().includes(searchLower))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

      if (countEl) {
        countEl.textContent = `Показано: ${filtered.length} из ${transactions.length}`;
      }

      if (filtered.length === 0) {
        listEl.innerHTML = '';
        this.setEmptyState(true, 'Ничего не найдено по заданным фильтрам');
        return;
      }

      this.setEmptyState(false);

      // Группировка по дате
      const groups = new Map();
      for (const tx of filtered) {
        if (!groups.has(tx.date)) groups.set(tx.date, []);
        groups.get(tx.date).push(tx);
      }

      const html = [];
      for (const [date, items] of groups.entries()) {
        const dayNet = items.reduce(
          (sum, tx) => (tx.type === 'income' ? sum + tx.amount : sum - tx.amount),
          0
        );
        const dayPrefix = dayNet > 0 ? '+' : '';
        const cardsHTML = items.map((tx) => this.renderTransactionCard(tx)).join('');
        html.push(`
          <div class="day-group">
            <div class="day-group__title">
              <span>${App.utils.escapeHTML(App.utils.formatFullDate(date))}</span>
              <span class="day-group__total">${dayPrefix}${App.utils.formatMoney(dayNet)}</span>
            </div>
            ${cardsHTML}
          </div>
        `);
      }

      listEl.innerHTML = html.join('');
    },

    // Отрисовка последних 5 транзакций на главной странице
    renderRecentTransactions() {
      const listEl = document.getElementById('recent-transactions-list');
      if (!listEl) return;

      const emptyEl = document.getElementById('recent-empty-state');
      const recent = [...App.state.transactions]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5);

      if (recent.length === 0) {
        listEl.innerHTML = '';
        if (emptyEl) emptyEl.hidden = false;
        return;
      }

      if (emptyEl) emptyEl.hidden = true;
      listEl.innerHTML = recent.map((tx) => this.renderTransactionCard(tx)).join('');
    },

    // Отрисовка кольцевой диаграммы (SVG) движения средств за текущий месяц
    renderDonutChart() {
      const container = document.getElementById('donut-container');
      if (!container) return;

      const monthTx = App.state.transactions.filter((tx) => App.utils.isInPeriod(tx.date, 'month'));
      const totals = App.stats.calculateTotals(monthTx);
      const turnover = totals.income + totals.expense;
      const turnoverEl = document.getElementById('donut-turnover');
      if (turnoverEl) {
        turnoverEl.textContent = `Оборот: ${App.utils.formatMoney(turnover)}`;
      }

      if (turnover <= 0) {
        container.innerHTML = '<p class="stats__empty">За текущий месяц операций пока нет</p>';
        return;
      }

      const groupedExp = App.stats.groupByCategory(monthTx, 'expense');
      const expEntries = Object.entries(groupedExp).sort((a, b) => b[1] - a[1]);
      const palette = ['#f472b6', '#818cf8', '#fbbf24', '#d97706'];

      const segments = [];
      if (totals.income > 0) {
        segments.push({ label: 'Доходы', value: totals.income, color: '#34d399' });
      }
      expEntries.slice(0, 3).forEach(([key, val], idx) => {
        const info = App.utils.getCategoryInfo('expense', key);
        segments.push({ label: info.label, value: val, color: palette[idx] });
      });
      const restExp = expEntries.slice(3).reduce((s, [, v]) => s + v, 0);
      if (restExp > 0) {
        segments.push({ label: 'Прочие расходы', value: restExp, color: palette[3] });
      }

      const r = 36;
      const circ = 2 * Math.PI * r;
      let offset = 0;

      const circles = segments.map((seg) => {
        const frac = seg.value / turnover;
        const dash = frac * circ;
        const dashOffset = -offset;
        offset += dash;
        return `<circle cx="50" cy="50" r="${r}" fill="transparent" stroke="${seg.color}" stroke-width="14" stroke-dasharray="${dash} ${circ}" stroke-dashoffset="${dashOffset}"></circle>`;
      }).join('');

      const legend = segments.map((seg) => {
        const pct = Math.round((seg.value / turnover) * 100);
        return `
          <div class="donut-legend__item">
            <div class="donut-legend__left">
              <span class="donut-legend__dot" style="background-color: ${seg.color}"></span>
              <span class="donut-legend__name">${App.utils.escapeHTML(seg.label)}</span>
            </div>
            <span class="donut-legend__val">${App.utils.formatMoney(seg.value)} <span class="stats__bar-pct">(${pct}%)</span></span>
          </div>
        `;
      }).join('');

      const net = totals.income - totals.expense;
      const netPrefix = net > 0 ? '+' : '';
      container.innerHTML = `
        <div class="donut-wrap">
          <svg class="donut-svg" viewBox="0 0 100 100" aria-hidden="true">${circles}</svg>
          <div class="donut-center">
            <span class="donut-center__label">Итог</span>
            <span class="donut-center__value">${netPrefix}${App.utils.formatMoney(net)}</span>
          </div>
        </div>
        <div class="donut-legend">${legend}</div>
      `;
    },

    renderPeriodLabel() {
      const label = new Date().toLocaleDateString('ru-RU', {
        month: 'long',
        year: 'numeric'
      }).replace(/\s?г\.$/, '').toUpperCase();
      document.querySelectorAll('.js-current-period').forEach((el) => {
        el.textContent = label;
      });
    },

    renderAll() {
      this.renderSummary();
      this.renderDonutChart();
      this.renderStats();
      this.renderTransactions();
      this.renderRecentTransactions();
    },

    renderTransactionCard(tx) {
      const cat = App.utils.getCategoryInfo(tx.type, tx.category);
      const sign = tx.type === 'income' ? '+' : '−';
      const commentHTML = tx.comment
        ? `<span class="transaction__comment">${App.utils.escapeHTML(tx.comment)}</span>`
        : '';

      return `
        <div class="transaction transaction--${tx.type}">
          <div class="transaction__main">
            <span class="transaction__icon" aria-hidden="true">${App.utils.escapeHTML(cat.icon)}</span>
            <div class="transaction__info">
              <span class="transaction__category">${App.utils.escapeHTML(cat.label)}</span>
              ${commentHTML}
            </div>
          </div>
          <div class="transaction__right">
            <span class="transaction__amount">${sign}${App.utils.formatMoney(tx.amount)}</span>
            <button class="transaction__delete" type="button" data-id="${App.utils.escapeHTML(tx.id)}" title="Удалить" aria-label="Удалить транзакцию">✕</button>
          </div>
        </div>
      `;
    },

    renderCategoryOptions() {
      const typeEl = document.getElementById('tx-type');
      const catEl = document.getElementById('tx-category');
      if (!typeEl || !catEl) return;

      const list = CATEGORIES[typeEl.value] || [];
      catEl.innerHTML = list
        .map((c) => `<option value="${c.key}">${c.icon} ${c.label}</option>`)
        .join('');
    },

    renderFilterCategories() {
      const filterCatEl = document.getElementById('filter-category');
      if (!filterCatEl) return;

      const expenseOpts = CATEGORIES.expense
        .map((c) => `<option value="${c.key}">${c.icon} ${c.label}</option>`)
        .join('');
      const incomeOpts = CATEGORIES.income
        .map((c) => `<option value="${c.key}">${c.icon} ${c.label}</option>`)
        .join('');

      filterCatEl.innerHTML = `
        <option value="all">Все категории</option>
        <optgroup label="Расходы">${expenseOpts}</optgroup>
        <optgroup label="Доходы">${incomeOpts}</optgroup>
      `;
    },

    setEmptyState(visible, message = 'Нет транзакций. Добавьте первую! 🎉') {
      const emptyEl = document.getElementById('empty-state');
      emptyEl.textContent = message;
      emptyEl.hidden = !visible;
    },

    showModal(message, onConfirm, options = {}) {
      const modal = document.getElementById('modal');
      const msgEl = document.getElementById('modal-message');
      const confirmBtn = document.getElementById('modal-confirm');
      const secondaryBtn = document.getElementById('modal-secondary');

      msgEl.textContent = message;
      confirmBtn.textContent = options.confirmText || 'Подтвердить';
      this.modalAction = onConfirm;

      if (options.secondaryText && typeof options.onSecondary === 'function') {
        secondaryBtn.textContent = options.secondaryText;
        secondaryBtn.hidden = false;
        this.modalSecondaryAction = options.onSecondary;
      } else {
        secondaryBtn.hidden = true;
        this.modalSecondaryAction = null;
      }

      modal.hidden = false;
      confirmBtn.focus();
    },

    hideModal() {
      const modal = document.getElementById('modal');
      modal.hidden = true;
      this.modalAction = null;
      this.modalSecondaryAction = null;
    },

    showToast(message, type = 'info') {
      const container = document.getElementById('toast-container');
      const toast = document.createElement('div');
      toast.className = `toast toast--${type}`;
      toast.textContent = message;

      const removeToast = () => {
        if (toast.parentNode) toast.remove();
      };

      toast.addEventListener('click', removeToast);
      container.appendChild(toast);
      setTimeout(removeToast, 3000);
    },

    applyTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      const btn = document.getElementById('btn-theme');
      btn.textContent = theme === 'dark' ? '☀️' : '🌙';
    }
  },

  /**
   * Обработчики событий
   */
  handlers: {
    clearFormErrors() {
      document.querySelectorAll('.form__group--error').forEach((el) => {
        el.classList.remove('form__group--error');
      });
    },

    markFieldError(inputId) {
      const field = document.getElementById(inputId);
      const group = field ? field.closest('.form__group') : null;
      if (group) group.classList.add('form__group--error');
    },

    onFormSubmit(e) {
      e.preventDefault();
      App.handlers.clearFormErrors();

      const type = document.getElementById('tx-type').value;
      const category = document.getElementById('tx-category').value;
      const amountRaw = document.getElementById('tx-amount').value;
      const dateRaw = document.getElementById('tx-date').value;
      const commentRaw = document.getElementById('tx-comment').value.trim().slice(0, 100);

      if (type !== 'income' && type !== 'expense') {
        App.handlers.markFieldError('tx-type');
        App.ui.showToast('Выберите корректный тип транзакции', 'error');
        return;
      }

      const validCat = (CATEGORIES[type] || []).some((c) => c.key === category);
      if (!validCat) {
        App.handlers.markFieldError('tx-category');
        App.ui.showToast('Выберите корректную категорию', 'error');
        return;
      }

      const amount = App.utils.validateAmount(amountRaw);
      if (amount === null) {
        App.handlers.markFieldError('tx-amount');
        App.ui.showToast('Введите корректную сумму от 0.01 до 999 999 999', 'error');
        return;
      }

      if (!App.utils.parseISODate(dateRaw)) {
        App.handlers.markFieldError('tx-date');
        App.ui.showToast('Укажите корректную дату', 'error');
        return;
      }

      if (dateRaw > App.utils.todayISO()) {
        App.ui.showToast('Обратите внимание: выбрана дата в будущем', 'info');
      }

      const newTx = {
        id: App.utils.generateId(),
        type,
        category,
        amount,
        date: dateRaw,
        comment: commentRaw,
        createdAt: new Date().toISOString()
      };

      App.state.transactions.push(newTx);
      App.storage.save(App.state.transactions);

      document.getElementById('tx-amount').value = '';
      document.getElementById('tx-comment').value = '';
      document.getElementById('tx-amount').focus();

      App.ui.renderAll();
      App.ui.showToast('Транзакция добавлена', 'success');
    },

    onTypeChange() {
      App.ui.renderCategoryOptions();
    },

    onDeleteClick(id) {
      App.ui.showModal('Удалить эту транзакцию?', () => {
        App.state.transactions = App.state.transactions.filter((tx) => tx.id !== id);
        App.storage.save(App.state.transactions);
        App.ui.renderAll();
        App.ui.showToast('Транзакция удалена', 'success');
      });
    },

    onFilterChange() {
      App.state.filters.type = document.getElementById('filter-type').value;
      App.state.filters.category = document.getElementById('filter-category').value;
      App.state.filters.period = document.getElementById('filter-period').value;
      App.ui.renderTransactions();
    },

    onSearchInput(e) {
      App.state.filters.search = e.target.value;
      App.ui.renderTransactions();
    },

    onExportClick() {
      const json = App.storage.exportJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `finance-backup-${App.utils.todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      App.ui.showToast('Резервная копия скачана', 'success');
    },

    onImportClick() {
      document.getElementById('file-import').click();
    },

    onFileSelected(e) {
      const input = e.target;
      const file = input.files && input.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const { valid, skipped } = App.storage.importJSON(String(reader.result));
          if (valid.length === 0) {
            App.ui.showToast('В файле нет транзакций', 'info');
            return;
          }
          const skipMsg = skipped > 0 ? ` (пропущено некорректных: ${skipped})` : '';
          App.ui.showModal(
            `Найдено транзакций: ${valid.length}${skipMsg}. Как импортировать?`,
            () => {
              App.state.transactions = valid;
              App.storage.save(App.state.transactions);
              App.ui.renderAll();
              App.ui.showToast(`Импортировано записей: ${valid.length}`, 'success');
            },
            {
              confirmText: 'Заменить текущие',
              secondaryText: 'Добавить к существующим',
              onSecondary: () => {
                const existingIds = new Set(App.state.transactions.map((t) => t.id));
                const toAdd = valid.filter((t) => !existingIds.has(t.id));
                App.state.transactions = App.state.transactions.concat(toAdd);
                App.storage.save(App.state.transactions);
                App.ui.renderAll();
                App.ui.showToast(`Добавлено новых записей: ${toAdd.length}`, 'success');
              }
            }
          );
        } catch (err) {
          App.ui.showToast('Ошибка импорта: неверный формат', 'error');
        }
      };
      reader.onerror = () => {
        App.ui.showToast('Не удалось прочитать файл', 'error');
      };
      reader.readAsText(file);
      input.value = '';
    },

    onClearClick() {
      App.ui.showModal('Все данные будут удалены безвозвратно. Продолжить?', () => {
        App.state.transactions = [];
        App.storage.clear();
        App.ui.renderAll();
        App.ui.showToast('Все данные удалены', 'success');
      });
    },

    onThemeToggle() {
      App.state.theme = App.state.theme === 'dark' ? 'light' : 'dark';
      App.ui.applyTheme(App.state.theme);
      App.storage.saveSettings({ currency: '₽', theme: App.state.theme });
    }
  },

  /**
   * Навешивание обработчиков событий
   */
  bindEvents() {
    const form = document.getElementById('transaction-form');
    if (form) {
      const debouncedSubmit = App.utils.debounce((e) => App.handlers.onFormSubmit(e), 300);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        debouncedSubmit(e);
      });
    }

    const txTypeEl = document.getElementById('tx-type');
    if (txTypeEl) {
      txTypeEl.addEventListener('change', () => App.handlers.onTypeChange());
    }

    ['transactions-list', 'recent-transactions-list'].forEach((listId) => {
      const listEl = document.getElementById(listId);
      if (listEl) {
        listEl.addEventListener('click', (e) => {
          const btn = e.target.closest('.transaction__delete');
          if (btn && btn.dataset.id) {
            App.handlers.onDeleteClick(btn.dataset.id);
          }
        });
      }
    });

    const filterSearchEl = document.getElementById('filter-search');
    if (filterSearchEl) {
      const debouncedSearch = App.utils.debounce((e) => App.handlers.onSearchInput(e), 200);
      filterSearchEl.addEventListener('input', debouncedSearch);
    }

    ['filter-type', 'filter-category', 'filter-period'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', () => App.handlers.onFilterChange());
      }
    });

    const exportBtn = document.getElementById('btn-export');
    if (exportBtn) exportBtn.addEventListener('click', () => App.handlers.onExportClick());

    const importBtn = document.getElementById('btn-import');
    if (importBtn) importBtn.addEventListener('click', () => App.handlers.onImportClick());

    const fileImportEl = document.getElementById('file-import');
    if (fileImportEl) fileImportEl.addEventListener('change', (e) => App.handlers.onFileSelected(e));

    const clearBtn = document.getElementById('btn-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => App.handlers.onClearClick());

    const themeBtn = document.getElementById('btn-theme');
    if (themeBtn) themeBtn.addEventListener('click', () => App.handlers.onThemeToggle());

    const modal = document.getElementById('modal');
    if (modal) {
      document.getElementById('modal-cancel').addEventListener('click', () => App.ui.hideModal());
      document.getElementById('modal-confirm').addEventListener('click', () => {
        const action = App.ui.modalAction;
        App.ui.hideModal();
        if (typeof action === 'function') action();
      });
      document.getElementById('modal-secondary').addEventListener('click', () => {
        const action = App.ui.modalSecondaryAction;
        App.ui.hideModal();
        if (typeof action === 'function') action();
      });
      modal.addEventListener('click', (e) => {
        if (e.target === modal) App.ui.hideModal();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modal.hidden) App.ui.hideModal();
      });
    }
  },

  /**
   * Точка входа
   */
  init() {
    this.state.transactions = this.storage.load();
    const settings = this.storage.loadSettings();
    this.state.theme = settings.theme;
    this.ui.applyTheme(this.state.theme);
    this.ui.renderPeriodLabel();

    const txDateEl = document.getElementById('tx-date');
    if (txDateEl) txDateEl.value = this.utils.todayISO();

    this.ui.renderCategoryOptions();
    this.ui.renderFilterCategories();
    this.ui.renderAll();
    this.bindEvents();
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());

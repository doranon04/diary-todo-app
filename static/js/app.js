// ==================================================
// app.js - MyDiary フロントエンド
// ==================================================

// ===== アプリの状態管理 =====
const state = {
    currentSection: 'home',
    diaries: [],
    todos: [],
    moods: [],
    currentYear: new Date().getFullYear(),
    currentMonth: new Date().getMonth() + 1,
    calendarData: {},
    editingDiaryId: null,
    editingTodoId: null,
    selectedMood: null,
    selectedDiaryMood: 3,
    todoFilter: 'all',
    moodChart: null
};

// ===== API通信ヘルパー =====
async function api(method, url, data = null) {
    const options = {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin'
    };
    if (data !== null) options.body = JSON.stringify(data);

    const res = await fetch(url, options);
    const json = await res.json();

    if (!res.ok) throw new Error(json.error || 'エラーが発生しました');
    return json;
}

// ===== ユーティリティ =====
function showToast(message, type = '') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.add('hidden'), 3000);
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T00:00:00');
    const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${weekdays[d.getDay()]}）`;
}

function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function moodEmoji(score) {
    return ['', '😢', '😕', '😐', '😊', '😄'][score] || '😐';
}

function moodLabel(score) {
    return ['', 'とても悪い', '悪い', '普通', '良い', 'とても良い'][score] || '普通';
}

function priorityLabel(p) {
    return ['', '🟢 低', '🟡 中', '🔴 高'][p] || '🟡 中';
}

function priorityClass(p) {
    return `priority-${p}`;
}

// XSS防止：HTMLエスケープ
function esc(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#39;');
}

// ===== ナビゲーション =====
function navigateTo(section) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));

    const sectionEl = document.getElementById(`section-${section}`);
    const navBtn = document.querySelector(`.nav-btn[data-section="${section}"]`);

    if (sectionEl) sectionEl.classList.add('active');
    if (navBtn) navBtn.classList.add('active');

    state.currentSection = section;
    document.querySelector('.app-main').scrollTop = 0;

    // セクションごとにデータを読み込む
    if (section === 'home')     loadHome();
    if (section === 'diary')    loadDiaries();
    if (section === 'todo')     loadTodos();
    if (section === 'calendar') loadCalendar();
    if (section === 'mood')     loadMoods();
}

// ===== 認証 =====
async function checkAuth() {
    try {
        const res = await api('GET', '/api/me');
        if (res.logged_in) showApp(res.username);
    } catch (e) {
        // ログインしていない場合は認証画面を表示
    }
}

function showApp(username) {
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    document.getElementById('header-username').textContent = username;
    requestNotificationPermission();
    navigateTo('home');
}

async function login() {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    if (!username || !password) {
        showToast('ユーザー名とパスワードを入力してください', 'error');
        return;
    }

    try {
        const res = await api('POST', '/api/login', { username, password });
        showApp(res.username || username);
        showToast('ログインしました 👋', 'success');
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function register() {
    const username = document.getElementById('reg-username').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;

    if (!username || !email || !password) {
        showToast('すべての項目を入力してください', 'error');
        return;
    }

    try {
        const res = await api('POST', '/api/register', { username, email, password });
        showApp(res.username || username);
        showToast('登録が完了しました 🎉', 'success');
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function logout() {
    try { await api('POST', '/api/logout'); } catch (e) {}
    document.getElementById('app').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
    showLogin();
}

function showLogin() {
    document.getElementById('login-form').classList.remove('hidden');
    document.getElementById('register-form').classList.add('hidden');
}

function showRegister() {
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.remove('hidden');
}

// ===== 通知 =====
async function requestNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
    }
}

function sendNotification(title, body) {
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, icon: '/static/icons/icon-192.svg' });
    }
}

// ===== ホーム =====
async function loadHome() {
    // 挨拶文
    const hour = new Date().getHours();
    let greeting = 'こんにちは';
    if (hour < 12) greeting = 'おはようございます';
    else if (hour >= 18) greeting = 'こんばんは';
    document.getElementById('greeting-text').textContent = `${greeting}！✨`;
    document.getElementById('today-date').textContent = formatDate(todayStr());

    try {
        // 並行してデータ取得
        const [diaries, todos, moods] = await Promise.all([
            api('GET', '/api/diary'),
            api('GET', '/api/todo'),
            api('GET', '/api/mood?days=30')
        ]);

        state.diaries = diaries;
        state.todos = todos;
        state.moods = moods;

        // 統計カード
        document.getElementById('stat-diary-count').textContent = diaries.length;
        document.getElementById('stat-todo-done').textContent = todos.filter(t => t.completed).length;
        document.getElementById('stat-todo-pending').textContent = todos.filter(t => !t.completed).length;

        if (moods.length > 0) {
            const avg = moods.reduce((s, m) => s + m.mood_score, 0) / moods.length;
            document.getElementById('stat-mood-avg').textContent = moodEmoji(Math.round(avg));
        }

        // 今日のタスク（なければ未完了タスク上位5件）
        const todayTodos = todos.filter(t => !t.completed && t.due_date === todayStr());
        const displayTodos = todayTodos.length > 0
            ? todayTodos
            : todos.filter(t => !t.completed).slice(0, 5);

        const homeTodosEl = document.getElementById('home-todos');
        if (displayTodos.length === 0) {
            homeTodosEl.innerHTML = '<p class="text-muted">未完了のタスクはありません 🎉</p>';
        } else {
            homeTodosEl.innerHTML = displayTodos.map(t => `
                <div class="todo-item ${t.completed ? 'completed' : ''}">
                    <div class="todo-checkbox ${t.completed ? 'checked' : ''}"
                         onclick="toggleTodo(${t.id}, ${!t.completed})">
                        ${t.completed ? '✓' : ''}
                    </div>
                    <div class="todo-body">
                        <div class="todo-title">${esc(t.title)}</div>
                        ${t.due_date ? `<div class="todo-due">📅 ${formatDate(t.due_date)}</div>` : ''}
                    </div>
                </div>
            `).join('');
        }

        // 最近の日記（3件）
        const recentDiaries = diaries.slice(0, 3);
        const homeDiariesEl = document.getElementById('home-diaries');
        if (recentDiaries.length === 0) {
            homeDiariesEl.innerHTML = '<p class="text-muted">日記がまだありません。最初の一筆を書きましょう！</p>';
        } else {
            homeDiariesEl.innerHTML = recentDiaries.map(d => `
                <div class="diary-entry" onclick="navigateTo('diary')" style="cursor:pointer">
                    <div class="diary-entry-header">
                        <span class="diary-entry-date">${formatDate(d.entry_date)}</span>
                        <span class="diary-entry-mood">${moodEmoji(d.mood)}</span>
                    </div>
                    <div class="diary-entry-title">${esc(d.title)}</div>
                    <div class="diary-entry-preview">${esc(d.content)}</div>
                </div>
            `).join('');
        }

    } catch (e) {
        showToast('データの読み込みに失敗しました', 'error');
    }
}

// ===== 日記 =====
async function loadDiaries() {
    try {
        state.diaries = await api('GET', '/api/diary');
        renderDiaries();
    } catch (e) {
        showToast('日記の読み込みに失敗しました', 'error');
    }
}

function renderDiaries() {
    const el = document.getElementById('diary-list');
    if (state.diaries.length === 0) {
        el.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">📝</span>
                <p>まだ日記がありません</p>
                <p>「+ 書く」ボタンで最初の日記を書きましょう！</p>
            </div>`;
        return;
    }

    el.innerHTML = state.diaries.map(d => `
        <div class="diary-entry">
            <div class="diary-entry-header">
                <span class="diary-entry-date">${formatDate(d.entry_date)}</span>
                <span class="diary-entry-mood">${moodEmoji(d.mood)}</span>
            </div>
            <div class="diary-entry-title">${esc(d.title)}</div>
            <div class="diary-entry-preview">${esc(d.content)}</div>
            <div class="entry-actions">
                <button class="btn btn-sm btn-secondary" onclick="editDiary(${d.id})">✏️ 編集</button>
                <button class="btn btn-sm btn-danger" onclick="deleteDiary(${d.id})">🗑️ 削除</button>
            </div>
        </div>
    `).join('');
}

function openDiaryModal(entryId = null) {
    state.editingDiaryId = entryId;

    if (entryId) {
        const e = state.diaries.find(d => d.id === entryId);
        document.getElementById('diary-modal-title').textContent = '日記を編集';
        document.getElementById('diary-id').value = e.id;
        document.getElementById('diary-date').value = e.entry_date;
        document.getElementById('diary-title').value = e.title;
        document.getElementById('diary-content').value = e.content;
        selectDiaryMood(e.mood);
    } else {
        document.getElementById('diary-modal-title').textContent = '日記を書く';
        document.getElementById('diary-id').value = '';
        document.getElementById('diary-date').value = todayStr();
        document.getElementById('diary-title').value = '';
        document.getElementById('diary-content').value = '';
        selectDiaryMood(3);
    }

    document.getElementById('diary-modal').classList.remove('hidden');
    setTimeout(() => document.getElementById('diary-title').focus(), 300);
}

function closeDiaryModal() {
    document.getElementById('diary-modal').classList.add('hidden');
}

function selectDiaryMood(mood) {
    state.selectedDiaryMood = mood;
    document.getElementById('diary-mood').value = mood;
    document.querySelectorAll('[data-diary-mood]').forEach(btn => {
        btn.classList.toggle('selected', parseInt(btn.dataset.diaryMood) === mood);
    });
}

async function saveDiary() {
    const title = document.getElementById('diary-title').value.trim();
    const content = document.getElementById('diary-content').value.trim();
    const entry_date = document.getElementById('diary-date').value;
    const mood = parseInt(document.getElementById('diary-mood').value) || 3;

    if (!title || !content) {
        showToast('タイトルと本文を入力してください', 'error');
        return;
    }

    try {
        const data = { title, content, entry_date, mood };

        if (state.editingDiaryId) {
            await api('PUT', `/api/diary/${state.editingDiaryId}`, data);
            showToast('日記を更新しました ✅', 'success');
        } else {
            await api('POST', '/api/diary', data);
            showToast('日記を保存しました 📝', 'success');
        }

        closeDiaryModal();
        loadDiaries();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function editDiary(id) { openDiaryModal(id); }

async function deleteDiary(id) {
    if (!confirm('この日記を削除しますか？')) return;
    try {
        await api('DELETE', `/api/diary/${id}`);
        showToast('削除しました', 'success');
        loadDiaries();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// ===== ToDo =====
async function loadTodos() {
    try {
        state.todos = await api('GET', '/api/todo');
        renderTodos();
    } catch (e) {
        showToast('タスクの読み込みに失敗しました', 'error');
    }
}

function filterTodos(filter, btn) {
    state.todoFilter = filter;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderTodos();
}

function renderTodos() {
    const el = document.getElementById('todo-list');
    let todos = [...state.todos];

    if (state.todoFilter === 'pending') todos = todos.filter(t => !t.completed);
    else if (state.todoFilter === 'done') todos = todos.filter(t => t.completed);

    if (todos.length === 0) {
        el.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">${state.todoFilter === 'done' ? '🎉' : '✅'}</span>
                <p>${state.todoFilter === 'done' ? '完了したタスクはありません' : 'タスクがありません'}</p>
                ${state.todoFilter !== 'done' ? '<p>「+ 追加」ボタンでタスクを追加しましょう！</p>' : ''}
            </div>`;
        return;
    }

    // 優先度でソート（高→中→低、完了は後ろ）
    todos.sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return b.priority - a.priority;
    });

    el.innerHTML = todos.map(t => `
        <div class="todo-item ${t.completed ? 'completed' : ''}">
            <div class="todo-checkbox ${t.completed ? 'checked' : ''}"
                 onclick="toggleTodo(${t.id}, ${!t.completed})">
                ${t.completed ? '✓' : ''}
            </div>
            <div class="todo-body">
                <div class="todo-title">${esc(t.title)}</div>
                <div class="todo-meta">
                    ${t.due_date ? `<span class="todo-due">📅 ${formatDate(t.due_date)}</span>` : ''}
                    <span class="priority-badge ${priorityClass(t.priority)}">${priorityLabel(t.priority)}</span>
                </div>
                ${t.description ? `<div class="todo-desc">${esc(t.description)}</div>` : ''}
            </div>
            <div class="todo-actions">
                <button class="btn-icon" onclick="editTodo(${t.id})" title="編集">✏️</button>
                <button class="btn-icon" onclick="deleteTodo(${t.id})" title="削除">🗑️</button>
            </div>
        </div>
    `).join('');
}

function openTodoModal(todoId = null) {
    state.editingTodoId = todoId;

    if (todoId) {
        const t = state.todos.find(todo => todo.id === todoId);
        document.getElementById('todo-modal-title').textContent = 'タスクを編集';
        document.getElementById('todo-id').value = t.id;
        document.getElementById('todo-title').value = t.title;
        document.getElementById('todo-description').value = t.description || '';
        document.getElementById('todo-due-date').value = t.due_date || '';
        document.getElementById('todo-priority').value = t.priority;
    } else {
        document.getElementById('todo-modal-title').textContent = 'タスクを追加';
        document.getElementById('todo-id').value = '';
        document.getElementById('todo-title').value = '';
        document.getElementById('todo-description').value = '';
        document.getElementById('todo-due-date').value = '';
        document.getElementById('todo-priority').value = '2';
    }

    document.getElementById('todo-modal').classList.remove('hidden');
    setTimeout(() => document.getElementById('todo-title').focus(), 300);
}

function closeTodoModal() {
    document.getElementById('todo-modal').classList.add('hidden');
}

async function saveTodo() {
    const title = document.getElementById('todo-title').value.trim();
    const description = document.getElementById('todo-description').value.trim();
    const due_date = document.getElementById('todo-due-date').value;
    const priority = parseInt(document.getElementById('todo-priority').value);

    if (!title) {
        showToast('タスク名を入力してください', 'error');
        return;
    }

    try {
        const data = { title, description, due_date: due_date || null, priority };

        if (state.editingTodoId) {
            await api('PUT', `/api/todo/${state.editingTodoId}`, data);
            showToast('タスクを更新しました ✅', 'success');
        } else {
            await api('POST', '/api/todo', data);
            showToast('タスクを追加しました 📋', 'success');
        }

        closeTodoModal();
        loadTodos();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function editTodo(id) { openTodoModal(id); }

async function toggleTodo(id, completed) {
    try {
        await api('PUT', `/api/todo/${id}`, { completed });

        if (completed) {
            showToast('タスク完了！お疲れ様です 🎉', 'success');
            sendNotification('MyDiary', 'タスクを完了しました！');
        }

        state.todos = state.todos.map(t => t.id === id ? { ...t, completed } : t);

        if (state.currentSection === 'home') renderHomeTodos();
        else renderTodos();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function renderHomeTodos() {
    const displayTodos = state.todos.filter(t => !t.completed).slice(0, 5);
    const el = document.getElementById('home-todos');
    if (!el) return;
    if (displayTodos.length === 0) {
        el.innerHTML = '<p class="text-muted">未完了のタスクはありません 🎉</p>';
        return;
    }
    el.innerHTML = displayTodos.map(t => `
        <div class="todo-item">
            <div class="todo-checkbox" onclick="toggleTodo(${t.id}, true)"></div>
            <div class="todo-body">
                <div class="todo-title">${esc(t.title)}</div>
                ${t.due_date ? `<div class="todo-due">📅 ${formatDate(t.due_date)}</div>` : ''}
            </div>
        </div>
    `).join('');
}

async function deleteTodo(id) {
    if (!confirm('このタスクを削除しますか？')) return;
    try {
        await api('DELETE', `/api/todo/${id}`);
        showToast('削除しました', 'success');
        loadTodos();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// ===== カレンダー =====
async function loadCalendar() {
    renderCalendarTitle();
    try {
        state.calendarData = await api('GET', `/api/calendar/${state.currentYear}/${state.currentMonth}`);
        renderCalendar();
    } catch (e) {
        showToast('カレンダーの読み込みに失敗しました', 'error');
    }
}

function renderCalendarTitle() {
    document.getElementById('calendar-title').textContent =
        `${state.currentYear}年 ${state.currentMonth}月`;
}

function renderCalendar() {
    const { currentYear: year, currentMonth: month, calendarData } = state;
    const today = new Date();
    const firstWeekday = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const prevMonthDays = new Date(year, month - 1, 0).getDate();
    const weekdays = ['日', '月', '火', '水', '木', '金', '土'];

    let html = `
        <div class="calendar-weekdays">
            ${weekdays.map((w, i) => `
                <div class="calendar-weekday" style="${i===0?'color:#fca5a5':i===6?'color:#93c5fd':''}">
                    ${w}
                </div>
            `).join('')}
        </div>
        <div class="calendar-days">
    `;

    // 前月の日
    for (let i = firstWeekday - 1; i >= 0; i--) {
        html += `<div class="calendar-day other-month">${prevMonthDays - i}</div>`;
    }

    // 当月の日
    for (let day = 1; day <= daysInMonth; day++) {
        const isToday = today.getFullYear() === year && today.getMonth() + 1 === month && today.getDate() === day;
        const dayData = calendarData[day] || {};
        const hasDiary = dayData.has_diary;
        const hasTodo = dayData.has_todo;
        const moodScore = dayData.mood;
        const weekday = new Date(year, month - 1, day).getDay();

        let colorStyle = '';
        if (!isToday) {
            if (weekday === 0) colorStyle = 'color:#ef4444';
            else if (weekday === 6) colorStyle = 'color:#3b82f6';
        }

        html += `
            <div class="calendar-day ${isToday ? 'today' : ''} ${(hasDiary || hasTodo) ? 'has-entry' : ''}"
                 style="${colorStyle}"
                 onclick="showDayDetail(${day})">
                ${moodScore && !isToday ? `<span class="day-mood">${moodEmoji(moodScore)}</span>` : ''}
                <span>${day}</span>
                ${(hasDiary || hasTodo) ? `
                    <div class="day-dots">
                        ${hasDiary ? '<span class="day-dot"></span>' : ''}
                        ${hasTodo ? '<span class="day-dot" style="background:var(--success)"></span>' : ''}
                    </div>
                ` : '<div class="day-dots"></div>'}
            </div>
        `;
    }

    // 翌月の日
    const remaining = (7 - ((firstWeekday + daysInMonth) % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
        html += `<div class="calendar-day other-month">${i}</div>`;
    }

    html += '</div>';
    document.getElementById('calendar-grid').innerHTML = html;
    document.getElementById('calendar-day-detail').classList.add('hidden');
}

async function changeMonth(delta) {
    state.currentMonth += delta;
    if (state.currentMonth > 12) { state.currentMonth = 1; state.currentYear++; }
    if (state.currentMonth < 1)  { state.currentMonth = 12; state.currentYear--; }
    await loadCalendar();
}

function showDayDetail(day) {
    const dateStr = `${state.currentYear}-${String(state.currentMonth).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const dayData = state.calendarData[day] || {};

    document.getElementById('detail-date').textContent = formatDate(dateStr);

    let content = '';
    if (dayData.has_diary) content += `<p style="margin-bottom:6px">📝 日記の記録あり</p>`;
    if (dayData.has_todo) content += `<p style="margin-bottom:6px">✅ タスクあり</p>`;
    if (dayData.mood) content += `<p>気分: ${moodEmoji(dayData.mood)} ${moodLabel(dayData.mood)}</p>`;
    if (!content) content = '<p class="text-muted">この日の記録はありません</p>';

    document.getElementById('detail-content').innerHTML = content;
    document.getElementById('calendar-day-detail').classList.remove('hidden');
}

// ===== 気分トラッカー =====
async function loadMoods() {
    try {
        state.moods = await api('GET', '/api/mood?days=30');
        renderMoodChart();
        renderMoodStats();

        // 今日の気分をセット
        const todayMood = state.moods.find(m => m.entry_date === todayStr());
        if (todayMood) {
            selectMood(todayMood.mood_score);
            document.getElementById('mood-note').value = todayMood.note || '';
        } else {
            state.selectedMood = null;
            document.querySelectorAll('[data-mood]').forEach(b => b.classList.remove('selected'));
            document.getElementById('mood-label-text').textContent = '気分を選んでください';
            document.getElementById('mood-note').value = '';
        }
    } catch (e) {
        showToast('気分データの読み込みに失敗しました', 'error');
    }
}

function selectMood(mood) {
    state.selectedMood = mood;
    document.querySelectorAll('[data-mood]').forEach(btn => {
        btn.classList.toggle('selected', parseInt(btn.dataset.mood) === mood);
    });
    document.getElementById('mood-label-text').textContent =
        `${moodEmoji(mood)} ${moodLabel(mood)}`;
}

async function saveMood() {
    if (!state.selectedMood) {
        showToast('気分を選択してください', 'error');
        return;
    }

    const note = document.getElementById('mood-note').value.trim();

    try {
        await api('POST', '/api/mood', {
            mood_score: state.selectedMood,
            note,
            entry_date: todayStr()
        });
        showToast(`気分を記録しました ${moodEmoji(state.selectedMood)}`, 'success');
        loadMoods();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function renderMoodChart() {
    const canvas = document.getElementById('mood-chart');

    if (state.moodChart) {
        state.moodChart.destroy();
        state.moodChart = null;
    }

    if (state.moods.length === 0) {
        canvas.parentElement.innerHTML =
            '<p class="text-muted text-center" style="padding:30px">まだ気分の記録がありません</p>';
        return;
    }

    // Canvas要素を再生成（destroyだけでは不十分な場合があるため）
    if (!canvas.tagName) return;

    const labels = state.moods.map(m => {
        const d = new Date(m.entry_date + 'T00:00:00');
        return `${d.getMonth() + 1}/${d.getDate()}`;
    });
    const scores = state.moods.map(m => m.mood_score);

    const pointColors = scores.map(v => {
        const colors = ['', '#ef4444', '#f97316', '#eab308', '#22c55e', '#6366f1'];
        return colors[v] || '#7c3aed';
    });

    state.moodChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                label: '気分',
                data: scores,
                borderColor: '#7c3aed',
                backgroundColor: 'rgba(124, 58, 237, 0.08)',
                borderWidth: 2.5,
                pointBackgroundColor: pointColors,
                pointBorderColor: pointColors,
                pointRadius: 6,
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    min: 0.5,
                    max: 5.5,
                    ticks: {
                        stepSize: 1,
                        callback: v => Number.isInteger(v) ? moodEmoji(v) : ''
                    },
                    grid: { color: 'rgba(0,0,0,0.05)' }
                },
                x: {
                    ticks: { maxTicksLimit: 10, font: { size: 11 } },
                    grid: { display: false }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ${moodEmoji(ctx.raw)} ${moodLabel(ctx.raw)}`
                    }
                }
            }
        }
    });
}

function renderMoodStats() {
    const el = document.getElementById('mood-stats');
    if (state.moods.length === 0) {
        el.innerHTML = '<p class="text-muted">データがありません</p>';
        return;
    }

    const scores = state.moods.map(m => m.mood_score);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const maxVal = Math.max(...scores);
    const minVal = Math.min(...scores);

    const counts = [0, 0, 0, 0, 0, 0];
    scores.forEach(s => counts[s]++);

    el.innerHTML = `
        <div class="stats-grid" style="margin-bottom:16px">
            <div class="stat-card card" style="margin-bottom:0">
                <span class="stat-icon">${moodEmoji(Math.round(avg))}</span>
                <span class="stat-number" style="font-size:1.3rem">${avg.toFixed(1)}</span>
                <span class="stat-label">平均</span>
            </div>
            <div class="stat-card card" style="margin-bottom:0">
                <span class="stat-icon">${moodEmoji(maxVal)}</span>
                <span class="stat-number" style="font-size:1.3rem">${maxVal}</span>
                <span class="stat-label">最高</span>
            </div>
            <div class="stat-card card" style="margin-bottom:0">
                <span class="stat-icon">${moodEmoji(minVal)}</span>
                <span class="stat-number" style="font-size:1.3rem">${minVal}</span>
                <span class="stat-label">最低</span>
            </div>
            <div class="stat-card card" style="margin-bottom:0">
                <span class="stat-icon">📊</span>
                <span class="stat-number" style="font-size:1.3rem">${scores.length}</span>
                <span class="stat-label">記録数</span>
            </div>
        </div>
        <div>
            ${[5, 4, 3, 2, 1].map(score => {
                const pct = scores.length > 0 ? (counts[score] / scores.length * 100) : 0;
                return `
                    <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
                        <span style="width:30px;text-align:center;font-size:1.1rem">${moodEmoji(score)}</span>
                        <div style="flex:1;background:var(--border);border-radius:4px;height:10px;overflow:hidden">
                            <div style="width:${pct}%;height:100%;background:var(--primary);border-radius:4px;transition:width 0.6s ease"></div>
                        </div>
                        <span style="width:28px;text-align:right;font-size:0.8rem;color:var(--text-muted)">${counts[score]}</span>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

// ===== キーボードショートカット =====
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeDiaryModal();
        closeTodoModal();
    }
    // 認証画面でEnterキー
    if (e.key === 'Enter') {
        const authScreen = document.getElementById('auth-screen');
        if (!authScreen.classList.contains('hidden')) {
            if (!document.getElementById('login-form').classList.contains('hidden')) {
                login();
            } else {
                register();
            }
        }
    }
});

// モーダルの外側クリックで閉じる
document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
        if (e.target === overlay) {
            closeDiaryModal();
            closeTodoModal();
        }
    });
});

// ===== PWA Service Worker 登録 =====
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js')
            .then(reg => console.log('✅ SW registered:', reg.scope))
            .catch(err => console.log('⚠️ SW error:', err));
    });
}

// ===== 初期化 =====
document.addEventListener('DOMContentLoaded', async () => {
    await checkAuth();
});

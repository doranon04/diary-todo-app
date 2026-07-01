from flask import Flask, render_template, request, jsonify, session, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import datetime, date
from functools import wraps
import calendar
import os

app = Flask(__name__)
app.config['SECRET_KEY'] = 'mydiary-secret-key-2024-change-in-production'
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///diary_todo.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)


# ==================================================
# データベースモデル（テーブル定義）
# ==================================================

class User(db.Model):
    """ユーザーテーブル"""
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(256), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    diaries = db.relationship('DiaryEntry', backref='user', lazy=True, cascade='all, delete-orphan')
    todos = db.relationship('Todo', backref='user', lazy=True, cascade='all, delete-orphan')
    moods = db.relationship('MoodEntry', backref='user', lazy=True, cascade='all, delete-orphan')


class DiaryEntry(db.Model):
    """日記テーブル"""
    __tablename__ = 'diary_entries'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    entry_date = db.Column(db.Date, nullable=False, default=date.today)
    title = db.Column(db.String(200), nullable=False)
    content = db.Column(db.Text, nullable=False)
    mood = db.Column(db.Integer, default=3)  # 1〜5 の気分スコア
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'entry_date': self.entry_date.isoformat(),
            'title': self.title,
            'content': self.content,
            'mood': self.mood,
            'created_at': self.created_at.isoformat()
        }


class Todo(db.Model):
    """ToDoテーブル"""
    __tablename__ = 'todos'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)
    completed = db.Column(db.Boolean, default=False)
    due_date = db.Column(db.Date)
    priority = db.Column(db.Integer, default=2)  # 1=低, 2=中, 3=高
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'description': self.description,
            'completed': self.completed,
            'due_date': self.due_date.isoformat() if self.due_date else None,
            'priority': self.priority,
            'created_at': self.created_at.isoformat()
        }


class MoodEntry(db.Model):
    """気分記録テーブル"""
    __tablename__ = 'mood_entries'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    entry_date = db.Column(db.Date, nullable=False, default=date.today)
    mood_score = db.Column(db.Integer, nullable=False)  # 1〜5
    note = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'entry_date': self.entry_date.isoformat(),
            'mood_score': self.mood_score,
            'note': self.note
        }


# ==================================================
# デコレータ：ログイン必須チェック
# ==================================================

def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'ログインが必要です'}), 401
        return f(*args, **kwargs)
    return decorated


# ==================================================
# ルート：基本ページ
# ==================================================

@app.route('/')
def index():
    return render_template('index.html')


@app.route('/sw.js')
def service_worker():
    """Service Workerはルートから配信する必要がある"""
    return send_from_directory('static/js', 'sw.js', mimetype='application/javascript')


# ==================================================
# API：認証（ログイン・登録・ログアウト）
# ==================================================

@app.route('/api/me')
def me():
    if 'user_id' not in session:
        return jsonify({'logged_in': False})
    return jsonify({'logged_in': True, 'username': session.get('username')})


@app.route('/api/register', methods=['POST'])
def register():
    data = request.get_json()
    username = data.get('username', '').strip()
    email = data.get('email', '').strip()
    password = data.get('password', '')

    if not username or not email or not password:
        return jsonify({'error': 'すべての項目を入力してください'}), 400
    if len(password) < 6:
        return jsonify({'error': 'パスワードは6文字以上にしてください'}), 400
    if User.query.filter_by(username=username).first():
        return jsonify({'error': 'このユーザー名は既に使われています'}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({'error': 'このメールアドレスは既に使われています'}), 400

    user = User(username=username, email=email, password_hash=generate_password_hash(password))
    db.session.add(user)
    db.session.commit()

    session['user_id'] = user.id
    session['username'] = user.username
    return jsonify({'message': '登録完了', 'username': user.username}), 201


@app.route('/api/login', methods=['POST'])
def login():
    data = request.get_json()
    username = data.get('username', '').strip()
    password = data.get('password', '')

    user = User.query.filter_by(username=username).first()
    if not user or not check_password_hash(user.password_hash, password):
        return jsonify({'error': 'ユーザー名またはパスワードが違います'}), 401

    session['user_id'] = user.id
    session['username'] = user.username
    return jsonify({'message': 'ログイン成功', 'username': user.username})


@app.route('/api/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({'message': 'ログアウトしました'})


# ==================================================
# API：日記
# ==================================================

@app.route('/api/diary', methods=['GET'])
@login_required
def get_diaries():
    entries = DiaryEntry.query.filter_by(user_id=session['user_id'])\
        .order_by(DiaryEntry.entry_date.desc()).all()
    return jsonify([e.to_dict() for e in entries])


@app.route('/api/diary', methods=['POST'])
@login_required
def create_diary():
    data = request.get_json()
    entry_date = date.fromisoformat(data.get('entry_date', date.today().isoformat()))

    entry = DiaryEntry(
        user_id=session['user_id'],
        entry_date=entry_date,
        title=data.get('title', ''),
        content=data.get('content', ''),
        mood=data.get('mood', 3)
    )
    db.session.add(entry)

    # 気分も自動記録（その日の記録がなければ）
    if not MoodEntry.query.filter_by(user_id=session['user_id'], entry_date=entry_date).first():
        db.session.add(MoodEntry(user_id=session['user_id'], entry_date=entry_date, mood_score=entry.mood))

    db.session.commit()
    return jsonify(entry.to_dict()), 201


@app.route('/api/diary/<int:entry_id>', methods=['PUT'])
@login_required
def update_diary(entry_id):
    entry = DiaryEntry.query.filter_by(id=entry_id, user_id=session['user_id']).first_or_404()
    data = request.get_json()

    entry.title = data.get('title', entry.title)
    entry.content = data.get('content', entry.content)
    entry.mood = data.get('mood', entry.mood)
    entry.updated_at = datetime.utcnow()
    db.session.commit()
    return jsonify(entry.to_dict())


@app.route('/api/diary/<int:entry_id>', methods=['DELETE'])
@login_required
def delete_diary(entry_id):
    entry = DiaryEntry.query.filter_by(id=entry_id, user_id=session['user_id']).first_or_404()
    db.session.delete(entry)
    db.session.commit()
    return jsonify({'message': '削除しました'})


# ==================================================
# API：ToDo
# ==================================================

@app.route('/api/todo', methods=['GET'])
@login_required
def get_todos():
    todos = Todo.query.filter_by(user_id=session['user_id'])\
        .order_by(Todo.created_at.desc()).all()
    return jsonify([t.to_dict() for t in todos])


@app.route('/api/todo', methods=['POST'])
@login_required
def create_todo():
    data = request.get_json()
    todo = Todo(
        user_id=session['user_id'],
        title=data.get('title', ''),
        description=data.get('description', ''),
        due_date=date.fromisoformat(data['due_date']) if data.get('due_date') else None,
        priority=data.get('priority', 2)
    )
    db.session.add(todo)
    db.session.commit()
    return jsonify(todo.to_dict()), 201


@app.route('/api/todo/<int:todo_id>', methods=['PUT'])
@login_required
def update_todo(todo_id):
    todo = Todo.query.filter_by(id=todo_id, user_id=session['user_id']).first_or_404()
    data = request.get_json()

    if 'completed' in data:
        todo.completed = data['completed']
    if 'title' in data:
        todo.title = data['title']
    if 'description' in data:
        todo.description = data['description']
    if 'due_date' in data:
        todo.due_date = date.fromisoformat(data['due_date']) if data['due_date'] else None
    if 'priority' in data:
        todo.priority = data['priority']

    db.session.commit()
    return jsonify(todo.to_dict())


@app.route('/api/todo/<int:todo_id>', methods=['DELETE'])
@login_required
def delete_todo(todo_id):
    todo = Todo.query.filter_by(id=todo_id, user_id=session['user_id']).first_or_404()
    db.session.delete(todo)
    db.session.commit()
    return jsonify({'message': '削除しました'})


# ==================================================
# API：気分
# ==================================================

@app.route('/api/mood', methods=['GET'])
@login_required
def get_moods():
    from datetime import timedelta
    days = request.args.get('days', 30, type=int)
    start_date = date.today() - timedelta(days=days)
    moods = MoodEntry.query.filter(
        MoodEntry.user_id == session['user_id'],
        MoodEntry.entry_date >= start_date
    ).order_by(MoodEntry.entry_date.asc()).all()
    return jsonify([m.to_dict() for m in moods])


@app.route('/api/mood', methods=['POST'])
@login_required
def save_mood():
    data = request.get_json()
    entry_date = date.fromisoformat(data.get('entry_date', date.today().isoformat()))

    mood = MoodEntry.query.filter_by(user_id=session['user_id'], entry_date=entry_date).first()
    if mood:
        mood.mood_score = data.get('mood_score', mood.mood_score)
        mood.note = data.get('note', mood.note)
    else:
        mood = MoodEntry(
            user_id=session['user_id'],
            entry_date=entry_date,
            mood_score=data.get('mood_score', 3),
            note=data.get('note', '')
        )
        db.session.add(mood)

    db.session.commit()
    return jsonify(mood.to_dict()), 201


# ==================================================
# API：カレンダー（月別データ）
# ==================================================

@app.route('/api/calendar/<int:year>/<int:month>')
@login_required
def get_calendar_data(year, month):
    first_day = date(year, month, 1)
    last_day = date(year, month, calendar.monthrange(year, month)[1])
    uid = session['user_id']

    diaries = DiaryEntry.query.filter(
        DiaryEntry.user_id == uid,
        DiaryEntry.entry_date >= first_day,
        DiaryEntry.entry_date <= last_day
    ).all()

    todos = Todo.query.filter(
        Todo.user_id == uid,
        Todo.due_date >= first_day,
        Todo.due_date <= last_day
    ).all()

    moods = MoodEntry.query.filter(
        MoodEntry.user_id == uid,
        MoodEntry.entry_date >= first_day,
        MoodEntry.entry_date <= last_day
    ).all()

    data = {}
    for d in diaries:
        day = d.entry_date.day
        data.setdefault(day, {})
        data[day]['has_diary'] = True
        data[day]['mood'] = d.mood

    for t in todos:
        if t.due_date:
            day = t.due_date.day
            data.setdefault(day, {})
            data[day]['has_todo'] = True

    for m in moods:
        day = m.entry_date.day
        data.setdefault(day, {})
        data[day]['mood'] = m.mood_score

    return jsonify(data)


# ==================================================
# 起動
# ==================================================

if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        print("データベース初期化完了")
    print("http://localhost:5000 でアクセスできます")
    app.run(debug=True, port=5000)

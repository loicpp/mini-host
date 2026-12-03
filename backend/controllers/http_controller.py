import os
from flask import request, jsonify, Flask
from core.animator_api import AnimatorApi

def register_routes(app: Flask, api: AnimatorApi):
    @app.route('/api/test_connection')
    def test_connection():
        api.ui_connected = True
        return jsonify({"status": "ok"})

    @app.route('/api/config', methods=['GET', 'POST'])
    def config():
        if request.method == 'POST':
            return jsonify(api.save_config(request.json))
        return jsonify(api.load_config())

    @app.route('/api/playlists', methods=['GET', 'POST'])
    def playlists_api():
        if request.method == 'POST':
            return jsonify(api.save_playlists(request.json))
        return jsonify(api.load_playlists())

    @app.route('/api/presets', methods=['GET', 'POST'])
    def presets_api():
        if request.method == 'POST':
            return jsonify(api.save_presets(request.json))
        return jsonify(api.load_presets())

    @app.route('/api/soundcloud/search', methods=['GET'])
    def soundcloud_search():
        query = request.args.get('q', '')
        if not query:
            return jsonify([])
        return jsonify(api.search_soundcloud(query))

    @app.route('/api/playlists/generate', methods=['POST'])
    def generate_playlist():
        data = request.json or {}
        theme = data.get('theme', '')
        limit = data.get('limit', 10)
        return jsonify(api.generate_playlist(theme, limit))

    @app.route('/api/game', methods=['GET', 'POST'])
    def game_state_api():
        if request.method == 'POST':
            return jsonify(api.save_game_state(request.json))
        return jsonify(api.load_game_state())

    @app.route('/api/game/history', methods=['GET', 'POST', 'DELETE'])
    def current_game_history_api():
        if request.method == 'POST':
            return jsonify(api.save_current_game_history(request.json or {}))
        if request.method == 'DELETE':
            return jsonify(api.clear_current_game_history())
        return jsonify(api.load_current_game_history())

    @app.route('/api/history', methods=['GET', 'POST'])
    def history_api():
        if request.method == 'POST':
            return jsonify(api.save_history_entry(request.json or {}))
        return jsonify(api.load_history())



    @app.route('/api/dialog/folder')
    def dialog_folder():
        import tkinter as tk
        from tkinter import filedialog
        import glob
        from core.locales import get_locale
        
        try:
            root = tk.Tk()
            root.withdraw()
            root.attributes('-topmost', True)
            loc = get_locale(getattr(api, 'current_language', 'fr'))
            folder_path = filedialog.askdirectory(parent=root, title=loc["dialog_folder_title"])
            root.destroy()
            
            if not folder_path:
                return jsonify([])
                
            files = []
            for ext in ('*.mp3', '*.wav', '*.ogg', '*.MP3', '*.WAV', '*.OGG'):
                files.extend(glob.glob(os.path.join(folder_path, ext)))
            return jsonify(files)
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route('/api/dialog/file')
    def dialog_file():
        import tkinter as tk
        from tkinter import filedialog
        from core.locales import get_locale
        
        try:
            root = tk.Tk()
            root.withdraw()
            root.attributes('-topmost', True)
            loc = get_locale(getattr(api, 'current_language', 'fr'))
            files = filedialog.askopenfilenames(
                parent=root,
                title=loc["dialog_files_title"],
                filetypes=[(loc["dialog_audio_files"], "*.mp3 *.wav *.ogg")]
            )
            root.destroy()
            
            if not files:
                return jsonify([])
            return jsonify(list(files))
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route('/api/stream')
    def stream_file():
        from flask import send_file
        path = request.args.get('path')
        if not path or not os.path.exists(path) or not os.path.isfile(path):
            return "File not found", 404
            
        # Security check: ensure it's a music file
        if not path.lower().endswith(('.mp3', '.wav', '.ogg')):
            return "Invalid file format. Only music files are allowed.", 403
            
        return send_file(path, conditional=True)

    @app.route('/', defaults={'path': ''})
    @app.route('/<path:path>')
    def serve_spa(path):
        if path and os.path.exists(os.path.join(app.static_folder, path)):
            return app.send_static_file(path)
        return app.send_static_file('index.html')

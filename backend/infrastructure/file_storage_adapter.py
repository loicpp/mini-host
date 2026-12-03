import os
import json
import shutil
from typing import Dict, Any, List
from core.ports.storage_port import StoragePort

class FileStorageAdapter(StoragePort):
    def __init__(self, config_dir: str = None):
        if config_dir is None:
            if 'XDG_CONFIG_HOME' in os.environ:
                self.config_dir = os.path.join(os.environ['XDG_CONFIG_HOME'], "minihost", "blindtest")
            else:
                self.config_dir = os.path.expanduser("~/.minihost/blindtest")
        else:
            self.config_dir = config_dir
        os.makedirs(self.config_dir, exist_ok=True)

    @staticmethod
    def _normalize_config(config: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(config, dict):
            return {}
        normalized = dict(config)
        if "lastGameId" in normalized:
            legacy_id = normalized.pop("lastGameId")
            if legacy_id and "lastGame" not in normalized:
                normalized["lastGame"] = {"id": legacy_id, "version": None}
        return normalized

    def save_config(self, config_data: Dict[str, Any]) -> None:
        try:
            current = self.load_config() or {}
            for k, v in config_data.items():
                if k == "lastGameId":
                    if v is None:
                        current.pop("lastGame", None)
                    else:
                        current["lastGame"] = {"id": v, "version": None}
                elif k == "lastGame":
                    if v is None:
                        current.pop("lastGame", None)
                    elif isinstance(v, dict) and v.get("id"):
                        current["lastGame"] = {
                            "id": v.get("id"),
                            "version": v.get("version")
                        }
                    else:
                        current.pop("lastGame", None)
                elif v is None:
                    current.pop(k, None)
                else:
                    current[k] = v
            current.pop("lastGameId", None)
            with open(os.path.join(self.config_dir, "config.json"), "w", encoding="utf-8") as f:
                json.dump(current, f, ensure_ascii=False)
        except Exception:
            pass

    def load_config(self) -> Dict[str, Any]:
        try:
            cfg_path = os.path.join(self.config_dir, "config.json")
            
            # Legacy fallback
            old_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "regie_config.json")
            if not os.path.exists(cfg_path) and os.path.exists(old_path):
                shutil.copy(old_path, cfg_path)
                
            if os.path.exists(cfg_path):
                with open(cfg_path, "r", encoding="utf-8") as f:
                    return self._normalize_config(json.load(f))
        except Exception:
            pass
        return {}

    def save_playlists(self, playlists_data: List[Dict[str, Any]]) -> None:
        try:
            with open(os.path.join(self.config_dir, "playlists.json"), "w") as f:
                json.dump(playlists_data, f)
        except Exception:
            pass

    def load_playlists(self) -> List[Dict[str, Any]]:
        playlists = []
        try:
            pl_path = os.path.join(self.config_dir, "playlists.json")
            if os.path.exists(pl_path):
                with open(pl_path, "r") as f:
                    playlists = json.load(f)
            
            cfg_path = os.path.join(self.config_dir, "config.json")
            if not playlists and os.path.exists(cfg_path):
                with open(cfg_path, "r") as f:
                    config = json.load(f)
                    if "playlists" in config:
                        playlists = config["playlists"]
                        self.save_playlists(playlists)
                        del config["playlists"]
                        with open(cfg_path, "w") as fw:
                            json.dump(config, fw)
        except Exception:
            pass
        return playlists

    def save_game_state(self, state_data: Dict[str, Any]) -> None:
        try:
            current = self.load_game_state() or {}
            for k, v in state_data.items():
                if v is None:
                    current.pop(k, None)
                else:
                    current[k] = v
            with open(os.path.join(self.config_dir, "game.json"), "w") as f:
                json.dump(current, f)
        except Exception:
            pass

    def load_game_state(self) -> Dict[str, Any]:
        try:
            path = os.path.join(self.config_dir, "game.json")
            if os.path.exists(path):
                with open(path, "r") as f:
                    return json.load(f)
        except Exception as e:
            return {"error": str(e), "corrupted": True}
        return {}

    def save_presets(self, presets_data: List[Dict[str, Any]]) -> None:
        try:
            with open(os.path.join(self.config_dir, "presets.json"), "w") as f:
                json.dump(presets_data, f)
        except Exception:
            pass

    def load_presets(self) -> List[Dict[str, Any]]:
        presets = []
        try:
            pl_path = os.path.join(self.config_dir, "presets.json")
            if os.path.exists(pl_path):
                with open(pl_path, "r") as f:
                    presets = json.load(f)
        except Exception:
            pass
        return presets

    def save_history_entry(self, entry: Dict[str, Any]) -> None:
        try:
            history_path = os.path.join(self.config_dir, "history.jsonl")
            with open(history_path, "a", encoding="utf-8") as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception:
            pass

    def load_history(self) -> List[Dict[str, Any]]:
        entries = []
        try:
            history_path = os.path.join(self.config_dir, "history.jsonl")
            if os.path.exists(history_path):
                with open(history_path, "r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if line:
                            try:
                                entries.append(json.loads(line))
                            except Exception:
                                pass
        except Exception:
            pass
        return entries

    def save_current_game_history(self, history_data: Dict[str, Any]) -> None:
        try:
            path = os.path.join(self.config_dir, "game-history.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(history_data, f, ensure_ascii=False)
        except Exception:
            pass

    def load_current_game_history(self) -> Dict[str, Any]:
        try:
            path = os.path.join(self.config_dir, "game-history.json")
            if os.path.exists(path):
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, dict):
                        return data
        except Exception:
            pass
        return {}

    def clear_current_game_history(self) -> None:
        try:
            path = os.path.join(self.config_dir, "game-history.json")
            if os.path.exists(path):
                os.remove(path)
        except Exception:
            pass

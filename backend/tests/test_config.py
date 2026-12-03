import json
from infrastructure.file_storage_adapter import FileStorageAdapter


def test_file_storage_config_last_game_format(tmp_path):
    storage = FileStorageAdapter(config_dir=str(tmp_path))

    storage.save_config({
        "language": "fr",
        "lastGame": {"id": "ABCD", "version": "v1.2.3"},
    })

    raw = json.loads((tmp_path / "config.json").read_text(encoding="utf-8"))
    assert raw["lastGame"] == {"id": "ABCD", "version": "v1.2.3"}
    assert "lastGameId" not in raw

    # Merging another key preserves lastGame
    storage.save_config({"hasSeenTutorial": True})
    loaded = storage.load_config()
    assert loaded["lastGame"] == {"id": "ABCD", "version": "v1.2.3"}
    assert loaded["hasSeenTutorial"] is True

    # Clearing lastGame removes it
    storage.save_config({"lastGame": None})
    loaded_after_clear = storage.load_config()
    assert "lastGame" not in loaded_after_clear


def test_file_storage_migrates_legacy_last_game_id(tmp_path):
    storage = FileStorageAdapter(config_dir=str(tmp_path))
    cfg_path = tmp_path / "config.json"
    cfg_path.write_text(json.dumps({"lastGameId": "OLD1", "language": "en"}), encoding="utf-8")

    loaded = storage.load_config()
    assert loaded["lastGame"] == {"id": "OLD1", "version": None}
    assert "lastGameId" not in loaded

    # Saving new lastGame replaces legacy key on disk too
    storage.save_config({"lastGame": {"id": "NEW2", "version": "v2.0.0"}})
    raw = json.loads(cfg_path.read_text(encoding="utf-8"))
    assert raw["lastGame"] == {"id": "NEW2", "version": "v2.0.0"}
    assert "lastGameId" not in raw

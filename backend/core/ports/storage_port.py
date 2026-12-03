from abc import ABC, abstractmethod
from typing import Dict, Any, List

class StoragePort(ABC):
    @abstractmethod
    def save_config(self, config_data: Dict[str, Any]) -> None:
        pass

    @abstractmethod
    def load_config(self) -> Dict[str, Any]:
        pass

    @abstractmethod
    def save_playlists(self, playlists_data: List[Dict[str, Any]]) -> None:
        pass

    @abstractmethod
    def load_playlists(self) -> List[Dict[str, Any]]:
        pass

    @abstractmethod
    def save_game_state(self, state_data: Dict[str, Any]) -> None:
        pass

    @abstractmethod
    def load_game_state(self) -> Dict[str, Any]:
        pass

    @abstractmethod
    def save_presets(self, presets_data: List[Dict[str, Any]]) -> None:
        pass

    @abstractmethod
    def load_presets(self) -> List[Dict[str, Any]]:
        pass

    @abstractmethod
    def save_history_entry(self, entry: Dict[str, Any]) -> None:
        pass

    @abstractmethod
    def load_history(self) -> List[Dict[str, Any]]:
        pass

    @abstractmethod
    def save_current_game_history(self, history_data: Dict[str, Any]) -> None:
        pass

    @abstractmethod
    def load_current_game_history(self) -> Dict[str, Any]:
        pass

    @abstractmethod
    def clear_current_game_history(self) -> None:
        pass

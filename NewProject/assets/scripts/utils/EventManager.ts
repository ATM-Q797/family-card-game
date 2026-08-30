type EventCallback = (...args: any[]) => void;

export class EventManager {
    private static _instance: EventManager = null;
    private _events: Map<string, EventCallback[]> = new Map();

    public static get instance(): EventManager {
        if (!this._instance) {
            this._instance = new EventManager();
        }
        return this._instance;
    }

    public on(eventName: string, callback: EventCallback): void {
        if (!this._events.has(eventName)) {
            this._events.set(eventName, []);
        }
        this._events.get(eventName)!.push(callback);
    }

    public off(eventName: string, callback?: EventCallback): void {
        if (!this._events.has(eventName)) {
            return;
        }

        if (callback) {
            const callbacks = this._events.get(eventName)!;
            const index = callbacks.indexOf(callback);
            if (index !== -1) {
                callbacks.splice(index, 1);
            }
        } else {
            this._events.delete(eventName);
        }
    }

    public emit(eventName: string, ...args: any[]): void {
        if (!this._events.has(eventName)) {
            return;
        }

        const callbacks = this._events.get(eventName)!;
        callbacks.forEach(callback => {
            try {
                callback(...args);
            } catch (error) {
                console.error(`Error in event callback for ${eventName}:`, error);
            }
        });
    }

    public clear(): void {
        this._events.clear();
    }
}

export const GameEvent = {
    GAME_STARTED: 'game_started',
    GAME_END: 'game_end',
    TURN_START: 'turn_start',
    TURN_END: 'turn_end',
    PHASE_CHANGE: 'phase_change',
    PLAY_PHASE_START: 'play_phase_start',
    DRAW_CARDS: 'draw_cards',
    CARD_USED: 'card_used',
    CARD_DRAWN: 'card_drawn',
    CARD_CLICKED: 'card_clicked',
    CARD_SELECTED: 'card_selected',
    TARGET_SELECTED: 'target_selected',
    PLAYER_DAMAGED: 'player_damaged',
    PLAYER_HEALED: 'player_healed',
    PLAYER_DYING: 'player_dying',
    PLAYER_DEAD: 'player_dead',
    SKILL_TRIGGERED: 'skill_triggered',
    VICTORY: 'victory',
    HAND_CARDS_UPDATED: 'hand_cards_updated',
    DECK_UPDATED: 'deck_updated',
    DISCARD_UPDATED: 'discard_updated',
    PLAY_CARD_BUTTON_CLICKED: 'play_card_button_clicked'
};

import { _decorator, Node, Component } from 'cc';
import { IIdentity, ICharacter, ICard, IPlayer, IGameState } from '../data/Interfaces';
import { IdentityType, CampType, CardLocation, TurnPhase } from '../data/Enums';
import { 
    getIdentityConfig, 
    createIdentity, 
    getIdentityCountForPlayerCount 
} from '../data/IdentityData';
import { 
    getCharacterConfig, 
    createCharacter, 
    getAllCharacters, 
    getRandomCharacters 
} from '../data/CharacterData';
import { 
    createShuffledDeck, 
    createFullDeck, 
    getAllCards 
} from '../data/CardData';
import { Utils } from '../utils/Utils';
import { EventManager, GameEvent } from '../utils/EventManager';

const { ccclass } = _decorator;

@ccclass('DataManager')
export class DataManager extends Component {
    private static _instance: DataManager | null = null;
    private _gameState: IGameState | null = null;

    public static get instance(): DataManager {
        if (!this._instance) {
            const node = new Node('DataManager');
            this._instance = node.addComponent(DataManager);
        }
        return this._instance;
    }

    protected onLoad(): void {
        if (DataManager._instance && DataManager._instance !== this) {
            this.node.destroy();
            return;
        }
        DataManager._instance = this;
        console.log('DataManager initialized');
    }

    public createGameState(playerCount: number): IGameState {
        const gameId = Utils.generateUUID();
        
        const players: IPlayer[] = [];
        const identityCounts = getIdentityCountForPlayerCount(playerCount);
        
        let identityPool: IdentityType[] = [];
        identityCounts.forEach(({ type, count }) => {
            for (let i = 0; i < count; i++) {
                identityPool.push(type);
            }
        });
        identityPool = Utils.shuffle(identityPool);
        
        const allCharacters = getAllCharacters();
        const shuffledCharacters = Utils.shuffle([...allCharacters]);
        
        for (let i = 0; i < playerCount; i++) {
            const identityType = identityPool[i];
            const characterConfig = shuffledCharacters[i % shuffledCharacters.length];
            const character = createCharacter(characterConfig.characterId);
            
            const isLord = identityType === IdentityType.LORD;
            const hpMax = isLord ? character.hpMax + 1 : character.hpMax;
            
            const player: IPlayer = {
                playerId: Utils.generateUUID(),
                playerName: `玩家${i + 1}`,
                identity: createIdentity(identityType, isLord),
                character: character,
                hpCurrent: hpMax,
                hpMax: hpMax,
                alive: true,
                handCards: [],
                equipmentCards: [],
                judgeCards: [],
                isLord: isLord,
                position: i,
                kills: 0,
                cardUsedCount: 0,
                shaUsedCount: 0
            };
            
            players.push(player);
        }
        
        const lordIndex = players.findIndex(p => p.isLord);
        if (lordIndex > 0) {
            const lord = players.splice(lordIndex, 1)[0];
            players.unshift(lord);
            players.forEach((p, index) => {
                p.position = index;
            });
        }
        
        const deckCards = createShuffledDeck();
        const initialHandSize = 4;
        players.forEach(player => {
            for (let i = 0; i < initialHandSize && deckCards.length > 0; i++) {
                const card = deckCards.shift()!;
                card.location = CardLocation.HAND;
                card.ownerPlayerId = player.playerId;
                player.handCards.push(card);
            }
        });
        
        this._gameState = {
            gameId: gameId,
            players: players,
            deckCards: deckCards,
            discardCards: [],
            currentPlayerId: players[0].playerId,
            currentTurnPhase: TurnPhase.PREPARE,
            turnNumber: 1,
            gameStarted: true,
            gameEnded: false
        };
        
        return this._gameState;
    }

    public getGameState(): IGameState | null {
        return this._gameState;
    }

    public getPlayer(playerId: string): IPlayer | undefined {
        return this._gameState?.players.find(p => p.playerId === playerId);
    }

    public getCurrentPlayer(): IPlayer | undefined {
        if (!this._gameState) return undefined;
        return this.getPlayer(this._gameState.currentPlayerId);
    }

    public getNextPlayer(currentPlayerId: string): IPlayer | undefined {
        if (!this._gameState) return undefined;
        
        const currentIndex = this._gameState.players.findIndex(p => p.playerId === currentPlayerId);
        if (currentIndex === -1) return undefined;
        
        for (let i = 1; i <= this._gameState.players.length; i++) {
            const nextIndex = (currentIndex + i) % this._gameState.players.length;
            const nextPlayer = this._gameState.players[nextIndex];
            if (nextPlayer.alive) {
                return nextPlayer;
            }
        }
        
        return undefined;
    }

    public drawCard(playerId?: string): ICard | null {
        if (!this._gameState) return null;
        
        if (this._gameState.deckCards.length === 0) {
            if (this._gameState.discardCards.length > 0) {
                console.log('牌堆空了，将弃牌堆洗入牌堆');
                this._gameState.deckCards = Utils.shuffle([...this._gameState.discardCards]);
                this._gameState.discardCards = [];
                this._gameState.deckCards.forEach(card => {
                    card.location = CardLocation.DECK;
                    card.ownerPlayerId = undefined;
                });
                EventManager.instance.emit(GameEvent.DISCARD_UPDATED, this._gameState.discardCards.length);
            } else {
                return null;
            }
        }
        
        if (this._gameState.deckCards.length > 0) {
            const card = this._gameState.deckCards.shift()!;
            if (playerId) {
                const player = this.getPlayer(playerId);
                if (player) {
                    card.location = CardLocation.HAND;
                    card.ownerPlayerId = playerId;
                    player.handCards.push(card);
                }
            }
            EventManager.instance.emit(GameEvent.CARD_DRAWN, { card, playerId });
            EventManager.instance.emit(GameEvent.DECK_UPDATED, this._gameState.deckCards.length);
            
            if (playerId) {
                EventManager.instance.emit(GameEvent.HAND_CARDS_UPDATED, playerId);
            }
            
            return card;
        }
        
        return null;
    }

    public drawCards(count: number, playerId?: string): ICard[] {
        if (!this._gameState) return [];
        
        const drawnCards: ICard[] = [];
        
        for (let i = 0; i < count; i++) {
            const card = this.drawCard(playerId);
            if (card) {
                drawnCards.push(card);
            }
        }
        
        return drawnCards;
    }

    public discardCard(card: ICard, playerId?: string): void {
        if (!this._gameState) return;
        
        if (playerId) {
            const player = this.getPlayer(playerId);
            if (player) {
                const cardIndex = player.handCards.findIndex(c => c.cardId === card.cardId);
                if (cardIndex !== -1) {
                    player.handCards.splice(cardIndex, 1);
                }
            }
        }
        
        card.location = CardLocation.DISCARD;
        card.ownerPlayerId = undefined;
        this._gameState.discardCards.push(card);
        
        EventManager.instance.emit(GameEvent.DISCARD_UPDATED, this._gameState.discardCards.length);
        
        if (playerId) {
            EventManager.instance.emit(GameEvent.HAND_CARDS_UPDATED, playerId);
        }
    }

    public useCard(card: ICard, playerId: string): void {
        if (!this._gameState) return;
        
        const player = this.getPlayer(playerId);
        if (!player) return;
        
        const cardIndex = player.handCards.findIndex(c => c.cardId === card.cardId);
        if (cardIndex !== -1) {
            player.handCards.splice(cardIndex, 1);
            player.cardUsedCount++;
        }
        
        EventManager.instance.emit(GameEvent.HAND_CARDS_UPDATED, playerId);
        EventManager.instance.emit(GameEvent.CARD_USED, { card, playerId });
    }

    public clearGameState(): void {
        this._gameState = null;
    }

    protected onDestroy(): void {
        if (DataManager._instance === this) {
            DataManager._instance = null;
        }
    }
}

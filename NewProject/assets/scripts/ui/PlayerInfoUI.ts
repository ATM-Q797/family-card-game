import { _decorator, Component, Node, Label, Sprite, UITransform, Color, Prefab, instantiate } from 'cc';
import { IPlayer, ICard } from '../data/Interfaces';
import { EquipmentCardSubType } from '../data/Enums';

const { ccclass, property } = _decorator;

@ccclass('PlayerInfoUI')
export class PlayerInfoUI extends Component {
    @property(Sprite)
    backgroundSprite: Sprite | null = null;

    @property(Sprite)
    avatarSprite: Sprite | null = null;

    @property(Label)
    infoLabel: Label | null = null;

    @property(Node)
    weaponSlot: Node | null = null;

    @property(Node)
    armorSlot: Node | null = null;

    @property(Node)
    defensiveHorseSlot: Node | null = null;

    @property(Node)
    offensiveHorseSlot: Node | null = null;

    @property(Node)
    judgeCardsNode: Node | null = null;

    @property(Prefab)
    judgeCardPrefab: Prefab | null = null;

    private currentPlayer: IPlayer | null = null;

    onLoad() {
        this.clearAllSlots();
    }

    setPlayerData(player: IPlayer) {
        this.currentPlayer = player;
        this.updateDisplay();
    }

    getPlayerData(): IPlayer | null {
        return this.currentPlayer;
    }

    updateDisplay() {
        if (!this.currentPlayer) return;

        this.updateInfoLabel();
        this.updateEquipments();
        this.updateJudgeCards();
    }

    updateInfoLabel() {
        if (!this.infoLabel || !this.currentPlayer) return;

        const player = this.currentPlayer;
        const character = player.character;
        const skillNames = character.skills.map(s => s.skillName).join('、');

        this.infoLabel.string = `${player.playerName}\n${character.characterName}\n[${skillNames}]\n血量: ${player.hpCurrent}/${player.hpMax}\n手牌: ${player.handCards.length}`;
    }

    updateEquipments() {
        if (!this.currentPlayer) return;

        this.clearAllSlots();

        this.currentPlayer.equipmentCards.forEach(card => {
            this.setEquipmentSlot(card);
        });
    }

    setEquipmentSlot(card: ICard) {
        let slotNode: Node | null = null;
        let label: Label | null = null;

        switch (card.subType) {
            case EquipmentCardSubType.WEAPON:
                slotNode = this.weaponSlot;
                break;
            case EquipmentCardSubType.ARMOR:
                slotNode = this.armorSlot;
                break;
            case EquipmentCardSubType.DEFENSIVE_HORSE:
                slotNode = this.defensiveHorseSlot;
                break;
            case EquipmentCardSubType.OFFENSIVE_HORSE:
                slotNode = this.offensiveHorseSlot;
                break;
        }

        if (slotNode) {
            slotNode.active = true;
            label = slotNode.getComponentInChildren(Label);
            if (label && card.cardName.length > 0) {
                label.string = card.cardName.charAt(0);
            }
        }
    }

    clearAllSlots() {
        if (this.weaponSlot) this.weaponSlot.active = false;
        if (this.armorSlot) this.armorSlot.active = false;
        if (this.defensiveHorseSlot) this.defensiveHorseSlot.active = false;
        if (this.offensiveHorseSlot) this.offensiveHorseSlot.active = false;
    }

    updateJudgeCards() {
        if (!this.judgeCardsNode || !this.currentPlayer) return;

        this.judgeCardsNode.removeAllChildren();

        this.currentPlayer.judgeCards.forEach((card, index) => {
            this.addJudgeCard(card, index);
        });
    }

    addJudgeCard(card: ICard, index: number) {
        if (!this.judgeCardsNode) return;

        let cardNode: Node;
        if (this.judgeCardPrefab) {
            cardNode = instantiate(this.judgeCardPrefab);
        } else {
            cardNode = new Node(`JudgeCard_${index}`);
            const uiTransform = cardNode.addComponent(UITransform);
            uiTransform.setContentSize(30, 40);
            const sprite = cardNode.addComponent(Sprite);
            sprite.color = Color.WHITE;
            const labelNode = new Node('Label');
            labelNode.setParent(cardNode);
            const label = labelNode.addComponent(Label);
            label.string = card.cardName.charAt(0);
            label.fontSize = 14;
            const labelTransform = labelNode.addComponent(UITransform);
            labelTransform.setContentSize(30, 40);
            labelNode.setPosition(0, 0, 0);
        }

        this.judgeCardsNode.addChild(cardNode);
        cardNode.setPosition(index * 35, 0, 0);
    }
}

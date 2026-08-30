import { ICard, IPlayer } from '../../data/Interfaces';

export interface CardEffectStrategy {
    execute(card: ICard, user: IPlayer, targets: IPlayer[]): void;
}

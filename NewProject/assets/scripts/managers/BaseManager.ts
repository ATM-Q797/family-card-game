import { _decorator, Component, Node } from 'cc';

const { ccclass } = _decorator;

@ccclass('BaseManager')
export class BaseManager<T extends Component> extends Component {
    protected static _instance: any = null;

    public static getInstance<T extends Component>(this: new () => T): T {
        if (!this._instance) {
            const node = new Node(this.name);
            this._instance = node.addComponent(this);
        }
        return this._instance;
    }

    protected onLoad(): void {
        if ((this.constructor as any)._instance && (this.constructor as any)._instance !== this) {
            this.node.destroy();
            return;
        }
        (this.constructor as any)._instance = this;
        this.init();
    }

    protected init(): void {
        
    }

    protected onDestroy(): void {
        if ((this.constructor as any)._instance === this) {
            (this.constructor as any)._instance = null;
        }
    }
}

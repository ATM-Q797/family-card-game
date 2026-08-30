import { _decorator, Component, Node, Label, UITransform, Vec3, view } from 'cc';

const { ccclass, property } = _decorator;

@ccclass('TooltipUI')
export class TooltipUI extends Component {
    @property(Label)
    titleLabel: Label | null = null;

    @property(Label)
    contentLabel: Label | null = null;

    @property(UITransform)
    backgroundTransform: UITransform | null = null;

    private static instance: TooltipUI | null = null;

    onLoad() {
        TooltipUI.instance = this;
        this.node.active = false;
    }

    onDestroy() {
        if (TooltipUI.instance === this) {
            TooltipUI.instance = null;
        }
    }

    static show(title: string, content: string, position?: Vec3) {
        if (TooltipUI.instance) {
            TooltipUI.instance.showTooltip(title, content, position);
        }
    }

    static hide() {
        if (TooltipUI.instance) {
            TooltipUI.instance.hideTooltip();
        }
    }

    showTooltip(title: string, content: string, position?: Vec3) {
        if (this.titleLabel) {
            this.titleLabel.string = title;
        }
        if (this.contentLabel) {
            this.contentLabel.string = content;
        }

        this.node.active = true;

        if (position) {
            this.node.setPosition(position);
        }

        this.scheduleOnce(() => {
            this.adjustPosition();
        }, 0);
    }

    hideTooltip() {
        this.node.active = false;
    }

    adjustPosition() {
        const uiTransform = this.node.getComponent(UITransform);
        if (!uiTransform || !this.backgroundTransform) return;

        const pos = this.node.position;
        const viewSize = view.getVisibleSize();
        const halfWidth = viewSize.width / 2;
        const halfHeight = viewSize.height / 2;

        let newX = pos.x;
        let newY = pos.y;

        if (pos.x + this.backgroundTransform.width / 2 > halfWidth) {
            newX = halfWidth - this.backgroundTransform.width / 2 - 10;
        }
        if (pos.x - this.backgroundTransform.width / 2 < -halfWidth) {
            newX = -halfWidth + this.backgroundTransform.width / 2 + 10;
        }
        if (pos.y + this.backgroundTransform.height / 2 > halfHeight) {
            newY = pos.y - this.backgroundTransform.height - 20;
        }

        this.node.setPosition(newX, newY, pos.z);
    }
}

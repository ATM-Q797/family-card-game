export class Singleton<T> {
    private static _instance: any = null;

    public static getInstance<T>(c: { new(): T }): T {
        if (!this._instance) {
            this._instance = new c();
        }
        return this._instance;
    }

    public static destroyInstance(): void {
        if (this._instance) {
            this._instance = null;
        }
    }
}

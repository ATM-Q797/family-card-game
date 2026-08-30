import { getAllCharacters, getAllCardSpecs } from '@jiarenpai/shared';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <style>
    body { font-family: system-ui, sans-serif; background: #1a2a1a; color: #e8e8e8; }
    #app { max-width: 720px; margin: 40px auto; padding: 24px; }
    h1 { color: #7ec850; }
  </style>
  <h1>家人牌 · 网页版</h1>
  <p>角色：${getAllCharacters().length} 名</p>
  <p>卡牌：${getAllCardSpecs().length} 张</p>
`;

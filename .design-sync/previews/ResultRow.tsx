import { ResultRow } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 480, maxWidth: '100%' }}>{children}</div>
  </div>
);

export const Default = () => <Frame><ResultRow label="Часи" value="4/5" /></Frame>;
export const Breakdown = () => (
  <Frame>
    <div className="res-breakdown">
      <ResultRow label="Часи" value="4/5" />
      <ResultRow label="Артиклі" value="3/3" />
      <ResultRow label="Прийменники" value="1/4" />
      <ResultRow label="Лексика" value="3/3" />
    </div>
  </Frame>
);

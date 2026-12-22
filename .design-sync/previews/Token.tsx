import { Token } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16, display: 'flex' }}>{children}</div>
);

export const Default = () => <Frame><Token text="already" /></Frame>;
export const Used = () => <Frame><Token text="already" used /></Frame>;

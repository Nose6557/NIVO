import { FillInput } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 480, maxWidth: '100%' }}>{children}</div>
  </div>
);

export const Empty = () => <Frame><FillInput onSubmit={input => console.log(input.value)} /></Frame>;
export const Filled = () => <Frame><FillInput value="went" /></Frame>;
export const Disabled = () => <Frame><FillInput value="went" disabled /></Frame>;

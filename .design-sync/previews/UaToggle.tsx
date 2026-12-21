import { UaToggle } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 480, maxWidth: '100%' }}>{children}</div>
  </div>
);

export const Collapsed = () => <Frame><UaToggle text="Вона вже закінчила звіт." /></Frame>;
export const Expanded = () => <Frame><UaToggle text="Вона вже закінчила звіт." open /></Frame>;

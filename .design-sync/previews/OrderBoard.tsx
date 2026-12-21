import { OrderBoard } from 'nivo-react';

const TOKENS = ['finished', 'has', 'she', 'report', 'already', 'the'];
/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 480, maxWidth: '100%' }}>{children}</div>
  </div>
);

export const Empty = () => <Frame><OrderBoard tokens={TOKENS} /></Frame>;
export const Partial = () => <Frame><OrderBoard tokens={TOKENS} picked={['she', 'has', 'already']} /></Frame>;
export const Correct = () => (
  <Frame><OrderBoard tokens={TOKENS} picked={['she', 'has', 'already', 'finished', 'the', 'report']} result="ok" /></Frame>
);
export const Incorrect = () => (
  <Frame><OrderBoard tokens={TOKENS} picked={['she', 'already', 'has', 'finished', 'the', 'report']} result="no" /></Frame>
);

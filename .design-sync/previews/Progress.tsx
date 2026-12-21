import { Progress } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 640, maxWidth: '100%' }}>{children}</div>
  </div>
);

export const Start = () => (
  <Frame><Progress value={0} count="1 / 15" streak="0 правильних поспіль" actionLabel="Вийти" /></Frame>
);
export const Middle = () => (
  <Frame><Progress value={0.4} count="7 / 15" streak="3 правильних поспіль" actionLabel="Вийти" /></Frame>
);
export const Complete = () => (
  <Frame><Progress value={1} count="15 / 15" streak="12 правильних поспіль" actionLabel="Вийти" /></Frame>
);
export const PlacementTest = () => (
  <Frame><Progress value={0.25} count="5 / 16" streak={null} actionLabel="Пропустити тест" /></Frame>
);

import { LevelBadge } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16, display: 'flex' }}>{children}</div>
);

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

const Avatar = ({ level }) => (
  <button className="avatar-btn" data-level={level ?? undefined}>
    <span>N</span>
    <span className="level-badge-wrap"><LevelBadge level={level} /></span>
  </button>
);

export const A1 = () => <Frame><LevelBadge level="A1" /></Frame>;
export const A2 = () => <Frame><LevelBadge level="A2" /></Frame>;
export const B1 = () => <Frame><LevelBadge level="B1" /></Frame>;
export const B2 = () => <Frame><LevelBadge level="B2" /></Frame>;
export const C1 = () => <Frame><LevelBadge level="C1" /></Frame>;
export const C2 = () => <Frame><LevelBadge level="C2" /></Frame>;
export const OnAvatar = () => <Frame><Avatar level="B1" /></Frame>;
export const AllLevelsOnAvatar = () => (
  <Frame><div style={{ display: 'flex', gap: 16 }}>{LEVELS.map(lv => <Avatar key={lv} level={lv} />)}</div></Frame>
);
export const NoLevelOnAvatar = () => <Frame><Avatar level={null} /></Frame>;

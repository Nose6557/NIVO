import { AnswerOption } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 480, maxWidth: '100%' }}>{children}</div>
  </div>
);

export const Default = () => <Frame><AnswerOption text="have been working" /></Frame>;
export const Right = () => <Frame><AnswerOption text="have been working" state="right" disabled /></Frame>;
export const Wrong = () => <Frame><AnswerOption text="have been working" state="wrong" disabled /></Frame>;
export const Disabled = () => <Frame><AnswerOption text="have been working" disabled /></Frame>;
export const AnsweredGroup = () => (
  <Frame>
    <AnswerOption text="has worked" state="wrong" disabled />
    <AnswerOption text="have been working" state="right" disabled />
    <AnswerOption text="am working" disabled />
    <AnswerOption text="worked" disabled />
  </Frame>
);

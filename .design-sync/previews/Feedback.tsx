import { Feedback } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 480, maxWidth: '100%' }}>{children}</div>
  </div>
);
const base = {
  answer: 'has already finished',
  explain: 'Present Perfect: дія завершилась, а результат важливий зараз. «Already» стоїть між have/has і третьою формою дієслова.',
  ua: 'Вона вже закінчила звіт.',
};

export const Correct = () => <Frame><Feedback {...base} correct /></Frame>;
export const Incorrect = () => <Frame><Feedback {...base} correct={false} /></Frame>;
export const TranslationOpen = () => <Frame><Feedback {...base} correct uaOpen /></Frame>;
export const NoTranslation = () => <Frame><Feedback {...base} correct ua={null} /></Frame>;

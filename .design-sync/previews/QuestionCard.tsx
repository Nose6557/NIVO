import { AnswerOption, Feedback, FillInput, OrderBoard, QuestionCard } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 640, maxWidth: '100%' }}>{children}</div>
  </div>
);
const EXPLAIN = 'Present Perfect: дія завершилась, а результат важливий зараз.';
const WORDS = ['finished', 'has', 'she', 'report', 'already', 'the'];

export const Mcq = () => (
  <Frame>
    <QuestionCard category="Часи" prompt="She ___ the report, so we can send it now.">
      <div>
        <AnswerOption text="has finished" />
        <AnswerOption text="finished" />
        <AnswerOption text="is finishing" />
        <AnswerOption text="had finished" />
      </div>
    </QuestionCard>
  </Frame>
);

export const McqAnswered = () => (
  <Frame>
    <QuestionCard category="Часи" prompt="She ___ the report, so we can send it now.">
      <div>
        <AnswerOption text="has finished" state="right" disabled />
        <AnswerOption text="finished" state="wrong" disabled />
        <AnswerOption text="is finishing" disabled />
        <AnswerOption text="had finished" disabled />
      </div>
      <Feedback correct={false} answer="has finished" explain={EXPLAIN}
        ua="Вона закінчила звіт, тож можемо його надсилати." uaOpen />
      <button className="btn primary">Далі</button>
    </QuestionCard>
  </Frame>
);

export const Fill = () => (
  <Frame>
    <QuestionCard category="Прийменники" prompt="I'm interested ___ learning Spanish.">
      <div><FillInput /></div>
      <button className="btn primary">Перевірити</button>
    </QuestionCard>
  </Frame>
);

export const FillAnswered = () => (
  <Frame>
    <QuestionCard category="Прийменники" prompt="I'm interested ___ learning Spanish.">
      <div><FillInput value="in" disabled /></div>
      <Feedback correct answer="in" explain="Interested in + герундій — стале сполучення." ua={null} />
      <button className="btn primary">Далі</button>
    </QuestionCard>
  </Frame>
);

export const Order = () => (
  <Frame>
    <QuestionCard category="Порядок слів" prompt="Склади речення зі слів.">
      <div><OrderBoard tokens={WORDS} picked={['she', 'has']} /></div>
      <button className="btn primary">Перевірити</button>
    </QuestionCard>
  </Frame>
);

export const OrderAnswered = () => (
  <Frame>
    <QuestionCard category="Порядок слів" prompt="Склади речення зі слів.">
      <div>
        <OrderBoard tokens={WORDS} picked={['she', 'has', 'already', 'finished', 'the', 'report']} result="ok" />
      </div>
      <Feedback correct answer="she has already finished the report" explain={EXPLAIN} ua="Вона вже закінчила звіт." />
      <button className="btn primary">Завершити</button>
    </QuestionCard>
  </Frame>
);

export const Probe = () => (
  <Frame>
    <QuestionCard category="Часи" badge="Перевірка рівня" prompt="By the time we arrived, the film ___.">
      <div>
        <AnswerOption text="had already started" />
        <AnswerOption text="has already started" />
        <AnswerOption text="already started" />
        <AnswerOption text="was already starting" />
      </div>
    </QuestionCard>
  </Frame>
);

export const Review = () => (
  <Frame>
    <QuestionCard category="Умовні речення" review prompt="If I ___ more time, I would travel more.">
      <div>
        <AnswerOption text="had" />
        <AnswerOption text="have" />
        <AnswerOption text="will have" />
        <AnswerOption text="would have" />
      </div>
    </QuestionCard>
  </Frame>
);

export const PlacementTest = () => (
  <Frame>
    <QuestionCard category="Тест рівня" prompt="If I ___ more time, I would travel more.">
      <AnswerOption text="have" />
      <AnswerOption text="had" />
      <AnswerOption text="will have" />
      <AnswerOption text="would have" />
    </QuestionCard>
  </Frame>
);

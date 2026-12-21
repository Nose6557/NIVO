import { CategoryBar } from 'nivo-react';

/* Картка прев'ю біла, а тема NIVO темна — підкладаємо тло сторінки. */
const Frame = ({ children }) => (
  <div style={{ background: 'var(--bg)', padding: 16 }}>
    <div style={{ width: 640, maxWidth: '100%' }}>{children}</div>
  </div>
);

export const NoData = () => <Frame><CategoryBar name="Часи" accuracy={null} /></Frame>;
export const Below50 = () => <Frame><CategoryBar name="Часи" accuracy={0.32} /></Frame>;
export const From50 = () => <Frame><CategoryBar name="Часи" accuracy={0.58} /></Frame>;
export const From70 = () => <Frame><CategoryBar name="Часи" accuracy={0.76} /></Frame>;
export const From85 = () => <Frame><CategoryBar name="Часи" accuracy={0.93} /></Frame>;
export const Zero = () => <Frame><CategoryBar name="Часи" accuracy={0} /></Frame>;
export const Scale = () => (
  <Frame>
    <div className="temper-bars">
      <CategoryBar name="Артиклі" accuracy={0.9} />
      <CategoryBar name="Часи" accuracy={0.76} />
      <CategoryBar name="Прийменники" accuracy={0.58} />
      <CategoryBar name="Умовні речення" accuracy={0.32} />
      <CategoryBar name="Ідіоми" accuracy={null} />
    </div>
  </Frame>
);

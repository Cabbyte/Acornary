import { antThemeFromTokens, tokens } from './tokens';
import { App, ConfigProvider, Form, theme, type ThemeConfig } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { useEffect, useState, type ReactNode } from 'react';
import './tokens.css';
import './layout.css';
import { trackVisualViewport } from './viewport';

dayjs.locale('zh-cn');
export function useViewport() {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return { mobile: width < 768, wide: width >= 1200 };
}
export const acornaryTheme: ThemeConfig = {
  algorithm: theme.defaultAlgorithm,
  ...antThemeFromTokens(),
  components: {
    Layout: { headerBg: tokens.colors.paper, siderBg: tokens.colors.surface },
    Menu: {
      itemBg: 'transparent',
      activeBarBorderWidth: 0,
      itemSelectedColor: tokens.colors.accentHover,
    },
    Tree: { titleHeight: tokens.controls.md, nodeSelectedColor: tokens.colors.accentHover },
    Descriptions: { labelColor: tokens.colors.muted },
    Button: { primaryShadow: 'none', defaultShadow: 'none' },
    Table: { cellPaddingBlock: 10 },
  },
};
export function AcornaryUIProvider({ children }: { children: ReactNode }) {
  useEffect(trackVisualViewport, []);
  const { mobile } = useViewport();
  return (
    <ConfigProvider
      locale={zhCN}
      virtual={false}
      button={{ autoInsertSpace: false }}
      theme={{
        ...acornaryTheme,
        token: {
          ...acornaryTheme.token,
          ...(mobile ? { controlHeight: 44, controlHeightSM: 44, fontSize: 16 } : {}),
        },
        components: {
          ...acornaryTheme.components,
          Tree: {
            ...acornaryTheme.components?.Tree,
            titleHeight: mobile ? 44 : tokens.controls.md,
          },
        },
      }}
      getPopupContainer={(node) => node?.ownerDocument.body ?? document.body}
    >
      <App>
        <Form component={false}>{children}</Form>
      </App>
    </ConfigProvider>
  );
}

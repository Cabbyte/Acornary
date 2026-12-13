import styles from './features/settings/Account.module.css';
import settings from './features/settings/Settings.module.css';
import { time } from './lib/presentation';
import { App, Button, Input, Select } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { FormField, Notice, ActionDrawer } from './ui/components';
import { accountRequest, addPasskey, authError, type Capabilities } from './lib/accounts';
import { Login, useSession } from './lib/session';
import { clearHouseholdData } from './lib/storage';
export function EnrollmentScreen() {
  const recovery = location.pathname === '/recover';
  const purpose = recovery ? 'recover' : 'register';
  const [cap, setCap] = useState<Capabilities>();
  const [step, setStep] = useState<'email' | 'code' | 'credential' | 'optional'>('email');
  const [email, setEmail] = useState('');
  const supportsPasskey = !!window.PublicKeyCredential && cap?.passkey !== false;
  const [passwordMode, setPasswordMode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);
  const codeForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(
      () => setCooldown((remaining) => Math.max(0, remaining - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    void accountRequest<Capabilities>('account/capabilities')
      .then(setCap)
      .catch((e) => setError(authError(e)));
  }, []);
  const next = () => location.replace('/login' + location.search);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(authError(e));
    } finally {
      setBusy(false);
    }
  }
  const enabled = cap && (recovery ? cap.recovery : cap.registration);
  return (
    <main className={`login ${styles.screen}`}>
      <img src="/app-icon.png" alt="" width="56" height="56" />
      <h1>{recovery ? '找回松仓账号' : '创建松仓账号'}</h1>
      {!cap ? (
        error ? (
          <Button onClick={() => location.reload()}>重新检查</Button>
        ) : (
          <p role="status">正在检查…</p>
        )
      ) : !enabled ? (
        <Notice>{recovery ? '邮箱找回暂未开放' : '注册暂未开放'}</Notice>
      ) : (
        <>
          {step === 'email' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await accountRequest('account/email/start', { email, purpose });
                  setStep('code');
                  setCooldown(60);
                  setResent(false);
                });
              }}
            >
              <FormField label="邮箱">
                <Input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </FormField>
              <Button disabled={busy} htmlType="submit" type="primary">
                发送验证码
              </Button>
            </form>
          )}
          {step === 'code' && (
            <form
              ref={codeForm}
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const code = new FormData(e.currentTarget).get('code');
                void run(async () => {
                  await accountRequest('account/email/verify', { code, purpose });
                  setStep('credential');
                });
              }}
            >
              <p role="status" className={styles.center}>
                {email} · {resent ? '新验证码 10 分钟内有效' : '10 分钟内有效'}
              </p>
              <FormField label="邮箱验证码">
                <Input
                  autoFocus
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                />
              </FormField>
              <Button disabled={busy} htmlType="submit" type="primary">
                验证邮箱
              </Button>
              <div className={styles.links}>
                <Button
                  htmlType="button"
                  disabled={busy || cooldown > 0}
                  onClick={() =>
                    void run(async () => {
                      await accountRequest('account/email/start', { email, purpose });
                      codeForm.current?.reset();
                      codeForm.current?.querySelector('input')?.focus();
                      setResent(true);
                      setCooldown(60);
                    })
                  }
                  type="link"
                >
                  {cooldown ? cooldown + ' 秒后重发' : '重新发送'}
                </Button>
                <Button
                  htmlType="button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setStep('email');
                  }}
                  type="link"
                >
                  更换邮箱
                </Button>
              </div>
            </form>
          )}
          {step === 'credential' && (
            <div className="stack">
              {recovery && <p>找回后，原登录方式和客户端授权将失效。</p>}
              {supportsPasskey && !passwordMode && (
                <>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await addPasskey('通行密钥', true);
                        recovery ? next() : setStep('optional');
                      })
                    }
                    htmlType="button"
                    type="primary"
                  >
                    创建通行密钥
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setPasswordMode(true);
                      setError('');
                    }}
                    htmlType="button"
                    type="default"
                  >
                    改用邮箱和密码
                  </Button>
                </>
              )}
              {(passwordMode || !supportsPasskey) && (
                <PasswordForm
                  busy={busy}
                  label="设置密码并继续"
                  onSubmit={(password) =>
                    run(async () => {
                      await accountRequest('account/complete-password', { password });
                      next();
                    })
                  }
                />
              )}
              {supportsPasskey && passwordMode && (
                <Button
                  disabled={busy}
                  type="text"
                  onClick={() => {
                    setPasswordMode(false);
                    setError('');
                  }}
                >
                  改用通行密钥
                </Button>
              )}
            </div>
          )}
          {step === 'optional' && (
            <div className="stack">
              <h2 className={styles.center}>需要添加密码吗？</h2>
              {!passwordMode && (
                <Button disabled={busy} onClick={() => setPasswordMode(true)}>
                  添加密码
                </Button>
              )}
              {passwordMode && (
                <PasswordForm
                  busy={busy}
                  label="设置密码"
                  onSubmit={(password) =>
                    run(async () => {
                      await accountRequest('account/password', { password });
                      next();
                    })
                  }
                />
              )}
              <Button
                disabled={busy}
                onClick={next}
                htmlType="button"
                type={passwordMode ? 'text' : 'primary'}
              >
                暂时跳过
              </Button>
            </div>
          )}
        </>
      )}
      {error && <Notice danger>{error}</Notice>}
      <a href={'/login' + location.search}>返回登录</a>
    </main>
  );
}
function PasswordForm({
  busy,
  label,
  onSubmit,
}: {
  busy: boolean;
  label: string;
  onSubmit: (password: string) => Promise<void>;
}) {
  const [error, setError] = useState('');
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (f.get('password') !== f.get('confirm')) {
          setError('两次密码不一致。');
          return;
        }
        setError('');
        void onSubmit(String(f.get('password')));
      }}
    >
      <FormField label="新密码">
        <Input
          type="password"
          name="password"
          placeholder="至少 12 位"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
        />
      </FormField>
      <FormField label="再次输入密码">
        <Input
          type="password"
          name="confirm"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
        />
      </FormField>
      {error && <Notice danger>{error}</Notice>}
      <Button disabled={busy} htmlType="submit" type="primary">
        {label}
      </Button>
    </form>
  );
}
export function FamilySetup({ onDone }: { onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <main className={`login ${styles.screen}`}>
      <h1>你的第一个家庭</h1>
      <details>
        <summary style={{ cursor: 'pointer', paddingBlock: 12 }}>我有邀请链接</summary>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              const invite = new URL(
                String(new FormData(event.currentTarget).get('invite')).trim(),
              );
              if (
                invite.origin !== location.origin ||
                invite.pathname !== '/join' ||
                !invite.searchParams.get('token')
              )
                throw new Error();
              location.assign(
                '/join?token=' + encodeURIComponent(invite.searchParams.get('token')!),
              );
            } catch {
              setError('请粘贴完整的松仓邀请链接。');
            }
          }}
        >
          <FormField label="邀请链接">
            <Input name="invite" autoComplete="off" required />
          </FormField>
          <Button htmlType="submit">查看邀请</Button>
        </form>
      </details>

      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const name = new FormData(e.currentTarget).get('name');
          setBusy(true);
          void accountRequest('account/household', { action: 'create', name })
            .then(async (r) => {
              sessionStorage.setItem('acornary-household', r.household_id);
              await onDone();
            })
            .catch((e) => setError(authError(e)))
            .finally(() => setBusy(false));
        }}
      >
        <FormField label="家庭名称">
          <Input name="name" defaultValue="我的家庭" maxLength={80} required />
        </FormField>
        <Button disabled={busy} htmlType="submit" type="primary">
          创建家庭
        </Button>
      </form>
      {error && <Notice danger>{error}</Notice>}
    </main>
  );
}
export function JoinScreen() {
  const { session } = useSession();
  const token = new URLSearchParams(location.search).get('token');
  const [name, setName] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void accountRequest('account/invitation', { token })
      .then((r) => setName(r.name))
      .catch((e) => setError(authError(e)));
  }, [token]);
  return (
    <main className={`login ${styles.screen}`}>
      <h1>加入家庭</h1>
      {session.email && <p>{session.email}</p>}
      {!name && !error && <p role="status">正在核对邀请…</p>}
      {name && (
        <>
          <p>加入后可管理全部库存。</p>
          <Button
            disabled={busy}
            className={styles.join}
            onClick={() => {
              setBusy(true);
              void accountRequest('account/household', { action: 'join', token })
                .then((r) => {
                  sessionStorage.setItem('acornary-household', r.household_id);
                  location.replace('/items');
                })
                .catch((e) => {
                  setError(authError(e));
                  setBusy(false);
                });
            }}
            htmlType="button"
            type="primary"
          >
            确认加入 {name}
          </Button>
        </>
      )}
      {error && <Notice danger>{error}</Notice>}
      <a href="/items">返回松仓</a>
    </main>
  );
}
type Credentials = {
  fresh: boolean;
  password: boolean;
  passkeys: { id: string; name: string | null; createdAt: string }[];
};

export function AccountSettings() {
  const { modal } = App.useApp();
  const { session, online } = useSession();
  const [credentials, setCredentials] = useState<Credentials>(),
    [reauth, setReauth] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const [password, setPassword] = useState(false);
  const refresh = async () => setCredentials(await accountRequest('account/credentials'));
  useEffect(() => {
    if (online) void refresh().catch((e) => setError(authError(e)));
  }, [online]);
  async function act(fn: () => Promise<any>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      await refresh();
      setMessage('已保存');
    } catch (e) {
      setError(authError(e));
      // Verification may have expired since the form was opened.
      await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 3000);
    return () => window.clearTimeout(timer);
  }, [message]);
  const locked = !online || busy || !credentials?.fresh;
  const passwordEffect = '其他登录将失效，已连接的应用需重新授权。';
  return (
    <>
      <section className={settings.panel}>
        <div className={settings.row}>
          <strong>{session.email}</strong>
          {credentials && !credentials.fresh && (
            <Button disabled={!online || busy} onClick={() => setReauth(true)} type="primary">
              重新验证身份
            </Button>
          )}
        </div>
        {credentials && (
          <>
            <div className={settings.row}>
              <h2>通行密钥</h2>
              {window.PublicKeyCredential ? (
                <Button
                  aria-label="添加通行密钥"
                  disabled={locked}
                  onClick={() => void act(() => addPasskey())}
                  type="link"
                >
                  添加
                </Button>
              ) : (
                <span className={settings.value}>此浏览器不支持添加</span>
              )}
            </div>
            {credentials.passkeys.map((key) => {
              const last = !credentials.password && credentials.passkeys.length === 1;
              return (
                <form
                  className={settings.form}
                  key={key.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (locked) return;
                    const name = new FormData(e.currentTarget).get('name');
                    void act(() => accountRequest('account/passkey/update', { id: key.id, name }));
                  }}
                >
                  <div className={styles.fieldRow}>
                    <Input
                      aria-label="通行密钥名称"
                      name="name"
                      disabled={locked}
                      defaultValue={key.name ?? '通行密钥'}
                      maxLength={80}
                      required
                    />
                    <Button disabled={locked} htmlType="submit">
                      保存名称
                    </Button>
                  </div>
                  <div className={styles.spread}>
                    <time className={settings.meta} dateTime={key.createdAt}>
                      {new Date(key.createdAt).toLocaleDateString('zh-CN')} 添加
                    </time>
                    <Button
                      htmlType="button"
                      aria-label="删除通行密钥"
                      disabled={locked || last}
                      title={last ? '至少保留一种登录方式' : undefined}
                      onClick={() => {
                        modal.confirm({
                          title: `删除「${key.name ?? '通行密钥'}」？`,
                          okText: '删除',
                          okButtonProps: { danger: true },
                          onOk: () =>
                            act(() =>
                              accountRequest('account/passkey/update', { id: key.id, name: null }),
                            ),
                        });
                      }}
                      type="text"
                      danger
                    >
                      删除
                    </Button>
                  </div>
                </form>
              );
            })}
            <div>
              <div className={settings.row}>
                <h2>密码</h2>
                {!password && credentials.password && credentials.passkeys.length > 0 && (
                  <Button
                    aria-label="移除密码"
                    disabled={locked}
                    onClick={() => {
                      modal.confirm({
                        title: '移除密码，改用通行密钥登录？',
                        content: passwordEffect,
                        okText: '移除密码',
                        okButtonProps: { danger: true },
                        onOk: () =>
                          act(() => accountRequest('account/password', { password: null })),
                      });
                    }}
                    type="text"
                    danger
                  >
                    移除
                  </Button>
                )}
                <Button
                  aria-label={password ? undefined : credentials.password ? '修改密码' : '添加密码'}
                  disabled={busy || (!password && locked)}
                  aria-expanded={password}
                  onClick={() => setPassword(!password)}
                  type="link"
                >
                  {password ? '取消' : credentials.password ? '修改' : '添加'}
                </Button>
              </div>
              {password && (
                <div className={settings.form}>
                  <p>{passwordEffect}</p>
                  <PasswordForm
                    busy={locked}
                    label="保存密码"
                    onSubmit={(p) =>
                      act(async () => {
                        await accountRequest('account/password', { password: p });
                        setPassword(false);
                      })
                    }
                  />
                </div>
              )}
            </div>
          </>
        )}
      </section>
      {!credentials && online && !error && <p role="status">正在读取登录方式…</p>}
      {message && (
        <p role="status" className={settings.status}>
          {message}
        </p>
      )}
      {error && <Notice danger>{error}</Notice>}
      {reauth && (
        <ActionDrawer title="验证你的身份" onClose={() => setReauth(false)}>
          <Login
            expectedEmail={session.email}
            onDone={async () => {
              await refresh();
              setError('');
              setReauth(false);
            }}
          />
        </ActionDrawer>
      )}
    </>
  );
}
type HouseholdDetail = {
  members: { id: string; name: string; email: string }[];
  invitations: { id: string; revoked: boolean; used_by: string | null; expires_at: string }[];
};

export function HouseholdSettings() {
  const { modal } = App.useApp();
  const { session, online, switchHousehold } = useSession();
  const [renaming, setRenaming] = useState(false);
  const [detail, setDetail] = useState<HouseholdDetail>(),
    [error, setError] = useState(''),
    [link, setLink] = useState<{ id: string; url: string }>(),
    [feedback, setFeedback] = useState(''),
    [busy, setBusy] = useState(false);
  const household_id = session.household_id;
  const refresh = async () =>
    setDetail(await accountRequest('account/household', { action: 'members', household_id }));
  useEffect(() => {
    if (online) void refresh().catch((e) => setError(authError(e)));
  }, [household_id, online]);
  async function act(body: any) {
    setBusy(true);
    setError('');
    try {
      const r = await accountRequest('account/household', { household_id, ...body });
      if (body.action === 'invite') {
        setLink({ id: r.id, url: r.url });
        setFeedback('');
      }
      if (body.action === 'revoke') {
        if (link?.id === body.invitation_id) setLink(undefined);
        setFeedback('已撤销');
      }
      if (body.action !== 'leave') await refresh();
      else if (session.user_id && household_id)
        await clearHouseholdData(session.user_id, household_id);
      return r;
    } catch (e) {
      setError(authError(e));
    } finally {
      setBusy(false);
    }
  }
  const family = session.households?.find((h) => h.household_id === household_id)?.name;
  const locked = !online || busy;
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  return (
    <>
      <section className={settings.panel}>
        <div className={settings.form}>
          {renaming ? (
            <form
              className={styles.fieldRow}
              onSubmit={(e) => {
                e.preventDefault();
                const name = new FormData(e.currentTarget).get('name');
                void act({ action: 'rename', name }).then((r) => {
                  if (r) location.reload();
                });
              }}
            >
              <Input
                autoFocus
                aria-label="家庭名称"
                name="name"
                defaultValue={family}
                required
                maxLength={80}
              />
              <Button disabled={locked} htmlType="submit" type="primary">
                保存
              </Button>
              <Button disabled={busy} onClick={() => setRenaming(false)} type="text">
                取消
              </Button>
            </form>
          ) : (
            <div className={styles.fieldRow}>
              {(session.households?.length ?? 0) > 1 ? (
                <Select
                  aria-label="当前家庭"
                  value={household_id}
                  disabled={locked}
                  onChange={(id) => void switchHousehold(id)}
                  options={session.households?.map((h) => ({
                    value: h.household_id,
                    label: h.name,
                  }))}
                />
              ) : (
                <strong>{family}</strong>
              )}
              <Button type="link" disabled={locked} onClick={() => setRenaming(true)}>
                重命名
              </Button>
            </div>
          )}
        </div>
        {detail && (
          <div className={settings.form}>
            <div className={styles.spread}>
              <h2>成员{detail.members.length > 1 && ` · ${detail.members.length}`}</h2>
              {detail.members.length > 1 && <span className={settings.meta}>权限相同</span>}
            </div>
            <ul className={styles.members}>
              {detail.members.map((m) => (
                <li className={styles.spread} key={m.id}>
                  {m.name !== m.email && <span>{m.name}</span>}
                  <span className={settings.meta}>{m.email}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <section className={settings.panel}>
        <div className={settings.form}>
          <div className={styles.spread}>
            <h2>邀请家人</h2>
            <Button
              disabled={locked}
              onClick={() => void act({ action: 'invite' })}
              type={link ? 'default' : 'primary'}
            >
              {link ? '再创建一条邀请' : '创建邀请链接'}
            </Button>
          </div>
          <p className={settings.meta}>可管理全部库存 · 7 天有效 · 限一次</p>
          {link && (
            <>
              <div className={styles.fieldRow}>
                <Input
                  aria-label="邀请链接"
                  readOnly
                  value={link.url}
                  onFocus={(e) => e.target.select()}
                />
                <Button
                  type="primary"
                  disabled={busy}
                  aria-label="复制邀请链接"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link.url);
                      setFeedback('已复制');
                    } catch {
                      setFeedback('请选中链接手动复制');
                    }
                  }}
                >
                  复制
                </Button>
              </div>
              <p className={settings.meta}>完整链接仅本次可见。</p>
            </>
          )}
          {feedback && <p role="status">{feedback}</p>}
        </div>
        {detail?.invitations
          .filter((i) => !i.revoked && !i.used_by)
          .map((i) => (
            <div className={settings.row} key={i.id}>
              {i.id === link?.id ? (
                <span>刚创建</span>
              ) : (
                <code className={styles.code}>{i.id.slice(-6)}</code>
              )}
              <time dateTime={i.expires_at} className={settings.meta}>
                {time(i.expires_at)} 到期
              </time>
              <Button
                disabled={locked}
                onClick={() =>
                  modal.confirm({
                    title:
                      i.id === link?.id
                        ? '撤销刚创建的邀请？'
                        : '撤销邀请 ' + i.id.slice(-6) + '？',
                    content: '已分享的链接也会失效。',
                    okText: '撤销邀请',
                    cancelText: '取消',
                    okButtonProps: { danger: true },
                    onOk: () => act({ action: 'revoke', invitation_id: i.id }),
                  })
                }
                type="text"
                danger
              >
                撤销邀请
              </Button>
            </div>
          ))}
      </section>
      <section className={settings.panel}>
        <form
          className={settings.form}
          onSubmit={(e) => {
            e.preventDefault();
            const name = new FormData(e.currentTarget).get('name');
            void act({ action: 'create', name }).then((r) => {
              if (r) void switchHousehold(r.household_id);
            });
          }}
        >
          <div className={styles.fieldRow}>
            <Input
              name="name"
              aria-label="新家庭名称"
              placeholder="新家庭名称"
              maxLength={80}
              required
            />
            <Button disabled={locked} htmlType="submit">
              创建另一个家庭
            </Button>
          </div>
        </form>
      </section>
      {detail && detail.members.length > 1 && (
        <Button
          disabled={locked}
          onClick={() => {
            modal.confirm({
              title: `退出「${family ?? '当前家庭'}」？`,
              content: '将失去库存访问权限，并清除本机该家庭的草稿和缓存。',
              cancelText: '取消',
              okText: '退出家庭',
              okButtonProps: { danger: true },
              onOk: () =>
                act({ action: 'leave' }).then((r) => {
                  if (r) {
                    sessionStorage.removeItem('acornary-household');
                    location.replace('/items');
                  }
                }),
            });
          }}
          danger
        >
          退出这个家庭
        </Button>
      )}
      {error && <Notice danger>{error}</Notice>}
    </>
  );
}

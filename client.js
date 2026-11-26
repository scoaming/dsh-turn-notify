window.__ModuleLoader__.load({
  id: 'dsh-turn-notify',
  factory(require) {
    const React = require('react')

    /** Native-card copy, registered into the host locale catalog. */
    const DICTIONARIES = {
      zh: {
        'notify.title': '回答完成',
        'notify.body': '点击回到窗口查看。',
        'toast.body': '会话已完成，点击可把 DSH 窗口切回前台。',
        'toast.dismiss': '知道了',
        'toast.badge': '会话完成',
        'popup.approvalBadge': '需要你批准',
        'popup.questionBadge': '需要你回答',
        'popup.planBadge': '计划待确认',
        'popup.approvalBody': '有工具调用需要你授权，点击回到 DSH 处理。',
        'popup.questionBody': '有提问等待你的回答，点击回到 DSH。',
        'popup.planBody': '有一份计划等待你确认，点击回到 DSH。',
        'setting.title': '回答完成通知',
        'setting.description': '会话完成、或会话等着你批准/回答时，在屏幕右下角弹出置顶卡片；窗口不在前台时另给标题加标记，最小化与专注助手开启时同样显示。',
        'setting.test': '发送测试通知',
        'setting.testAsk': '测试等待提醒',
        'setting.testTitle': '测试通知',
        'setting.testBody': '能弹出这张卡片说明原生提醒链路正常（屏幕右下角置顶显示）。',
        'setting.sent': '已弹出',
        'setting.blocked': '宿主侧弹窗不可用：请重启 DSH 以加载插件宿主代码。'
      },
      en: {
        'notify.title': 'Answer ready',
        'notify.body': 'Click to return to the window.',
        'toast.body': 'The Session has finished. Click to bring DSH back to the front.',
        'toast.dismiss': 'Got it',
        'toast.badge': 'Session done',
        'popup.approvalBadge': 'Approval needed',
        'popup.questionBadge': 'Answer needed',
        'popup.planBadge': 'Plan to review',
        'popup.approvalBody': 'A tool call needs your approval — click to handle it in DSH.',
        'popup.questionBody': 'A question is waiting for your answer — click to answer it in DSH.',
        'popup.planBody': 'A plan is waiting for your review — click to review it in DSH.',
        'setting.title': 'Reply-finished alerts',
        'setting.description': 'Pops a top-most card in the screen corner when a Session finishes or waits for your approval or answer; while the window is away the title is marked too. Works while minimized or with Windows Do not disturb on.',
        'setting.test': 'Send a test notification',
        'setting.testAsk': 'Test waiting card',
        'setting.testTitle': 'Test notification',
        'setting.testBody': 'If this card appears, the native alert path works (top-most card in the screen corner).',
        'setting.sent': 'Shown',
        'setting.blocked': 'Host-side popup unavailable: restart DSH to load the plugin host code.'
      }
    }

    /** Used only when the host synthesizes no `t` seat for this entry. */
    const FALLBACK = DICTIONARIES.en

    const TITLE_MARK = '● '

    function text(t, key, params) {
      const translate = typeof t === 'function' ? t : (name) => FALLBACK[name]
      const value = params === undefined ? translate(key) : translate(key, params)
      return typeof value === 'string' ? value : FALLBACK[key]
    }

    /** The user is somewhere else, so an answer is worth announcing. */
    function isBackground() {
      return document.visibilityState === 'hidden' || document.hasFocus() === false
    }

    function markTitle() {
      if (document.title.startsWith(TITLE_MARK)) return
      document.title = TITLE_MARK + document.title
    }

    function clearTitle() {
      if (document.title.startsWith(TITLE_MARK)) document.title = document.title.slice(TITLE_MARK.length)
    }

    /**
     * The host process draws this card in its own top-most window, so it survives a
     * minimized DSH window and Windows Do-not-disturb — the only channel that does.
     * @returns whether the request could be handed to the host at all.
     */
    function showNativePopup(badge, title, body, button, tone, timeout) {
      try {
        const request = fetch('/turn-notify/popup', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            badge,
            title,
            body,
            button,
            tone: tone === 'ask' || tone === 'error' ? tone : 'done',
            timeout: typeof timeout === 'number' ? timeout : 45
          })
        })
        if (request !== null && typeof request === 'object' && typeof request.catch === 'function') {
          request.catch((error) => console.warn('turn-notify: native popup unavailable', error))
        }
        return true
      } catch (error) {
        console.warn('turn-notify: native popup unavailable', error)
        return false
      }
    }

    /** A child Session's Turn belongs to its parent's work; announcing it would double the noise. */
    function isChild(row) {
      return row.origin === 'subagent'
    }

    const ROW_STYLE = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '16px',
      padding: '10px 0'
    }

    const ROW_TEXT_STYLE = {
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
      minWidth: 0
    }

    const ROW_TITLE_STYLE = {
      fontSize: '14px',
      lineHeight: '20px',
      color: 'var(--dsw-alias-label-primary)'
    }

    const ROW_DESC_STYLE = {
      fontSize: '12px',
      lineHeight: '18px',
      color: 'var(--dsw-alias-label-secondary)'
    }

    const ROW_ACTION_STYLE = {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      flex: '0 0 auto'
    }

    const TEST_BUTTON_STYLE = {
      appearance: 'none',
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-primary)',
      fontSize: '12px',
      lineHeight: '20px',
      padding: '4px 12px',
      borderRadius: '8px',
      cursor: 'pointer',
      whiteSpace: 'nowrap'
    }

    const STATUS_STYLE = {
      fontSize: '12px',
      lineHeight: '18px',
      color: 'var(--dsw-alias-label-secondary)',
      whiteSpace: 'nowrap'
    }

    const STATUS_ERROR_STYLE = {
      fontSize: '12px',
      lineHeight: '18px',
      color: 'var(--dsw-alias-state-error-primary)',
      maxWidth: '280px'
    }

    function createTurnWatcher() {
      /**
       * Announces finished Turns and waiting interactions through the host's native card.
       * The component renders nothing: the card lives outside this window on purpose.
       */
      return function TurnWatcher(props) {
        const sessions = props.useSessions((state) => state)
        // Approvals, questions and plan reviews publish one pending interaction per Session.
        const pending = (props.useSessionPendingInteraction !== null
          && typeof props.useSessionPendingInteraction === 'function')
          ? props.useSessionPendingInteraction((snapshot) => snapshot)
          : undefined
        const announcedPending = React.useRef(new Set())
        // A request that arrives while the window is in front still deserves a card
        // once the user walks away, so focus changes re-run the announcement effect.
        const [focusTick, setFocusTick] = React.useState(0)
        const previous = React.useRef(undefined)
        const marked = React.useRef(false)

        React.useEffect(() => {
          const release = () => {
            marked.current = false
            clearTitle()
          }
          const onVisibilityChange = () => {
            if (document.visibilityState === 'visible' && document.hasFocus()) release()
          }
          window.addEventListener('focus', release)
          document.addEventListener('visibilitychange', onVisibilityChange)
          return () => {
            window.removeEventListener('focus', release)
            document.removeEventListener('visibilitychange', onVisibilityChange)
          }
        }, [])

        React.useEffect(() => {
          try {
            const byId = sessions === undefined || sessions === null ? undefined : sessions.byId
            if (byId === undefined) return
            const before = previous.current
            const next = new Map()
            let finished
            for (const id of Object.keys(byId)) {
              const row = byId[id]
              next.set(id, row.running === true)
              if (before !== undefined && before.get(id) === true && row.running !== true && !isChild(row)) finished = row
            }
            previous.current = next
            if (finished !== undefined) {
              if (isBackground()) {
                const heading = typeof finished.title === 'string' && finished.title.length > 0
                  ? finished.title
                  : typeof finished.displayTitle === 'string' && finished.displayTitle.length > 0
                    ? finished.displayTitle
                    : text(props.t, 'notify.body')
                marked.current = true
                markTitle()
                showNativePopup(text(props.t, 'toast.badge'), heading, text(props.t, 'toast.body'), text(props.t, 'toast.dismiss'))
              }
              return
            }
            // A per-session title projected after the Turn ends rewrites `document.title`; re-mark it.
            if (marked.current && isBackground()) markTitle()
          } catch (error) {
            console.warn('turn-notify: announcement failed', error)
          }
        }, [sessions, props.t])

        React.useEffect(() => {
          const bump = () => setFocusTick((tick) => tick + 1)
          window.addEventListener('focus', bump)
          window.addEventListener('blur', bump)
          document.addEventListener('visibilitychange', bump)
          return () => {
            window.removeEventListener('focus', bump)
            window.removeEventListener('blur', bump)
            document.removeEventListener('visibilitychange', bump)
          }
        }, [])

        React.useEffect(() => {
          try {
            if (!(pending instanceof Map)) return
            const seen = announcedPending.current
            const live = new Set()
            for (const [sessionId, interaction] of pending) {
              if (interaction === null || typeof interaction !== 'object') continue
              const key = typeof interaction.key === 'string'
                ? interaction.key
                : String(sessionId) + ':' + String(interaction.kind)
              live.add(key)
              if (seen.has(key)) continue
              // While the window is in front the composer already shows the request;
              // leave it unannounced so walking away still raises the card.
              if (!isBackground()) continue
              seen.add(key)
              const kind = interaction.kind
              const row = sessions !== null && sessions !== undefined && sessions.byId !== undefined
                ? sessions.byId[sessionId]
                : undefined
              const title = row !== undefined && typeof row.title === 'string' && row.title.length > 0
                ? row.title
                : text(props.t, 'notify.title')
              const badge = kind === 'approval'
                ? text(props.t, 'popup.approvalBadge')
                : kind === 'plan-review'
                  ? text(props.t, 'popup.planBadge')
                  : text(props.t, 'popup.questionBadge')
              const body = kind === 'approval'
                ? text(props.t, 'popup.approvalBody')
                : kind === 'plan-review'
                  ? text(props.t, 'popup.planBody')
                  : text(props.t, 'popup.questionBody')
              showNativePopup(badge, title, body, text(props.t, 'toast.dismiss'), 'ask', 120)
            }
            for (const key of [...seen]) if (!live.has(key)) seen.delete(key)
          } catch (error) {
            console.warn('turn-notify: pending interaction announcement failed', error)
          }
        }, [pending, props.t, sessions, focusTick])

        return null
      }
    }

    /** General-settings row that fires exactly the notification path a finished Turn uses. */
    function createSettingsRow() {
      return function NotificationSettingsRow(props) {
        const [status, setStatus] = React.useState('idle')

        const send = () => {
          // Exactly the native card a finished Turn raises, so the test proves that one path.
          const sent = showNativePopup(
            text(props.t, 'toast.badge'),
            text(props.t, 'setting.testTitle'),
            text(props.t, 'setting.testBody'),
            text(props.t, 'toast.dismiss')
          )
          setStatus(sent ? 'sent' : 'blocked')
        }

        const sendAsk = () => {
          // The waiting card is the other popup shape; let the settings row prove it too.
          showNativePopup(
            text(props.t, 'popup.approvalBadge'),
            text(props.t, 'setting.testTitle'),
            text(props.t, 'popup.approvalBody'),
            text(props.t, 'toast.dismiss'),
            'ask',
            30
          )
          setStatus('sent')
        }

        return React.createElement(
          'div',
          { style: ROW_STYLE, 'data-dsh-turn-notify-setting': '' },
          React.createElement(
            'div',
            { style: ROW_TEXT_STYLE },
            React.createElement('div', { style: ROW_TITLE_STYLE }, text(props.t, 'setting.title')),
            React.createElement('div', { style: ROW_DESC_STYLE }, text(props.t, 'setting.description'))
          ),
          React.createElement(
            'div',
            { style: ROW_ACTION_STYLE },
            React.createElement('button', {
              type: 'button',
              style: TEST_BUTTON_STYLE,
              onClick: send
            }, text(props.t, 'setting.test')),
            React.createElement('button', {
              type: 'button',
              style: TEST_BUTTON_STYLE,
              onClick: sendAsk
            }, text(props.t, 'setting.testAsk')),
            status === 'sent'
              ? React.createElement('span', { style: STATUS_STYLE }, text(props.t, 'setting.sent'))
              : null,
            status === 'blocked'
              ? React.createElement('span', { style: STATUS_ERROR_STYLE }, text(props.t, 'setting.blocked'))
              : null
          )
        )
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('turn-notify', DICTIONARIES), 'turn-notify: dictionaries')

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'turn-notify',
              order: 90,
              locale: 'turn-notify'
            },
            createTurnWatcher()
          )
        )

        ctx.slots.inject('settings.general.item', () =>
          ctx.slots.register(
            {
              name: 'settings.general.item',
              id: 'turn-notify',
              order: 25,
              locale: 'turn-notify'
            },
            createSettingsRow()
          )
        )
      }
    }
  }
})

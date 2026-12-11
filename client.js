/**
 * Browser half of the session-delete bundle: one "Delete session" row in the
 * shared Session menu, a confirmation dialog in the frame overlay, and the
 * authenticated request that performs the deletion on the Host.
 */
window.__ModuleLoader__.load({
  id: '@simbaHJF/dsh-session-delete',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement
    const { useEffect, useRef, useState, useSyncExternalStore } = React

    const DELETE_ROUTE = '/api/dsh-session-delete/delete'
    const ICON_KEY = 'session-delete.trash'
    const MENU_ID = 'session.delete'
    const OVERLAY_ID = 'session-delete.confirm'

    const DICTIONARIES = {
      en: {
        'menu.delete': 'Delete session',
        'menu.deleteOpen': 'Delete session (open in DSH)',
        'dialog.title': 'Delete session?',
        'dialog.description': 'This permanently deletes the session record and its own log files for “{title}”. Shared attachments are kept. It cannot be undone.',
        'dialog.note': 'A session still open in this DSH Host cannot be deleted; restart DSH, then delete it. Archive hides a session but keeps its data.',
        'dialog.cancel': 'Cancel',
        'dialog.confirm': 'Delete',
        'dialog.deleting': 'Deleting…',
        'toast.deleted': 'Session deleted',
        'toast.partial': 'Session deleted, but {count} cleanup step(s) did not finish. Refresh to check the sidebar.',
        'error.live': 'This session is still open in this DSH Host. Restart DSH, then delete it.',
        'error.busy': 'This session still has running background work. Stop it or wait for it to finish, then try again.',
        'error.notFound': 'This session was not found; it may already be deleted.',
        'error.unavailable': 'Session storage is unavailable in this deployment.',
        'error.unsafe': 'The stored session path looked unsafe, so deletion was refused.',
        'error.unsupported': 'This deployment stores the session in a backend this plugin cannot delete safely.',
        'error.forbidden': 'You are not allowed to delete this session.',
        'error.timeout': 'The delete request timed out. Refresh to check whether the session is gone.',
        'error.network': 'Cannot reach the DSH Host. Check the connection and try again.',
        'error.failed': 'Delete failed: {message}',
      },
      zh: {
        'menu.delete': '删除会话',
        'menu.deleteOpen': '删除会话（当前已打开）',
        'dialog.title': '删除会话？',
        'dialog.description': '将永久删除“{title}”的会话记录和本会话日志文件；与其他会话共享的附件会保留。此操作无法撤销。',
        'dialog.note': '仍在此 DSH 中打开的会话无法删除；请重启 DSH 后再删除。归档只会隐藏会话，不会删除数据。',
        'dialog.cancel': '取消',
        'dialog.confirm': '删除',
        'dialog.deleting': '正在删除…',
        'toast.deleted': '会话已删除',
        'toast.partial': '会话已删除，但有 {count} 项清理未完成，请刷新后检查侧边栏。',
        'error.live': '该会话仍在此 DSH 中打开。请重启 DSH 后再删除。',
        'error.busy': '该会话仍有后台任务在运行，请先停止或等待其结束后再试。',
        'error.notFound': '未找到该会话，可能已被删除。',
        'error.unavailable': '当前部署没有可用的会话存储。',
        'error.unsafe': '会话存储路径异常，已拒绝删除。',
        'error.unsupported': '当前部署使用的会话存储后端无法安全删除。',
        'error.forbidden': '没有权限删除该会话。',
        'error.timeout': '删除请求超时。请刷新页面确认会话是否已删除。',
        'error.network': '无法连接 DSH Host，请检查连接后重试。',
        'error.failed': '删除失败：{message}',
      },
    }

    const STYLES = `
.ssd-root {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
  pointer-events: auto;
}
.ssd-mask {
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-mask-1);
  backdrop-filter: var(--dsw-mask-blur);
}
.ssd-dialog {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: min(380px, 100%);
  max-height: 100%;
  padding: 22px 24px 24px;
  overflow: auto;
  border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
}
.ssd-dialog:focus {
  outline: none;
}
.ssd-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
}
.ssd-text {
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.ssd-note {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.ssd-error {
  margin-top: 12px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
.ssd-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.ssd-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 14px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
.ssd-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.ssd-button:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.ssd-danger:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
}
`

    /** One failed deletion request with its stable Host code. */
    class DeleteRequestError extends Error {
      /**
       * @param code - Host failure code, when reported.
       * @param message - Host diagnostic, when reported.
       * @param status - HTTP status.
       */
      constructor(code, message, status) {
        super(message || `delete request failed with status ${status}`)
        this.name = 'SessionDeleteRequestError'
        this.code = code
        this.status = status
      }
    }

    /** Small external store holding the pending confirmation request. */
    function createRequestStore() {
      let value = null
      const listeners = new Set()
      return {
        get: () => value,
        set: (next) => {
          value = next
          for (const listener of listeners) listener()
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    /** Menu and action glyph: a trash can drawn at the shared 14px row size. */
    function TrashIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
      },
      h('path', {
        d: 'M3.5 4.5h9M6 4.5V3.2c0-.4.3-.7.7-.7h2.6c.4 0 .7.3.7.7v1.3M5 4.5l.5 8.1c0 .5.4.9.9.9h3.2c.5 0 .9-.4.9-.9l.5-8.1',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    /**
     * Resolve one failure to localized copy.
     * @param error - rejection from the request.
     * @param t - bound translate function.
     * @returns display copy.
     */
    function describeFailure(error, t) {
      if (error instanceof DeleteRequestError) {
        if (error.code === 'session-delete/live') return t('error.live')
        if (error.code === 'session-delete/busy') return t('error.busy')
        if (error.code === 'session-delete/not-found') return t('error.notFound')
        if (error.code === 'session-delete/unavailable') return t('error.unavailable')
        if (error.code === 'session-delete/unsafe-path') return t('error.unsafe')
        if (error.code === 'session-delete/unsupported') return t('error.unsupported')
        if (error.status === 401 || error.status === 403) return t('error.forbidden')
      }
      if (error instanceof Error && error.name === 'TimeoutError') return t('error.timeout')
      if (error instanceof TypeError) return t('error.network')
      const detail = error instanceof Error ? error.message : String(error)
      return t('error.failed', { message: detail })
    }

    /**
     * The confirmation dialog for one captured Session.
     * @param props - captured request, request store, translate function, and toast sink.
     * @returns the modal tree.
     */
    function ConfirmDialog({ request, store, t, useLocaleVersion, notify }) {
      // Re-render on locale switches; dictionary lookups happen in render.
      useLocaleVersion()
      const [deleting, setDeleting] = useState(false)
      const [error, setError] = useState(null)
      const dialogRef = useRef(null)
      const cancelRef = useRef(null)
      const deletingRef = useRef(false)
      const previousFocus = useRef(null)
      const errorText = error === null ? null : describeFailure(error, t)

      const close = () => {
        if (deletingRef.current) return
        store.set(null)
      }

      useEffect(() => {
        previousFocus.current = document.activeElement
        cancelRef.current?.focus()
        const onKeyDown = (event) => {
          if (event.key !== 'Escape' || deletingRef.current) return
          event.preventDefault()
          event.stopPropagation()
          store.set(null)
        }
        // The shared menu restores focus to its trigger while the dialog is
        // already mounted; pull focus back into the dialog.
        const onFocusIn = (event) => {
          if (dialogRef.current === null || dialogRef.current.contains(event.target)) return
          event.stopPropagation()
          cancelRef.current?.focus()
        }
        document.addEventListener('keydown', onKeyDown, true)
        document.addEventListener('focusin', onFocusIn, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          document.removeEventListener('focusin', onFocusIn, true)
          const previous = previousFocus.current
          if (previous instanceof HTMLElement && document.body.contains(previous)) previous.focus()
        }
      }, [store])

      const onDialogKeyDown = (event) => {
        if (event.key !== 'Tab') return
        const focusable = dialogRef.current?.querySelectorAll('[data-ssd-focusable]:not([disabled])')
        if (focusable === undefined || focusable.length === 0) {
          event.preventDefault()
          dialogRef.current?.focus()
          return
        }
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }

      const confirm = async () => {
        if (deletingRef.current) return
        deletingRef.current = true
        setDeleting(true)
        setError(null)
        try {
          const response = await fetch(DELETE_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: request.sessionId }),
            signal: AbortSignal.timeout(30000),
          })
          let payload = null
          try {
            payload = await response.json()
          } catch {
            payload = null
          }
          if (!response.ok || payload === null || payload.ok !== true) {
            const failure = payload !== null && typeof payload.error === 'object' ? payload.error : {}
            throw new DeleteRequestError(failure.code, failure.message, response.status)
          }
          const warnings = payload.value !== null && typeof payload.value === 'object'
            && Array.isArray(payload.value.warnings) ? payload.value.warnings : []
          store.set(null)
          if (warnings.length > 0) {
            console.warn('[session-delete] partial cleanup', warnings)
            notify(t('toast.partial', { count: warnings.length }), false)
            return
          }
          notify(t('toast.deleted'), true)
        } catch (reason) {
          deletingRef.current = false
          setDeleting(false)
          setError(reason instanceof Error ? reason : new Error(String(reason)))
        }
      }

      return createPortal(h('div', { className: 'ssd-root', role: 'presentation' },
        h('style', null, STYLES),
        h('div', { className: 'ssd-mask', 'aria-hidden': true, onClick: close }),
        h('div', {
          ref: dialogRef,
          className: 'ssd-dialog',
          role: 'dialog',
          'aria-modal': true,
          'aria-labelledby': 'ssd-title',
          'aria-describedby': errorText === null
            ? 'ssd-description ssd-note'
            : 'ssd-description ssd-note ssd-error',
          'aria-busy': deleting || undefined,
          tabIndex: -1,
          onKeyDown: onDialogKeyDown,
        },
        h('div', null,
          h('h2', { className: 'ssd-title', id: 'ssd-title' }, t('dialog.title')),
          h('p', { className: 'ssd-text', id: 'ssd-description' },
            t('dialog.description', { title: request.displayTitle })),
          h('p', { className: 'ssd-note', id: 'ssd-note' }, t('dialog.note')),
          errorText !== null && h('div', { className: 'ssd-error', id: 'ssd-error', role: 'alert' }, errorText),
        ),
        h('div', { className: 'ssd-footer' },
          h('button', {
            ref: cancelRef,
            type: 'button',
            className: 'ssd-button',
            'data-ssd-focusable': true,
            disabled: deleting,
            onClick: close,
          }, t('dialog.cancel')),
          h('button', {
            type: 'button',
            className: 'ssd-button ssd-danger',
            'data-ssd-focusable': true,
            disabled: deleting,
            onClick: confirm,
          }, deleting ? t('dialog.deleting') : t('dialog.confirm')),
        )),
      ), document.body)
    }

    return {
      inject: ['slots', 'contextMenus', 'sessions', 'locale'],
      apply(ctx) {
        const requests = createRequestStore()
        ctx.effect(
          () => ctx.locale.register('session-delete', DICTIONARIES),
          'session-delete: dictionary',
        )
        const t = ctx.locale.bind('session-delete')
        const notify = (text, success) => { ctx.contextMenus.notify(text, success) }
        const useLocaleVersion = () => useSyncExternalStore(
          (listener) => ctx.locale.subscribe(listener),
          () => ctx.locale.getSnapshot().revision,
        )

        ctx.effect(() => ctx.contextMenus.register({
          id: MENU_ID,
          target: 'session',
          order: 700,
          observe: () => [ctx.locale, ctx.sessions.list],
          resolve: (target) => {
            const open = ctx.sessions.list.getSnapshot().byId[target.sessionId]?.agentAvailable === true
            return [{
              id: 'delete',
              label: t(open ? 'menu.deleteOpen' : 'menu.delete'),
              icon: { key: ICON_KEY },
              danger: true,
              separatorBefore: true,
              afterContent: true,
              run: () => {
                requests.set({
                  sessionId: target.sessionId,
                  displayTitle: target.displayTitle || String(target.sessionId),
                })
              },
            }]
          },
        }), 'session-delete: Session menu action')

        ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({
          name: 'contextMenu.icon',
          key: ICON_KEY,
        }, TrashIcon))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: OVERLAY_ID,
        }, function SessionDeleteOverlay() {
          const request = useSyncExternalStore(requests.subscribe, requests.get, requests.get)
          if (request === null) return null
          return h(ConfirmDialog, {
            key: request.sessionId,
            request,
            store: requests,
            t,
            useLocaleVersion,
            notify,
          })
        }))
      },
    }
  },
})

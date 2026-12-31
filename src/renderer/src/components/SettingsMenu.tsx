import { useCallback, useEffect, useRef, useState } from 'react'
import type { SleepState } from '../global'
import { SCENES } from '../scene/registry'
import { useSceneStore } from '../store/scene'

interface SettingSwitchProps {
  label: string
  hint: string
  checked: boolean
  disabled: boolean
  onToggle: () => void
}

function SettingSwitch({
  label,
  hint,
  checked,
  disabled,
  onToggle
}: SettingSwitchProps): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="settings-menu__row"
      disabled={disabled}
      onClick={onToggle}
    >
      <span className="settings-menu__text">
        <span className="settings-menu__label">{label}</span>
        <span className="settings-menu__hint">{hint}</span>
      </span>
      <span className="settings-menu__switch" aria-hidden="true" />
    </button>
  )
}

interface SettingChoiceProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}

function SettingChoice<T extends string>({
  label,
  value,
  options,
  onChange
}: SettingChoiceProps<T>): React.JSX.Element {
  return (
    <div className="settings-menu__choice" role="radiogroup" aria-label={label}>
      <span className="settings-menu__label">{label}</span>
      <span className="settings-menu__segments">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            className="settings-menu__segment"
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </span>
    </div>
  )
}

const SHORTCUT_PREFIX = navigator.platform.startsWith('Mac') ? '⌘⇧' : 'Ctrl+Shift+'

function SceneSettings(): React.JSX.Element {
  const kind = useSceneStore((state) => state.kind)
  const mixed = useSceneStore((state) => state.mixed)
  const setMixed = useSceneStore((state) => state.setMixed)
  const side = useSceneStore((state) => state.side)
  const setKind = useSceneStore((state) => state.setKind)
  const setSide = useSceneStore((state) => state.setSide)

  return (
    <div className="settings-menu__group">
      <SettingChoice
        label="Sahnede terminalin yeri"
        value={side}
        options={[
          { value: 'left', label: 'Sol alt' },
          { value: 'right', label: 'Sağ alt' }
        ]}
        onChange={setSide}
      />
      <div className="settings-menu__scene-list" role="radiogroup" aria-label="Sahne">
        {SCENES.map((entry) => (
          <button
            key={entry.kind}
            type="button"
            role="radio"
            aria-checked={entry.kind === kind}
            className="settings-menu__scene-option"
            onClick={() => setKind(entry.kind)}
          >
            <span>{entry.label}</span>
            <span aria-hidden="true">{entry.kind === kind ? '●' : '○'}</span>
          </button>
        ))}
      </div>
      <SettingSwitch
        label="Karışık"
        hint="10 dakika dolunca sonraki komutta başka sahneye geçer."
        checked={mixed}
        disabled={false}
        onToggle={() => setMixed(!mixed)}
      />
      <p className="settings-menu__note">
        {SHORTCUT_PREFIX}S sahneyi açar, {SHORTCUT_PREFIX}D sahneyi değiştirir, {SHORTCUT_PREFIX}E
        terminali büyütür. Tab terminale geçer. Sahne yazdıkça ilerler; gerçek metninizi okumaz.
      </p>
    </div>
  )
}

export function SettingsMenu(): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  const pendingRef = useRef(false)
  const [open, setOpen] = useState(false)
  const [sleep, setSleep] = useState<SleepState | null>(null)
  const [displayOn, setDisplayOn] = useState<boolean | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [skillsNote, setSkillsNote] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    if (pendingRef.current) {
      return
    }
    try {
      const state = await window.agentdeck.getSleepState()
      // Okuma sürerken anahtara basıldıysa eski değer yenisini ezmesin.
      if (!pendingRef.current) {
        setSleep(state)
      }
    } catch {
      setError('Uyku ayarı okunamadı.')
    }
  }, [])

  useEffect(() => {
    window.agentdeck
      .getDisplayAwake()
      .then(setDisplayOn)
      .catch(() => setError('Ekran ayarı okunamadı.'))
  }, [])

  // Ayar terminalden de değişebilir; pencereye her dönüşte gerçek durumu oku.
  useEffect(() => {
    const handleFocus = (): void => void refresh()
    handleFocus()
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [refresh])

  useEffect(() => {
    if (!open) {
      return
    }
    const handlePointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const toggleOpen = (): void => {
    if (!open) {
      setError(null)
      void refresh()
    }
    setOpen(!open)
  }

  const toggleSleep = async (): Promise<void> => {
    if (!sleep || pendingRef.current) {
      return
    }
    pendingRef.current = true
    setPending(true)
    setError(null)
    try {
      const result = await window.agentdeck.setSleepDisabled(!sleep.sleepDisabled)
      setSleep({ supported: result.supported, sleepDisabled: result.sleepDisabled })
      setError(result.error ?? null)
    } catch {
      setError('Uyku ayarı değiştirilemedi.')
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }

  const toggleDisplay = async (): Promise<void> => {
    setError(null)
    try {
      setDisplayOn(await window.agentdeck.setDisplayAwake(!displayOn))
    } catch {
      setError('Ekran ayarı değiştirilemedi.')
    }
  }

  const installSkills = async (): Promise<void> => {
    setError(null)
    try {
      setSkillsNote(await window.agentdeck.installSkills())
    } catch {
      setError('Skill’ler kurulamadı.')
    }
  }

  const awake = sleep?.sleepDisabled === true
  const unsupported = sleep?.supported === false
  const title = awake ? 'Ayarlar · bilgisayar uyumuyor' : 'Ayarlar'

  return (
    <div ref={rootRef} className="settings-menu">
      <button
        type="button"
        className={`top-bar__icon-btn${open ? ' top-bar__icon-btn--active' : ''}`}
        onClick={toggleOpen}
        title={title}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <svg
          className="top-bar__icon"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        </svg>
        {awake ? <span className="settings-menu__dot" aria-hidden="true" /> : null}
      </button>

      {open ? (
        <div className="settings-menu__panel" role="dialog" aria-label="Ayarlar">
          <SettingSwitch
            label="Ekran hiç kapanmasın"
            hint="Kapak açıkken ekran kararmaz, bilgisayar uyumaz. AgentDeck açık olduğu sürece geçerli."
            checked={displayOn === true}
            disabled={displayOn === null}
            onToggle={() => void toggleDisplay()}
          />
          <SettingSwitch
            label="Kapak kapalıyken de çalışsın"
            hint={
              unsupported
                ? 'Bu işletim sisteminde kullanılamaz.'
                : 'Bilgisayar uyumaz, ekran yine kararabilir. AgentDeck kapansa bile açık kalır.'
            }
            checked={awake}
            disabled={!sleep || unsupported || pending}
            onToggle={() => void toggleSleep()}
          />
          <SceneSettings />
          {/^(Mac|Win)/.test(navigator.platform) ? (
            <button type="button" className="settings-menu__scene-option" onClick={() => void installSkills()}>
              <span>Ajan skill’lerini kur…</span>
            </button>
          ) : null}
          {skillsNote ? <p className="settings-menu__note">{skillsNote}</p> : null}
          {pending ? <p className="settings-menu__note">Uygulanıyor…</p> : null}
          {error ? (
            <p className="settings-menu__note settings-menu__note--error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

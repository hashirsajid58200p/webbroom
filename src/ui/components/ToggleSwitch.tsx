import { useId } from 'react';

export interface ToggleSwitchProps {
  label: string;
  ariaLabel?: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
}

export function ToggleSwitch({
  label,
  ariaLabel,
  description,
  checked,
  disabled = false,
  onChange,
  testId,
}: ToggleSwitchProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const descId = `${id}-desc`;

  return (
    <div className="cf-switch-row">
      {label || description ? (
        <div className="cf-switch-copy">
          {label ? (
            <span id={labelId} className="cf-switch-label">
              {label}
            </span>
          ) : null}
          {description ? (
            <span id={descId} className="cf-switch-desc">
              {description}
            </span>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? labelId : undefined}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        data-testid={testId}
        className="cf-switch"
        onClick={() => onChange(!checked)}
      >
        <span className="cf-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useI18n } from '../i18n';

interface InfoTipProps {
  label: string;
  children: ReactNode;
  align?: 'left' | 'center' | 'right';
  placement?: 'top' | 'bottom';
  className?: string;
}

export function InfoTip({
  label,
  children,
  align = 'left',
  placement = 'top',
  className = '',
}: InfoTipProps) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const pinnedRef = useRef(false);
  const pointerTypeRef = useRef<string>('mouse');
  const tooltipId = useId();
  const wrapper = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) {
        pinnedRef.current = false;
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        pinnedRef.current = false;
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <span
      ref={wrapper}
      className={`info-tip print:hidden ${className}`}
      data-align={align}
      data-placement={placement}
      onPointerEnter={(event) => {
        pointerTypeRef.current = event.pointerType;
        if (event.pointerType !== 'touch') setIsOpen(true);
      }}
      onPointerLeave={(event) => {
        if (
          event.pointerType !== 'touch' &&
          !pinnedRef.current &&
          !event.currentTarget.contains(document.activeElement)
        ) {
          setIsOpen(false);
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          pinnedRef.current = false;
          setIsOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="info-btn"
        aria-label={t('common.moreInfo', { label })}
        aria-expanded={isOpen}
        aria-describedby={tooltipId}
        onPointerDown={(event) => {
          pointerTypeRef.current = event.pointerType;
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setIsOpen(true);
        }}
        onClick={(event) => {
          event.stopPropagation();
          if (event.detail === 0 || pointerTypeRef.current === 'touch') {
            pinnedRef.current = !isOpen;
            setIsOpen((prev) => !prev);
            return;
          }
          if (pinnedRef.current) {
            pinnedRef.current = false;
            setIsOpen(false);
          } else {
            pinnedRef.current = true;
            setIsOpen(true);
          }
        }}
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        hidden={!isOpen}
        className="info-popover"
      >
        {children}
      </span>
    </span>
  );
}

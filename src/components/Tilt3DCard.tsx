import { forwardRef, type ComponentPropsWithoutRef, type PointerEvent } from 'react';

export interface Tilt3DCardProps extends ComponentPropsWithoutRef<'div'> {
  intensity?: number;
}

export const Tilt3DCard = forwardRef<HTMLDivElement, Tilt3DCardProps>(function Tilt3DCard(
  { className = '', intensity = 2.8, onPointerMove, onPointerLeave, children, ...props },
  ref,
) {
  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (e.pointerType !== 'mouse') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = ((0.5 - py) * 2 * intensity).toFixed(2);
    const ry = ((px - 0.5) * 2 * intensity).toFixed(2);

    el.style.setProperty('--tilt-x', `${rx}deg`);
    el.style.setProperty('--tilt-y', `${ry}deg`);
    el.style.setProperty('--glow-x', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--glow-y', `${(py * 100).toFixed(1)}%`);
    el.style.setProperty('--glow-opacity', '1');
  };

  const handlePointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e);
    const el = e.currentTarget;
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
    el.style.setProperty('--glow-opacity', '0');
  };

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`juru-card juru-card-3d ${className}`}
      {...props}
    >
      {children}
    </div>
  );
});

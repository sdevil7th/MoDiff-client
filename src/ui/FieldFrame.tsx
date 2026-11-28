import type { ReactNode } from 'react';
import type { ModiffFieldStyle } from '../theme';
import { cx } from '../utils/classNames';

export type FieldFrameProps = {
  children: ReactNode;
  className?: string;
  dataKey: string;
  disabled?: boolean;
  hidden?: boolean;
  layoutStyle?: ModiffFieldStyle;
};

export function FieldFrame({
  children,
  className,
  dataKey,
  disabled = false,
  hidden = false,
  layoutStyle,
}: FieldFrameProps) {
  return (
    <div
      data-key={dataKey}
      className={cx(
        'min-w-0 w-full [&_[data-field-label]]:min-w-0 [&_[data-field-label]]:truncate [&_[data-field-label]]:text-modiff-control [&_[data-field-label]]:font-semibold [&_[data-field-label]]:text-modiff-text',
        hidden && 'modiff-hidden',
        disabled && 'modiff-disabled',
        className,
      )}
      style={layoutStyle}
    >
      {children}
    </div>
  );
}

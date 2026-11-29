interface StatusBadgeProps {
  tone: 'success' | 'warning' | 'neutral' | 'danger';
  label: string;
}

const TONE_CLASSES: Record<StatusBadgeProps['tone'], string> = {
  success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  warning: 'border-amber-300 bg-amber-50 text-amber-900',
  neutral: 'border-stone-300 bg-stone-100 text-stone-800',
  danger: 'border-red-300 bg-red-50 text-red-900',
};

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}
